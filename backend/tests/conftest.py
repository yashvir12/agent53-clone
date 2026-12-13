from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import db
from app.config import settings
from app.main import create_app
from app.security import login_rate_limiter


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    """Provide a TestClient backed by a fresh migrated & seeded temp SQLite DB."""
    db_file = tmp_path / "test_route53.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    monkeypatch.setattr(settings, "DATABASE_URL", db_url)
    monkeypatch.setattr(settings, "SEED_DEMO", True)
    db.configure_engine(db_url)
    login_rate_limiter.clear_all()

    app = create_app()
    with TestClient(app) as test_client:
        yield test_client

    db.engine.dispose()
    login_rate_limiter.clear_all()
