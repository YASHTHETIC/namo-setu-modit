"""Tests for security endpoints."""

from backend.app.core.middleware import RateLimitMiddleware


def _mw():
    # App instance is unused by bucket_for; place a dummy.
    return RateLimitMiddleware(app=object())


def test_rate_limit_status(client):
    response = client.get("/api/v1/security/rate-limit-status?key=test")
    assert response.status_code in (200, 401)


def test_rate_limit_buckets():
    mw = _mw()
    # Credential flows: tightest window.
    bucket, _, limit = mw.bucket_for("POST", "/api/v1/auth/login")
    assert (bucket, limit) == ("auth", 10)
    # Catalog browsing: thousands-shared-IP-friendly window.
    bucket, _, limit = mw.bucket_for("GET", "/api/v1/modit/products")
    assert (bucket, limit) == ("browse", mw.browse_rpm)
    assert limit > 1000  # a sales rush must not count browsing as abuse
    bucket, _, limit = mw.bucket_for("GET", "/api/v1/modit/products/1")
    assert (bucket, limit) == ("browse", mw.browse_rpm)
    # Everything else (writes, admin, staff): general window.
    bucket, _, limit = mw.bucket_for("POST", "/api/v1/modit/checkout")
    assert (bucket, limit) == ("general", mw.rpm)
    bucket, _, limit = mw.bucket_for("GET", "/api/v1/admin/users")
    assert (bucket, limit) == ("general", mw.rpm)
    # Prefix-spoof trap: a fake path starting with products must NOT get the
    # browse bucket.
    bucket, _, limit = mw.bucket_for("GET", "/api/v1/modit/productsfoo/bar")
    assert bucket == "general"


def test_validate_file(client):
    response = client.post("/api/v1/security/validate-file", json={"filename": "test.pdf", "file_size": 1024, "allowed_types": ["pdf", "jpg"]})
    assert response.status_code in (200, 401, 422)


def test_file_upload_permission_matrix():
    """Catalog media uploads are admin/supplier work, not buyer work:
    FILE_UPLOAD belongs to ADMIN (+SUPER_ADMIN via all) and SUPPLIER —
    never plain USER. Regression guard for the upload gate."""
    from backend.app.core.rbac import PermissionName, RoleName, has_permission

    assert has_permission(["admin"], PermissionName.FILE_UPLOAD) is True
    assert has_permission(["super_admin"], PermissionName.FILE_UPLOAD) is True
    assert has_permission(["supplier"], PermissionName.FILE_UPLOAD) is True
    assert has_permission(["user"], PermissionName.FILE_UPLOAD) is False
    assert has_permission(["support"], PermissionName.FILE_UPLOAD) is False
    assert RoleName.SUPPLIER.value not in {"super_admin", "admin", "support", "manager"}


def test_media_upload_endpoints_require_file_upload(client):
    """A plain buyer must be rejected by the FILE_UPLOAD gate before any
    file handling (422 would mean the gate is missing and validation ran)."""
    from types import SimpleNamespace

    from backend.app.api.deps import get_current_user
    from backend.app.main import app

    png = bytes.fromhex(
        "89504e470d0a1a0d0000000d49484452000000010000000108060000001f15c489"
        "0000000a49444154789c6360000000020001e221bc330000000049454e44ae426082"
    )
    buyer_user = SimpleNamespace(
        id="buyer-1",
        is_active=True,
        roles=[SimpleNamespace(name="user")],
    )

    async def override_buyer():
        return buyer_user

    prev = app.dependency_overrides.get(get_current_user)
    app.dependency_overrides[get_current_user] = override_buyer
    try:
        resp = client.post(
            "/api/v1/media/upload?media_type=image",
            files={"upload": ("qa.png", png, "image/png")},
        )
    finally:
        if prev is not None:
            app.dependency_overrides[get_current_user] = prev
        else:
            app.dependency_overrides.pop(get_current_user, None)
    assert resp.status_code == 403


def test_sanitize(client):
    response = client.post("/api/v1/security/sanitize", json={"text": "<script>alert('xss')</script>Hello"})
    assert response.status_code in (200, 401, 422)
