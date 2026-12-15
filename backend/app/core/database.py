import ssl
from collections.abc import AsyncGenerator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.core.config import get_settings


class Base(DeclarativeBase):
    pass


def normalize_database_url(raw_url: str) -> tuple[str, dict]:
    """
    Normalize DATABASE_URL for SQLAlchemy AsyncEngine.
    Handles Neon PostgreSQL strings (postgresql://...?sslmode=require&channel_binding=require)
    by converting to postgresql+asyncpg:// and passing SSL via connect_args.
    """
    connect_args: dict = {}

    if raw_url.startswith("sqlite"):
        return raw_url, connect_args

    url = raw_url
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://") and "+asyncpg" not in url:
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]

    parts = urlsplit(url)
    query_params = dict(parse_qsl(parts.query, keep_blank_values=True))

    sslmode = query_params.pop("sslmode", None)
    query_params.pop("channel_binding", None)

    is_remote_pg = parts.hostname not in (None, "localhost", "127.0.0.1")
    if sslmode in ("require", "verify-ca", "verify-full") or (
        sslmode is None and is_remote_pg
    ):
        ssl_ctx = ssl.create_default_context()
        connect_args["ssl"] = ssl_ctx

    # Neon -pooler (PgBouncer transaction pooling) requires disabling asyncpg prepared statement cache
    if parts.hostname and "-pooler" in parts.hostname:
        connect_args["statement_cache_size"] = 0
        connect_args["prepared_statement_cache_size"] = 0

    if is_remote_pg:
        connect_args["timeout"] = 20

    clean_query = urlencode(query_params)
    normalized_url = urlunsplit(
        (parts.scheme, parts.netloc, parts.path, clean_query, parts.fragment)
    )
    return normalized_url, connect_args


def build_engine(database_url: str | None = None) -> AsyncEngine:
    settings = get_settings()
    raw_url = database_url or settings.database_url
    url, connect_args = normalize_database_url(raw_url)

    engine_kwargs: dict = {
        "echo": False,
        "connect_args": connect_args,
    }

    if not url.startswith("sqlite"):
        # Neon serverless Postgres scales to zero after 5 mins idle;
        # pool_pre_ping & pool_recycle prevent stale connection errors on wake-up.
        engine_kwargs.update(
            {
                "pool_pre_ping": True,
                "pool_recycle": 240,
                "pool_size": 5,
                "max_overflow": 10,
            }
        )

    return create_async_engine(url, **engine_kwargs)


engine = build_engine()
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session
