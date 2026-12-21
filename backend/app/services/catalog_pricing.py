"""Server-authoritative variant, bulk-tier, and delivery-slot pricing.

Mirrors the storefront's curated `product-data.ts` + `lib/pricing.ts` +
`lib/cart-store.ts` + `lib/delivery-store.ts` rules on the server so displayed
cart totals and charged checkout totals match without trusting client prices.
"""

from __future__ import annotations

import pathlib
import re
from decimal import Decimal, ROUND_HALF_UP
from functools import lru_cache

CATALOG_PATH = (
    pathlib.Path(__file__).resolve().parents[3]
    / "apps"
    / "modit"
    / "web"
    / "lib"
    / "product-data.ts"
)

_PAINT_SUNDRY_RE = re.compile(
    r"\b(roller|brush|blades?|board|plaster|masking|tape|mixer|sanding\s*paper|"
    r"sandpaper|thinner|turpentine|cloth|saree|dhoti|screws?|putty|"
    r"white\s*cement|crack|filler|preservative)\b|^birla\s+white$",
    re.I,
)
_PAINT_NAME_RE = re.compile(
    r"\b(paint|emulsion|enamel|distemper|color|colour|varnish|royale|tractor|"
    r"apex|ace|apcolite|nerolac|berger|asian\s*paints|dulux|primer|stainer)\b",
    re.I,
)

# Server-trusted delivery slot fee schedule (mirrors lib/delivery-store.ts).
DELIVERY_SLOT_FEES: dict[str, float] = {
    "express-30": 0.0,
    "express-60": 0.0,
    "standard-2hr": 0.0,
    "scheduled-morning": 0.0,
    "scheduled-afternoon": 0.0,
    "scheduled-evening": 0.0,
}


def _js_round(val: float) -> int:
    """Match JS Math.round for non-negative prices/discounts."""
    return int(Decimal(str(val)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def delivery_slot_fee(slot_id: str | None) -> float:
    if not slot_id:
        return 0.0
    return float(DELIVERY_SLOT_FEES.get(slot_id.strip(), 0.0))


def _extract_size_tokens(text: str) -> list[str]:
    if not text:
        return []
    low = text.lower()
    tokens: list[str] = []
    for m in re.finditer(r"\b(\d+(?:\.\d+)?)\s*(?:l|ltr|litre|litres|liter|liters)\b", low):
        tokens.append(f"{float(m.group(1)):g}l")
    for m in re.finditer(r"\b(\d+(?:\.\d+)?)\s*(?:ml|millilitre|milliliter)\b", low):
        tokens.append(f"{float(m.group(1)):g}ml")
    for m in re.finditer(r"\b(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilogram|kilograms)\b", low):
        tokens.append(f"{float(m.group(1)):g}kg")
    for m in re.finditer(r"\b(\d+(?:\.\d+)?)\s*(?:g|gm|gms|gram|grams)\b", low):
        tokens.append(f"{float(m.group(1)):g}g")
    for m in re.finditer(r"(\d+(?:\.\d+)?)\s*(?:sq\.?\s*mm|sqmm)", low):
        tokens.append(f"{float(m.group(1)):g}sqmm")
    for m in re.finditer(r'(\d+(?:\.\d+)?)\s*(?:"|inch\b|inches\b)', low):
        tokens.append(f"{float(m.group(1)):g}inch")
    for m in re.finditer(r"\b(\d+(?:\.\d+)?)\s*mm\b", low):
        tokens.append(f"{float(m.group(1)):g}mm")
    for m in re.finditer(r"\b(\d+)\s*(?:bag|bags)\b", low):
        tokens.append(f"{int(m.group(1))}bag")
    for m in re.finditer(r"\b(\d+)\s*(?:box|boxes)\b", low):
        tokens.append(f"{int(m.group(1))}box")
    for m in re.finditer(r"(?:pack|box)\s*(?:of)?\s*(\d+)", low):
        tokens.append(f"{int(m.group(1))}pack")
    return tokens


def _is_paint_product(name: str, category_slug: str, category_name: str = "") -> bool:
    if _PAINT_SUNDRY_RE.search(name):
        return False
    if category_slug.lower() == "painting" or "paint" in category_name.lower():
        return True
    return bool(_PAINT_NAME_RE.search(name))


def _num_from_block(block: str, key: str) -> float | None:
    m = re.search(rf"{re.escape(key)}:\s*(-?[\d.]+|null)", block)
    if not m or m.group(1) == "null":
        return None
    try:
        return float(m.group(1))
    except ValueError:
        return None


def _str_from_block(block: str, key: str) -> str | None:
    m = re.search(rf'{re.escape(key)}:\s*"((?:[^"\\]|\\.)*)"', block)
    return m.group(1) if m else None


def _parse_variants(block: str) -> list[dict]:
    m = re.search(r"variants:\s*\[(.*?)\]", block, re.DOTALL)
    if not m:
        return []
    out: list[dict] = []
    for chunk in re.findall(r"\{([^{}]+)\}", m.group(1)):
        vid = _str_from_block(chunk, "id")
        label = _str_from_block(chunk, "label")
        price = _num_from_block(chunk, "price")
        if vid and label and price is not None:
            bmin = _num_from_block(chunk, "bulkMinQty")
            out.append(
                {
                    "id": vid,
                    "label": label,
                    "price": float(price),
                    "bulk_price": _num_from_block(chunk, "bulkPrice"),
                    "bulk_min_qty": int(bmin) if bmin is not None else None,
                }
            )
    return out


@lru_cache(maxsize=1)
def _catalog_by_sku() -> dict[str, dict]:
    if not CATALOG_PATH.is_file():
        return {}
    text = CATALOG_PATH.read_text(encoding="utf-8")
    parts = re.split(r'\{\s*\n\s*id:\s*"', text)
    mapping: dict[str, dict] = {}
    for part in parts[1:]:
        block = 'id: "' + part
        end = block.find("\n  },")
        block = block[:end] if end != -1 else block
        sku = _str_from_block(block, "sku")
        price = _num_from_block(block, "price")
        if not sku or price is None:
            continue
        bmin = _num_from_block(block, "bulkMinQty")
        mapping[sku] = {
            "id": _str_from_block(block, "id"),
            "sku": sku,
            "name": _str_from_block(block, "name") or "",
            "category_slug": _str_from_block(block, "categorySlug") or "",
            "unit": _str_from_block(block, "unit") or "",
            "price": float(price),
            "bulk_price": _num_from_block(block, "bulkPrice"),
            "bulk_min_qty": int(bmin) if bmin is not None else None,
            "variants": _parse_variants(block),
        }
    return mapping


def _generated_variants(
    name: str, category_slug: str, unit: str, p: float
) -> list[dict]:
    low_name = name.lower()
    slug = category_slug.lower()

    if _is_paint_product(name, slug):
        if "20l" in low_name or "20 l" in low_name or "20kg" in low_name:
            return [
                {"suffix": "1l", "label": "1L", "price": float(max(120, _js_round(p * 0.07))), "bulk_price": None, "bulk_min_qty": None},
                {"suffix": "4l", "label": "4L", "price": float(max(380, _js_round(p * 0.24))), "bulk_price": None, "bulk_min_qty": None},
                {"suffix": "10l", "label": "10L", "price": float(max(850, _js_round(p * 0.52))), "bulk_price": None, "bulk_min_qty": None},
                {"suffix": "20l", "label": "20L", "price": float(p), "bulk_price": float(_js_round(p * 0.95)), "bulk_min_qty": 3},
            ]
        if "10l" in low_name or "10 l" in low_name or "10kg" in low_name:
            return [
                {"suffix": "1l", "label": "1L", "price": float(max(120, _js_round(p * 0.13))), "bulk_price": None, "bulk_min_qty": None},
                {"suffix": "4l", "label": "4L", "price": float(max(380, _js_round(p * 0.44))), "bulk_price": None, "bulk_min_qty": None},
                {"suffix": "10l", "label": "10L", "price": float(p), "bulk_price": float(_js_round(p * 0.95)), "bulk_min_qty": 3},
                {"suffix": "20l", "label": "20L", "price": float(_js_round(p * 1.88)), "bulk_price": float(_js_round(p * 1.8)), "bulk_min_qty": 2},
            ]
        if "4l" in low_name or "4 l" in low_name or "4kg" in low_name:
            return [
                {"suffix": "1l", "label": "1L", "price": float(max(120, _js_round(p * 0.28))), "bulk_price": None, "bulk_min_qty": None},
                {"suffix": "4l", "label": "4L", "price": float(p), "bulk_price": None, "bulk_min_qty": None},
                {"suffix": "10l", "label": "10L", "price": float(_js_round(p * 2.3)), "bulk_price": None, "bulk_min_qty": None},
                {"suffix": "20l", "label": "20L", "price": float(_js_round(p * 4.35)), "bulk_price": float(_js_round(p * 4.15)), "bulk_min_qty": 2},
            ]
        return [
            {"suffix": "1l", "label": "1L", "price": float(p), "bulk_price": None, "bulk_min_qty": None},
            {"suffix": "4l", "label": "4L", "price": float(_js_round(p * 3.75)), "bulk_price": float(_js_round(p * 3.55)), "bulk_min_qty": 5},
            {"suffix": "10l", "label": "10L", "price": float(_js_round(p * 8.9)), "bulk_price": float(_js_round(p * 8.4)), "bulk_min_qty": 3},
            {"suffix": "20l", "label": "20L", "price": float(_js_round(p * 16.8)), "bulk_price": float(_js_round(p * 15.9)), "bulk_min_qty": 2},
        ]

    if slug == "cement" or "cement" in low_name:
        return [
            {"suffix": "1bag", "label": "1 Bag (50kg)", "price": float(p), "bulk_price": float(_js_round(p * 0.96)), "bulk_min_qty": 10},
            {"suffix": "10bags", "label": "10 Bags Pack", "price": float(_js_round(p * 10 * 0.98)), "bulk_price": float(_js_round(p * 10 * 0.95)), "bulk_min_qty": 2},
            {"suffix": "50bags", "label": "50 Bags (Bulk)", "price": float(_js_round(p * 50 * 0.95)), "bulk_price": float(_js_round(p * 50 * 0.92)), "bulk_min_qty": 1},
        ]

    if slug == "fevicol" or "adhesive" in low_name or "fevicol" in low_name:
        return [
            {"suffix": "250g", "label": "250g", "price": float(max(35, _js_round(p * 0.32))), "bulk_price": None, "bulk_min_qty": None},
            {"suffix": "500g", "label": "500g", "price": float(max(70, _js_round(p * 0.58))), "bulk_price": None, "bulk_min_qty": None},
            {"suffix": "1kg", "label": "1kg", "price": float(p), "bulk_price": float(_js_round(p * 0.95)), "bulk_min_qty": 5},
            {"suffix": "2kg", "label": "2kg", "price": float(_js_round(p * 1.92)), "bulk_price": float(_js_round(p * 1.85)), "bulk_min_qty": 5},
            {"suffix": "5kg", "label": "5kg", "price": float(_js_round(p * 4.6)), "bulk_price": float(_js_round(p * 4.4)), "bulk_min_qty": 3},
        ]

    if slug in ("tiles", "tiling"):
        return [
            {"suffix": "1box", "label": "1 Box", "price": float(p), "bulk_price": float(_js_round(p * 0.95)), "bulk_min_qty": 5},
            {"suffix": "5boxes", "label": "5 Boxes Pack", "price": float(_js_round(p * 5 * 0.97)), "bulk_price": float(_js_round(p * 5 * 0.94)), "bulk_min_qty": 2},
            {"suffix": "10boxes", "label": "10 Boxes (Room Pack)", "price": float(_js_round(p * 10 * 0.94)), "bulk_price": float(_js_round(p * 10 * 0.91)), "bulk_min_qty": 1},
            {"suffix": "20boxes", "label": "20 Boxes (Floor Pack)", "price": float(_js_round(p * 20 * 0.91)), "bulk_price": float(_js_round(p * 20 * 0.88)), "bulk_min_qty": 1},
        ]

    if slug in ("pipes", "conduits") or "pipe" in low_name or "conduit" in low_name:
        return [
            {"suffix": "075in", "label": '0.75" (10ft)', "price": float(max(55, _js_round(p * 0.8))), "bulk_price": None, "bulk_min_qty": None},
            {"suffix": "1in", "label": '1.0" (10ft)', "price": float(p), "bulk_price": float(_js_round(p * 0.95)), "bulk_min_qty": 10},
            {"suffix": "125in", "label": '1.25" (10ft)', "price": float(_js_round(p * 1.35)), "bulk_price": float(_js_round(p * 1.3)), "bulk_min_qty": 5},
            {"suffix": "15in", "label": '1.5" (10ft)', "price": float(_js_round(p * 1.65)), "bulk_price": float(_js_round(p * 1.58)), "bulk_min_qty": 5},
        ]

    if slug == "electrical" and ("wire" in low_name or "cable" in low_name):
        return [
            {"suffix": "1sqmm", "label": "1.0 sq mm", "price": float(max(550, _js_round(p * 0.72))), "bulk_price": None, "bulk_min_qty": None},
            {"suffix": "15sqmm", "label": "1.5 sq mm", "price": float(max(850, _js_round(p * 0.88))), "bulk_price": None, "bulk_min_qty": None},
            {"suffix": "25sqmm", "label": "2.5 sq mm", "price": float(p), "bulk_price": float(_js_round(p * 0.95)), "bulk_min_qty": 3},
            {"suffix": "4sqmm", "label": "4.0 sq mm", "price": float(_js_round(p * 1.58)), "bulk_price": float(_js_round(p * 1.52)), "bulk_min_qty": 2},
        ]

    if slug == "switches":
        return [
            {"suffix": "1pc", "label": "1 Piece", "price": float(p), "bulk_price": None, "bulk_min_qty": None},
            {"suffix": "5pack", "label": "Pack of 5", "price": float(_js_round(p * 5 * 0.96)), "bulk_price": None, "bulk_min_qty": None},
            {"suffix": "10pack", "label": "Pack of 10", "price": float(_js_round(p * 10 * 0.92)), "bulk_price": None, "bulk_min_qty": None},
            {"suffix": "20box", "label": "Box of 20", "price": float(_js_round(p * 20 * 0.88)), "bulk_price": None, "bulk_min_qty": None},
        ]

    if slug in ("hinges", "hardware-tools", "locks", "wardrobe"):
        return [
            {"suffix": "1pc", "label": "1 Unit", "price": float(p), "bulk_price": None, "bulk_min_qty": None},
            {"suffix": "2pack", "label": "Pair (2 pcs)", "price": float(_js_round(p * 2 * 0.97)), "bulk_price": None, "bulk_min_qty": None},
            {"suffix": "6pack", "label": "Pack of 6", "price": float(_js_round(p * 6 * 0.93)), "bulk_price": None, "bulk_min_qty": None},
            {"suffix": "12box", "label": "Box of 12", "price": float(_js_round(p * 12 * 0.88)), "bulk_price": None, "bulk_min_qty": None},
        ]

    return [
        {"suffix": "1u", "label": "1 Unit", "price": float(p), "bulk_price": None, "bulk_min_qty": None},
        {"suffix": "5u", "label": "Pack of 5", "price": float(_js_round(p * 5 * 0.96)), "bulk_price": None, "bulk_min_qty": None},
        {"suffix": "10u", "label": "Pack of 10", "price": float(_js_round(p * 10 * 0.92)), "bulk_price": None, "bulk_min_qty": None},
    ]


def _default_variant(variants: list[dict], name: str, base_price: float) -> dict | None:
    if not variants:
        return None
    if len(variants) == 1:
        return variants[0]
    for token in _extract_size_tokens(name):
        for v in variants:
            if token in _extract_size_tokens(v.get("label", "")):
                return v
    for v in variants:
        if abs(float(v["price"]) - base_price) < 0.5:
            return v
    return variants[0]


def resolve_checkout_unit_price(
    product: object,
    quantity: float,
    variant_key: str | None = None,
    variant_label: str | None = None,
) -> float:
    """Compute server-authoritative unit price for one checkout line."""
    base_price = float(getattr(product, "list_price", 0) or 0)
    if base_price <= 0:
        return 0.0

    sku = str(getattr(product, "sku", "") or "").strip()
    name = str(getattr(product, "name", "") or "")
    # Relationships via __dict__: accessing an unloaded relationship on an
    # async session triggers a lazy load outside greenlet context and 500s
    # checkout. Missing eager-load degrades to the SKU catalog entry below.
    cat = product.__dict__.get("category")
    cat_slug = str(getattr(cat, "slug", "") or "") if cat is not None else ""
    unit_obj = product.__dict__.get("unit")
    unit_name = str(getattr(unit_obj, "name", "") or "") if unit_obj is not None else ""

    catalog_entry = _catalog_by_sku().get(sku) if sku else None
    vkey = (variant_key or "").strip().lower()
    vlabel = (variant_label or "").strip().lower()

    # Use explicit variants from curated catalog when present (matching lib/pricing.ts),
    # scaled proportionally if admin modified base list_price in DB.
    if catalog_entry and catalog_entry.get("variants"):
        variants = catalog_entry["variants"]
        scale = (base_price / catalog_entry["price"]) if catalog_entry["price"] > 0 else 1.0
        matched = None
        if vkey or vlabel:
            matched = next(
                (
                    v
                    for v in variants
                    if (vkey and (v["id"].lower() == vkey or vkey.endswith(f"-{v['label'].lower().replace(' ', '')}")))
                    or (vlabel and v["label"].lower() == vlabel)
                ),
                None,
            )
        if matched is None:
            matched = _default_variant(variants, name, catalog_entry["price"])
        if matched is not None:
            unit_price = matched["price"] * scale
            b_price = matched.get("bulk_price")
            b_min = matched.get("bulk_min_qty")
            if b_price is not None and b_min is not None and quantity >= b_min:
                return float(round(b_price * scale, 2))
            return float(round(unit_price, 2))

    # Generated variants only trigger when buyer specifies a variant OR catalog product carries bulkPrice.
    if (vkey or vlabel) and (sku in _catalog_by_sku() or cat_slug):
        gen = _generated_variants(
            name or (catalog_entry["name"] if catalog_entry else ""),
            cat_slug or (catalog_entry["category_slug"] if catalog_entry else ""),
            unit_name or (catalog_entry["unit"] if catalog_entry else ""),
            base_price,
        )
        matched = next(
            (
                v
                for v in gen
                if (vkey and (vkey.endswith(f"-{v['suffix']}") or vkey == v["suffix"]))
                or (vlabel and v["label"].lower() == vlabel)
            ),
            None,
        )
        if matched is not None:
            def_var = _default_variant(gen, name, base_price)
            unit_price = matched["price"]
            b_price = matched.get("bulk_price")
            b_min = matched.get("bulk_min_qty")
            if (
                b_price is None
                and catalog_entry
                and catalog_entry.get("bulk_price") is not None
                and def_var is matched
            ):
                scale = (base_price / catalog_entry["price"]) if catalog_entry["price"] > 0 else 1.0
                b_price = catalog_entry["bulk_price"] * scale
                b_min = catalog_entry.get("bulk_min_qty")
            if b_price is not None and b_min is not None and quantity >= b_min:
                return float(round(b_price, 2))
            return float(round(unit_price, 2))

    # Default product bulk-tier discount (from curated catalog).
    if catalog_entry and catalog_entry.get("bulk_price") is not None and catalog_entry.get("bulk_min_qty") is not None:
        if quantity >= catalog_entry["bulk_min_qty"]:
            scale = (base_price / catalog_entry["price"]) if catalog_entry["price"] > 0 else 1.0
            return float(round(catalog_entry["bulk_price"] * scale, 2))

    return float(base_price)
