# ZimDrive Auto Spares — Offline-First POS, Inventory & WhatsApp Catalog

An offline-first **Auto Spare Parts Management & Customer Catalog** platform engineered for Zimbabwean auto shops:
- **Multi-Currency:** USD anchor pricing with 1-click daily **ZiG** & **ZAR** conversion; supports Cash USD, Cash ZiG, EcoCash, InnBucks, and Mechanic Credit.
- **Smart Vehicle & Cross-Reference Search:** Instant (`< 50ms`) local search by car make/model/year/chassis/engine code, OEM number, SKU, or shelf bin — automatically surfacing interchangeable in-stock equivalents.
- **Offline-First + Live Cloud Sync:** Works seamlessly during load shedding or internet outages via **IndexedDB (Dexie.js)** + idempotent **FastAPI / PostgreSQL (Neon)** cloud sync.
- **WhatsApp-First Public Catalog:** Shareable, ultra-light mobile catalog synced from live shop inventory with pre-filled WhatsApp ordering links.
- **Owner Profit & Demand Control:** Role-based access (`owner` vs `clerk`), clerk minimum-price guardrails, daily cash-up dashboard, and 1-click **Missed Sale** demand tracking.

---

## Documentation
- [Requirements Document](docs/REQUIREMENTS.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Owner Pitch & Live Demo Playbook](docs/PITCH_GUIDE.md)

---

## Demo Accounts (Pre-Seeded Automatically)
| Role | Username | Password | Capabilities |
| :--- | :--- | :--- | :--- |
| **Shop Owner** | `owner` | `owner123` | Full Cash-Up Dashboard, Profit/Cost visibility, Inventory & FX Rate Manager, Counter POS |
| **Counter Clerk** | `clerk` | `clerk123` | Counter POS, Bin Lookup, Missed-Sale Logger (Cost prices hidden, Min-price guardrail enforced) |

---

## Local Development

### 1. Start the FastAPI Backend
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
- API Docs: `http://127.0.0.1:8000/docs`
- Uses zero-config local SQLite (`autospares.db`) by default, or Neon PostgreSQL when `DATABASE_URL` is set in `backend/.env`.

### 2. Start the React PWA Frontend
```powershell
cd frontend
npm run dev
```
- Public WhatsApp Catalog: `http://localhost:5173/`
- Staff Portal Login: `http://localhost:5173/login`

---

## Deploying Free (\$0/mo) on Neon + Render + Cloudflare Pages

### Step 1: Connect Neon PostgreSQL
1. In your Neon project dashboard, copy the **Connection String** (e.g., `postgresql://neondb_owner:...@ep-xxx.aws.neon.tech/neondb?sslmode=require`).
2. Paste it directly as `DATABASE_URL` in `backend/.env` (or your cloud host's Environment Variables).
   - *Note:* `app/core/database.py` automatically converts `postgresql://` → `postgresql+asyncpg://`, strips unsupported query params, enables SSL, and configures `pool_pre_ping` + `pool_recycle` for Neon's serverless scale-to-zero!

### Step 2: Deploy FastAPI Backend (Render / Koyeb / Fly.io)
- Root directory: `backend`
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Environment variables:
  - `DATABASE_URL` = your Neon connection string
  - `SECRET_KEY` = a strong random 32+ character string
  - `CORS_ORIGINS` = `https://<your-project>.pages.dev`
  - `SHOP_WHATSAPP_PHONE` = your uncle's WhatsApp number (e.g. `26377...`)
  - `AUTO_SEED_DEMO` = `true` (for pitch demo)

### Step 3: Deploy React PWA Frontend on Cloudflare Pages
1. In Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → Connect your Git repo (or upload `frontend/dist`).
2. Settings:
   - Root directory: `frontend`
   - Build command: `npm run build`
   - Build output directory: `dist`
3. Environment variable:
   - `VITE_API_BASE_URL` = your deployed FastAPI backend URL (e.g. `https://zimdrive-api.onrender.com`)
4. Add a `_redirects` file (already included in `frontend/public/_redirects`) so SPA routes (`/pos`, `/login`, `/dashboard`) work cleanly on Cloudflare Pages!
