"""Server-authoritative pricing guards.

The checkout pricer regex-parses the frontend's static catalog
(product-data.ts). These tests fail loudly if that file's format drifts
or if any product's default-variant price diverges from its base price
(displayed price must equal charged price for every SKU).
"""

from types import SimpleNamespace

from backend.app.services.catalog_pricing import (
    _catalog_by_sku,
    resolve_checkout_unit_price,
)


def _fake_product(entry):
    return SimpleNamespace(
        sku=entry["sku"],
        name=entry["name"],
        list_price=float(entry["price"]),
    )


def test_catalog_parser_finds_full_catalog():
    catalog = _catalog_by_sku()
    assert len(catalog) >= 1000, f"parser found only {len(catalog)} SKUs — catalog format drift?"


def test_every_sku_resolves_to_its_catalog_price_at_qty_1():
    catalog = _catalog_by_sku()
    mismatches = []
    for sku, entry in catalog.items():
        got = resolve_checkout_unit_price(_fake_product(entry), 1.0, None, None)
        if abs(got - float(entry["price"])) > 0.01:
            mismatches.append((sku, entry["price"], got))
    assert mismatches == [], f"default-price mismatches: {mismatches[:10]}"


def test_explicit_variant_products_have_representative_at_base_price():
    catalog = _catalog_by_sku()
    explicit = {s: e for s, e in catalog.items() if e.get("variants")}
    assert explicit, "expected the curated explicit-variant products to parse"
    for sku, entry in explicit.items():
        prices = [float(v["price"]) for v in entry["variants"]]
        assert any(abs(p - float(entry["price"])) < 0.5 for p in prices), (
            f"{sku}: no variant priced at base {entry['price']} (variants: {prices})"
        )
