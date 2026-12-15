from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.inventory import (
    ExchangeRateOut,
    FitmentOut,
    InterchangeGroupOut,
    PartOut,
    VehicleOut,
)


class SaleItemPayload(BaseModel):
    part_id: UUID
    quantity: int = Field(..., ge=1)
    unit_price_usd: Decimal = Field(..., ge=0)


class SaleCreatedPayload(BaseModel):
    id: UUID
    receipt_number: str = Field(..., min_length=1, max_length=40)
    customer_name: str | None = None
    customer_phone: str | None = None
    currency_paid: Literal["USD", "ZiG", "ZAR"] = "USD"
    exchange_rate_used: Decimal = Field(default=Decimal("1.0000"), gt=0)
    payment_method: Literal["CASH_USD", "CASH_ZIG", "ECOCASH", "INNBUCKS", "CREDIT"] = "CASH_USD"
    sold_at: datetime
    items: list[SaleItemPayload] = Field(..., min_length=1)


class MissedSaleLoggedPayload(BaseModel):
    id: UUID
    vehicle_query: str = Field(..., min_length=1, max_length=140)
    part_query: str = Field(..., min_length=1, max_length=160)
    customer_phone: str | None = None
    notes: str | None = None
    logged_at: datetime


class StockAdjustedPayload(BaseModel):
    id: UUID
    part_id: UUID
    delta_qty: int
    reason: str = Field(default="Restock", max_length=120)


class SyncEventIn(BaseModel):
    event_id: UUID
    event_type: Literal["SALE_CREATED", "MISSED_SALE_LOGGED", "STOCK_ADJUSTED"]
    payload: dict


class SyncPushRequest(BaseModel):
    events: list[SyncEventIn]


class SyncEventResult(BaseModel):
    event_id: UUID
    status: Literal["SYNCED", "DUPLICATE_IGNORED", "REJECTED"]
    error: str | None = None


class SyncPushResponse(BaseModel):
    server_time: datetime
    results: list[SyncEventResult]


class SaleItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    part_id: UUID
    part_sku: str
    part_name: str
    quantity: int
    unit_price_usd: Decimal
    unit_cost_usd: Decimal | None = None  # Hidden for clerk role


class SaleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    receipt_number: str
    clerk_id: UUID | None = None
    customer_name: str | None = None
    customer_phone: str | None = None
    currency_paid: str
    exchange_rate_used: Decimal
    payment_method: str
    total_usd: Decimal
    total_paid_local: Decimal
    sold_at: datetime
    synced_at: datetime
    items: list[SaleItemOut] = Field(default_factory=list)


class MissedSaleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    clerk_id: UUID | None = None
    vehicle_query: str
    part_query: str
    customer_phone: str | None = None
    notes: str | None = None
    status: str
    logged_at: datetime
    synced_at: datetime


class SyncPullResponse(BaseModel):
    server_time: datetime
    parts: list[PartOut]
    vehicles: list[VehicleOut]
    fitments: list[FitmentOut]
    interchange_groups: list[InterchangeGroupOut]
    exchange_rates: list[ExchangeRateOut]
    sales: list[SaleOut]
    missed_sales: list[MissedSaleOut]
