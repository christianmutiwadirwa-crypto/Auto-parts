from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.database import get_db
from app.models.inventory import InterchangeGroup, Part, Vehicle
from app.models.sales import ExchangeRate
from app.schemas.inventory import (
    ExchangeRateOut,
    InterchangeGroupOut,
    PublicCatalogResponse,
    PublicPartOut,
    PublicVehicleOut,
    ShopPublicInfo,
)

router = APIRouter(prefix="/public", tags=["Public Catalog"])


def _compute_stock_status(qty: int, reorder_level: int) -> str:
    if qty <= 0:
        return "OUT_OF_STOCK"
    if qty <= reorder_level:
        return "LOW_STOCK"
    return "IN_STOCK"


@router.get("/catalog", response_model=PublicCatalogResponse)
async def get_public_catalog(db: AsyncSession = Depends(get_db)) -> PublicCatalogResponse:
    settings = get_settings()

    parts_result = await db.execute(
        select(Part)
        .where(Part.deleted_at.is_(None), Part.is_public_visible.is_(True))
        .options(selectinload(Part.fitments))
        .order_by(Part.category, Part.name)
    )
    parts = parts_result.scalars().all()

    vehicles_result = await db.execute(
        select(Vehicle).order_by(Vehicle.make, Vehicle.model, Vehicle.year_from)
    )
    vehicles = vehicles_result.scalars().all()

    groups_result = await db.execute(select(InterchangeGroup).order_by(InterchangeGroup.code))
    groups = groups_result.scalars().all()

    rates_result = await db.execute(select(ExchangeRate).order_by(ExchangeRate.currency_code))
    rates = rates_result.scalars().all()

    public_parts = [
        PublicPartOut(
            id=p.id,
            sku=p.sku,
            name=p.name,
            category=p.category,
            brand=p.brand,
            oem_number=p.oem_number,
            description=p.description,
            image_url=p.image_url,
            stock_status=_compute_stock_status(p.qty_on_hand, p.reorder_level),
            price_usd=p.price_usd if settings.show_public_prices else None,
            interchange_group_id=p.interchange_group_id,
            vehicle_ids=[f.vehicle_id for f in p.fitments],
        )
        for p in parts
    ]

    return PublicCatalogResponse(
        shop=ShopPublicInfo(
            shop_name=settings.shop_name,
            shop_city=settings.shop_city,
            shop_address=settings.shop_address,
            whatsapp_phone=settings.shop_whatsapp_phone,
            show_public_prices=settings.show_public_prices,
        ),
        exchange_rates=[ExchangeRateOut.model_validate(r) for r in rates],
        vehicles=[PublicVehicleOut.model_validate(v) for v in vehicles],
        parts=public_parts,
        interchange_groups=[InterchangeGroupOut.model_validate(g) for g in groups],
    )
