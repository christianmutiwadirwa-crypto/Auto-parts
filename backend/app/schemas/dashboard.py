from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel


class PaymentBreakdown(BaseModel):
    payment_method: str
    count: int
    total_usd: Decimal


class LowStockItem(BaseModel):
    id: UUID
    sku: str
    name: str
    bin_location: str
    qty_on_hand: int
    reorder_level: int


class TopMissedDemand(BaseModel):
    part_query: str
    vehicle_query: str
    request_count: int
    last_requested_at: datetime


class RecentSaleBrief(BaseModel):
    id: UUID
    receipt_number: str
    payment_method: str
    currency_paid: str
    total_usd: Decimal
    total_paid_local: Decimal
    item_count: int
    sold_at: datetime


class DashboardSummary(BaseModel):
    range: str
    total_revenue_usd: Decimal
    estimated_profit_usd: Decimal
    margin_percent: Decimal
    sales_count: int
    items_sold_count: int
    inventory_value_cost_usd: Decimal
    inventory_value_retail_usd: Decimal
    low_stock_count: int
    missed_sales_count: int
    payment_breakdown: list[PaymentBreakdown]
    low_stock_items: list[LowStockItem]
    top_missed_demands: list[TopMissedDemand]
    recent_sales: list[RecentSaleBrief]
