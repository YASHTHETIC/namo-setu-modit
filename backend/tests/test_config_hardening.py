"""Production config fail-fast hardening (Phase 2).

Booting production with placeholder JWT secret, default local DB
credentials, OTP-to-logs, or empty CORS must crash loudly instead of
shipping silently unsafe.
"""


def test_production_rejects_placeholder_jwt():
    import pytest
    from pydantic import ValidationError

    from backend.app.core.config import Settings

    with pytest.raises(ValidationError):
        Settings(
            environment="production",
            jwt_secret_key="change-me",
            database_url="postgresql+asyncpg://modit:realpassword@db.internal:5432/modit",
            backend_cors_origins=["https://modit.in"],
        )


def test_production_rejects_short_jwt():
    import pytest
    from pydantic import ValidationError

    from backend.app.core.config import Settings

    with pytest.raises(ValidationError):
        Settings(
            environment="production",
            jwt_secret_key="short-secret",
            database_url="postgresql+asyncpg://modit:realpassword@db.internal:5432/modit",
            backend_cors_origins=["https://modit.in"],
        )


def test_production_rejects_default_db_url():
    import pytest
    from pydantic import ValidationError

    from backend.app.core.config import Settings

    with pytest.raises(ValidationError):
        Settings(
            environment="production",
            jwt_secret_key="x" * 48,
            backend_cors_origins=["https://modit.in"],
        )


def test_production_rejects_otp_debug_and_empty_cors():
    import pytest
    from pydantic import ValidationError

    from backend.app.core.config import Settings

    base = {
        "environment": "production",
        "jwt_secret_key": "x" * 48,
        "database_url": "postgresql+asyncpg://modit:realpassword@db.internal:5432/modit",
    }
    with pytest.raises(ValidationError):
        Settings(**base, backend_cors_origins=["https://modit.in"], otp_debug_to_logs=True)
    with pytest.raises(ValidationError):
        Settings(**base, backend_cors_origins=[])


def test_production_accepts_strong_config():
    from backend.app.core.config import Settings

    s = Settings(
        environment="production",
        jwt_secret_key="x" * 48,
        database_url="postgresql+asyncpg://modit:realpassword@db.internal:5432/modit",
        backend_cors_origins=["https://modit.in"],
    )
    assert s.environment == "production"


def test_production_demo_login_is_explicit_opt_in():
    # Owner opt-in: ENABLE_DEMO_LOGIN=true must boot in production (it is a
    # deliberate testing switch, unlike otp_debug_to_logs which stays banned),
    # and must default off.
    from backend.app.core.config import Settings

    base = {
        "environment": "production",
        "jwt_secret_key": "x" * 48,
        "database_url": "postgresql+asyncpg://modit:realpassword@db.internal:5432/modit",
        "backend_cors_origins": ["https://modit.in"],
    }
    assert Settings(**base).enable_demo_login is False
    assert Settings(**base, enable_demo_login=True).enable_demo_login is True


def test_development_still_boots_with_defaults():
    from backend.app.core.config import Settings

    s = Settings(environment="development")
    assert s.jwt_secret_key == "change-me"
