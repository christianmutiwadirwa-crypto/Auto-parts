from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user, require_owner, utc_now
from app.models.inventory import InterchangeGroup, Part, PartVehicleFitment, Vehicle
from app.models.sales import ExchangeRate, MissedSale
from app.models.user import User
from app.schemas.inventory import (
    ExchangeRateIn,
    ExchangeRateOut,
    InterchangeGroupOut,
    PartCreate,
    PartOut,
    PartUpdate,
    VehicleCreate,
    VehicleOut,
)
from app.schemas.sync import MissedSaleOut

router = APIRouter(tags=["Inventory & Settings"])


def _to_part_out(part: Part, is_owner: bool) -> PartOut:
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
        updated_at=part.updated_at,
        deleted_at=part.deleted_at,
    )


@router.get("/parts", response_model=list[PartOut])
async def list_parts(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[PartOut]:
    res = await db.execute(
        select(Part).where(Part.deleted_at.is_(None)).order_by(Part.category, Part.name)
    )
    is_owner = current_user.role == "owner"
    return [_to_part_out(p, is_owner) for p in res.scalars().all()]


@router.post("/parts", response_model=PartOut, status_code=status.HTTP_201_CREATED)
async def create_part(
    payload: PartCreate,
    _: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PartOut:
    dup = await db.execute(select(Part.id).where(Part.sku == payload.sku.strip()))
    if dup.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Part with SKU '{payload.sku}' already exists",
        )

    now = utc_now()
    part = Part(
        sku=payload.sku.strip(),
        name=payload.name.strip(),
        category=payload.category.strip(),
        brand=payload.brand.strip(),
        oem_number=payload.oem_number.strip() if payload.oem_number else None,
        description=payload.description,
        image_url=payload.image_url.strip() if payload.image_url else None,
        bin_location=payload.bin_location.strip(),
        qty_on_hand=payload.qty_on_hand,
        reorder_level=payload.reorder_level,
        cost_usd=payload.cost_usd,
        price_usd=payload.price_usd,
        min_price_usd=payload.min_price_usd,
        interchange_group_id=payload.interchange_group_id,
        is_public_visible=payload.is_public_visible,
        updated_at=now,
    )
    db.add(part)
    await db.flush()

    for fit in payload.fitments:
        db.add(
            PartVehicleFitment(
                part_id=part.id,
                vehicle_id=fit.vehicle_id,
                fitment_notes=fit.fitment_notes,
                updated_at=now,
            )
        )

    await db.commit()
    await db.refresh(part)
    return _to_part_out(part, is_owner=True)


@router.patch("/parts/{part_id}", response_model=PartOut)
async def update_part(
    part_id: UUID,
    payload: PartUpdate,
    _: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> PartOut:
    res = await db.execute(select(Part).where(Part.id == part_id, Part.deleted_at.is_(None)))
    part = res.scalar_one_or_none()
    if part is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Part not found")

    update_data = payload.model_dump(exclude_unset=True)
    fitments_in = update_data.pop("fitments", None)
    now = utc_now()

    for field, value in update_data.items():
        setattr(part, field, value)
    part.updated_at = now

    if fitments_in is not None:
        await db.execute(
            delete(PartVehicleFitment).where(PartVehicleFitment.part_id == part.id)
        )
        for fit in fitments_in:
            db.add(
                PartVehicleFitment(
                    part_id=part.id,
                    vehicle_id=fit["vehicle_id"],
                    fitment_notes=fit.get("fitment_notes"),
                    updated_at=now,
                )
            )

    await db.commit()
    await db.refresh(part)
    return _to_part_out(part, is_owner=True)


@router.delete("/parts/{part_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_part(
    part_id: UUID,
    _: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(select(Part).where(Part.id == part_id, Part.deleted_at.is_(None)))
    part = res.scalar_one_or_none()
    if part is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Part not found")

    now = utc_now()
    part.deleted_at = now
    part.updated_at = now
    await db.commit()


@router.get("/vehicles", response_model=list[VehicleOut])
async def list_vehicles(
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[VehicleOut]:
    res = await db.execute(select(Vehicle).order_by(Vehicle.make, Vehicle.model, Vehicle.year_from))
    return [VehicleOut.model_validate(v) for v in res.scalars().all()]


@router.post("/vehicles", response_model=VehicleOut, status_code=status.HTTP_201_CREATED)
async def create_vehicle(
    payload: VehicleCreate,
    _: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> VehicleOut:
    vehicle = Vehicle(**payload.model_dump(), updated_at=utc_now())
    db.add(vehicle)
    await db.commit()
    await db.refresh(vehicle)
    return VehicleOut.model_validate(vehicle)


@router.get("/interchange-groups", response_model=list[InterchangeGroupOut])
async def list_interchange_groups(
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[InterchangeGroupOut]:
    res = await db.execute(select(InterchangeGroup).order_by(InterchangeGroup.code))
    return [InterchangeGroupOut.model_validate(g) for g in res.scalars().all()]


@router.get("/exchange-rates", response_model=list[ExchangeRateOut])
async def list_exchange_rates(
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ExchangeRateOut]:
    res = await db.execute(select(ExchangeRate).order_by(ExchangeRate.currency_code))
    return [ExchangeRateOut.model_validate(r) for r in res.scalars().all()]


@router.put("/exchange-rates", response_model=list[ExchangeRateOut])
async def update_exchange_rates(
    rates: list[ExchangeRateIn],
    owner: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> list[ExchangeRateOut]:
    now = utc_now()
    for rate_in in rates:
        existing = await db.execute(
            select(ExchangeRate).where(ExchangeRate.currency_code == rate_in.currency_code)
        )
        rate_obj = existing.scalar_one_or_none()
        if rate_obj is None:
            rate_obj = ExchangeRate(
                currency_code=rate_in.currency_code,
                rate_to_usd=rate_in.rate_to_usd,
                updated_by=owner.id,
                updated_at=now,
            )
            db.add(rate_obj)
        else:
            rate_obj.rate_to_usd = rate_in.rate_to_usd
            rate_obj.updated_by = owner.id
            rate_obj.updated_at = now
    await db.commit()

    res = await db.execute(select(ExchangeRate).order_by(ExchangeRate.currency_code))
    return [ExchangeRateOut.model_validate(r) for r in res.scalars().all()]


@router.patch("/missed-sales/{missed_id}/status", response_model=MissedSaleOut)
async def update_missed_sale_status(
    missed_id: UUID,
    new_status: str,
    _: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> MissedSaleOut:
    if new_status not in ("OPEN", "ORDERED", "RESOLVED"):
        raise HTTPException(status_code=400, detail="Invalid status")
    res = await db.execute(select(MissedSale).where(MissedSale.id == missed_id))
    missed = res.scalar_one_or_none()
    if missed is None:
        raise HTTPException(status_code=404, detail="Missed sale not found")
    missed.status = new_status
    missed.synced_at = utc_now()
    await db.commit()
    await db.refresh(missed)
    return MissedSaleOut.model_validate(missed)
