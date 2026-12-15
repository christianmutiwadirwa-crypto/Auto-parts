# Pitch & Live Demo Playbook — Presenting to the Shop Owner

> **Golden Rule of Pitching a Business Owner:** Never talk about React, FastAPI, PostgreSQL, or IndexedDB. Talk about **lost sales recovered, profit protected, faster counter clerks, and control from his phone.**

---

## 1. The 60-Second Opening Hook

> *"Uncle, I didn't just build a website — websites alone sit online and don't fix daily shop headaches. I built a working prototype of a **complete auto-spares system** designed for how shops actually run here: USD & ZiG pricing, WhatsApp orders, power cuts, and clerks needing to find the right part fast. Let me show you 5 quick things it solves in 10 minutes, then tell me which headaches hit your shop hardest so I can tailor it to you."*

---

## 2. The 10-Minute Live Demo Script (5 "Wow" Moments)

### Demo 1: The WhatsApp-First Customer Catalog (2 min)
- **Open:** `/` (Public Catalog — ideally on your phone or his phone).
- **Show:** Pick **Honda → Fit (GE6/GP5)** or search `brake pads`.
- **Click:** **"Order on WhatsApp"** — show how it opens a ready-to-send WhatsApp message with the exact car, part name, SKU, and price.
- **Business Pitch:** *"No double work. Whenever you update stock at the counter, your WhatsApp catalog updates automatically. Customers find what fits their car before texting you."*

### Demo 2: Stopping Lost Sales When You're Not at the Counter (2 min)
- **Sign in as Counter Clerk** (`/login` → click **Counter Clerk Demo**).
- **Search:** `90915-YZZE1` (Toyota Genuine Oil Filter — intentionally **0 in stock**).
- **Show:** The system immediately flashes the **green Interchangeable Equivalent box**: *Sakura C-1109 (Bin A-02, Qty 24, \$6.00)* and *Bosch Premium (Bin A-02, Qty 14, \$8.00)* with **+ Add Equivalent**.
- **Business Pitch:** *"Even a brand-new clerk won't turn a customer away when the Genuine filter runs out — they'll see the exact replacement sitting on Shelf A-02 and close the sale."*

### Demo 3: Multi-Currency Pricing + Theft/Discount Protection (2 min)
- **Add** the Sakura filter or Honda Fit brake pads to the Cart.
- **Try lowering the price** below the minimum (e.g., change \$6.00 → \$3.00 as Clerk).
- **Show:** Red warning immediately blocks checkout (*"Below min price — Owner override required"*). Notice also that the Clerk **cannot see landed cost prices or profit margins** anywhere.
- **Switch currency** from **USD → ZiG** (or **ZAR**) and select **EcoCash** or **InnBucks**.
- **Complete Sale:** Show the instant **Digital Receipt** with **1-Click Send on WhatsApp**.
- **Business Pitch:** *"No more under-selling, no more paper receipt books, and every dollar of Cash, EcoCash, InnBucks, or Credit is logged."*

### Demo 4: Load-Shedding / No-Data Proof (1 min)
- **Optional Live Trick:** Turn on Airplane Mode (or DevTools Offline).
- **Show:** Search still works instantly, you can still log a sale or click **"Log Missed Sale"** (e.g. *Toyota Hilux GD-6 — Rear Tail Lamp*), and the top pill turns **Offline (1 queued)**. Turn internet back on → it automatically syncs to the cloud!
- **Business Pitch:** *"When power goes out or mobile data drops, your counter never stops working."*

### Demo 5: Owner Control From Your Phone (3 min)
- **Sign in as Shop Owner** (`/login` → click **Shop Owner Demo**).
- **Show `/dashboard` (Owner Cash-Up):**
  - Today's / All-Time Revenue & **True Gross Profit Margin** (calculated from landed cost).
  - Exact split across **Cash USD, EcoCash, InnBucks, Cash ZiG, and Mechanic Credit**.
  - **Low-Stock Restock List** with Bin numbers.
  - **Top Missed Customer Demand** (*"3 customers asked for Honda Fit GP5 Inverter Coolant Pump this week"*).
- **Show `/inventory` (Daily FX Rate Control):** Change `1 USD = 26.80 ZiG` in one box and show how every price across the shop updates immediately.
- **Business Pitch:** *"Before your next wholesale or South Africa restocking trip, you don't guess what to buy — the system gives you a list of what ran low AND what customers kept asking for."*

---

## 3. Discovery Questions to Close the Pitch

End by handing him the steering wheel:
1. *"Out of these 5 areas, which 2 would save you the most money or stress right now?"*
2. *"How many parts/SKUs do you currently stock, and do you have a supplier sheet we can import to get started?"*
3. *"Do you want customers on the public catalog to see USD prices, or just 'In Stock' + WhatsApp Quote?"*
4. *"Do mechanics take parts on credit? If so, Module 2 can add a full Mechanic Credit Ledger with automatic WhatsApp statements."*
