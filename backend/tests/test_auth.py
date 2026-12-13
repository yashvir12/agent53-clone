from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text, update

from app import db
from app.config import settings
from app.models.hosted_zone import HostedZone
from app.models.record_set import RecordSet
from app.models.session import Session
from app.security import SESSION_COOKIE_NAME, format_utc, utc_now


@pytest.mark.parametrize("account", ["123456789012", "demo-account"])
def test_login_success_account_id_and_alias(client: TestClient, account: str) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={
            "account": account,
            "username": "admin",
            "password": settings.DEMO_PASSWORD,
            "remember": False,
        },
    )
    assert resp.status_code == 200
    assert resp.json() == {
        "user": {
            "username": "admin",
            "display_name": "admin",
            "account_id": "123456789012",
            "account_alias": "demo-account",
        }
    }
    assert SESSION_COOKIE_NAME in resp.cookies
    set_cookie = resp.headers.get("set-cookie", "")
    assert "HttpOnly" in set_cookie
    assert "Max-Age=" not in set_cookie


def test_login_remember_me_sets_max_age(client: TestClient) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={
            "account": "demo-account",
            "username": "admin",
            "password": settings.DEMO_PASSWORD,
            "remember": True,
        },
    )
    assert resp.status_code == 200
    set_cookie = resp.headers.get("set-cookie", "")
    assert f"Max-Age={settings.SESSION_TTL_HOURS * 3600}" in set_cookie


def test_login_failure_invalid_credentials(client: TestClient) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={
            "account": "demo-account",
            "username": "admin",
            "password": "wrong-password",
        },
    )
    assert resp.status_code == 401
    assert resp.json() == {
        "error": {
            "code": "InvalidCredentials",
            "message": "Your authentication information is incorrect. Please try again.",
            "fields": [],
        }
    }


def test_login_rate_limit_after_five_failures(client: TestClient) -> None:
    payload = {
        "account": "demo-account",
        "username": "admin",
        "password": "bad-password",
    }
    for _ in range(5):
        resp = client.post("/api/v1/auth/login", json=payload)
        assert resp.status_code == 401

    resp = client.post("/api/v1/auth/login", json=payload)
    assert resp.status_code == 429
    body = resp.json()
    assert body["error"]["code"] == "TooManyRequests"


def test_get_session_returns_user(client: TestClient) -> None:
    login_resp = client.post(
        "/api/v1/auth/login",
        json={
            "account": "123456789012",
            "username": "admin",
            "password": settings.DEMO_PASSWORD,
        },
    )
    assert login_resp.status_code == 200

    session_resp = client.get("/api/v1/auth/session")
    assert session_resp.status_code == 200
    assert session_resp.json()["user"]["username"] == "admin"


def test_expired_session_returns_401(client: TestClient) -> None:
    login_resp = client.post(
        "/api/v1/auth/login",
        json={
            "account": "demo-account",
            "username": "admin",
            "password": settings.DEMO_PASSWORD,
        },
    )
    assert login_resp.status_code == 200

    past_iso = format_utc(utc_now() - timedelta(minutes=5))
    with db.SessionLocal() as session:
        session.execute(update(Session).values(expires_at=past_iso))
        session.commit()

    resp = client.get("/api/v1/auth/session")
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "Unauthenticated"


def test_logout_invalidates_session(client: TestClient) -> None:
    login_resp = client.post(
        "/api/v1/auth/login",
        json={
            "account": "demo-account",
            "username": "admin",
            "password": settings.DEMO_PASSWORD,
        },
    )
    assert login_resp.status_code == 200

    logout_resp = client.post("/api/v1/auth/logout")
    assert logout_resp.status_code == 204

    session_resp = client.get("/api/v1/auth/session")
    assert session_resp.status_code == 401

    # Logout is idempotent
    logout_again = client.post("/api/v1/auth/logout")
    assert logout_again.status_code == 204


@pytest.mark.parametrize("method,path", [("GET", "/api/v1/auth/session")])
def test_protected_routes_require_auth(client: TestClient, method: str, path: str) -> None:
    resp = client.request(method, path)
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "Unauthenticated"


def test_validation_error_envelope(client: TestClient) -> None:
    resp = client.post("/api/v1/auth/login", json={"account": "", "username": "admin"})
    assert resp.status_code == 422
    body = resp.json()
    assert body["error"]["code"] == "ValidationError"
    assert isinstance(body["error"]["fields"], list)
    assert len(body["error"]["fields"]) >= 1


def test_seed_and_sqlite_pragmas(client: TestClient) -> None:
    # Ensure lifespan ran and seeded expected zones & records
    with db.SessionLocal() as session:
        journal_mode = session.execute(text("PRAGMA journal_mode;")).scalar_one()
        foreign_keys = session.execute(text("PRAGMA foreign_keys;")).scalar_one()
        assert str(journal_mode).lower() == "wal"
        assert foreign_keys == 1

        zones = session.scalars(select(HostedZone).order_by(HostedZone.name)).all()
        assert [z.name for z in zones] == [
            "big.example.org.",
            "example.com.",
            "internal.example.local.",
        ]

        big_count = session.scalar(
            select(func.count(RecordSet.id)).where(RecordSet.zone_id == "Z0123456789BIG")
        )
        # 150 A records + 2 system records (NS + SOA)
        assert big_count == 152

        example_count = session.scalar(
            select(func.count(RecordSet.id)).where(RecordSet.zone_id == "Z0123456789EXA")
        )
        assert example_count is not None and example_count >= 38


def test_register_new_user_and_duplicate_conflict(client: TestClient) -> None:
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "account_alias": "team-beta",
            "username": "alice",
            "password": "StrongPassword!1",
            "display_name": "Alice",
        },
    )
    assert resp.status_code == 201
    user = resp.json()["user"]
    assert user["username"] == "alice"
    assert user["account_alias"] == "team-beta"
    assert len(user["account_id"]) == 12
    assert "r53_session" in client.cookies

    # New user starts with an isolated clean account
    zones_resp = client.get("/api/v1/hostedzones")
    assert zones_resp.status_code == 200
    assert zones_resp.json()["total"] == 0

    hc_resp = client.get("/api/v1/health-checks")
    assert hc_resp.status_code == 200
    assert hc_resp.json() == []

    # Duplicate registration in same account alias returns 409
    dup = client.post(
        "/api/v1/auth/register",
        json={
            "account_alias": "team-beta",
            "username": "alice",
            "password": "StrongPassword!1",
        },
    )
    assert dup.status_code == 409
    assert dup.json()["error"]["code"] == "AccountAlreadyExists"
