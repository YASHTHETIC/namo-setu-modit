"""Tests for MODIT API endpoints."""
import pytest


def test_list_products(client):
    """Test listing products."""
    response = client.get("/api/v1/modit/products")
    assert response.status_code == 200
    data = response.json()
    assert "items" in data
    assert "page" in data
    assert "total" in data


def test_list_categories(client):
    """Test listing categories."""
    response = client.get("/api/v1/modit/categories")
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert data and isinstance(data[0].get("product_count"), int)


def test_get_product_detail_never_500s_on_partial_data(client):
    """Detail must serialize even when relations are missing (no lazy-load trap)."""
    response = client.get("/api/v1/modit/products/some-id")
    assert response.status_code == 200
    data = response.json()
    assert data["id"]
    assert isinstance(data.get("images"), list)


def test_get_product_or_404_falls_back_to_slug():
    """Storefront URLs are slug-based (/products/acc-cement-50kg) while admin
    links carry UUIDs — the lookup must accept both. Without the slug
    fallback every PDP 404s and silently renders stale static data."""
    import asyncio

    from fastapi import HTTPException

    from backend.app.services.modit import get_product_or_404

    product = object()

    class _Result:
        def __init__(self, value):
            self._value = value

        def scalar_one_or_none(self):
            return self._value

    class _Session:
        """First execute (id lookup) misses; second (slug lookup) hits."""

        def __init__(self, id_hit: bool):
            self.calls = 0
            self._id_hit = id_hit

        async def execute(self, stmt):
            self.calls += 1
            if self.calls == 1:
                return _Result(product if self._id_hit else None)
            return _Result(product)

    # UUID hit: one query, no slug fallback.
    by_id = _Session(id_hit=True)
    assert asyncio.run(get_product_or_404(by_id, "8fdce630-a7a9")) is product
    assert by_id.calls == 1

    # Slug hit: id lookup misses, slug lookup finds it.
    by_slug = _Session(id_hit=False)
    assert asyncio.run(get_product_or_404(by_slug, "acc-cement-50kg")) is product
    assert by_slug.calls == 2

    # Neither matches: 404.
    class _MissSession(_Session):
        async def execute(self, stmt):
            return _Result(None)

    with pytest.raises(HTTPException) as exc:
        asyncio.run(get_product_or_404(_MissSession(id_hit=False), "nope"))
    assert exc.value.status_code == 404


def test_list_suppliers(client):
    """Supplier directory is internal: login required."""
    response = client.get("/api/v1/modit/suppliers")
    assert response.status_code == 401


def test_list_rfqs(client):
    """RFQ list is internal: login required."""
    response = client.get("/api/v1/modit/rfq")
    assert response.status_code == 401


def test_list_orders(client):
    """Test listing orders."""
    response = client.get("/api/v1/modit/orders")
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)


def test_list_projects(client):
    """Project list is internal: login required."""
    response = client.get("/api/v1/modit/projects")
    assert response.status_code == 401


def test_list_inventory(client):
    """Inventory list is internal: login required."""
    response = client.get("/api/v1/modit/inventory")
    assert response.status_code == 401


def test_inventory_alerts(client):
    """Inventory alerts are internal: login required."""
    response = client.get("/api/v1/modit/inventory/alerts")
    assert response.status_code == 401


def test_inventory_analytics(client):
    """Inventory analytics are internal: login required."""
    response = client.get("/api/v1/modit/inventory/analytics")
    assert response.status_code == 401


def test_smart_reorder_requires_login(client):
    """Smart reorder is staff-only: anonymous callers get 401, never 404."""
    response = client.post(
        "/api/v1/modit/ai/smart-reorder",
        json={"organization_id": "00000000-0000-0000-0000-000000000000"},
    )
    assert response.status_code == 401


def test_smart_reorder_suggestions_logic():
    """Suggestions top low lines up to 4x reorder level (min 10), healthy
    lines are excluded, urgency + estimates are exact."""
    import asyncio

    from backend.app.services.modit import get_smart_reorder_suggestions

    class _Row:
        def __init__(self, on_hand, reserved, reorder_level, price):
            self.quantity_on_hand = on_hand
            self.reserved_quantity = reserved
            self.reorder_level = reorder_level
            self.product_id = "prod-1"
            self.warehouse_id = "wh-1"
            self.product = type(
                "P", (), {"name": "ACC Cement 50kg", "sku": "CEM-ACC-50", "list_price": price}
            )()

    class _Session:
        def __init__(self, rows):
            self._rows = rows

        async def execute(self, stmt):
            rows = self._rows

            class _Result:
                def scalars(self):
                    return self

                def all(self):
                    return rows

            return _Result()

    rows = [
        _Row(on_hand=0, reserved=0, reorder_level=5, price=370),   # critical -> 20 x 370
        _Row(on_hand=100, reserved=0, reorder_level=10, price=50),  # healthy -> excluded
        _Row(on_hand=3, reserved=1, reorder_level=5, price=100),    # high -> 18 x 100
    ]
    result = asyncio.run(get_smart_reorder_suggestions(_Session(rows), "org-1"))

    suggestions = result["reorder_suggestions"]
    assert len(suggestions) == 2
    assert suggestions[0]["urgency"] == "critical"
    assert suggestions[0]["suggested_quantity"] == 20
    assert suggestions[0]["estimated_cost"] == 7400
    assert suggestions[1]["urgency"] == "high"
    assert suggestions[1]["suggested_quantity"] == 18
    assert suggestions[1]["available_quantity"] == 2
    assert result["total_estimated_cost"] == 9200
    assert result["urgency_levels"] == ["critical", "high"]


def test_search_products_slim_rows_strip_heavy_fields():
    """Slim rows keep exactly what card mapping reads and drop the weight:
    no spec JSON/UUID refs, nested brand/category/unit/gst reduced to
    name/slug/code/rate, images reduced to url+order flags."""
    import asyncio

    from backend.app.services.modit import search_products

    def obj(**kw):
        return type("O", (), kw)()

    product = obj(
        id="p1",
        sku="CEM-ACC-50",
        slug="acc-cement-50kg",
        name="ACC Cement 50kg",
        description="x" * 500,
        list_price=370.0,
        mrp=400.0,
        is_active=True,
        brand=obj(name="ACC", slug="acc"),
        category=obj(name="Cement", slug="cement"),
        sub_category=None,
        unit=obj(name="Bag (50 kg)", code="BAG", symbol=None),
        gst=obj(rate_percent=28.0, code="GST 28%"),
        images=[obj(is_primary=True, sort_order=0, media=obj(url="/products/cement/ACC Cement.png"))],
        inventory=[obj(quantity_on_hand=4999)],
    )

    class _Result:
        def __init__(self, kind):
            self._kind = kind

        def scalar(self):
            return 1

        def scalars(self):
            return self

        def all(self):
            if self._kind == "main":
                return [product]
            if self._kind == "agg":
                return [("p1", 4999)]
            return []

    class _Session:
        def __init__(self):
            self.calls = 0

        async def execute(self, stmt):
            self.calls += 1
            kind = {1: "count", 2: "main"}.get(self.calls, "agg")
            return _Result(kind)

    items, total, _ = asyncio.run(search_products(_Session(), slim=True))
    assert total == 1
    row = items[0]
    assert set(row.keys()) == {
        "id", "sku", "slug", "name", "description", "list_price", "mrp",
        "is_active", "stock_units", "brand", "category", "sub_category",
        "unit", "gst", "images",
    }
    assert row["brand"] == {"name": "ACC", "slug": "acc"}
    assert row["category"] == {"name": "Cement", "slug": "cement"}
    assert row["gst"] == {"rate_percent": 28.0, "code": "GST 28%"}
    assert row["images"] == [{"url": "/products/cement/ACC Cement.png", "is_primary": True, "sort_order": 0}]
    assert row["sub_category"] is None
    assert row["stock_units"] == 4999


def test_analytics_summary(client):
    """Test MODIT analytics summary - requires admin auth, so expect 401."""
    response = client.get("/api/v1/modit/analytics/summary")
    assert response.status_code == 401


def test_ai_endpoints_removed(client):
    """The temple-era AI endpoints were removed — routes must not exist."""
    response = client.post(
        "/api/v1/modit/ai/material-recommendation",
        json={"project_type": "residential", "budget": 1000000, "requirements": "Cement and steel"},
    )
    assert response.status_code == 404


def test_seed_catalog_requires_staff(client):
    """One-click seeding is staff-only."""
    response = client.post("/api/v1/modit/admin/seed-catalog")
    assert response.status_code == 401


def test_category_endpoints_require_staff(client):
    assert client.post("/api/v1/modit/categories", json={"name": "X", "slug": "x"}).status_code == 401
    assert client.patch("/api/v1/modit/categories/x", json={"name": "Y"}).status_code == 401
    assert client.post("/api/v1/modit/subcategories", json={"category_id": "c", "name": "X", "slug": "x"}).status_code == 401
    assert client.patch("/api/v1/modit/subcategories/x", json={"name": "Y"}).status_code == 401


def test_product_mutations_are_staff_gated():
    """Catalog deletes/patches must carry an auth dependency (no silent mass wipes)."""
    from backend.app.main import app

    hits = 0
    for route in app.routes:
        if getattr(route, "path", "") == "/api/v1/modit/products/{product_id}":
            dependant = getattr(route, "dependant", None)
            if getattr(dependant, "dependencies", None):
                hits += 1
    assert hits >= 2, "PATCH + DELETE /products/{id} must be staff-gated"


def test_category_update_schema():
    from backend.app.schemas.modit import CategoryUpdate, SubCategoryUpdate

    assert CategoryUpdate().model_dump(exclude_unset=True) == {}
    assert CategoryUpdate(name="Cement").model_dump(exclude_unset=True) == {"name": "Cement"}
    assert SubCategoryUpdate(is_active=False).model_dump(exclude_unset=True) == {"is_active": False}


def test_cart_endpoints_require_auth(client):
    """Server cart is per-buyer: every route needs login."""
    assert client.get("/api/v1/modit/cart/items").status_code == 401
    assert client.post("/api/v1/modit/cart/items", json={"product_id": "x", "quantity": 1}).status_code == 401
    assert client.patch("/api/v1/modit/cart/items/x", json={"quantity": 2}).status_code == 401
    assert client.delete("/api/v1/modit/cart/items/x").status_code == 401
    assert client.delete("/api/v1/modit/cart").status_code == 401
    assert client.post("/api/v1/modit/cart/merge", json={"items": []}).status_code == 401


def test_cart_variant_key():
    from backend.app.api.v1.modit import _cart_variant_key

    assert _cart_variant_key(None) == ""
    assert _cart_variant_key("  ") == ""
    assert _cart_variant_key("v-123") == "v-123"


def test_cart_schemas_reject_bad_quantities():
    import pytest
    from pydantic import ValidationError

    from backend.app.schemas.modit import CartItemUpsert, CartQuantityUpdate

    with pytest.raises(ValidationError):
        CartItemUpsert(product_id="p", quantity=0)
    with pytest.raises(ValidationError):
        CartQuantityUpdate(quantity=0)
    assert CartItemUpsert(product_id="p", quantity=2).variant_key is None
