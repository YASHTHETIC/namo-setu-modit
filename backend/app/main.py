from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from starlette.middleware.gzip import GZipMiddleware

from backend.app.core.config import get_settings
from backend.app.core.exceptions import register_exception_handlers
from backend.app.core.logging import configure_logging
from backend.app.core.middleware import (
    RequestTimingMiddleware,
    RateLimitMiddleware,
    RequestTimeoutMiddleware,
)

settings = get_settings()
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    from backend.app.core.database import engine
    from backend.app.core.redis import get_redis_client

    configure_logging(settings.log_level)
    logger.info("Starting MODIT backend...")
    logger.info(f"Environment: {settings.environment}")

    # Fail fast + loud: probe the DB once at boot so a bad DATABASE_URL is
    # visible immediately instead of surfacing as 30s hangs per request.
    # The log names the actual dialect — Postgres vs SQLite matters when
    # debugging local runs (a stale "Postgres: OK" sent QA down a rabbit hole).
    try:
        conn = await engine.connect()
        await conn.execute(text("SELECT 1"))
        await conn.close()
        logger.info("Database connected: %s", engine.dialect.name)
    except Exception as e:
        logger.error(
            "Database UNREACHABLE (%s). DB-backed endpoints will fail fast. "
            "Check DATABASE_URL.", e,
        )

    try:
        yield
    finally:
        logger.info("Shutting down MODIT backend...")
        try:
            await engine.dispose()
        except Exception:
            pass
        try:
            await get_redis_client().aclose()
        except Exception:
            pass


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs" if settings.environment != "production" else None,
        redoc_url="/redoc" if settings.environment != "production" else None,
    )

    # Middleware stack (first added = innermost).
    # GZip: Starlette's streaming implementation (the old custom one buffered
    # the whole response and compressed it synchronously, stalling the loop).
    app.add_middleware(GZipMiddleware, minimum_size=1024)

    # CORS middleware
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.backend_cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    # Request timeout (prevents resource exhaustion)
    app.add_middleware(RequestTimeoutMiddleware)

    # Rate limiting (Redis-backed with in-process fallback circuit breaker)
    # 120 req/min/IP false-throttles shared office/CGNAT mobile IPs during
    # a sales rush; 300/min still throttles any single-IP script hard.
    app.add_middleware(RateLimitMiddleware, requests_per_minute=300, burst=100)

    # Request ID + timing + security headers (single layer)
    app.add_middleware(RequestTimingMiddleware)

    # Register exception handlers
    register_exception_handlers(app)

    @app.get("/healthz")
    @app.get("/health")
    @app.get("/api/v1/healthz")
    async def healthz():
        import asyncio
        from backend.app.core.database import AsyncSessionLocal
        from backend.app.core.redis import get_redis_client

        db_ok = True
        redis_ok = True
        try:
            async def _check_db():
                async with AsyncSessionLocal() as session:
                    await session.execute(text("SELECT 1"))
            await asyncio.wait_for(_check_db(), timeout=1.0)
        except Exception:
            db_ok = False
        try:
            rc = get_redis_client()
            await asyncio.wait_for(rc.ping(), timeout=0.5)
        except Exception:
            redis_ok = False
        # Redis is an optimization (rate limiting/caching), not a hard
        # dependency: only the database gates overall health.
        return {
            "status": "ok" if db_ok else "degraded",
            "dependencies": {"database": db_ok, "redis": redis_ok},
        }

    @app.get("/readyz")
    async def readyz():
        import asyncio
        from backend.app.core.database import AsyncSessionLocal
        try:
            async def _ping_db():
                async with AsyncSessionLocal() as session:
                    await session.execute(text("SELECT 1"))
            await asyncio.wait_for(_ping_db(), timeout=1.0)
            return {"status": "ready", "database": True}
        except Exception:
            return JSONResponse({"status": "not_ready", "database": False}, status_code=503)

    # A broken import must crash startup (PM2 restarts) instead of silently
    # serving an app with zero API routes.
    from backend.app.api.v1.router import api_router
    app.include_router(api_router, prefix=settings.api_v1_prefix)
    configure_logging(settings.log_level)
    logger.info("Router loaded. Total routes: %d", len(app.routes))

    return app


app = create_app()
