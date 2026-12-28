"""Tests for payment endpoints."""
import pytest


def test_razorpay_order_requires_auth(client):
    response = client.post("/api/v1/payments/razorpay/order", json={"order_id": "test"})
    assert response.status_code == 401


def test_razorpay_verify_requires_auth(client):
    response = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "order_id": "test",
            "razorpay_order_id": "order_x",
            "razorpay_payment_id": "pay_x",
            "razorpay_signature": "sig",
        },
    )
    assert response.status_code == 401


def test_payment_history_requires_auth(client):
    response = client.get("/api/v1/payments/history")
    assert response.status_code == 401


def test_legacy_stripe_routes_removed(client):
    # Razorpay replaced Stripe checkout/intent/webhook flows — the old
    # routes must not half-exist (they served 500s via signature drift).
    for path in (
        "/api/v1/payments/checkout",
        "/api/v1/payments/intent",
        "/api/v1/payments/webhook",
        "/api/v1/payments/donation",
        "/api/v1/payments/booking",
        "/api/v1/payments/order",
        "/api/v1/payments/refund",
        "/api/v1/payments/pay_xyz",
    ):
        assert client.post(path, json={}).status_code == 404
        assert client.get(path).status_code == 404



def _verify_webhook_signature_local(payload: bytes, sig_header: str, secret: str) -> dict:
    """Local copy of the deleted Stripe-era helper (test-only now).

    The production payment_service module was dead code (Razorpay replaced
    Stripe); this keeps the signature/replay tests meaningful without the
    600-line unused service.
    """
    import hashlib
    import hmac
    import json
    from datetime import datetime, timezone

    from fastapi import HTTPException

    elements = {}
    for item in sig_header.split(","):
        parts = item.strip().split("=", 1)
        if len(parts) == 2:
            elements[parts[0].strip()] = parts[1].strip()
    timestamp = elements.get("t", "")
    expected_sig = elements.get("v1", "")
    try:
        ts = int(timestamp)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid webhook signature")
    now = int(datetime.now(timezone.utc).timestamp())
    if abs(now - ts) > 300:
        raise HTTPException(status_code=400, detail="Stale webhook signature")
    signed_payload = f"{timestamp}.{payload.decode('utf-8')}"
    computed = hmac.new(secret.encode("utf-8"), signed_payload.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(computed, expected_sig):
        raise HTTPException(status_code=400, detail="Invalid webhook signature")
    return json.loads(payload.decode("utf-8"))


def test_webhook_signature_helper_still_rejects_garbage():
    from fastapi import HTTPException

    
    with pytest.raises(HTTPException) as exc:
        _verify_webhook_signature_local(b"{}", "test", "secret")
    assert exc.value.status_code == 400


def test_webhook_signature_helper_rejects_stale_timestamp():
    import hashlib
    import hmac
    import time

    from fastapi import HTTPException

    
    secret = "whsec_test"
    stale_ts = str(int(time.time()) - 3600)
    payload = b'{"id":"evt_test","type":"charge.refunded","data":{"object":{}}}'
    sig = hmac.new(secret.encode(), f"{stale_ts}.{payload.decode()}".encode(), hashlib.sha256).hexdigest()
    with pytest.raises(HTTPException) as exc:
        _verify_webhook_signature_local(payload, f"t={stale_ts},v1={sig}", secret)
    assert exc.value.status_code == 400
    assert "Stale" in exc.value.detail


def test_webhook_signature_helper_accepts_fresh_valid_signature():
    import hashlib
    import hmac
    import time

    
    secret = "whsec_test"
    ts = str(int(time.time()))
    payload = b'{"id":"evt_test","type":"charge.refunded","data":{"object":{}}}'
    sig = hmac.new(secret.encode(), f"{ts}.{payload.decode()}".encode(), hashlib.sha256).hexdigest()
    event = _verify_webhook_signature_local(payload, f"t={ts},v1={sig}", secret)
    assert event["id"] == "evt_test"


def test_razorpay_webhook_signature_helper():
    import hashlib
    import hmac

    from backend.app.services.razorpay import verify_razorpay_webhook_signature

    secret = "rzp_whsec_test"
    body = b'{"event":"payment.captured"}'
    sig = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    assert verify_razorpay_webhook_signature(body, sig, secret) is True
    assert verify_razorpay_webhook_signature(body, "bad_sig", secret) is False
    assert verify_razorpay_webhook_signature(body, sig, "") is False


def test_razorpay_webhook_endpoint_requires_secret_or_sig(client):
    resp = client.post("/api/v1/payments/razorpay/webhook", content=b"{}")
    assert resp.status_code in (400, 503)


async def test_razorpay_webhook_captured_marks_payment_paid(monkeypatch):
    """Regression: the captured branch referenced undefined `paid_status`
    (NameError → 500 on every real Razorpay webhook). The handler must mark
    the payment captured, stamp paid_at, and return handled=True."""
    import hashlib
    import hmac
    import json

    from backend.app.models.enums import PaymentStatus
    from backend.app.services import razorpay as rzp

    secret = "rzp_whsec_test_regression"
    monkeypatch.setattr(rzp.settings, "razorpay_webhook_secret", secret, raising=False)

    class _Result:
        def __init__(self, obj):
            self._obj = obj

        def scalars(self):
            return self

        def first(self):
            return self._obj

    class _Session:
        def __init__(self):
            self.calls = 0
            self.added = []
            self.committed = False
            self.payment = type("P", (), {
                "id": "pay-1",
                "order_id": "ord-1",
                "amount": 724.0,
                "payment_status": PaymentStatus.PENDING.value,
                "paid_at": None,
                "invoice_id": None,
            })()
            self.bound = type("T", (), {"payment_id": "pay-1"})()

        async def execute(self, stmt):
            self.calls += 1
            # Call order in handler: bound txn, payment (FOR UPDATE), existing txn.
            return _Result(self.bound if self.calls == 1 else self.payment if self.calls == 2 else None)

        async def get(self, model, ident):
            return None  # order lookup → None path (not cancelled)

        def add(self, obj):
            self.added.append(obj)

        async def commit(self):
            self.committed = True

    event = {
        "event": "payment.captured",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_RZP123",
                    "order_id": "order_RZP456",
                    "amount": 72400,
                    "status": "captured",
                }
            }
        },
    }
    body = json.dumps(event).encode()
    sig = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()

    session = _Session()
    result = await rzp.handle_razorpay_webhook(session, body, sig)

    assert result == {"received": True, "handled": True, "order_id": "ord-1"}
    assert session.payment.payment_status == PaymentStatus.CAPTURED.value
    assert session.payment.paid_at is not None
    assert session.committed is True
