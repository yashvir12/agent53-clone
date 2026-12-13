import re

import pytest
from fastapi.testclient import TestClient

from app import db
from app.config import settings
from app.models.user import User
from app.security import format_utc, hash_password, utc_now


def _login(
    client: TestClient,
    *,
    account: str = "demo-account",
    username: str = "admin",
    password: str | None = None,
) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={
            "account": account,
            "username": username,
            "password": password if password is not None else settings.DEMO_PASSWORD,
        },
    )
    assert resp.status_code == 200


def test_create_public_zone_creates_system_ns_and_soa(client: TestClient) -> None:
    _login(client)
    resp = client.post(
        "/api/v1/hostedzones",
        json={
            "name": "Shop.EXAMPLE.com",
            "comment": "Storefront zone",
            "is_private": False,
            "tags": [{"key": "env", "value": "prod"}],
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    assert re.match(r"^Z[A-Z0-9]{13}$", data["id"])
    assert data["name"] == "shop.example.com."
    assert data["is_private"] is False
    assert data["comment"] == "Storefront zone"
    assert data["record_count"] == 2
    assert len(data["name_servers"]) == 4
    tlds = {ns.split(".", 2)[2].rstrip(".") for ns in data["name_servers"]}
    assert tlds == {"com", "net", "org", "co.uk"}
    assert data["tags"] == [{"key": "env", "value": "prod"}]
    assert data["vpcs"] == []

    # Verify the 2 system records exist with expected TTLs
    recs = client.get(f"/api/v1/hostedzones/{data['id']}/records").json()["items"]
    assert len(recs) == 2
    by_type = {r["type"]: r for r in recs}
    assert by_type["NS"]["ttl"] == 172800
    assert by_type["NS"]["is_system"] is True
    assert len(by_type["NS"]["values"]) == 4
    assert by_type["SOA"]["ttl"] == 900
    assert by_type["SOA"]["is_system"] is True
    assert "awsdns-hostmaster.amazon.com." in by_type["SOA"]["values"][0]


@pytest.mark.parametrize(
    ("raw_name", "expected_code"),
    [
        ("com", "TLDNotAllowed"),
        ("org.", "TLDNotAllowed"),
        ("*.example.com", "InvalidDomainName"),
        ("münchen.de", "InvalidDomainName"),
        ("bad..example.com", "InvalidDomainName"),
        ("", "ValidationError"),
    ],
)
def test_create_zone_rejects_invalid_names(
    client: TestClient, raw_name: str, expected_code: str
) -> None:
    _login(client)
    resp = client.post("/api/v1/hostedzones", json={"name": raw_name})
    assert resp.status_code in (400, 422)
    assert resp.json()["error"]["code"] == expected_code


def test_duplicate_zone_names_allowed(client: TestClient) -> None:
    _login(client)
    r1 = client.post("/api/v1/hostedzones", json={"name": "dup.example.com"})
    r2 = client.post("/api/v1/hostedzones", json={"name": "dup.example.com."})
    assert r1.status_code == 201
    assert r2.status_code == 201
    assert r1.json()["id"] != r2.json()["id"]


def test_private_zone_requires_vpc_and_public_forbids_vpc(client: TestClient) -> None:
    _login(client)
    no_vpc = client.post("/api/v1/hostedzones", json={"name": "priv.local", "is_private": True})
    assert no_vpc.status_code == 400
    assert no_vpc.json()["error"]["fields"][0]["field"] == "vpc"

    pub_with_vpc = client.post(
        "/api/v1/hostedzones",
        json={
            "name": "pub.example.com",
            "is_private": False,
            "vpc": {"vpc_id": "vpc-0a1b2c3d4e5f00001", "region": "us-east-1"},
        },
    )
    assert pub_with_vpc.status_code == 400
    assert pub_with_vpc.json()["error"]["fields"][0]["field"] == "vpc"

    ok = client.post(
        "/api/v1/hostedzones",
        json={
            "name": "priv.example.local",
            "is_private": True,
            "vpc": {"vpc_id": "vpc-0a1b2c3d4e5f00001", "region": "us-east-1"},
        },
    )
    assert ok.status_code == 201
    assert ok.json()["is_private"] is True
    assert ok.json()["vpcs"] == [{"vpc_id": "vpc-0a1b2c3d4e5f00001", "region": "us-east-1"}]


def test_patch_zone_comment_only_and_tags_replace(client: TestClient) -> None:
    _login(client)
    created = client.post("/api/v1/hostedzones", json={"name": "patch.example.com"}).json()
    zid = created["id"]

    bad_patch = client.patch(
        f"/api/v1/hostedzones/{zid}",
        json={"comment": "x", "name": "other.com"},
    )
    assert bad_patch.status_code == 422

    patched = client.patch(f"/api/v1/hostedzones/{zid}", json={"comment": "Updated desc"})
    assert patched.status_code == 200
    assert patched.json()["comment"] == "Updated desc"

    tags_resp = client.put(
        f"/api/v1/hostedzones/{zid}/tags",
        json=[{"key": "b", "value": "2"}, {"key": "a", "value": "1"}],
    )
    assert tags_resp.status_code == 200
    assert tags_resp.json() == [{"key": "a", "value": "1"}, {"key": "b", "value": "2"}]

    dup_tags = client.put(
        f"/api/v1/hostedzones/{zid}/tags",
        json=[{"key": "a", "value": "1"}, {"key": "a", "value": "2"}],
    )
    assert dup_tags.status_code == 400


def test_delete_zone_blocked_until_non_system_records_removed(client: TestClient) -> None:
    _login(client)
    zid = client.post("/api/v1/hostedzones", json={"name": "del.example.com"}).json()["id"]

    rec = client.post(
        f"/api/v1/hostedzones/{zid}/records",
        json={"name": "www", "type": "A", "ttl": 300, "values": ["192.0.2.1"]},
    )
    assert rec.status_code == 201
    rid = rec.json()["id"]

    blocked = client.delete(f"/api/v1/hostedzones/{zid}")
    assert blocked.status_code == 400
    assert blocked.json()["error"]["code"] == "HostedZoneNotEmpty"

    assert client.delete(f"/api/v1/hostedzones/{zid}/records/{rid}").status_code == 204
    assert client.delete(f"/api/v1/hostedzones/{zid}").status_code == 204
    assert client.get(f"/api/v1/hostedzones/{zid}").status_code == 404


def test_list_zones_search_filter_sort_and_pagination(client: TestClient) -> None:
    _login(client)
    res = client.get("/api/v1/hostedzones?type=private")
    assert res.status_code == 200
    assert res.json()["total"] == 1
    assert res.json()["items"][0]["name"] == "internal.example.local."

    res_q = client.get("/api/v1/hostedzones?q=big.example")
    assert res_q.status_code == 200
    assert res_q.json()["total"] == 1
    assert res_q.json()["items"][0]["record_count"] >= 150

    beyond = client.get("/api/v1/hostedzones?page=99&page_size=10")
    assert beyond.status_code == 200
    assert beyond.json()["items"] == []
    assert beyond.json()["total"] == 3


def test_zone_owner_isolation(client: TestClient) -> None:
    # Seeded admin owns Z0123456789EXA; create second user bob
    session = db.SessionLocal()
    try:
        bob = User(
            account_id="123456789012",
            account_alias="demo-account",
            username="bob",
            password_hash=hash_password("BobSecret!23"),
            display_name="bob",
            created_at=format_utc(utc_now()),
        )
        session.add(bob)
        session.commit()
    finally:
        session.close()

    _login(client, username="bob", password="BobSecret!23")
    assert client.get("/api/v1/hostedzones").json()["total"] == 0
    assert client.get("/api/v1/hostedzones/Z0123456789EXA").status_code == 404
    assert (
        client.patch("/api/v1/hostedzones/Z0123456789EXA", json={"comment": "hack"}).status_code
        == 404
    )
    assert client.delete("/api/v1/hostedzones/Z0123456789EXA").status_code == 404


def test_meta_endpoints(client: TestClient) -> None:
    assert client.get("/api/v1/meta/vpcs").status_code == 401
    assert client.get("/api/v1/meta/alias-targets").status_code == 401

    _login(client)
    vpcs = client.get("/api/v1/meta/vpcs")
    assert vpcs.status_code == 200
    assert len(vpcs.json()) >= 3
    assert {"vpc_id", "region", "name"} <= set(vpcs.json()[0].keys())

    cf = client.get("/api/v1/meta/alias-targets?type=cloudfront")
    assert cf.status_code == 200
    assert len(cf.json()) >= 1
    assert all(item["type"] == "cloudfront" for item in cf.json())
