from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from alembic import command
from alembic.config import Config as AlembicConfig
from fastapi import FastAPI

from app import db
from app.config import settings
from app.errors import register_exception_handlers
from app.routers import auth, extras, hosted_zones, importexport, meta, records
from app.seed import seed_demo

BACKEND_DIR = Path(__file__).resolve().parent.parent


def run_migrations() -> None:
    """Run Alembic migrations to head for the configured database."""
    alembic_cfg = AlembicConfig(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    alembic_cfg.set_main_option("sqlalchemy.url", settings.DATABASE_URL)
    command.upgrade(alembic_cfg, "head")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Run database migrations and optional demo seeding on startup."""
    run_migrations()
    if settings.SEED_DEMO:
        session = db.SessionLocal()
        try:
            seed_demo(session)
        finally:
            session.close()
    yield


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    application = FastAPI(
        title="AWS Route 53 Clone API",
        version="0.1.0",
        docs_url="/api/docs",
        openapi_url="/openapi.json",
        lifespan=lifespan,
    )

    register_exception_handlers(application)
    application.include_router(auth.router)
    application.include_router(hosted_zones.router)
    application.include_router(records.router)
    application.include_router(importexport.router)
    application.include_router(meta.router)
    application.include_router(extras.router)

    @application.get("/api/v1/health", tags=["health"])
    def health() -> dict[str, bool]:
        return {"ok": True}

    return application


app = create_app()
