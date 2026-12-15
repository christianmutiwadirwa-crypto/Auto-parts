from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.database import AsyncSessionLocal, Base, engine
from app.models import *  # noqa: F401, F403 — ensure all models are registered on Base.metadata
from app.seed import backfill_part_images, normalize_demo_user_names, seed_demo_data


async def _ensure_schema_columns() -> None:
    """Lightweight idempotent column migration for existing Neon/SQLite tables."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        dialect = conn.dialect.name
        if dialect == "postgresql":
            await conn.execute(
                text("ALTER TABLE parts ADD COLUMN IF NOT EXISTS image_url VARCHAR(500)")
            )
        elif dialect == "sqlite":
            cols = (await conn.execute(text("PRAGMA table_info(parts)"))).fetchall()
            col_names = {row[1] for row in cols}
            if "image_url" not in col_names:
                await conn.execute(text("ALTER TABLE parts ADD COLUMN image_url VARCHAR(500)"))


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    await _ensure_schema_columns()

    if settings.auto_seed_demo:
        async with AsyncSessionLocal() as session:
            await seed_demo_data(session)
            await backfill_part_images(session)
            await normalize_demo_user_names(session)

    yield
    await engine.dispose()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        description="Offline-first Auto Spare Parts POS, Inventory & WhatsApp Catalog API",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(api_router, prefix=settings.api_v1_prefix)

    @app.get("/health", tags=["Health"])
    async def health_check():
        return {"status": "ok", "shop": settings.shop_name}

    return app


app = create_app()
