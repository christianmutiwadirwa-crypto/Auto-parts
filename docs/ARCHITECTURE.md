# Auto-Spares Business Management & Catalog System — System Architecture

**Status:** Approved Baseline v1.0  
**Companion Doc:** [REQUIREMENTS.md](./REQUIREMENTS.md)  
**Key Decisions Locked In:**
1. **Stack:** Python-centered backend (**FastAPI**) + Modern **React + TypeScript PWA** frontend.
2. **Sync:** Full **offline-first with live cloud sync** included in the MVP.
3. **Public Catalog:** Fast, shareable mobile web catalog link + **WhatsApp** pre-filled inquiry/order flow (no SSR overhead in MVP).

---

## 1. High-Level System Architecture

The system is a **single unified Progressive Web App (PWA)** communicating with a **FastAPI REST backend** and **PostgreSQL** database. Counter operations run locally against **IndexedDB (Dexie.js)** for instant (`< 50ms`) search and full load-shedding resilience, synchronizing asynchronously with the cloud via an idempotent outbox/delta-pull protocol.

```mermaid
flowchart TB
    subgraph Client_Customer["Customer Smartphone (Mobile Data)"]
        PubUI["Public Part Finder (/catalog)\nFast SPA + WhatsApp CTA"]
    end

    subgraph Client_Shop["Shop Device (Laptop / Tablet / Phone — PWA)"]
        ShopUI["Shop App (/pos, /inventory, /dashboard)\nReact + TypeScript + Tailwind"]
        Dexie[("IndexedDB (Dexie.js)\nLocal Catalog Cache + Sync Outbox")]
        SW["Service Worker (Workbox)\nOffline Asset Caching"]
        ShopUI <--> Dexie
        ShopUI -.-> SW
    end

    subgraph Cloud_Backend["Backend API (FastAPI — Python 3.12+)"]
        PubAPI["Public Read-Only API\n/api/v1/public/*"]
        CoreAPI["Auth, Inventory & Dashboard API\n/api/v1/*"]
        SyncAPI["Sync Engine\n/api/v1/sync/push & /pull"]
        Phase3["Future Phase 3 Services\n(AI OCR / WhatsApp Bot / Analytics)"]
    end

    subgraph Data_Layer["Cloud Database"]
        PG[("PostgreSQL\n(Neon / Supabase Free Tier)")]
    end

    WhatsApp["WhatsApp (wa.me Deep Links\n& Digital Receipts)"]

    PubUI -->|"HTTPS GET (Low Data)"| PubAPI
    PubUI -->|"Pre-filled Inquiry"| WhatsApp
    ShopUI -->|"Digital Receipt Share"| WhatsApp
    Dexie <-->|"Delta Pull / Outbox Push\n(When Online)"| SyncAPI
    ShopUI -->|"Auth / Admin Ops"| CoreAPI

    PubAPI --> PG
    CoreAPI --> PG
    SyncAPI --> PG
    Phase3 -.-> PG
```

---

## 2. Technology Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Frontend UI** | **React 19 + TypeScript + Vite** | Fast dev cycle, strict typing for financial/currency logic, tiny production bundle. |
| **Styling** | **Tailwind CSS + Lucide Icons** | Rapid, clean mobile-first & counter-friendly UI with minimal CSS payload. |
| **PWA & Offline** | **`vite-plugin-pwa` (Workbox) + `Dexie.js`** | Caches app shell for offline boot; IndexedDB holds 5,000+ parts (`~2–3 MB`) for instant local search + durable offline write queue. |
| **State & Routing** | **React Router + TanStack Query** (or Zustand) | Clean separation between public routes (`/`, `/catalog`) and authenticated shop routes (`/pos`, `/inventory`, `/dashboard`). |
| **Backend API** | **Python 3.12+ / FastAPI** | Async performance, auto-generated OpenAPI docs, Pydantic v2 validation, and seamless runway for Phase 3 AI/OCR & WhatsApp automation. |
| **ORM & Migrations** | **SQLAlchemy 2.0 (Async) + Alembic** | Mature relational modeling for complex part-to-vehicle fitment & safe schema evolution. |
| **Database** | **PostgreSQL** (Cloud: Neon/Supabase; Local Dev: Postgres or SQLite fallback) | Strong transactional integrity for inventory deductions, JSONB/full-text search (`pg_trgm`), and \$0 free tier. |
| **Auth** | **JWT (Access + Refresh Tokens)** + `passlib` (`argon2`/`bcrypt`) | Stateless API auth supporting Owner & Clerk RBAC and offline session continuity. |
| **Hosting (MVP \$0/mo)** | **Cloudflare Pages / Vercel** (Frontend) + **Render / Railway / Fly.io** (Backend) + **Neon / Supabase** (Postgres) | Zero recurring cost during pitch & pilot phase; effortless scale-up later. |

---

## 3. Core Domain Data Model

All primary keys use **UUIDv4** so offline clients can safely generate IDs for new sales and missed-demand records without colliding with the server. Soft deletes (`deleted_at`) and `updated_at` timestamps enable clean delta synchronization.

```mermaid
erDiagram
    USERS ||--o{ SALES : records
    USERS ||--o{ MISSED_SALES : logs
    INTERCHANGE_GROUPS ||--o{ PARTS : groups
    PARTS ||--o{ PART_VEHICLE_FITMENT : fits
    VEHICLES ||--o{ PART_VEHICLE_FITMENT : accepts
    SALES ||--|{ SALE_ITEMS : contains
    PARTS ||--o{ SALE_ITEMS : sold_as

    USERS {
        uuid id PK
        string username UK
        string password_hash
        string full_name
        string role "owner | clerk"
        boolean is_active
        timestamp created_at
    }

    INTERCHANGE_GROUPS {
        uuid id PK
        string code UK "e.g. INT-OF-TOY-1NZ"
        string description
        timestamp updated_at
    }

    PARTS {
        uuid id PK
        string sku UK
        string name
        string category
        string brand
        string oem_number
        string bin_location "e.g. B-03"
        int qty_on_hand
        int reorder_level
        decimal cost_usd "Owner-only visibility"
        decimal price_usd
        decimal min_price_usd "Clerk guardrail"
        uuid interchange_group_id FK
        boolean is_public_visible
        timestamp updated_at
        timestamp deleted_at
    }

    VEHICLES {
        uuid id PK
        string make "e.g. Honda"
        string model "e.g. Fit"
        int year_from
        int year_to
        string chassis_code "e.g. GP5, GE6"
        string engine_code "e.g. LEB, 1NZ-FE"
        timestamp updated_at
    }

    PART_VEHICLE_FITMENT {
        uuid id PK
        uuid part_id FK
        uuid vehicle_id FK
        string fitment_notes "e.g. Front axle only"
        timestamp updated_at
    }

    EXCHANGE_RATES {
        string currency_code PK "ZiG | ZAR"
        decimal rate_to_usd "1 USD = X currency"
        uuid updated_by FK
        timestamp updated_at
    }

    SALES {
        uuid id PK "Client-generated UUID for idempotency"
        string receipt_number UK
        uuid clerk_id FK
        string customer_name
        string customer_phone
        string currency_paid "USD | ZiG | ZAR"
        decimal exchange_rate_used
        string payment_method "CASH_USD | CASH_ZIG | ECOCASH | INNBUCKS | CREDIT"
        decimal total_usd
        decimal total_paid_local
        timestamp sold_at
        timestamp synced_at
    }

    SALE_ITEMS {
        uuid id PK
        uuid sale_id FK
        uuid part_id FK
        int quantity
        decimal unit_price_usd "Snapshot at sale time"
        decimal unit_cost_usd "Snapshot for true historical profit"
    }

    MISSED_SALES {
        uuid id PK "Client-generated UUID"
        uuid clerk_id FK
        string vehicle_query
        string part_query
        string customer_phone
        string status "OPEN | ORDERED | RESOLVED"
        timestamp logged_at
        timestamp synced_at
    }
```

### Critical Financial Integrity Rules
1. **Immutable Cost/Price Snapshots:** `sale_items` always copies `unit_cost_usd` and `unit_price_usd` at the exact time of sale. Changing a part's price or exchange rate tomorrow will **never** corrupt yesterday's profit reports.
2. **Decimal Arithmetic Only:** All monetary calculations in Python use `Decimal` (PostgreSQL `NUMERIC(12, 2)` / `NUMERIC(14, 4)` for FX rates)—never floating point.
3. **Margin Guardrail:** Backend validates `unit_price_usd >= part.min_price_usd` for `clerk` users on sync/checkout (owners may override with an audit flag).

---

## 4. Offline-First & Live Cloud Sync Protocol

To stay reliable under Zimbabwe's power and mobile-data constraints, counter operations **never block on the network**.

```mermaid
sequenceDiagram
    participant Clerk as Counter Clerk (UI)
    participant Local as IndexedDB (Dexie.js)
    participant Worker as Sync Worker
    participant API as FastAPI (/api/v1/sync)
    participant DB as PostgreSQL

    Note over Clerk,Local: Works identically Online or Offline
    Clerk->>Local: Search "Honda Fit GP5 brake pads"
    Local-->>Clerk: Matches + Interchangeable Alternatives + Bin (< 50ms)

    Clerk->>Local: Complete Sale (2x Brake Pads, EcoCash)
    Local->>Local: 1. Save Sale & Items locally (UUID)<br/>2. Optimistically decrement local qty_on_hand<br/>3. Append SALE_CREATED to sync_outbox
    Local-->>Clerk: Instant Receipt + WhatsApp Share Ready

    Note over Worker,DB: Automatic when Online (or manual "Sync Now")
    Worker->>Local: Read PENDING outbox events
    Worker->>API: POST /api/v1/sync/push (batch of events)
    API->>DB: Begin TX:<br/>- Check idempotency (sale.id exists?)<br/>- Insert Sale & Items<br/>- UPDATE parts SET qty_on_hand = qty_on_hand - qty
    DB-->>API: Commit OK
    API-->>Worker: Ack processed event IDs + updated server timestamp
    Worker->>Local: Mark outbox events SYNCED

    Worker->>API: GET /api/v1/sync/pull?since=last_pulled_at
    API->>DB: Fetch changed parts, vehicles, fitments, rates, recent sales
    DB-->>API: Delta payload
    API-->>Worker: JSON delta + new server_cursor
    Worker->>Local: Upsert into IndexedDB + save server_cursor
```

### Conflict Resolution Strategy
| Entity | Sync Pattern | Conflict Rule |
| :--- | :--- | :--- |
| **`sales` & `sale_items`** | Append-only event (`SALE_CREATED`) | **Zero-conflict idempotent insert** keyed by client UUID. Inventory is decremented via **relative SQL delta** (`qty_on_hand = qty_on_hand - qty`), so two clerks selling offline never overwrite each other's stock counts. |
| **`missed_sales`** | Append-only event (`MISSED_SALE_LOGGED`) | **Zero-conflict idempotent insert** keyed by client UUID. |
| **`parts`, `vehicles`, `exchange_rates`** | State sync (Owner edits) | **Last-Write-Wins (LWW)** based on server timestamp. Stock adjustments from restocking use explicit delta events (`STOCK_ADJUSTED`) to avoid colliding with concurrent counter sales. |

---

## 5. API Contract Overview (`/api/v1`)

### Public Catalog (No Auth Required — Rate-Limited & Lightweight)
- `GET /api/v1/public/catalog` — Returns public-safe parts list (`id`, `sku`, `name`, `category`, `brand`, `oem_number`, `stock_status` [`IN_STOCK` | `LOW_STOCK` | `OUT_OF_STOCK`], `price_usd` [if owner enabled], `interchange_group_id`, linked vehicles) + shop WhatsApp phone & active FX rates. **Never exposes `cost_usd`, `min_price_usd`, or `bin_location`.**
- `GET /api/v1/public/vehicles` — Distinct makes/models/years/chassis codes for cascading dropdown filters.

### Authentication
- `POST /api/v1/auth/login` — Returns JWT `access_token`, `refresh_token`, and user profile (`role`).
- `POST /api/v1/auth/refresh` — Issues fresh access token.
- `GET /api/v1/auth/me` — Current authenticated user info.

### Offline Sync Engine (Authenticated)
- `POST /api/v1/sync/push` — Accepts batched outbox events (`SALE_CREATED`, `MISSED_SALE_LOGGED`, `STOCK_ADJUSTED`), processes idempotently, returns per-event status (`SYNCED`, `DUPLICATE_IGNORED`, `REJECTED`).
- `GET /api/v1/sync/pull?since=<iso_timestamp>` — Returns incremental updates to `parts`, `vehicles`, `part_vehicle_fitment`, `interchange_groups`, `exchange_rates`, recent `sales`, and `missed_sales`, filtered by user role (`clerk` receives `cost_usd: null`).

### Inventory & Shop Management (Owner / Role-Guarded)
- `GET/POST/PATCH/DELETE /api/v1/parts` — Full CRUD for parts + vehicle fitment mappings (Owner).
- `GET/POST /api/v1/vehicles` — Manage vehicle master catalog.
- `PUT /api/v1/exchange-rates` — Owner updates daily `ZiG` / `ZAR` rates against `USD`.
- `GET /api/v1/dashboard/summary?range=today|week|month` — Owner cash-up metrics: revenue, estimated gross profit, payment method breakdown, low-stock items, and top ranked missed-demand requests.

---

## 6. Security & Access Control

| Capability | Public | Clerk | Owner |
| :--- | :---: | :---: | :---: |
| Browse Public Catalog & WhatsApp Inquiry | Yes | Yes | Yes |
| Search Inventory + See Bin Location & Exact Qty | No | Yes | Yes |
| Record Sales & Generate WhatsApp Receipts | No | Yes | Yes |
| Log Missed Sales | No | Yes | Yes |
| View Cost Price (`cost_usd`) & Gross Profit | No | **No** | Yes |
| Edit Prices, Exchange Rates & Add/Delete Stock | No | **No** | Yes |
| View Owner Cash-Up Dashboard | No | **No** | Yes |

- **Server-Side Filtering:** Role checks happen strictly on FastAPI dependencies—`cost_usd` and profit fields are omitted from Pydantic response schemas for `clerk` tokens so they never even enter the clerk's IndexedDB.
- **CORS & HTTPS:** Enforced in production; strict origin whitelist between Cloudflare Pages/Vercel frontend and FastAPI API.

---

## 7. Repository & Project Structure

A clean monorepo keeps the frontend, backend, and documentation synchronized:

```text
Auto-Spares/
├── docs/
│   ├── REQUIREMENTS.md          # Product requirements & phased roadmap
│   ├── ARCHITECTURE.md          # This document
│   └── PITCH_GUIDE.md           # (Upcoming) Owner pitch talking points & demo script
├── backend/                     # FastAPI (Python 3.12+)
│   ├── app/
│   │   ├── main.py              # FastAPI entrypoint, CORS, lifespan
│   │   ├── core/                # Config (env), DB engine, JWT security, RBAC
│   │   ├── models/              # SQLAlchemy 2.0 ORM models
│   │   ├── schemas/             # Pydantic v2 request/response DTOs (Owner vs Clerk vs Public)
│   │   ├── api/v1/              # Route handlers (public, auth, sync, parts, dashboard)
│   │   ├── services/            # Business logic (sync processor, pricing, dashboard aggregator)
│   │   └── seed.py              # Realistic Zimbabwe auto-parts & sales demo seeder
│   ├── alembic/                 # Database migrations
│   ├── tests/                   # Pytest suite (sync idempotency, FX math, RBAC)
│   ├── pyproject.toml           # Dependencies (fastapi, uvicorn, sqlalchemy, alembic, pydantic)
│   └── .env.example
└── frontend/                    # React + TypeScript + Vite PWA
    ├── src/
    │   ├── db/                  # Dexie.js schema, local search engine, sync outbox worker
    │   ├── api/                 # Typed HTTP client + JWT refresh interceptor
    │   ├── features/
    │   │   ├── catalog/         # Public mobile-first Part Finder + WhatsApp CTA
    │   │   ├── pos/             # Counter Search, Cart, Multi-currency checkout, Receipt modal
    │   │   ├── inventory/       # Owner inventory & exchange-rate manager
    │   │   ├── missed-sales/    # 1-click Missed-Sale logger & demand list
    │   │   └── dashboard/       # Owner mobile cash-up & alerts view
    │   ├── components/          # Shared UI (SyncStatusBadge, CurrencyDisplay, Layout)
    │   └── App.tsx
    ├── public/                  # PWA manifest & icons
    └── package.json
```

---

## 8. Local Development & Cloud Deployment Plan

### Local Development
- **Backend:** Python virtual environment (`venv` / `uv`), running `uvicorn app.main:app --reload`. Supports **SQLite (`aiosqlite`)** zero-config for instant local startup *and* **PostgreSQL (`asyncpg`)** via `DATABASE_URL` so local dev matches production seamlessly.
- **Frontend:** `npm run dev` (Vite) proxying `/api` to `localhost:8000`, with PWA/IndexedDB testable directly in Chrome DevTools (including simulating **Offline** mode in the Network tab).

### Production Deployment (\$0/mo Free Tier)
1. **Database:** Create a free **Neon** or **Supabase** PostgreSQL project → copy `DATABASE_URL`.
2. **Backend:** Deploy `backend/` to **Render** or **Fly.io** → runs `alembic upgrade head` + optional demo seed on first deploy.
3. **Frontend:** Deploy `frontend/` to **Cloudflare Pages** or **Vercel** with `VITE_API_BASE_URL` pointing to the FastAPI URL → gives you a clean, fast HTTPS link ready to share on WhatsApp or open on your uncle's phone during the pitch.

---

## 9. Readiness for Phase 2 & Phase 3

This architecture cleanly supports future expansion without rewrites:
- **Phase 2 (Mechanic Credit Ledger):** Add `credit_accounts` & `credit_payments` tables linked to `sales` where `payment_method = 'CREDIT'`.
- **Phase 3 (AI Photo/VIN OCR & WhatsApp Bot):** Plug directly into `backend/app/services/` using Python's native AI/OCR libraries and webhook endpoints, querying the exact same `parts` and `vehicles` tables.
