from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP

from fastapi import APIRouter, Depends, Query
from pydantic import ValidationError
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.security import ensure_utc, get_current_user, utc_now
from app.models.inventory import InterchangeGroup, Part, PartVehicleFitment, Vehicle
from app.models.sales import ExchangeRate, MissedSale, Sale, SaleItem, StockAdjustment
from app.models.user import User
from app.schemas.inventory import (
    ExchangeRateOut,
    FitmentOut,
    InterchangeGroupOut,
    PartOut,
    VehicleOut,
)
from app.schemas.sync import (
    MissedSaleLoggedPayload,
    MissedSaleOut,
    SaleCreatedPayload,
    SaleItemOut,
    SaleOut,
    StockAdjustedPayload,
    SyncEventResult,
    SyncPullResponse,
    SyncPushRequest,
    SyncPushResponse,
)

router = APIRouter(prefix="/sync", tags=["Offline Sync Engine"])


def _serialize_part(part: Part, is_owner: bool) -> PartOut:
    return PartOut(
        id=part.id,
        sku=part.sku,
        name=part.name,
        category=part.category,
        brand=part.brand,
        oem_number=part.oem_number,
        description=part.description,
        image_url=part.image_url,
        bin_location=part.bin_location,
        qty_on_hand=part.qty_on_hand,
        reorder_level=part.reorder_level,
        cost_usd=part.cost_usd if is_owner else None,
        price_usd=part.price_usd,
        min_price_usd=part.min_price_usd,
        interchange_group_id=part.interchange_group_id,
        is_public_visible=part.is_public_visible,
        updated_at=ensure_utc(part.updated_at) or utc_now(),
        deleted_at=ensure_utc(part.deleted_at),
    )


def _serialize_sale(sale: Sale, is_owner: bool) -> SaleOut:
    return SaleOut(
        id=sale.id,
        receipt_number=sale.receipt_number,
        clerk_id=sale.clerk_id,
        customer_name=sale.customer_name,
        customer_phone=sale.customer_phone,
        currency_paid=sale.currency_paid,
        exchange_rate_used=sale.exchange_rate_used,
        payment_method=sale.payment_method,
        total_usd=sale.total_usd,
        total_paid_local=sale.total_paid_local,
        sold_at=ensure_utc(sale.sold_at) or utc_now(),
        synced_at=ensure_utc(sale.synced_at) or utc_now(),
        items=[
            SaleItemOut(
                id=item.id,
                part_id=item.part_id,
                part_sku=item.part_sku,
                part_name=item.part_name,
                quantity=item.quantity,
                unit_price_usd=item.unit_price_usd,
                unit_cost_usd=item.unit_cost_usd if is_owner else None,
            )
            for item in sale.items
        ],
    )


@router.post("/push", response_model=SyncPushResponse)
async def sync_push(
    request: SyncPushRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SyncPushResponse:
    now = utc_now()
    results: list[SyncEventResult] = []
    is_owner = current_user.role == "owner"

    for event in request.events:
        try:
            if event.event_type == "SALE_CREATED":
                payload = SaleCreatedPayload.model_validate(event.payload)
                existing = await db.execute(select(Sale.id).where(Sale.id == payload.id))
                if existing.scalar_one_or_none() is not None:
                    results.append(
                        SyncEventResult(event_id=event.event_id, status="DUPLICATE_IGNORED")
                    )
                    continue

                part_ids = [item.part_id for item in payload.items]
                parts_res = await db.execute(select(Part).where(Part.id.in_(part_ids)))
                parts_map = {p.id: p for p in parts_res.scalars().all()}

                missing_ids = [str(pid) for pid in part_ids if pid not in parts_map]
                if missing_ids:
                    results.append(
                        SyncEventResult(
                            event_id=event.event_id,
                            status="REJECTED",
                            error=f"Parts not found: {', '.join(missing_ids)}",
                        )
                    )
                    continue

                # Margin guardrail for non-owners
                guardrail_error = None
                total_usd = Decimal("0.00")
                sale_items: list[SaleItem] = []

                for item_in in payload.items:
                    part = parts_map[item_in.part_id]
                    if not is_owner and item_in.unit_price_usd < part.min_price_usd:
                        guardrail_error = (
                            f"Price ${item_in.unit_price_usd} for {part.sku} is below minimum "
                            f"allowed ${part.min_price_usd}"
                        )
                        break
                    line_total = (item_in.unit_price_usd * Decimal(item_in.quantity)).quantize(
                        Decimal("0.01"), rounding=ROUND_HALF_UP
                    )
                    total_usd += line_total
                    sale_items.append(
                        SaleItem(
                            part_id=part.id,
                            part_sku=part.sku,
                            part_name=part.name,
                            quantity=item_in.quantity,
                            unit_price_usd=item_in.unit_price_usd,
                            unit_cost_usd=part.cost_usd,
                        )
                    )

                if guardrail_error:
                    results.append(
                        SyncEventResult(
                            event_id=event.event_id,
                            status="REJECTED",
                            error=guardrail_error,
                        )
                    )
                    continue

                rate = payload.exchange_rate_used if payload.currency_paid != "USD" else Decimal("1.0000")
                total_paid_local = (total_usd * rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

                sale = Sale(
                    id=payload.id,
                    receipt_number=payload.receipt_number,
                    clerk_id=current_user.id,
                    customer_name=payload.customer_name,
                    customer_phone=payload.customer_phone,
                    currency_paid=payload.currency_paid,
                    exchange_rate_used=rate,
                    payment_method=payload.payment_method,
                    total_usd=total_usd,
                    total_paid_local=total_paid_local,
                    sold_at=ensure_utc(payload.sold_at) or now,
                    synced_at=now,
                    items=sale_items,
                )
                db.add(sale)

                # Apply relative SQL stock decrements so concurrent offline sales never clobber each other
                for item_in in payload.items:
                    await db.execute(
                        update(Part)
                        .where(Part.id == item_in.part_id)
                        .values(
                            qty_on_hand=Part.qty_on_hand - item_in.quantity,
                            updated_at=now,
                        )
                    )

                await db.commit()
                results.append(SyncEventResult(event_id=event.event_id, status="SYNCED"))

            elif event.event_type == "MISSED_SALE_LOGGED":
                payload = MissedSaleLoggedPayload.model_validate(event.payload)
                existing = await db.execute(select(MissedSale.id).where(MissedSale.id == payload.id))
                if existing.scalar_one_or_none() is not None:
                    results.append(
                        SyncEventResult(event_id=event.event_id, status="DUPLICATE_IGNORED")
                    )
                    continue

                missed = MissedSale(
                    id=payload.id,
                    clerk_id=current_user.id,
                    vehicle_query=payload.vehicle_query.strip(),
                    part_query=payload.part_query.strip(),
                    customer_phone=payload.customer_phone,
                    notes=payload.notes,
                    status="OPEN",
                    logged_at=ensure_utc(payload.logged_at) or now,
                    synced_at=now,
                )
                db.add(missed)
                await db.commit()
                results.append(SyncEventResult(event_id=event.event_id, status="SYNCED"))

            elif event.event_type == "STOCK_ADJUSTED":
                if not is_owner:
                    results.append(
                        SyncEventResult(
                            event_id=event.event_id,
                            status="REJECTED",
                            error="Owner privileges required for stock adjustments",
                        )
                    )
                    continue

                payload = StockAdjustedPayload.model_validate(event.payload)
                existing = await db.execute(
                    select(StockAdjustment.id).where(StockAdjustment.id == payload.id)
                )
                if existing.scalar_one_or_none() is not None:
                    results.append(
                        SyncEventResult(event_id=event.event_id, status="DUPLICATE_IGNORED")
                    )
                    continue

                part_exists = await db.execute(select(Part.id).where(Part.id == payload.part_id))
                if part_exists.scalar_one_or_none() is None:
                    results.append(
                        SyncEventResult(
                            event_id=event.event_id,
                            status="REJECTED",
                            error="Part not found",
                        )
                    )
                    continue

                adj = StockAdjustment(
                    id=payload.id,
                    part_id=payload.part_id,
                    user_id=current_user.id,
                    delta_qty=payload.delta_qty,
                    reason=payload.reason,
                    created_at=now,
                )
                db.add(adj)
                await db.execute(
                    update(Part)
                    .where(Part.id == payload.part_id)
                    .values(
                        qty_on_hand=Part.qty_on_hand + payload.delta_qty,
                        updated_at=now,
                    )
                )
                await db.commit()
                results.append(SyncEventResult(event_id=event.event_id, status="SYNCED"))

        except ValidationError as exc:
            await db.rollback()
            results.append(
                SyncEventResult(
                    event_id=event.event_id,
                    status="REJECTED",
                    error=f"Invalid payload: {exc.errors()[0]['msg']}",
                )
            )
        except Exception as exc:  # noqa: BLE001
            await db.rollback()
            results.append(
                SyncEventResult(
                    event_id=event.event_id,
                    status="REJECTED",
                    error=str(exc),
                )
            )

    return SyncPushResponse(server_time=utc_now(), results=results)


@router.get("/pull", response_model=SyncPullResponse)
async def sync_pull(
    since: datetime | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SyncPullResponse:
    now = utc_now()
    since_utc = ensure_utc(since)
    is_owner = current_user.role == "owner"

    parts_stmt = select(Part)
    vehicles_stmt = select(Vehicle)
    fitments_stmt = select(PartVehicleFitment)
    groups_stmt = select(InterchangeGroup)
    rates_stmt = select(ExchangeRate)
    sales_stmt = select(Sale).options(selectinload(Sale.items)).order_by(Sale.sold_at.desc()).limit(200)
    missed_stmt = select(MissedSale).order_by(MissedSale.logged_at.desc()).limit(200)

    if since_utc is not None:
        parts_stmt = parts_stmt.where(Part.updated_at > since_utc)
        vehicles_stmt = vehicles_stmt.where(Vehicle.updated_at > since_utc)
        fitments_stmt = fitments_stmt.where(PartVehicleFitment.updated_at > since_utc)
        groups_stmt = groups_stmt.where(InterchangeGroup.updated_at > since_utc)
        rates_stmt = rates_stmt.where(ExchangeRate.updated_at > since_utc)
        sales_stmt = sales_stmt.where(Sale.synced_at > since_utc)
        missed_stmt = missed_stmt.where(MissedSale.synced_at > since_utc)

    parts = (await db.execute(parts_stmt)).scalars().all()
    vehicles = (await db.execute(vehicles_stmt)).scalars().all()
    fitments = (await db.execute(fitments_stmt)).scalars().all()
    groups = (await db.execute(groups_stmt)).scalars().all()
    rates = (await db.execute(rates_stmt)).scalars().all()
    sales = (await db.execute(sales_stmt)).scalars().all()
    missed = (await db.execute(missed_stmt)).scalars().all()

    return SyncPullResponse(
        server_time=now,
        parts=[_serialize_part(p, is_owner) for p in parts],
        vehicles=[VehicleOut.model_validate(v) for v in vehicles],
        fitments=[FitmentOut.model_validate(f) for f in fitments],
        interchange_groups=[InterchangeGroupOut.model_validate(g) for g in groups],
        exchange_rates=[ExchangeRateOut.model_validate(r) for r in rates],
        sales=[_serialize_sale(s, is_owner) for s in sales],
        missed_sales=[MissedSaleOut.model_validate(m) for m in missed],
    )
