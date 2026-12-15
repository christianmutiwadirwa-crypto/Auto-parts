from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class InterchangeGroupOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    description: str
    updated_at: datetime


class VehicleBase(BaseModel):
    make: str = Field(..., min_length=1, max_length=64)
    model: str = Field(..., min_length=1, max_length=64)
    year_from: int = Field(..., ge=1960, le=2035)
    year_to: int = Field(..., ge=1960, le=2035)
    chassis_code: str | None = Field(default=None, max_length=40)
    engine_code: str | None = Field(default=None, max_length=40)


class VehicleCreate(VehicleBase):
    pass


class VehicleOut(VehicleBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    updated_at: datetime


class FitmentIn(BaseModel):
    vehicle_id: UUID
    fitment_notes: str | None = None


class FitmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    part_id: UUID
    vehicle_id: UUID
    fitment_notes: str | None = None
    updated_at: datetime


class PartCreate(BaseModel):
    sku: str = Field(..., min_length=1, max_length=64)
    name: str = Field(..., min_length=1, max_length=160)
    category: str = Field(..., min_length=1, max_length=64)
    brand: str = Field(..., min_length=1, max_length=64)
    oem_number: str | None = Field(default=None, max_length=80)
    description: str | None = None
    image_url: str | None = Field(default=None, max_length=500)
    bin_location: str = Field(default="UNASSIGNED", max_length=40)
    qty_on_hand: int = Field(default=0, ge=0)
    reorder_level: int = Field(default=3, ge=0)
    cost_usd: Decimal = Field(..., ge=0)
    price_usd: Decimal = Field(..., ge=0)
    min_price_usd: Decimal = Field(..., ge=0)
    interchange_group_id: UUID | None = None
    is_public_visible: bool = True
    fitments: list[FitmentIn] = Field(default_factory=list)


class PartUpdate(BaseModel):
    sku: str | None = Field(default=None, min_length=1, max_length=64)
    name: str | None = Field(default=None, min_length=1, max_length=160)
    category: str | None = Field(default=None, min_length=1, max_length=64)
    brand: str | None = Field(default=None, min_length=1, max_length=64)
    oem_number: str | None = None
    description: str | None = None
    image_url: str | None = Field(default=None, max_length=500)
    bin_location: str | None = None
    qty_on_hand: int | None = Field(default=None, ge=0)
    reorder_level: int | None = Field(default=None, ge=0)
    cost_usd: Decimal | None = Field(default=None, ge=0)
    price_usd: Decimal | None = Field(default=None, ge=0)
    min_price_usd: Decimal | None = Field(default=None, ge=0)
    interchange_group_id: UUID | None = None
    is_public_visible: bool | None = None
    fitments: list[FitmentIn] | None = None


class PartOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    sku: str
    name: str
    category: str
    brand: str
    oem_number: str | None = None
    description: str | None = None
    image_url: str | None = None
    bin_location: str
    qty_on_hand: int
    reorder_level: int
    cost_usd: Decimal | None = None  # Hidden (None) for clerk role
    price_usd: Decimal
    min_price_usd: Decimal
    interchange_group_id: UUID | None = None
    is_public_visible: bool
    updated_at: datetime
    deleted_at: datetime | None = None


class ExchangeRateIn(BaseModel):
    currency_code: str = Field(..., pattern="^(ZiG|ZAR)$")
    rate_to_usd: Decimal = Field(..., gt=0)


class ExchangeRateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    currency_code: str
    rate_to_usd: Decimal
    updated_at: datetime


class PublicVehicleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    make: str
    model: str
    year_from: int
    year_to: int
    chassis_code: str | None = None
    engine_code: str | None = None


class PublicPartOut(BaseModel):
    id: UUID
    sku: str
    name: str
    category: str
    brand: str
    oem_number: str | None = None
    description: str | None = None
    image_url: str | None = None
    stock_status: str  # IN_STOCK | LOW_STOCK | OUT_OF_STOCK
    price_usd: Decimal | None = None
    interchange_group_id: UUID | None = None
    vehicle_ids: list[UUID] = Field(default_factory=list)


class ShopPublicInfo(BaseModel):
    shop_name: str
    shop_city: str
    shop_address: str
    whatsapp_phone: str
    show_public_prices: bool


class PublicCatalogResponse(BaseModel):
    shop: ShopPublicInfo
    exchange_rates: list[ExchangeRateOut]
    vehicles: list[PublicVehicleOut]
    parts: list[PublicPartOut]
    interchange_groups: list[InterchangeGroupOut]
