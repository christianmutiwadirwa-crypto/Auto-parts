# Auto-Spares Business Management & Catalog System — Requirements Document

**Status:** Draft v1.0 (Pre-Pitch MVP Scope)  
**Target Market:** Auto Spare Parts Retail Shop (Zimbabwe)  
**Strategy:** Build a realistic, high-impact MVP to pitch professionally to the shop owner, validate real on-the-ground pain points, and expand modularly.

---

## 1. Executive Summary & Business Goals

Rather than building a standalone brochure website, this project delivers a **modular auto-parts operations and sales platform** designed around three business outcomes:
1. **Protect Profit & Stop Leakage:** Track exact inventory, enforce margin guardrails across multiple currencies, and maintain an audit trail for every counter sale.
2. **Capture More Sales:** Eliminate part-compatibility bottlenecks so any counter clerk can find the right part (or an interchangeable equivalent) in seconds, while turning online searches into instant WhatsApp inquiries.
3. **Give the Owner Control & Insights:** Provide a mobile daily cash-up summary, low-stock alerts, and data-driven restocking lists based on actual customer demand.

---

## 2. Operating Context & Market Realities (Zimbabwe)

The system must be engineered for real local operating conditions:
- **Multi-Currency Economy:** Prices anchored in **USD**, with live daily conversion to **ZiG** and **ZAR** (South African Rand, commonly used for cross-border stock sourcing).
- **Local Payment Methods:** Cash (USD/ZiG), **EcoCash**, **InnBucks**, bank transfer, and **Mechanic Credit ("On Account")**.
- **Power & Connectivity Resilience:** Load shedding and expensive/intermittent mobile data require an **offline-first** counter experience that runs smoothly on a budget laptop, tablet, or Android smartphone and syncs automatically when connectivity returns.
- **WhatsApp-Centric Commerce:** Customers and mechanics rarely complete traditional card checkouts online; they inquire, confirm compatibility, and order via **WhatsApp**.
- **Vehicle Fleet Profile:** Heavy prevalence of ex-Japanese imports and Southern African staples (e.g., Honda Fit, Toyota Hilux, Toyota Corolla/Aqua/Vitz, Nissan NP300, Mazda Demio, Mercedes-Benz C-Class) where **chassis code** (e.g., `GE6`, `GP5`, `NZE121`) and **engine code** (e.g., `1NZ-FE`, `2KD-FTV`) matter as much as make/model/year.

---

## 3. User Personas

| Persona | Primary Needs | Devices |
| :--- | :--- | :--- |
| **Shop Owner (Admin)** | Visibility into daily cash-up, true margins, stock health, missed sales, and staff accountability—even when away from the shop. | Smartphone, Laptop |
| **Counter Clerk (Staff)** | Fast part lookup by vehicle/code, clear bin location, quick sale recording, and instant WhatsApp receipt generation without needing deep mechanical expertise. | Counter Laptop, Tablet, or Smartphone |
| **Walk-In / Online Customer** | Quickly check if the shop stocks a part for their exact car and message the shop directly on WhatsApp. | Smartphone (often on mobile data) |
| **Local Mechanic / Fleet Buyer** | Fast bulk quotes, reliable compatibility confirmation, and clear tracking of parts taken on credit. | Smartphone (WhatsApp) |

---

## 4. Functional Requirements (Modular Roadmap)

### Phase 1: MVP (Pitch & Live Demo Ready)

#### M1.1 Smart Inventory & Vehicle Fitment Search
- Store parts with: SKU, Name, Category (Brakes, Filters, Suspension, Electrical, Engine, Belts, etc.), Brand, OEM Part Number(s), Quantity in Stock, Reorder Threshold, and **Shelf/Bin Location** (e.g., `Aisle B / Shelf 3`).
- **Vehicle Compatibility Mapping (Many-to-Many):** Map each part to one or more vehicles (`Make`, `Model`, `Year Range`, `Chassis Code`, `Engine Code`).
- **Cross-Reference / Interchangeability Links:** Group equivalent aftermarket/OEM parts so searching one part surfaces in-stock alternatives automatically.
- Sub-5-second search bar supporting fuzzy queries across part name, OEM number, SKU, car model, chassis code, or engine code.

#### M1.2 Multi-Currency Pricing & Margin Guardrails
- Store **Cost Price (Landed USD)**, **Selling Price (USD)**, and **Minimum Allowed Selling Price (USD)** per part.
- Central **Daily Exchange Rate** settings (`USD -> ZiG`, `USD -> ZAR`) managed by the owner.
- Automatic multi-currency price display at the counter without re-pricing individual items.
- Prevent counter clerks from selling below the minimum allowed price (or flag/require owner override).

#### M1.3 Counter Quick-Sale (POS) & Digital Receipts
- Add parts to a quick cart, select currency & payment method (`USD Cash`, `ZiG Cash`, `EcoCash`, `InnBucks`, `Credit`), and complete sale in 2–3 taps.
- Automatically deduct sold quantities from inventory and record an immutable transaction log.
- Generate a clean **Digital Receipt** formatted for **1-click WhatsApp sharing** (and printable via standard/thermal printer).

#### M1.4 "Missed Sale" 1-Click Demand Logger
- Dedicated quick-log button on the counter screen whenever a customer asks for an out-of-stock or uncarried part.
- Captures: Vehicle (make/model/year), Requested Part, Optional Customer Phone (for restock callback), and Timestamp.
- Aggregates repeated requests into a ranked **"Top Missed Demand"** report to guide future purchasing.

#### M1.5 Owner Mobile Dashboard & Daily Cash-Up
- At-a-glance summary for today / week / month:
  - Total Revenue & Estimated Gross Profit (USD equivalent).
  - Payment method breakdown (Cash USD, ZiG, EcoCash, InnBucks, Credit).
  - Low-stock alerts (items at or below reorder threshold).
  - Recent transactions feed & Top Missed-Demand items.

#### M1.6 WhatsApp-First Public Part Finder (Customer Web Catalog)
- Publicly accessible, mobile-first, ultra-lightweight catalog synced directly from the live inventory database (zero double data entry).
- Filter by **Vehicle (Make → Model → Year/Chassis)** or search by part name/code.
- Show stock status (e.g., *In Stock* / *Low Stock* / *Call to Confirm*) and optional price visibility toggle (owner can choose to show USD prices or "Request Price").
- **"Order / Confirm on WhatsApp"** CTA that opens a pre-filled WhatsApp message containing the exact vehicle, part name, and SKU.

#### M1.7 Demo Seed Dataset (For Pitch Presentation)
- Pre-populated with ~60–100 realistic, high-demand Zimbabwean spare parts across popular vehicles (Toyota Hilux, Corolla, Aqua/Vitz, Honda Fit `GE6`/`GP5`, Nissan NP300, Mazda Demio, Mercedes C-Class) plus sample sales and missed-demand history so the pitch feels immediately tangible.

---

### Phase 2: Operational Expansion (Post-Pitch Validation)

- **M2.1 Mechanic Credit Ledger ("The Book"):** Dedicated credit accounts per mechanic/fleet, credit limits, partial payment tracking, aging balances, and 1-click WhatsApp statement reminders.
- **M2.2 Smart Restocking & Dead-Stock Analysis:** Auto-generated supplier shopping list combining low-stock fast movers + high-frequency missed sales; flags items unsold for 90+ days.
- **M2.3 Role-Based Access Control (RBAC) & Audit Logs:** Strict separation between `Owner` (sees cost prices, profit margins, FX settings, edits inventory) and `Clerk` (sees selling prices, records sales & missed demands only).
- **M2.4 Import & Landed-Cost Calculator:** Enter supplier invoice (ZAR/USD), transport/courier costs, and ZIMRA customs duty to automatically allocate true landed cost per unit.

---

### Phase 3: Advanced & Competitive Edge Modules

- **M3.1 Barcode / QR Bin & Part Labeling:** Generate printable thermal labels and scan via smartphone camera or USB scanner for rapid checkout and stocktakes.
- **M3.2 Automated WhatsApp Stock Assistant:** WhatsApp Business API integration allowing customers/mechanics to text part queries and get automated stock/price replies.
- **M3.3 AI Photo-to-Part & VIN/Disk OCR:** Upload a photo of a worn part number or vehicle registration disk to extract identifiers and match against inventory.
- **M3.4 Automated Service Reminders:** Track routine service purchases (oil + filters) and trigger opt-in WhatsApp reminders 3–4 months later.

---

## 5. Non-Functional Requirements

| Category | Requirement |
| :--- | :--- |
| **Offline-First & Sync** | Core counter operations (search, sales, missed-sale logging) must function without active internet and automatically sync to the cloud when back online. |
| **Performance** | Part search results render in `< 300ms` locally; public catalog initial load stays lightweight (`< 500KB` transfer) for mobile data users. |
| **Usability** | Zero-jargon UI; a new counter clerk should be able to look up a part and log a sale with under 15 minutes of training. |
| **Cost Efficiency** | MVP hosting and database infrastructure should run on free or near-zero-cost tiers until the shop scales. |
| **Security & Integrity** | Authenticated access for internal tools; clerks cannot silently delete past sales or view owner cost/profit figures (enforced in Phase 2 / toggleable in MVP). |

---

## 6. Pitch Validation & Discovery Questions for the Shop Owner

During the MVP demo, validate these assumptions before building Phase 2:
1. Which 2–3 tasks currently waste the most time or cause the most mistakes in the shop?
2. How are prices currently set and updated when USD/ZiG/ZAR rates move?
3. Do you give parts on credit to mechanics, and how do you track it today?
4. Do you want customers to see exact USD prices on the public catalog, or only availability + WhatsApp quote?
5. What devices and internet setup exist at the counter right now?
