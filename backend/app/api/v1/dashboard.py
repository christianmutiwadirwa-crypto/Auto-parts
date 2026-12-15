from collections import defaultdict
from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.security import ensure_utc, require_owner, utc_now
from app.models.inventory import Part
from app.models.sales import MissedSale, Sale
from app.models.user import User
from app.schemas.dashboard import (
    DashboardSummary,
    LowStockItem,
    PaymentBreakdown,
    RecentSaleBrief,
    TopMissedDemand,
)

router = APIRouter(prefix="/dashboard", tags=["Owner Dashboard"])


@router.get("/summary", response_model=DashboardSummary)
async def get_dashboard_summary(
    range: Literal["today", "week", "month", "all"] = Query(default="today"),
    _: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> DashboardSummary:
    now = utc_now()
    if range == "today":
        cutoff = now.replace(hour=0, minute=0, second=0, microsecond=0)
    elif range == "week":
        cutoff = now - timedelta(days=7)
    elif range == "month":
        cutoff = now - timedelta(days=30)
    else:
        cutoff = None

    sales_stmt = select(Sale).options(selectinload(Sale.items)).order_by(Sale.sold_at.desc())
    if cutoff is not None:
        sales_stmt = sales_stmt.where(Sale.sold_at >= cutoff)
    sales = (await db.execute(sales_stmt)).scalars().all()

    total_revenue = Decimal("0.00")
    total_cost = Decimal("0.00")
    items_sold = 0
    payment_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
    payment_counts: dict[str, int] = defaultdict(int)

    for sale in sales:
        total_revenue += sale.total_usd
        payment_totals[sale.payment_method] += sale.total_usd
        payment_counts[sale.payment_method] += 1
        for item in sale.items:
            items_sold += item.quantity
            total_cost += item.unit_cost_usd * Decimal(item.quantity)

    profit = (total_revenue - total_cost).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    margin = (
        ((profit / total_revenue) * Decimal("100")).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
        if total_revenue > 0
        else Decimal("0.0")
    )

    parts = (
        await db.execute(select(Part).where(Part.deleted_at.is_(None)).order_by(Part.qty_on_hand))
    ).scalars().all()

    inv_cost = Decimal("0.00")
    inv_retail = Decimal("0.00")
    low_stock_items: list[LowStockItem] = []

    for p in parts:
        qty = max(p.qty_on_hand, 0)
        inv_cost += p.cost_usd * Decimal(qty)
        inv_retail += p.price_usd * Decimal(qty)
        if p.qty_on_hand <= p.reorder_level:
            low_stock_items.append(
                LowStockItem(
                    id=p.id,
                    sku=p.sku,
                    name=p.name,
                    bin_location=p.bin_location,
                    qty_on_hand=p.qty_on_hand,
                    reorder_level=p.reorder_level,
                )
            )

    missed_stmt = select(MissedSale).where(MissedSale.status == "OPEN").order_by(MissedSale.logged_at.desc())
    missed_sales = (await db.execute(missed_stmt)).scalars().all()

    demand_groups: dict[tuple[str, str], list[MissedSale]] = defaultdict(list)
    for m in missed_sales:
        key = (m.part_query.strip().lower(), m.vehicle_query.strip().lower())
        demand_groups[key].append(m)

    top_demands: list[TopMissedDemand] = []
    for entries in demand_groups.values():
        latest = max(entries, key=lambda e: ensure_utc(e.logged_at) or now)
        top_demands.append(
            TopMissedDemand(
                part_query=latest.part_query,
                vehicle_query=latest.vehicle_query,
                request_count=len(entries),
                last_requested_at=ensure_utc(latest.logged_at) or now,
            )
        )
    top_demands.sort(key=lambda d: (-d.request_count, -d.last_requested_at.timestamp()))

    payment_breakdown = [
        PaymentBreakdown(
            payment_method=method,
            count=payment_counts[method],
            total_usd=amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
        )
        for method, amount in sorted(payment_totals.items(), key=lambda kv: -kv[1])
    ]

    recent_sales = [
        RecentSaleBrief(
            id=s.id,
            receipt_number=s.receipt_number,
            payment_method=s.payment_method,
            currency_paid=s.currency_paid,
            total_usd=s.total_usd,
            total_paid_local=s.total_paid_local,
            item_count=sum(i.quantity for i in s.items),
            sold_at=ensure_utc(s.sold_at) or now,
        )
        for s in sales[:12]
    ]

    return DashboardSummary(
        range=range,
        total_revenue_usd=total_revenue.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
        estimated_profit_usd=profit,
        margin_percent=margin,
        sales_count=len(sales),
        items_sold_count=items_sold,
        inventory_value_cost_usd=inv_cost.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
        inventory_value_retail_usd=inv_retail.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
        low_stock_count=len(low_stock_items),
        missed_sales_count=len(missed_sales),
        payment_breakdown=payment_breakdown,
        low_stock_items=low_stock_items[:15],
        top_missed_demands=top_demands[:10],
        recent_sales=recent_sales,
    )
