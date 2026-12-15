from datetime import timedelta
from decimal import Decimal
import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password, utc_now
from app.models.inventory import InterchangeGroup, Part, PartVehicleFitment, Vehicle
from app.models.sales import ExchangeRate, MissedSale, Sale, SaleItem
from app.models.user import User

SKU_IMAGE_MAP: dict[str, str] = {
    "TOY-OF-YZZE1": "/images/parts/oil-filter.jpg",
    "SAK-C1109": "/images/parts/oil-filter.jpg",
    "BOS-0986AF0056": "/images/parts/oil-filter.jpg",
    "MAN-HU514Y": "/images/parts/oil-filter.jpg",
    "TOY-FF-0L041": "/images/parts/fuel-filter.jpg",
    "SAK-F1114": "/images/parts/fuel-filter.jpg",
    "SAK-A1768": "/images/parts/fuel-filter.jpg",
    "SAK-KIT-DMAX25": "/images/parts/fuel-filter.jpg",
    "FER-FDB4260": "/images/parts/brake-pads.jpg",
    "BOS-BP1394": "/images/parts/brake-pads.jpg",
    "TOY-BP-0K370": "/images/parts/brake-pads.jpg",
    "BRM-P83155": "/images/parts/brake-pads.jpg",
    "BRM-P50069": "/images/parts/brake-pads.jpg",
    "FER-FDB4344": "/images/parts/brake-pads.jpg",
    "KYB-338001": "/images/parts/shock-absorber.jpg",
    "KYB-341440": "/images/parts/shock-absorber.jpg",
    "FEB-0324-GE6L": "/images/parts/suspension-arm.jpg",
    "555-SB4592": "/images/parts/suspension-arm.jpg",
    "555-SL3640": "/images/parts/suspension-arm.jpg",
    "NGK-DF6H11B": "/images/parts/spark-plug-coil.jpg",
    "DEN-IK16TT": "/images/parts/spark-plug-coil.jpg",
    "DEN-6732312": "/images/parts/spark-plug-coil.jpg",
    "FEB-0110-NZE121": "/images/parts/cv-joint.jpg",
    "KOY-3DACF026F": "/images/parts/cv-joint.jpg",
    "EXE-NSK2156": "/images/parts/clutch-kit.jpg",
    "GAT-7PK2120": "/images/parts/belt-pump.jpg",
    "AIS-WPT111": "/images/parts/belt-pump.jpg",
    "CAS-EDGE-5W30-5L": "/images/parts/engine-oil.jpg",
    "SHL-RIM-15W40-5L": "/images/parts/engine-oil.jpg",
    "BOS-AERO-2416": "/images/parts/wiper-blades.jpg",
}

CATEGORY_IMAGE_FALLBACK: dict[str, str] = {
    "Filters": "/images/parts/oil-filter.jpg",
    "Brakes": "/images/parts/brake-pads.jpg",
    "Suspension": "/images/parts/shock-absorber.jpg",
    "Ignition": "/images/parts/spark-plug-coil.jpg",
    "Drivetrain": "/images/parts/cv-joint.jpg",
    "Belts & Cooling": "/images/parts/belt-pump.jpg",
    "Oils & Fluids": "/images/parts/engine-oil.jpg",
    "Accessories": "/images/parts/wiper-blades.jpg",
}


def resolve_default_part_image(sku: str, category: str) -> str:
    return SKU_IMAGE_MAP.get(sku) or CATEGORY_IMAGE_FALLBACK.get(
        category, "/images/parts/oil-filter.jpg"
    )


async def backfill_part_images(db: AsyncSession) -> int:
    """Assigns studio product images to existing parts whose image_url is empty or legacy .png."""
    res = await db.execute(select(Part))
    all_parts = res.scalars().all()
    updated = 0
    now = utc_now()
    for p in all_parts:
        if not p.image_url or (p.image_url.startswith("/images/parts/") and p.image_url.endswith(".png")):
            p.image_url = resolve_default_part_image(p.sku, p.category)
            p.updated_at = now
            updated += 1
    if updated:
        await db.commit()
    return updated


async def normalize_demo_user_names(db: AsyncSession) -> None:
    """Ensure demo user display names stay clean and up to date."""
    res = await db.execute(select(User))
    changed = False
    for u in res.scalars().all():
        if u.username == "owner" and u.full_name != "Nyasha Ruwende":
            u.full_name = "Nyasha Ruwende"
            changed = True
            continue
        for suffix in (" (Counter Clerk)", " (Owner)"):
            if u.full_name.endswith(suffix):
                u.full_name = u.full_name[: -len(suffix)].strip()
                changed = True
    if changed:
        await db.commit()


async def seed_demo_data(db: AsyncSession) -> bool:
    """
    Seeds realistic Zimbabwe auto spare parts demo data if the database is empty.
    Returns True if seeding was performed, False if data already exists.
    """
    existing_users = (await db.execute(select(func.count(User.id)))).scalar_one()
    if existing_users > 0:
        return False

    now = utc_now()

    # 1. Demo Users (Owner & Counter Clerk)
    owner = User(
        username="owner",
        password_hash=hash_password("owner123"),
        full_name="Nyasha Ruwende",
        role="owner",
        is_active=True,
    )
    clerk = User(
        username="clerk",
        password_hash=hash_password("clerk123"),
        full_name="Blessing Ncube",
        role="clerk",
        is_active=True,
    )
    db.add_all([owner, clerk])
    await db.flush()

    # 2. Daily Exchange Rates (USD anchor -> ZiG & ZAR)
    db.add_all(
        [
            ExchangeRate(
                currency_code="ZiG",
                rate_to_usd=Decimal("26.8000"),
                updated_by=owner.id,
                updated_at=now,
            ),
            ExchangeRate(
                currency_code="ZAR",
                rate_to_usd=Decimal("18.4000"),
                updated_by=owner.id,
                updated_at=now,
            ),
        ]
    )

    # 3. Popular Zimbabwe Vehicles (Ex-Japan + Southern Africa Staples)
    vehicles_spec = {
        "fit_ge6": Vehicle(make="Honda", model="Fit", year_from=2008, year_to=2013, chassis_code="GE6", engine_code="L13A"),
        "fit_gp5": Vehicle(make="Honda", model="Fit Hybrid", year_from=2014, year_to=2020, chassis_code="GP5", engine_code="LEB"),
        "hilux_d4d": Vehicle(make="Toyota", model="Hilux D-4D", year_from=2005, year_to=2015, chassis_code="KUN25/KUN26", engine_code="2KD-FTV / 1KD-FTV"),
        "hilux_gd6": Vehicle(make="Toyota", model="Hilux GD-6", year_from=2016, year_to=2024, chassis_code="GUN125/GUN126", engine_code="2GD-FTV / 1GD-FTV"),
        "corolla_121": Vehicle(make="Toyota", model="Corolla / RunX / Fielder", year_from=2001, year_to=2012, chassis_code="NZE121/NZE141", engine_code="1NZ-FE"),
        "aqua_nhp10": Vehicle(make="Toyota", model="Aqua / Prius C", year_from=2012, year_to=2020, chassis_code="NHP10", engine_code="1NZ-FXE"),
        "vitz_90": Vehicle(make="Toyota", model="Vitz / Yaris", year_from=2005, year_to=2016, chassis_code="SCP90/NSP130", engine_code="1NZ-FE / 2SZ-FE"),
        "np300": Vehicle(make="Nissan", model="NP300 Hardbody", year_from=2008, year_to=2022, chassis_code="D22", engine_code="YD25DDTi / KA24DE"),
        "demio_de": Vehicle(make="Mazda", model="Demio", year_from=2008, year_to=2019, chassis_code="DE3FS/DJ3FS", engine_code="ZJ-VE"),
        "merc_w204": Vehicle(make="Mercedes-Benz", model="C-Class (C180/C200)", year_from=2008, year_to=2014, chassis_code="W204", engine_code="M271"),
        "isuzu_dmax": Vehicle(make="Isuzu", model="D-Max / KB250", year_from=2013, year_to=2021, chassis_code="TFR86", engine_code="4JK1-TC"),
        "ranger_t6": Vehicle(make="Ford", model="Ranger T6", year_from=2012, year_to=2022, chassis_code="PX / T6", engine_code="2.2L / 3.2L TDCi"),
    }
    db.add_all(vehicles_spec.values())
    await db.flush()

    # 4. Interchange Groups (Crucial Demo Feature: Automatic Cross-Reference Equivalents)
    groups = {
        "toy_1nz_oil": InterchangeGroup(
            code="INT-OF-TOY-1NZ",
            description="Oil Filter — Toyota 1NZ-FE / 1NZ-FXE Spin-On (90915-YZZE1 Equivalent)",
        ),
        "fit_front_pad": InterchangeGroup(
            code="INT-BP-HON-FIT-F",
            description="Front Brake Pad Set — Honda Fit GE6 / GP5 (45022-TF0-G00 Equivalent)",
        ),
        "hilux_d4d_fuel": InterchangeGroup(
            code="INT-FF-TOY-D4D",
            description="Diesel Fuel Filter Cartridge — Toyota Hilux D-4D / GD-6 (23390-0L041 Equivalent)",
        ),
        "hilux_gd6_pad": InterchangeGroup(
            code="INT-BP-TOY-GD6-F",
            description="Front Brake Pad Set — Toyota Hilux GD-6 4x4 (04465-0K370 Equivalent)",
        ),
        "iridium_plug": InterchangeGroup(
            code="INT-SP-IRID-16",
            description="Iridium Spark Plug 16mm Long Reach — Toyota 1NZ / Honda Fit / Mazda Demio",
        ),
    }
    db.add_all(groups.values())
    await db.flush()

    # 5. Spare Parts Inventory (Realistic ZIM Prices, Landed Costs, Bin Locations, Cross-Refs)
    parts_data = [
        # --- Oil Filters (Toyota 1NZ Interchange Group: Genuine is OUT OF STOCK to showcase cross-ref!) ---
        {
            "key": "of_toy_gen",
            "sku": "TOY-OF-YZZE1",
            "name": "Oil Filter (Toyota Genuine 90915-YZZE1)",
            "category": "Filters",
            "brand": "Toyota Genuine",
            "oem_number": "90915-YZZE1",
            "description": "Original Toyota spin-on oil filter for 1NZ-FE & 1NZ-FXE petrol/hybrid engines.",
            "bin_location": "A-01",
            "qty_on_hand": 0,  # Intentionally 0 so clerk sees Sakura & Bosch equivalents!
            "reorder_level": 5,
            "cost_usd": Decimal("5.50"),
            "price_usd": Decimal("10.00"),
            "min_price_usd": Decimal("8.50"),
            "group": "toy_1nz_oil",
            "vehicles": ["corolla_121", "aqua_nhp10", "vitz_90"],
        },
        {
            "key": "of_sakura_1109",
            "sku": "SAK-C1109",
            "name": "Oil Filter (Sakura C-1109)",
            "category": "Filters",
            "brand": "Sakura",
            "oem_number": "90915-YZZE1",
            "description": "Direct OEM-spec replacement oil filter for Toyota Corolla, Aqua, and Vitz.",
            "bin_location": "A-02",
            "qty_on_hand": 24,
            "reorder_level": 8,
            "cost_usd": Decimal("2.80"),
            "price_usd": Decimal("6.00"),
            "min_price_usd": Decimal("5.00"),
            "group": "toy_1nz_oil",
            "vehicles": ["corolla_121", "aqua_nhp10", "vitz_90"],
        },
        {
            "key": "of_bosch_1nz",
            "sku": "BOS-0986AF0056",
            "name": "Oil Filter (Bosch Premium)",
            "category": "Filters",
            "brand": "Bosch",
            "oem_number": "90915-10003",
            "description": "High-efficiency Bosch oil filter compatible with Toyota 1NZ engines.",
            "bin_location": "A-02",
            "qty_on_hand": 14,
            "reorder_level": 5,
            "cost_usd": Decimal("3.90"),
            "price_usd": Decimal("8.00"),
            "min_price_usd": Decimal("6.50"),
            "group": "toy_1nz_oil",
            "vehicles": ["corolla_121", "aqua_nhp10", "vitz_90"],
        },
        # --- Honda Fit Front Brake Pads (Interchange Group: Ferodo + Denso/Akebono) ---
        {
            "key": "bp_fit_ferodo",
            "sku": "FER-FDB4260",
            "name": "Front Brake Pad Set (Ferodo Premier)",
            "category": "Brakes",
            "brand": "Ferodo",
            "oem_number": "45022-TF0-G00",
            "description": "Low-dust ceramic front brake pads for Honda Fit GE6 and GP5 Hybrid.",
            "bin_location": "B-03",
            "qty_on_hand": 11,
            "reorder_level": 4,
            "cost_usd": Decimal("16.00"),
            "price_usd": Decimal("28.00"),
            "min_price_usd": Decimal("24.00"),
            "group": "fit_front_pad",
            "vehicles": ["fit_ge6", "fit_gp5"],
        },
        {
            "key": "bp_fit_bosch",
            "sku": "BOS-BP1394",
            "name": "Front Brake Pad Set (Bosch QuietCast)",
            "category": "Brakes",
            "brand": "Bosch",
            "oem_number": "45022-T5A-000",
            "description": "Quiet-shim front brake pads for Honda Fit GE6 & GP5.",
            "bin_location": "B-03",
            "qty_on_hand": 6,
            "reorder_level": 3,
            "cost_usd": Decimal("19.50"),
            "price_usd": Decimal("34.00"),
            "min_price_usd": Decimal("29.00"),
            "group": "fit_front_pad",
            "vehicles": ["fit_ge6", "fit_gp5"],
        },
        # --- Toyota Hilux Diesel Fuel Filters (Interchange Group) ---
        {
            "key": "ff_hilux_gen",
            "sku": "TOY-FF-0L041",
            "name": "Diesel Fuel Filter Element (Toyota Genuine)",
            "category": "Filters",
            "brand": "Toyota Genuine",
            "oem_number": "23390-0L041",
            "description": "Water-separating diesel fuel filter for Hilux D-4D and GD-6.",
            "bin_location": "A-06",
            "qty_on_hand": 9,
            "reorder_level": 4,
            "cost_usd": Decimal("12.00"),
            "price_usd": Decimal("22.00"),
            "min_price_usd": Decimal("18.50"),
            "group": "hilux_d4d_fuel",
            "vehicles": ["hilux_d4d", "hilux_gd6"],
        },
        {
            "key": "ff_hilux_sak",
            "sku": "SAK-F1114",
            "name": "Diesel Fuel Filter Element (Sakura F-1114)",
            "category": "Filters",
            "brand": "Sakura",
            "oem_number": "23390-0L041",
            "description": "Heavy-duty replacement diesel filter cartridge for Hilux 2KD/1KD/2GD.",
            "bin_location": "A-06",
            "qty_on_hand": 18,
            "reorder_level": 6,
            "cost_usd": Decimal("6.50"),
            "price_usd": Decimal("13.00"),
            "min_price_usd": Decimal("11.00"),
            "group": "hilux_d4d_fuel",
            "vehicles": ["hilux_d4d", "hilux_gd6"],
        },
        # --- Hilux GD-6 Brake Pads (Interchange Group) ---
        {
            "key": "bp_gd6_gen",
            "sku": "TOY-BP-0K370",
            "name": "Front Brake Pad Kit (Hilux GD-6 4x4 Genuine)",
            "category": "Brakes",
            "brand": "Toyota Genuine",
            "oem_number": "04465-0K370",
            "description": "Heavy-duty front pads for Toyota Hilux GD-6 2.4 & 2.8.",
            "bin_location": "B-01",
            "qty_on_hand": 2,  # Low stock alert!
            "reorder_level": 4,
            "cost_usd": Decimal("38.00"),
            "price_usd": Decimal("65.00"),
            "min_price_usd": Decimal("56.00"),
            "group": "hilux_gd6_pad",
            "vehicles": ["hilux_gd6"],
        },
        {
            "key": "bp_gd6_brembo",
            "sku": "BRM-P83155",
            "name": "Front Brake Pad Kit (Brembo Prime GD-6)",
            "category": "Brakes",
            "brand": "Brembo",
            "oem_number": "04465-0K370",
            "description": "High-temperature front pads for Hilux GD-6 heavy towing & rough roads.",
            "bin_location": "B-01",
            "qty_on_hand": 8,
            "reorder_level": 3,
            "cost_usd": Decimal("29.00"),
            "price_usd": Decimal("52.00"),
            "min_price_usd": Decimal("45.00"),
            "group": "hilux_gd6_pad",
            "vehicles": ["hilux_gd6"],
        },
        # --- Spark Plugs (Interchange Group) ---
        {
            "key": "sp_ngk_irid",
            "sku": "NGK-DF6H11B",
            "name": "Laser Iridium Spark Plug (Single — NGK)",
            "category": "Ignition",
            "brand": "NGK",
            "oem_number": "90919-01247",
            "description": "Long-life iridium spark plug suitable for Toyota 1NZ, Honda Fit, and Mazda Demio.",
            "bin_location": "D-01",
            "qty_on_hand": 40,
            "reorder_level": 12,
            "cost_usd": Decimal("4.50"),
            "price_usd": Decimal("9.00"),
            "min_price_usd": Decimal("7.50"),
            "group": "iridium_plug",
            "vehicles": ["corolla_121", "aqua_nhp10", "fit_ge6", "fit_gp5", "demio_de"],
        },
        {
            "key": "sp_denso_irid",
            "sku": "DEN-IK16TT",
            "name": "Iridium TT Spark Plug (Single — Denso)",
            "category": "Ignition",
            "brand": "Denso",
            "oem_number": "90919-01253",
            "description": "Twin-tip iridium spark plug for improved fuel economy in Zim stop-start traffic.",
            "bin_location": "D-01",
            "qty_on_hand": 28,
            "reorder_level": 12,
            "cost_usd": Decimal("4.20"),
            "price_usd": Decimal("8.50"),
            "min_price_usd": Decimal("7.00"),
            "group": "iridium_plug",
            "vehicles": ["corolla_121", "aqua_nhp10", "fit_ge6", "demio_de"],
        },
        # --- Suspension & Steering (High Demand on Zimbabwe Roads!) ---
        {
            "key": "shk_fit_kyb",
            "sku": "KYB-338001",
            "name": "Front Shock Absorber (KYB Excel-G — Pair)",
            "category": "Suspension",
            "brand": "KYB",
            "oem_number": "51611-TF0-J01",
            "description": "Gas-charged front strut pair built for rough tar and pothole resilience.",
            "bin_location": "C-04",
            "qty_on_hand": 5,
            "reorder_level": 3,
            "cost_usd": Decimal("58.00"),
            "price_usd": Decimal("98.00"),
            "min_price_usd": Decimal("85.00"),
            "group": None,
            "vehicles": ["fit_ge6", "fit_gp5"],
        },
        {
            "key": "shk_hilux_kyb",
            "sku": "KYB-341440",
            "name": "Heavy Duty Front Shock Absorber (KYB — Each)",
            "category": "Suspension",
            "brand": "KYB",
            "oem_number": "48510-09U60",
            "description": "Reinforced shock absorber for Toyota Hilux D-4D and GD-6.",
            "bin_location": "C-01",
            "qty_on_hand": 10,
            "reorder_level": 4,
            "cost_usd": Decimal("32.00"),
            "price_usd": Decimal("58.00"),
            "min_price_usd": Decimal("49.00"),
            "group": None,
            "vehicles": ["hilux_d4d", "hilux_gd6"],
        },
        {
            "key": "cv_corolla_feb",
            "sku": "FEB-0110-NZE121",
            "name": "Outer CV Joint Kit with Boot & Grease",
            "category": "Drivetrain",
            "brand": "Febest",
            "oem_number": "43460-09A35",
            "description": "Complete outer CV joint assembly with clamps and moly grease.",
            "bin_location": "C-08",
            "qty_on_hand": 7,
            "reorder_level": 3,
            "cost_usd": Decimal("18.50"),
            "price_usd": Decimal("35.00"),
            "min_price_usd": Decimal("30.00"),
            "group": None,
            "vehicles": ["corolla_121", "vitz_90"],
        },
        {
            "key": "lca_fit_feb",
            "sku": "FEB-0324-GE6L",
            "name": "Front Lower Control Arm with Ball Joint",
            "category": "Suspension",
            "brand": "Febest",
            "oem_number": "51360-TF0-000",
            "description": "Complete lower wishbone arm with pressed bushes and ball joint.",
            "bin_location": "C-05",
            "qty_on_hand": 2,  # Low stock!
            "reorder_level": 4,
            "cost_usd": Decimal("28.00"),
            "price_usd": Decimal("50.00"),
            "min_price_usd": Decimal("42.00"),
            "group": None,
            "vehicles": ["fit_ge6"],
        },
        {
            "key": "bj_np300",
            "sku": "555-SB4592",
            "name": "Lower Ball Joint (555 Japan — Heavy Duty)",
            "category": "Suspension",
            "brand": "555 Sankei",
            "oem_number": "40160-2S601",
            "description": "Greaseable Japanese heavy-duty lower ball joint for Nissan NP300 Hardbody.",
            "bin_location": "C-09",
            "qty_on_hand": 12,
            "reorder_level": 4,
            "cost_usd": Decimal("14.00"),
            "price_usd": Decimal("26.00"),
            "min_price_usd": Decimal("22.00"),
            "group": None,
            "vehicles": ["np300"],
        },
        {
            "key": "stab_link_aqua",
            "sku": "555-SL3640",
            "name": "Front Stabilizer Link (Drop Link — Pair)",
            "category": "Suspension",
            "brand": "555 Sankei",
            "oem_number": "48820-52030",
            "description": "Eliminates front-end rattle over rough roads on Toyota Aqua and Vitz.",
            "bin_location": "C-06",
            "qty_on_hand": 15,
            "reorder_level": 5,
            "cost_usd": Decimal("9.50"),
            "price_usd": Decimal("18.00"),
            "min_price_usd": Decimal("15.00"),
            "group": None,
            "vehicles": ["aqua_nhp10", "vitz_90"],
        },
        # --- Belts, Cooling, Electrical & Drivetrain ---
        {
            "key": "belt_hilux_gates",
            "sku": "GAT-7PK2120",
            "name": "Serpentine Fan Belt (Gates Micro-V)",
            "category": "Belts & Cooling",
            "brand": "Gates",
            "oem_number": "90916-02708",
            "description": "EPDM heat-resistant alternator & A/C drive belt for Hilux GD-6.",
            "bin_location": "E-02",
            "qty_on_hand": 9,
            "reorder_level": 4,
            "cost_usd": Decimal("15.00"),
            "price_usd": Decimal("28.00"),
            "min_price_usd": Decimal("24.00"),
            "group": None,
            "vehicles": ["hilux_gd6"],
        },
        {
            "key": "wp_corolla_aisin",
            "sku": "AIS-WPT111",
            "name": "Engine Water Pump with Gasket (Aisin Japan)",
            "category": "Belts & Cooling",
            "brand": "Aisin",
            "oem_number": "16100-29157",
            "description": "OEM-manufacturer water pump for Toyota 1NZ-FE Corolla & Vitz.",
            "bin_location": "E-05",
            "qty_on_hand": 4,
            "reorder_level": 3,
            "cost_usd": Decimal("24.00"),
            "price_usd": Decimal("44.00"),
            "min_price_usd": Decimal("38.00"),
            "group": None,
            "vehicles": ["corolla_121", "vitz_90"],
        },
        {
            "key": "coil_fit_denso",
            "sku": "DEN-6732312",
            "name": "Ignition Coil Pack (Denso Original)",
            "category": "Ignition",
            "brand": "Denso",
            "oem_number": "30520-RB0-003",
            "description": "Solves misfire and jerking issues on Honda Fit GE6 L13A.",
            "bin_location": "D-04",
            "qty_on_hand": 3,  # Low stock!
            "reorder_level": 4,
            "cost_usd": Decimal("22.00"),
            "price_usd": Decimal("40.00"),
            "min_price_usd": Decimal("34.00"),
            "group": None,
            "vehicles": ["fit_ge6"],
        },
        {
            "key": "clutch_np300",
            "sku": "EXE-NSK2156",
            "name": "Complete 3-Piece Clutch Kit (Exedy Heavy Duty)",
            "category": "Drivetrain",
            "brand": "Exedy",
            "oem_number": "30100-VK000",
            "description": "Pressure plate, clutch disc, and release bearing for Nissan NP300 2.5D.",
            "bin_location": "F-01",
            "qty_on_hand": 3,
            "reorder_level": 2,
            "cost_usd": Decimal("105.00"),
            "price_usd": Decimal("175.00"),
            "min_price_usd": Decimal("155.00"),
            "group": None,
            "vehicles": ["np300"],
        },
        {
            "key": "af_demio_sak",
            "sku": "SAK-A1768",
            "name": "Engine Air Filter (Sakura)",
            "category": "Filters",
            "brand": "Sakura",
            "oem_number": "ZJ01-13-Z40",
            "description": "High dust-holding panel air filter for Mazda Demio.",
            "bin_location": "A-09",
            "qty_on_hand": 13,
            "reorder_level": 4,
            "cost_usd": Decimal("4.50"),
            "price_usd": Decimal("10.00"),
            "min_price_usd": Decimal("8.00"),
            "group": None,
            "vehicles": ["demio_de"],
        },
        {
            "key": "of_merc_mann",
            "sku": "MAN-HU514Y",
            "name": "Oil Filter Cartridge (Mann-Filter Germany)",
            "category": "Filters",
            "brand": "Mann-Filter",
            "oem_number": "A2711800509",
            "description": "OEM German oil filter element with O-rings for Mercedes-Benz W204 M271.",
            "bin_location": "A-11",
            "qty_on_hand": 8,
            "reorder_level": 3,
            "cost_usd": Decimal("8.50"),
            "price_usd": Decimal("18.00"),
            "min_price_usd": Decimal("15.00"),
            "group": None,
            "vehicles": ["merc_w204"],
        },
        {
            "key": "bp_merc_brembo",
            "sku": "BRM-P50069",
            "name": "Front Brake Pad Set + Wear Sensor (W204)",
            "category": "Brakes",
            "brand": "Brembo",
            "oem_number": "0054201020",
            "description": "Brembo low-metallic brake pads with sensor for Mercedes C180/C200 W204.",
            "bin_location": "B-08",
            "qty_on_hand": 5,
            "reorder_level": 2,
            "cost_usd": Decimal("34.00"),
            "price_usd": Decimal("62.00"),
            "min_price_usd": Decimal("52.00"),
            "group": None,
            "vehicles": ["merc_w204"],
        },
        {
            "key": "svc_isuzu_dmax",
            "sku": "SAK-KIT-DMAX25",
            "name": "Full Service Filter Kit (Oil + Air + Fuel)",
            "category": "Filters",
            "brand": "Sakura",
            "oem_number": "8-98165071-0",
            "description": "Complete 3-filter service bundle for Isuzu D-Max / KB250 4JK1.",
            "bin_location": "A-12",
            "qty_on_hand": 7,
            "reorder_level": 3,
            "cost_usd": Decimal("19.00"),
            "price_usd": Decimal("36.00"),
            "min_price_usd": Decimal("31.00"),
            "group": None,
            "vehicles": ["isuzu_dmax"],
        },
        {
            "key": "bp_ranger_fer",
            "sku": "FER-FDB4344",
            "name": "Front Brake Pad Set (Ford Ranger T6)",
            "category": "Brakes",
            "brand": "Ferodo",
            "oem_number": "AB31-2K021-AB",
            "description": "Heavy-duty front pads for Ford Ranger T6 2.2 & 3.2 TDCi.",
            "bin_location": "B-05",
            "qty_on_hand": 6,
            "reorder_level": 3,
            "cost_usd": Decimal("25.00"),
            "price_usd": Decimal("46.00"),
            "min_price_usd": Decimal("39.00"),
            "group": None,
            "vehicles": ["ranger_t6"],
        },
        {
            "key": "oil_5w30_5l",
            "sku": "CAS-EDGE-5W30-5L",
            "name": "Fully Synthetic Engine Oil 5W-30 (5 Litres)",
            "category": "Oils & Fluids",
            "brand": "Castrol",
            "oem_number": "5W30-SN-5L",
            "description": "High-performance synthetic oil ideal for modern Japanese petrol & hybrid engines.",
            "bin_location": "G-01",
            "qty_on_hand": 16,
            "reorder_level": 6,
            "cost_usd": Decimal("24.00"),
            "price_usd": Decimal("38.00"),
            "min_price_usd": Decimal("34.00"),
            "group": None,
            "vehicles": ["fit_ge6", "fit_gp5", "corolla_121", "aqua_nhp10", "vitz_90", "demio_de", "merc_w204"],
        },
        {
            "key": "oil_15w40_5l",
            "sku": "SHL-RIM-15W40-5L",
            "name": "Heavy Duty Diesel Oil 15W-40 (5 Litres)",
            "category": "Oils & Fluids",
            "brand": "Shell Rimula",
            "oem_number": "15W40-CI4-5L",
            "description": "Turbo-diesel engine oil for Hilux, NP300, D-Max, and Ford Ranger.",
            "bin_location": "G-02",
            "qty_on_hand": 2,  # Low stock!
            "reorder_level": 6,
            "cost_usd": Decimal("18.00"),
            "price_usd": Decimal("30.00"),
            "min_price_usd": Decimal("26.00"),
            "group": None,
            "vehicles": ["hilux_d4d", "hilux_gd6", "np300", "isuzu_dmax", "ranger_t6"],
        },
        {
            "key": "hub_aqua_koyo",
            "sku": "KOY-3DACF026F",
            "name": "Rear Wheel Bearing & Hub Assembly (with ABS)",
            "category": "Drivetrain",
            "brand": "Koyo Japan",
            "oem_number": "42450-52060",
            "description": "Complete rear hub bearing with integrated ABS speed sensor for Toyota Aqua & Vitz.",
            "bin_location": "C-11",
            "qty_on_hand": 4,
            "reorder_level": 2,
            "cost_usd": Decimal("31.00"),
            "price_usd": Decimal("56.00"),
            "min_price_usd": Decimal("48.00"),
            "group": None,
            "vehicles": ["aqua_nhp10", "vitz_90"],
        },
        {
            "key": "wiper_bosch_pair",
            "sku": "BOS-AERO-2416",
            "name": "AeroTwin Wiper Blade Set (24\" + 16\")",
            "category": "Accessories",
            "brand": "Bosch",
            "oem_number": "3397007118",
            "description": "All-weather frameless wiper blade set — popular fit for Corolla, Fit, Demio.",
            "bin_location": "H-01",
            "qty_on_hand": 19,
            "reorder_level": 5,
            "cost_usd": Decimal("6.00"),
            "price_usd": Decimal("14.00"),
            "min_price_usd": Decimal("11.00"),
            "group": None,
            "vehicles": ["fit_ge6", "fit_gp5", "corolla_121", "demio_de"],
        },
    ]

    parts_by_key: dict[str, Part] = {}
    fitments_to_add: list[PartVehicleFitment] = []
    for pdata in parts_data:
        part_id = uuid.uuid4()
        part = Part(
            id=part_id,
            sku=pdata["sku"],
            name=pdata["name"],
            category=pdata["category"],
            brand=pdata["brand"],
            oem_number=pdata["oem_number"],
            description=pdata["description"],
            image_url=resolve_default_part_image(pdata["sku"], pdata["category"]),
            bin_location=pdata["bin_location"],
            qty_on_hand=pdata["qty_on_hand"],
            reorder_level=pdata["reorder_level"],
            cost_usd=pdata["cost_usd"],
            price_usd=pdata["price_usd"],
            min_price_usd=pdata["min_price_usd"],
            interchange_group_id=groups[pdata["group"]].id if pdata["group"] else None,
            is_public_visible=True,
            updated_at=now,
        )
        db.add(part)
        parts_by_key[pdata["key"]] = part

        for vkey in pdata["vehicles"]:
            fitments_to_add.append(
                PartVehicleFitment(
                    part_id=part_id,
                    vehicle_id=vehicles_spec[vkey].id,
                    updated_at=now,
                )
            )

    await db.flush()
    db.add_all(fitments_to_add)

    # 6. Realistic Sample Sales (Today + Past Few Days across USD, ZiG, EcoCash, InnBucks, Credit)
    sample_sales = [
        {
            "receipt": "ZDA-2026-1001",
            "offset_hours": 1,
            "customer": "Farai Chikwanda",
            "phone": "263772441901",
            "currency": "USD",
            "rate": Decimal("1.0000"),
            "method": "CASH_USD",
            "items": [("bp_fit_ferodo", 1), ("of_sakura_1109", 1), ("oil_5w30_5l", 1)],
        },
        {
            "receipt": "ZDA-2026-1002",
            "offset_hours": 2,
            "customer": "Kuda Motors (Mechanic)",
            "phone": "263712883210",
            "currency": "USD",
            "rate": Decimal("1.0000"),
            "method": "INNBUCKS",
            "items": [("bp_gd6_brembo", 1), ("ff_hilux_gen", 1), ("oil_15w40_5l", 1)],
        },
        {
            "receipt": "ZDA-2026-1003",
            "offset_hours": 3,
            "customer": "Tendai Mupfumi",
            "phone": "263774909112",
            "currency": "ZiG",
            "rate": Decimal("26.8000"),
            "method": "ECOCASH",
            "items": [("sp_ngk_irid", 4), ("wiper_bosch_pair", 1)],
        },
        {
            "receipt": "ZDA-2026-1004",
            "offset_hours": 5,
            "customer": "Workington Fleet Services",
            "phone": "263773110045",
            "currency": "USD",
            "rate": Decimal("1.0000"),
            "method": "CREDIT",
            "items": [("clutch_np300", 1), ("bj_np300", 2)],
        },
        {
            "receipt": "ZDA-2026-1005",
            "offset_hours": 28,
            "customer": "Rumbidzai Sibanda",
            "phone": "263783556789",
            "currency": "ZiG",
            "rate": Decimal("26.8000"),
            "method": "CASH_ZIG",
            "items": [("shk_fit_kyb", 1), ("stab_link_aqua", 1)],
        },
        {
            "receipt": "ZDA-2026-1006",
            "offset_hours": 52,
            "customer": "B. Mutasa",
            "phone": "263772199876",
            "currency": "USD",
            "rate": Decimal("1.0000"),
            "method": "CASH_USD",
            "items": [("bp_merc_brembo", 1), ("of_merc_mann", 1)],
        },
    ]

    for s in sample_sales:
        sold_time = now - timedelta(hours=s["offset_hours"])
        total_usd = Decimal("0.00")
        items_objs: list[SaleItem] = []
        for pkey, qty in s["items"]:
            part = parts_by_key[pkey]
            total_usd += part.price_usd * Decimal(qty)
            items_objs.append(
                SaleItem(
                    part_id=part.id,
                    part_sku=part.sku,
                    part_name=part.name,
                    quantity=qty,
                    unit_price_usd=part.price_usd,
                    unit_cost_usd=part.cost_usd,
                )
            )
        sale = Sale(
            id=uuid.uuid4(),
            receipt_number=s["receipt"],
            clerk_id=clerk.id,
            customer_name=s["customer"],
            customer_phone=s["phone"],
            currency_paid=s["currency"],
            exchange_rate_used=s["rate"],
            payment_method=s["method"],
            total_usd=total_usd,
            total_paid_local=(total_usd * s["rate"]).quantize(Decimal("0.01")),
            sold_at=sold_time,
            synced_at=sold_time,
            items=items_objs,
        )
        db.add(sale)

    # 7. Sample Missed-Demand Logs (Demonstrates Restocking Intelligence Immediately!)
    missed_entries = [
        ("Honda Fit GP5 Hybrid (2015)", "Inverter Coolant Pump", "263772334110", 2),
        ("Honda Fit GP5 Hybrid (2015)", "Inverter Coolant Pump", "263715908221", 18),
        ("Honda Fit GP5 Hybrid (2015)", "Inverter Coolant Pump", None, 44),
        ("Toyota Hilux GD-6 (2019)", "Rear LED Tail Lamp (Left)", "263773881200", 6),
        ("Toyota Hilux GD-6 (2019)", "Rear LED Tail Lamp (Left)", "263779440123", 30),
        ("Toyota Aqua NHP10 (2014)", "Hybrid Battery Cooling Fan", "263782001455", 12),
        ("Nissan NP300 D22", "Radiator Assembly (2.5D)", None, 25),
    ]
    for vehicle_q, part_q, phone, offset_h in missed_entries:
        logged_time = now - timedelta(hours=offset_h)
        db.add(
            MissedSale(
                id=uuid.uuid4(),
                clerk_id=clerk.id,
                vehicle_query=vehicle_q,
                part_query=part_q,
                customer_phone=phone,
                status="OPEN",
                logged_at=logged_time,
                synced_at=logged_time,
            )
        )

    await db.commit()
    return True
