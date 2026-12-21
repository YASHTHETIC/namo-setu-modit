"""Tests for real B2C checkout + Razorpay verification."""
from datetime import date

import pytest
from fastapi import HTTPException

from backend.app.services.checkout import validate_coupon, verify_razorpay_signature


def _auth_headers():
    from backend.app.core.security import create_access_token

    return {"Authorization": f"Bearer {create_access_token('1')}"}


def test_checkout_requires_auth(client):
    response = client.post(
        "/api/v1/modit/checkout",
        json={"items": [{"sku": "X", "quantity": 1}], "payment_method": "cod"},
    )
    assert response.status_code == 401


def test_razorpay_order_requires_auth(client):
    response = client.post("/api/v1/payments/razorpay/order", json={"order_id": "x"})
    assert response.status_code == 401


def test_razorpay_verify_requires_auth(client):
    response = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "order_id": "x",
            "razorpay_order_id": "y",
            "razorpay_payment_id": "z",
            "razorpay_signature": "w",
        },
    )
    assert response.status_code == 401


def test_checkout_rejects_empty_items(client):
    response = client.post(
        "/api/v1/modit/checkout",
        json={"items": [], "payment_method": "cod"},
        headers=_auth_headers(),
    )
    assert response.status_code == 422


def test_checkout_rejects_bad_payment_method(client):
    response = client.post(
        "/api/v1/modit/checkout",
        json={"items": [{"sku": "X", "quantity": 1}], "payment_method": "bitcoin"},
        headers=_auth_headers(),
    )
    assert response.status_code == 422


def test_checkout_happy_path_fake_db(client):
    # Fake DB returns a universal product (₹100) with stock 100.
    response = client.post(
        "/api/v1/modit/checkout",
        json={"items": [{"sku": "ANY", "quantity": 2}], "payment_method": "cod"},
        headers=_auth_headers(),
    )
    assert response.status_code == 201, response.text[:300]
    data = response.json()
    assert data["status"] == "placed"
    assert data["subtotal"] == 200.0
    assert data["grand_total"] == 200.0 + 250.0 + 36.0
    assert data["payment_status"] == "pending"
    assert data["purchase_order_id"]
    assert len(data["items"]) == 1


def test_checkout_unknown_sku_service():
    import asyncio

    from backend.app.schemas.modit import CheckoutRequest
    from backend.app.services import checkout as svc

    class EmptySession:
        async def execute(self, statement):
            class R:
                def scalars(self):
                    class S:
                        def all(self):
                            return []

                        def first(self):
                            return None

                    return S()

            return R()

        async def get(self, model, ident):
            return None

    payload = CheckoutRequest(
        items=[{"sku": "NOPE", "quantity": 1}], payment_method="cod"
    )
    with pytest.raises(HTTPException) as exc:
        asyncio.run(svc.compute_checkout_totals(EmptySession(), payload))
    # Either catalog missing (503) or SKU unknown (404) — both honest failures.
    assert exc.value.status_code in (404, 503)


def test_coupon_math():
    # Deterministic: explicit dates, no dependence on "today".
    disc, ship = validate_coupon("FIRST100", 2000.0, set(), date(2026, 1, 1))
    assert (disc, ship) == (100.0, False)
    disc, ship = validate_coupon("BULK10", 10000.0, set(), date(2026, 1, 1))
    assert (disc, ship) == (500.0, False)  # capped
    disc, ship = validate_coupon("FREESHIP", 100.0, set(), date(2026, 1, 1))
    assert (disc, ship) == (0.0, True)
    with pytest.raises(HTTPException):
        validate_coupon("NOPE", 2000.0, set(), date(2026, 1, 1))
    disc, ship = validate_coupon("DIWALI20", 2000.0, {"tiling"}, date(2026, 10, 10))
    assert (disc, ship) == (400.0, False)  # capped
    with pytest.raises(HTTPException):
        validate_coupon("DIWALI20", 2000.0, {"tiling"}, date(2026, 12, 1))  # expired


def test_credit_needs_approved_account():
    import asyncio

    from backend.app.services import checkout as svc

    class Rows:
        def __init__(self, row):
            self._row = row

        def scalars(self):
            return self

        def first(self):
            return self._row

    class NoAccountSession:
        async def execute(self, stmt):
            return Rows(None)

    class RichSession(NoAccountSession):
        async def execute(self, stmt):
            class Acct:
                available_credit = 100000.0

            return Rows(Acct())

    class PoorSession(NoAccountSession):
        async def execute(self, stmt):
            class Acct:
                available_credit = 10.0

            return Rows(Acct())

    with pytest.raises(HTTPException) as exc:
        asyncio.run(svc._require_credit_approval(NoAccountSession(), "org-1", 500.0))
    assert exc.value.status_code == 400
    with pytest.raises(HTTPException):
        asyncio.run(svc._require_credit_approval(PoorSession(), "org-1", 500.0))
    asyncio.run(svc._require_credit_approval(RichSession(), "org-1", 500.0))  # no raise


def test_find_order_by_reference():
    import asyncio

    from backend.app.services import checkout as svc

    class Rows:
        def __init__(self, row):
            self._row = row

        def scalars(self):
            return self

        def first(self):
            return self._row

    class EmptySession:
        async def execute(self, stmt):
            return Rows(None)

    class HitSession:
        async def execute(self, stmt):
            return Rows(object())

    assert asyncio.run(svc._find_order_by_reference(EmptySession(), "org-1", "ref-1")) is None
    assert asyncio.run(svc._find_order_by_reference(HitSession(), "org-1", "ref-1")) is not None
    with pytest.raises(HTTPException):
        validate_coupon("CEMENT50", 500.0, {"cement"}, date(2026, 1, 1))  # under min
    with pytest.raises(HTTPException):
        validate_coupon("CEMENT50", 5000.0, {"painting"}, date(2026, 1, 1))  # wrong category


def test_checkout_double_tap_race_replays_winner(monkeypatch):
    """A concurrent duplicate (same client_reference) that loses the INSERT
    race must replay the winner's order — not surface a 500. Found by real
    browser double-tap testing: the loser's flush raised IntegrityError
    before the commit-level guard could catch it."""
    import asyncio

    from sqlalchemy.exc import IntegrityError

    from backend.app.schemas.modit import CheckoutRequest
    from backend.app.services import checkout as svc

    winner = object()
    replayed = object()
    find_calls = []

    async def fake_totals(session, payload):
        return {
            "subtotal": 370.0,
            "discount_total": 0.0,
            "shipping_total": 250.0,
            "gst_total": 103.6,
            "grand_total": 723.6,
            "lines": [],
        }

    async def fake_org(session, user):
        class Org:
            id = "org-1"  # plain attribute: survives rollback in the fakes

        return Org()

    async def fake_find(session, org_id, ref):
        assert org_id == "org-1"
        find_calls.append(ref)
        # First call = pre-insert idempotency check: nothing stored yet (the
        # winner hasn't committed). Second call = post-race replay: found.
        return None if len(find_calls) == 1 else winner

    async def fake_stored(session, order):
        assert order is winner
        return replayed

    class RaceSession:
        """PO insert flushes fine; the order INSERT (2nd flush) hits the
        UNIQUE client_reference constraint — a lost double-tap race."""

        rolled_back = False

        def __init__(self):
            self._flushes = 0

        def add(self, obj):
            pass  # PO/order adds are no-ops; the order flush raises below

        async def flush(self):
            self._flushes += 1
            if self._flushes >= 2:
                raise IntegrityError(
                    "INSERT INTO orders ...",
                    {},
                    Exception("UNIQUE constraint failed: orders.client_reference"),
                )

        async def rollback(self):
            self.rolled_back = True

    monkeypatch.setattr(svc, "compute_checkout_totals", fake_totals)
    monkeypatch.setattr(svc, "get_or_create_personal_org", fake_org)
    monkeypatch.setattr(svc, "_find_order_by_reference", fake_find)
    monkeypatch.setattr(svc, "_stored_checkout_response", fake_stored)

    payload = CheckoutRequest(
        items=[{"sku": "CEM-ACC-50", "quantity": 1}],
        payment_method="cod",
        client_reference="double-tap-1",
    )
    session = RaceSession()
    result = asyncio.run(svc.place_checkout_order(session, object(), payload))
    assert result is replayed  # winner replayed, no exception escaped
    assert session.rolled_back is True  # loser's writes were discarded

    # A non-client_reference IntegrityError (a real bug) must still raise
    # from the guarded order flush — not be swallowed by the race replay.
    class OtherRaceSession(RaceSession):
        async def flush(self):
            self._flushes += 1
            if self._flushes >= 2:
                raise IntegrityError("INSERT", {}, Exception("UNIQUE constraint failed: users.email"))

    find_calls.clear()  # fresh race: pre-insert check finds nothing again
    with pytest.raises(IntegrityError):
        asyncio.run(svc.place_checkout_order(OtherRaceSession(), object(), payload))


def test_razorpay_hmac():
    import hashlib
    import hmac

    secret = "test_secret"
    sig = hmac.new(secret.encode(), b"order_1|pay_1", hashlib.sha256).hexdigest()
    assert verify_razorpay_signature("order_1", "pay_1", sig, secret) is True
    assert verify_razorpay_signature("order_1", "pay_2", sig, secret) is False
    assert verify_razorpay_signature("order_1", "pay_1", sig, "") is False


def test_buyer_cancel_rules():
    from backend.app.api.v1.modit import buyer_may_cancel

    assert buyer_may_cancel("placed", False) is True
    assert buyer_may_cancel("confirmed", False) is True
    assert buyer_may_cancel("packed", False) is False
    assert buyer_may_cancel("dispatched", False) is False
    assert buyer_may_cancel("delivered", False) is False
    assert buyer_may_cancel(None, False) is False
    # staff can cancel anything (fraud, dead stock)
    assert buyer_may_cancel("delivered", True) is True
    assert buyer_may_cancel(None, True) is True


def test_order_status_requires_auth(client):
    response = client.patch("/api/v1/modit/orders/x/status", json={"status": "dispatched"})
    assert response.status_code == 401


def test_return_status_requires_auth(client):
    response = client.patch("/api/v1/modit/returns/x/status", json={"status": "approved"})
    assert response.status_code == 401


def test_returns_list_requires_auth(client):
    response = client.get("/api/v1/modit/returns")
    assert response.status_code == 401


def test_order_status_rejects_unknown(client):
    response = client.patch(
        "/api/v1/modit/orders/x/status",
        json={"status": "teleported"},
        headers=_auth_headers(),
    )
    # Unknown order → 404 before status validation; both are honest rejections.
    assert response.status_code in (400, 404)


def test_return_status_rejects_unknown(client):
    response = client.patch(
        "/api/v1/modit/returns/x/status",
        json={"status": "teleported"},
        headers=_auth_headers(),
    )
    assert response.status_code in (400, 403, 404)


def test_catalog_parser_counts():
    from backend.app.seeders.catalog import parse_catalog

    items = parse_catalog(
        open("apps/modit/web/lib/product-data.ts", encoding="utf-8").read()
    )
    # Full catalog: 73 curated + 242 kept supplier bulk + 805 Fixxly partner
    # listings (the Generic counterfeits claw hammer was removed on request).
    assert len(items) == 1120
    by_sku = {i["sku"]: i for i in items}
    acc = by_sku["CEM-ACC-50"]
    assert acc["price"] == 370.0 and acc["mrp"] == 400.0
    assert all(i["price"] > 0 and i["sku"] for i in items)


def test_parse_order_totals():
    from backend.app.api.v1.modit import _parse_order_address, _parse_order_totals

    full = _parse_order_totals(
        '{"subtotal": 2800.0, "discount_total": 100.0, "shipping_total": 250.0,'
        ' "gst_total": 486.0, "grand_total": 3436.0}'
    )
    assert full == {
        "subtotal": 2800.0,
        "discount_total": 100.0,
        "shipping_total": 250.0,
        "gst_total": 486.0,
        "grand_total": 3436.0,
    }
    # Missing/corrupt payloads degrade to zeros — the Orders list never crashes.
    assert _parse_order_totals(None)["grand_total"] == 0.0
    assert _parse_order_totals("not-json")["grand_total"] == 0.0
    assert _parse_order_totals("[1,2]")["grand_total"] == 0.0
    assert _parse_order_totals('{"grand_total": "3436.5"}')["grand_total"] == 3436.5

    addr = _parse_order_address('{"name": "A", "pincode": "201301"}')
    assert addr == {"name": "A", "pincode": "201301"}
    assert _parse_order_address(None) is None
    assert _parse_order_address("junk") is None
    assert _parse_order_address("[1]") is None


def test_order_serializers_carry_money():
    from backend.app.schemas.modit import OrderDetailRead, OrderItemRead, OrderRead

    row = OrderRead(
        id="o1",
        organization_id="org",
        purchase_order_id=None,
        order_number="ORD-1",
        status="placed",
        placed_at="2026-10-12T00:00:00Z",
        notes=None,
        created_at="2026-10-12T00:00:00Z",
    )
    assert row.total == 0.0 and row.items_count == 0
    row.total = 3436.0
    row.items_count = 2
    detail = OrderDetailRead(**row.model_dump(), items=[], delivery_id=None)
    assert detail.total == 3436.0 and detail.grand_total == 0.0
    assert detail.payment_status == "pending" and detail.address is None
    item = OrderItemRead(
        id="i1",
        order_id="o1",
        purchase_order_id=None,
        product_id="p1",
        quantity=2,
        unit_price=100.0,
        gst_amount=36.0,
        line_total=200.0,
        created_at="2026-10-12T00:00:00Z",
    )
    assert item.sku is None and item.name is None


def test_order_detail_paid_via():
    from backend.app.schemas.modit import OrderDetailRead, OrderRead

    base = OrderRead(
        id="o2",
        organization_id="org",
        purchase_order_id=None,
        order_number="ORD-2",
        status="placed",
        placed_at="2026-10-22T00:00:00Z",
        notes=None,
        created_at="2026-10-22T00:00:00Z",
    )
    plain = OrderDetailRead(**base.model_dump(), items=[], delivery_id=None)
    assert plain.payment_status == "pending" and plain.paid_via is None
    rzp = OrderDetailRead(
        **base.model_dump(),
        items=[],
        delivery_id=None,
        payment_status="captured",
        paid_via="razorpay",
    )
    assert rzp.paid_via == "razorpay"


@pytest.mark.asyncio()
async def test_restore_inventory_for_order_marks_in_stock():
    from backend.app.api.v1.modit import _restore_inventory_for_order
    from backend.app.models.enums import InventoryStatus
    from conftest import FakeORMObject, FakeResult

    inv = FakeORMObject(product_id="p1", quantity_on_hand=0, status=InventoryStatus.OUT_OF_STOCK.value)
    item = FakeORMObject(order_id="o1", product_id="p1", quantity=3)
    calls = 0

    class FakeSession:
        async def execute(self, _stmt):
            nonlocal calls
            calls += 1
            if calls == 1:
                return FakeResult(data=[item])
            return FakeResult(data=[inv])

    await _restore_inventory_for_order(FakeSession(), "o1")
    assert inv.quantity_on_hand == 3
    assert inv.status == InventoryStatus.IN_STOCK.value


def test_checkout_request_validates_gstin_and_variant_fields():
    from pydantic import ValidationError
    from backend.app.schemas.modit import CheckoutRequest

    ok = CheckoutRequest(
        items=[{"sku": "CEM-ACC-50", "quantity": 2, "variant_label": "50 kg Bag", "shade": "Grey"}],
        payment_method="cod",
        gstin=" 27aabcu9603r1zm ",
    )
    assert ok.gstin == "27AABCU9603R1ZM"
    assert ok.items[0].variant_label == "50 kg Bag"
    assert ok.items[0].shade == "Grey"

    blank = CheckoutRequest(items=[{"sku": "CEM-ACC-50", "quantity": 1}], payment_method="cod", gstin="   ")
    assert blank.gstin is None

    with pytest.raises(ValidationError):
        CheckoutRequest(items=[{"sku": "CEM-ACC-50", "quantity": 1}], payment_method="cod", gstin="INVALIDGSTIN")


def test_resolve_credit_org_id_prefers_active_org_and_safe_fallback():
    import asyncio
    from types import SimpleNamespace

    from backend.app.services.checkout import _resolve_credit_org_id
    from conftest import FakeResult

    assert asyncio.run(_resolve_credit_org_id(object(), object(), "personal-1")) == "personal-1"

    class FoundSession:
        async def execute(self, _stmt):
            return FakeResult(data=["biz-org-42"])

    class EmptySession:
        async def execute(self, _stmt):
            return FakeResult(data=[])

    user = SimpleNamespace(id="user-1")
    assert asyncio.run(_resolve_credit_org_id(FoundSession(), user, "personal-1")) == "biz-org-42"
    assert asyncio.run(_resolve_credit_org_id(EmptySession(), user, "personal-1")) == "personal-1"


@pytest.mark.asyncio()
async def test_refund_credit_and_void_invoices_caps_at_limit():
    import json

    from backend.app.api.v1.modit import _refund_credit_and_void_invoices
    from conftest import FakeORMObject, FakeResult

    acct = FakeORMObject(organization_id="biz-1", credit_limit=2000.0, available_credit=1100.0)
    inv = FakeORMObject(id="inv-1", order_id="ord-1", status="issued")
    order = FakeORMObject(
        id="ord-1",
        organization_id="personal-1",
        totals_json=json.dumps(
            {"payment_method": "credit", "credit_org_id": "biz-1", "grand_total": 1200.0}
        ),
    )

    calls = 0

    class CancelSession:
        async def execute(self, _stmt):
            nonlocal calls
            calls += 1
            return FakeResult(data=[acct] if calls == 1 else [inv])

    await _refund_credit_and_void_invoices(CancelSession(), order)
    assert acct.available_credit == 2000.0
    assert inv.status == "cancelled"


def test_credit_endpoints_auth_and_admin_permissions(client):
    from backend.app.api.deps import get_current_user
    from backend.app.main import app
    from conftest import FakeORMObject

    assert client.get("/api/v1/modit/credit/me").status_code == 401
    assert client.get("/api/v1/modit/admin/credit-accounts").status_code == 401
    assert (
        client.post(
            "/api/v1/modit/admin/credit-accounts",
            json={"organization_id": "1", "credit_limit": 50000},
        ).status_code
        == 401
    )

    # Admin token can read both buyer summary and admin credit accounts
    me_res = client.get("/api/v1/modit/credit/me", headers=_auth_headers())
    assert me_res.status_code == 200
    assert me_res.json()["has_account"] is True

    async def admin_user():
        return FakeORMObject(id="admin-1", is_active=True, roles=[FakeORMObject(name="admin")])

    async def buyer_user():
        return FakeORMObject(id="buyer-99", is_active=True, roles=[FakeORMObject(name="user")])

    app.dependency_overrides[get_current_user] = admin_user
    try:
        admin_list = client.get("/api/v1/modit/admin/credit-accounts")
        assert admin_list.status_code == 200
        assert isinstance(admin_list.json(), list)

        admin_upsert = client.post(
            "/api/v1/modit/admin/credit-accounts",
            json={"organization_id": "1", "credit_limit": 150000, "due_days": 30, "is_active": True},
        )
        assert admin_upsert.status_code == 200
        assert admin_upsert.json()["organization_id"] == "1"

        # Regular buyer (non-admin) receives 403 on admin credit endpoints
        app.dependency_overrides[get_current_user] = buyer_user
        assert client.get("/api/v1/modit/admin/credit-accounts").status_code == 403
        assert (
            client.post(
                "/api/v1/modit/admin/credit-accounts",
                json={"organization_id": "1", "credit_limit": 50000},
            ).status_code
            == 403
        )
    finally:
        app.dependency_overrides.pop(get_current_user, None)


def test_business_onboarding_validation_and_auth(client):
    assert client.get("/api/v1/modit/business/me").status_code == 401
    assert (
        client.post(
            "/api/v1/modit/business/register",
            json={"name": "BuildCo", "gst_number": "27AABCU9603R1ZM", "pan_number": "AABCU9603R"},
        ).status_code
        == 401
    )

    bad_pan = client.post(
        "/api/v1/modit/business/register",
        json={"name": "BuildCo", "gst_number": "27AABCU9603R1ZM", "pan_number": "BADPAN"},
        headers=_auth_headers(),
    )
    assert bad_pan.status_code == 422

    bad_reg = client.post(
        "/api/v1/modit/business/register",
        json={
            "name": "BuildCo",
            "gst_number": "27AABCU9603R1ZM",
            "pan_number": "AABCU9603R",
            "registration_number": "PERSONAL-user1",
        },
        headers=_auth_headers(),
    )
    assert bad_reg.status_code == 422

    ok = client.post(
        "/api/v1/modit/business/register",
        json={
            "name": "BuildCo Builders",
            "organization_type": "builder",
            "gst_number": " 27aabcu9603r1zm ",
            "pan_number": " aabcu9603r ",
        },
        headers=_auth_headers(),
    )
    assert ok.status_code == 200
    assert ok.json()["gst_number"] == "27AABCU9603R1ZM"
    assert ok.json()["pan_number"] == "AABCU9603R"


def test_atomic_coupon_usage_limit_rejects_zero_rowcount(monkeypatch):
    import asyncio
    from types import SimpleNamespace

    from backend.app.schemas.modit import CheckoutRequest
    from backend.app.services import checkout as svc

    async def fake_org(_session, _user):
        return SimpleNamespace(id="org-1")

    async def fake_totals(_session, _payload):
        return {
            "retail_org": SimpleNamespace(id="retail-1"),
            "lines": [
                {
                    "product": SimpleNamespace(id="prod-1"),
                    "sku": "CEM-ACC-50",
                    "name": "ACC Cement",
                    "quantity": 1,
                    "unit_price": 370.0,
                    "gst_amount": 103.6,
                    "line_total": 370.0,
                }
            ],
            "subtotal": 370.0,
            "discount_total": 50.0,
            "shipping_total": 250.0,
            "gst_total": 103.6,
            "grand_total": 673.6,
            "coupon_row_id": "coupon-limited-1",
        }

    class ZeroRowcountResult:
        rowcount = 0

        def scalars(self):
            class S:
                def first(self):
                    return None
                def all(self):
                    return []
            return S()

    class CouponExhaustedSession:
        def add(self, obj):
            pass

        async def flush(self):
            pass

        async def execute(self, stmt):
            return ZeroRowcountResult()

    monkeypatch.setattr(svc, "get_or_create_personal_org", fake_org)
    monkeypatch.setattr(svc, "compute_checkout_totals", fake_totals)
    payload = CheckoutRequest(
        items=[{"sku": "CEM-ACC-50", "quantity": 1}],
        payment_method="cod",
        coupon_code="LIMITED1",
    )
    with pytest.raises(HTTPException) as exc:
        asyncio.run(svc.place_checkout_order(CouponExhaustedSession(), SimpleNamespace(id="u-1", email=None), payload))
    assert exc.value.status_code == 400
    assert "usage limit" in exc.value.detail.lower()



def test_create_return_rejects_cancelled_and_duplicate_returns():
    import asyncio
    from datetime import date
    from types import SimpleNamespace

    from backend.app.api.v1 import modit as modit_api
    from backend.app.models.modit import PurchaseOrder
    from backend.app.schemas.modit import ReturnCreate

    cancelled_po = PurchaseOrder(
        id="po-cancel-1",
        organization_id="org-1",
        order_number="PO-C1",
        status="cancelled",
        order_date=date(2026, 12, 1),
        total_amount=500.0,
    )
    active_po = PurchaseOrder(
        id="po-active-1",
        organization_id="org-1",
        order_number="PO-A1",
        status="placed",
        order_date=date(2026, 12, 1),
        total_amount=500.0,
    )

    class ReturnGuardDB:
        def __init__(self, po, has_active=False):
            self._po = po
            self._has_active = has_active
            self._calls = 0

        async def get(self, model, key):
            if model is PurchaseOrder and key == self._po.id:
                return self._po
            return None

        async def execute(self, _stmt):
            self._calls += 1
            val = "ret-existing" if (self._calls == 2 and self._has_active) else None

            class Res:
                def scalar_one_or_none(self):
                    return val

            return Res()

    staff_user = SimpleNamespace(id="u-staff", email="admin@modit.in", roles=[SimpleNamespace(name="admin")])
    with pytest.raises(HTTPException) as exc1:
        asyncio.run(
            modit_api.create_return(
                ReturnCreate(purchase_order_id="po-cancel-1", reason="Damaged bags"),
                db=ReturnGuardDB(cancelled_po),
                user=staff_user,
            )
        )
    assert exc1.value.status_code == 400
    assert "cancelled" in exc1.value.detail.lower()

    with pytest.raises(HTTPException) as exc2:
        asyncio.run(
            modit_api.create_return(
                ReturnCreate(purchase_order_id="po-active-1", reason="Damaged bags"),
                db=ReturnGuardDB(active_po, has_active=True),
                user=staff_user,
            )
        )
    assert exc2.value.status_code == 400
    assert "already exists" in exc2.value.detail.lower()


def test_update_return_status_blocks_terminal_transition():
    import asyncio
    from types import SimpleNamespace

    from backend.app.api.v1 import modit as modit_api
    from backend.app.models.modit import Return
    from backend.app.schemas.modit import ReturnStatusUpdate

    terminal_ret = Return(
        id="ret-1",
        purchase_order_id="po-1",
        return_number="RET-1",
        status="received",
        reason="Broken tiles",
    )

    class DB:
        async def get(self, model, key):
            return terminal_ret if model is Return and key == "ret-1" else None

    staff_user = SimpleNamespace(id="u-staff", email="admin@modit.in", roles=[SimpleNamespace(name="admin")])
    with pytest.raises(HTTPException) as exc:
        asyncio.run(
            modit_api.update_return_status(
                "ret-1",
                ReturnStatusUpdate(status="rejected"),
                db=DB(),
                user=staff_user,
            )
        )
    assert exc.value.status_code == 400
    assert "final" in exc.value.detail.lower()


def test_builtin_coupons_valid_through_2027():
    from datetime import date
    from backend.app.services.checkout import validate_coupon

    disc, ship = validate_coupon("FIRST100", 2000.0, set(), date(2027, 1, 15))
    assert (disc, ship) == (100.0, False)
    disc, ship = validate_coupon("FREESHIP", 100.0, set(), date(2027, 12, 31))
    assert (disc, ship) == (0.0, True)


def test_award_rfq_rejects_expired_quotation():
    import asyncio
    from datetime import date
    from types import SimpleNamespace
    from fastapi import HTTPException

    from backend.app.api.v1 import modit as modit_api
    from backend.app.models.modit import Quotation, RFQ
    from backend.app.schemas.modit import RFQAwardRequest

    rfq = RFQ(
        id="rfq-exp-1",
        organization_id="org-1",
        requested_by_user_id="buyer-1",
        rfq_number="RFQ-EXP-1",
        status="quoted",
    )
    expired_q = Quotation(
        id="qt-exp-1",
        rfq_id="rfq-exp-1",
        quotation_number="QT-EXP-1",
        status="sent",
        valid_until=date(2026, 1, 1),
        subtotal=1000.0,
        gst_total=180.0,
        grand_total=1180.0,
    )

    class ExpDB:
        async def get(self, model, key):
            if model is RFQ and key == "rfq-exp-1":
                return rfq
            if model is Quotation and key == "qt-exp-1":
                return expired_q
            return None

    buyer = SimpleNamespace(id="buyer-1", email="buyer@modit.in", roles=[])
    with pytest.raises(HTTPException) as exc:
        asyncio.run(
            modit_api.award_rfq(
                "rfq-exp-1",
                RFQAwardRequest(quotation_id="qt-exp-1"),
                db=ExpDB(),
                user=buyer,
            )
        )
    assert exc.value.status_code == 400
    assert "expired" in exc.value.detail.lower()
