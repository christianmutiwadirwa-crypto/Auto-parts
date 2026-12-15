import uuid
from datetime import datetime, timezone
from decimal import Decimal

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base, get_db, normalize_database_url
from app.main import create_app
from app.seed import seed_demo_data


@pytest_asyncio.fixture
async def client():
    test_engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    TestSession = async_sessionmaker(bind=test_engine, class_=AsyncSession, expire_on_commit=False)

    async with TestSession() as session:
        await seed_demo_data(session)

    app = create_app()

    async def override_get_db():
        async with TestSession() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac

    await test_engine.dispose()


async def _login(client: AsyncClient, username: str, password: str) -> str:
    res = await client.post("/api/v1/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200
    return res.json()["access_token"]


def test_neon_database_url_normalization():
    raw = "postgresql://neondb_owner:secret@ep-frosty-123.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
    url, connect_args = normalize_database_url(raw)
    assert url.startswith("postgresql+asyncpg://")
    assert "sslmode" not in url
    assert "channel_binding" not in url
    assert "ssl" in connect_args


@pytest.mark.asyncio
async def test_public_catalog_hides_cost_and_bins(client: AsyncClient):
    res = await client.get("/api/v1/public/catalog")
    assert res.status_code == 200
    data = res.json()
    assert data["shop"]["shop_name"]
    assert len(data["parts"]) >= 20
    assert len(data["vehicles"]) >= 10
    first_part = data["parts"][0]
    assert "cost_usd" not in first_part
    assert "bin_location" not in first_part
    assert first_part["stock_status"] in ("IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK")


@pytest.mark.asyncio
async def test_rbac_clerk_cannot_see_costs_or_dashboard(client: AsyncClient):
    clerk_token = await _login(client, "clerk", "clerk123")
    owner_token = await _login(client, "owner", "owner123")

    # Clerk sync pull hides cost_usd
    clerk_pull = await client.get(
        "/api/v1/sync/pull", headers={"Authorization": f"Bearer {clerk_token}"}
    )
    assert clerk_pull.status_code == 200
    assert all(p["cost_usd"] is None for p in clerk_pull.json()["parts"])

    # Owner sync pull includes cost_usd
    owner_pull = await client.get(
        "/api/v1/sync/pull", headers={"Authorization": f"Bearer {owner_token}"}
    )
    assert owner_pull.status_code == 200
    assert all(p["cost_usd"] is not None for p in owner_pull.json()["parts"])

    # Clerk blocked from owner dashboard
    dash_clerk = await client.get(
        "/api/v1/dashboard/summary", headers={"Authorization": f"Bearer {clerk_token}"}
    )
    assert dash_clerk.status_code == 403

    # Owner accesses dashboard
    dash_owner = await client.get(
        "/api/v1/dashboard/summary?range=all", headers={"Authorization": f"Bearer {owner_token}"}
    )
    assert dash_owner.status_code == 200
    summary = dash_owner.json()
    assert Decimal(summary["total_revenue_usd"]) > 0
    assert Decimal(summary["estimated_profit_usd"]) > 0
    assert summary["low_stock_count"] > 0
    assert len(summary["top_missed_demands"]) > 0


@pytest.mark.asyncio
async def test_offline_sync_idempotency_and_guardrail(client: AsyncClient):
    clerk_token = await _login(client, "clerk", "clerk123")
    headers = {"Authorization": f"Bearer {clerk_token}"}

    pull = await client.get("/api/v1/sync/pull", headers=headers)
    sakura = next(p for p in pull.json()["parts"] if p["sku"] == "SAK-C1109")
    initial_qty = sakura["qty_on_hand"]

    sale_id = str(uuid.uuid4())
    event_id = str(uuid.uuid4())
    sale_event = {
        "events": [
            {
                "event_id": event_id,
                "event_type": "SALE_CREATED",
                "payload": {
                    "id": sale_id,
                    "receipt_number": "ZDA-TEST-001",
                    "customer_name": "Walk-In",
                    "currency_paid": "ZiG",
                    "exchange_rate_used": "26.8000",
                    "payment_method": "ECOCASH",
                    "sold_at": datetime.now(timezone.utc).isoformat(),
                    "items": [
                        {
                            "part_id": sakura["id"],
                            "quantity": 2,
                            "unit_price_usd": "6.00",
                        }
                    ],
                },
            }
        ]
    }

    # First push -> SYNCED
    r1 = await client.post("/api/v1/sync/push", json=sale_event, headers=headers)
    assert r1.status_code == 200
    assert r1.json()["results"][0]["status"] == "SYNCED"

    # Duplicate push -> DUPLICATE_IGNORED (stock must NOT decrement twice!)
    r2 = await client.post("/api/v1/sync/push", json=sale_event, headers=headers)
    assert r2.status_code == 200
    assert r2.json()["results"][0]["status"] == "DUPLICATE_IGNORED"

    # Verify relative stock decrement happened exactly once
    pull_after = await client.get("/api/v1/sync/pull", headers=headers)
    sakura_after = next(p for p in pull_after.json()["parts"] if p["sku"] == "SAK-C1109")
    assert sakura_after["qty_on_hand"] == initial_qty - 2

    # Clerk tries to sell below min_price_usd -> REJECTED
    bad_event = {
        "events": [
            {
                "event_id": str(uuid.uuid4()),
                "event_type": "SALE_CREATED",
                "payload": {
                    "id": str(uuid.uuid4()),
                    "receipt_number": "ZDA-TEST-BAD",
                    "currency_paid": "USD",
                    "exchange_rate_used": "1.0000",
                    "payment_method": "CASH_USD",
                    "sold_at": datetime.now(timezone.utc).isoformat(),
                    "items": [
                        {
                            "part_id": sakura["id"],
                            "quantity": 1,
                            "unit_price_usd": "1.00",  # Below min_price_usd ($5.00)
                        }
                    ],
                },
            }
        ]
    }
    r_bad = await client.post("/api/v1/sync/push", json=bad_event, headers=headers)
    assert r_bad.status_code == 200
    assert r_bad.json()["results"][0]["status"] == "REJECTED"
    assert "below minimum" in r_bad.json()["results"][0]["error"]


@pytest.mark.asyncio
async def test_missed_sale_sync_and_exchange_rate_update(client: AsyncClient):
    owner_token = await _login(client, "owner", "owner123")
    headers = {"Authorization": f"Bearer {owner_token}"}

    missed_id = str(uuid.uuid4())
    push = await client.post(
        "/api/v1/sync/push",
        headers=headers,
        json={
            "events": [
                {
                    "event_id": str(uuid.uuid4()),
                    "event_type": "MISSED_SALE_LOGGED",
                    "payload": {
                        "id": missed_id,
                        "vehicle_query": "Toyota Fortuner 2018",
                        "part_query": "Front Bumper Grille",
                        "customer_phone": "263771000999",
                        "logged_at": datetime.now(timezone.utc).isoformat(),
                    },
                }
            ]
        },
    )
    assert push.status_code == 200
    assert push.json()["results"][0]["status"] == "SYNCED"

    # Update exchange rates
    fx = await client.put(
        "/api/v1/exchange-rates",
        headers=headers,
        json=[
            {"currency_code": "ZiG", "rate_to_usd": "27.5000"},
            {"currency_code": "ZAR", "rate_to_usd": "18.6000"},
        ],
    )
    assert fx.status_code == 200
    rates = {r["currency_code"]: Decimal(r["rate_to_usd"]) for r in fx.json()}
    assert rates["ZiG"] == Decimal("27.5000")
