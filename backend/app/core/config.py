from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

# Load repo-root .env even when commands run from backend/ (e.g. seeders, alembic).
_ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    app_name: str = "MODIT"
    environment: str = "development"
    log_level: str = "INFO"
    api_v1_prefix: str = "/api/v1"
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/app"
    redis_url: str = "redis://localhost:6379/0"
    jwt_secret_key: str = "change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 30
    password_reset_token_expire_minutes: int = 30
    email_verification_token_expire_minutes: int = 1440
    max_sessions_per_user: int = 5
    storage_root: str = "storage"
    # Hard cap for any single uploaded file (product/customer media).
    max_upload_bytes: int = 5 * 1024 * 1024
    # First-staff bootstrap: this login email auto-gets super_admin on
    # register/login. Unset = disabled. Set once on the server, then remove.
    bootstrap_admin_email: str | None = None
    # Phone-OTP login: generic SMS gateway (POST {phone, code, sender}).
    # Unset gateway = OTP cannot send; OTP_DEBUG_TO_LOGS prints codes to
    # server logs for internal testing only (never to the client).
    sms_gateway_url: str | None = None
    sms_api_key: str | None = None
    sms_sender: str = "MODIT"
    otp_debug_to_logs: bool = False
    # Owner opt-in (server .env only): allow the fixed demo OTP numbers
    # (9999900001/9999900000 + code 123456) in production for team testing.
    # Default off — demo OTP stays disabled on live until explicitly set.
    enable_demo_login: bool = False
    # Unexpected-500 alerting: a Discord/Slack-style webhook that receives a
    # message whenever the API logs a 500 (see app/services/alerting.py).
    # Unset = disabled. Server-only value, never in git.
    error_webhook_url: str | None = None
    # NoDecode: pydantic-settings JSON-decodes list fields at the source level,
    # which rejects plain "a,b,c" env values before validators run. Skip the
    # source decoding; parse_cors_origins below handles str -> list.
    backend_cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://localhost:3001",
            "http://127.0.0.1:3000",
            "http://127.0.0.1:3001",
        ]
    )
    smtp_host: str = "localhost"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from_email: str = "noreply@foundation.com"
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""
    google_maps_api_key: str = ""
    cloudinary_cloud_name: str = ""
    cloudinary_api_key: str = ""
    cloudinary_api_secret: str = ""
    frontend_url: str = "http://localhost:3000"

    model_config = SettingsConfigDict(
        env_file=(str(_ROOT_ENV), ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @model_validator(mode="before")
    @classmethod
    def parse_cors_origins(cls, data: Any) -> Any:
        if isinstance(data, dict):
            import re as _re
            for key in ("database_url", "redis_url"):
                val = data.get(key)
                if isinstance(val, str):
                    val = _re.sub(r'[\r\n\t\x00-\x1f\x7f]+', '', val)
                    val = val.strip()
                    data[key] = val
            redis_url = data.get("redis_url", "")
            if isinstance(redis_url, str) and redis_url.startswith("redis://"):
                from urllib.parse import urlparse
                host = (urlparse(redis_url).hostname or "").lower()
                is_local = host in ("localhost", "127.0.0.1", "::1", "redis") or "." not in host
                if host and not is_local and any(s in host for s in ("upstash.io", "redislabs.com", "redis-cloud.com")):
                    data["redis_url"] = "rediss://" + redis_url[len("redis://"):]
            if isinstance(data.get("backend_cors_origins"), str):
                import json
                raw = data["backend_cors_origins"].strip()
                if raw.startswith("["):
                    try:
                        data["backend_cors_origins"] = json.loads(raw)
                    except ValueError:
                        data["backend_cors_origins"] = [o.strip().strip("'\"") for o in raw.strip("[]").split(",") if o.strip()]
                elif "," in raw:
                    data["backend_cors_origins"] = [o.strip() for o in raw.split(",") if o.strip()]
                else:
                    data["backend_cors_origins"] = [raw] if raw else []
        return data

    @model_validator(mode="after")
    def _reject_unsafe_production_config(self) -> "Settings":
        """Fail fast in production on any unsafe default. Booting with these
        would silently ship forged-token risk, local-DB credentials, OTP
        codes in logs, or demo accounts with known passwords."""
        if self.environment != "production":
            return self
        problems: list[str] = []
        if self.jwt_secret_key.strip() in ("", "change-me") or len(self.jwt_secret_key.strip()) < 32:
            problems.append("jwt_secret_key must be a strong random secret (>=32 chars)")
        if self.database_url == "postgresql+asyncpg://postgres:postgres@localhost:5432/app":
            problems.append("database_url still defaults to local postgres credentials")
        if self.otp_debug_to_logs:
            problems.append("otp_debug_to_logs must be False in production (codes would land in logs)")
        if not self.backend_cors_origins:
            problems.append("backend_cors_origins must not be empty in production")
        if problems:
            raise ValueError("Unsafe production configuration: " + "; ".join(problems))
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
