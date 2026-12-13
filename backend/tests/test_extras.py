import pytest
from fastapi.testclient import TestClient

from app import db
from app.config import settings
from app.models.user import User
from app.security import format_utc, hash_password, utc_now


def _login(
    client: TestClient,
    *,
    username: str = "admin",
    password: str | None = None,
) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={
            "account": "demo-account",
            "username": username,
            "password": password if password is not None else settings.DEMO_PASSWORD,
        },
    )
    assert resp.status_code == 200


@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/dashboard",
        "/api/v1/health-checks",
        "/api/v1/profiles",
        "/api/v1/cidr-collections",
        "/api/v1/traffic-policies",
        "/api/v1/policy-records",
        "/api/v1/domains/registered",
        "/api/v1/domains/requests",
        "/api/v1/resolver/vpcs",
        "/api/v1/resolver/endpoints",
        "/api/v1/resolver/rules",
        "/api/v1/resolver/query-logging",
        "/api/v1/dns-firewall/domain-lists",
        "/api/v1/dns-firewall/rule-groups",
        "/api/v1/hostedzones/Z0123456789EXA/dnssec",
    ],
)
def test_extras_require_auth(client: TestClient, path: str) -> None:
    resp = client.get(path)
    assert resp.status_code == 401


def test_dashboard_aggregation_and_seeded_data(client: TestClient) -> None:
    _login(client)
    resp = client.get("/api/v1/dashboard")
    assert resp.status_code == 200
    data = resp.json()
    counts = data["counts"]
    assert counts["hosted_zones"] == 3
    assert counts["total_records"] >= 190
    assert counts["health_checks_total"] == 4
    assert counts["health_checks_healthy"] == 3
    assert counts["health_checks_unhealthy"] == 1
    assert counts["registered_domains"] == 3
    assert counts["resolver_endpoints"] == 4
    assert counts["resolver_rules"] == 3
    assert counts["firewall_rule_groups"] == 2
    assert counts["profiles"] == 2
    assert counts["cidr_collections"] == 2
    assert counts["traffic_policies"] == 2
    assert len(data["recent_zones"]) == 3
    assert len(data["health_checks"]) == 4


def test_health_checks_profiles_and_cidr_crud(client: TestClient) -> None:
    _login(client)

    # Health checks
    hc = client.post(
        "/api/v1/health-checks",
        json={
            "name": "checkout-https",
            "type": "HTTPS",
            "domain_name": "checkout.example.com",
            "port": 443,
            "resource_path": "/healthz",
        },
    )
    assert hc.status_code == 201
    hc_id = hc.json()["id"]
    patched = client.patch(
        f"/api/v1/health-checks/{hc_id}",
        json={"status": "Unhealthy", "failure_threshold": 5},
    )
    assert patched.status_code == 200
    assert patched.json()["status"] == "Unhealthy"
    assert patched.json()["failure_threshold"] == 5
    assert client.delete(f"/api/v1/health-checks/{hc_id}").status_code == 204

    # Profiles
    prof = client.post(
        "/api/v1/profiles",
        json={"name": "stage-profile", "description": "Staging", "vpc_count": 1},
    )
    assert prof.status_code == 201
    assert client.delete(f"/api/v1/profiles/{prof.json()['id']}").status_code == 204

    # CIDR collections
    cc = client.post(
        "/api/v1/cidr-collections",
        json={
            "name": "branch-offices",
            "locations": [{"location_name": "NYC", "cidr_blocks": ["203.0.113.0/25"]}],
        },
    )
    assert cc.status_code == 201
    assert cc.json()["locations"][0]["location_name"] == "NYC"
    assert client.delete(f"/api/v1/cidr-collections/{cc.json()['id']}").status_code == 204


def test_traffic_policies_and_policy_records_crud(client: TestClient) -> None:
    _login(client)
    tp = client.post(
        "/api/v1/traffic-policies",
        json={
            "name": "failover-policy",
            "comment": "Primary/secondary failover",
            "document": {"AWSPolicyFormatVersion": "2015-10-01", "RecordType": "A"},
        },
    )
    assert tp.status_code == 201
    tp_id = tp.json()["id"]

    tpi = client.post(
        "/api/v1/policy-records",
        json={
            "hosted_zone_id": "Z0123456789EXA",
            "name": "edge",
            "record_type": "A",
            "traffic_policy_id": tp_id,
            "traffic_policy_version": 1,
            "ttl": 60,
        },
    )
    assert tpi.status_code == 201
    assert tpi.json()["name"] == "edge.example.com."
    assert client.delete(f"/api/v1/policy-records/{tpi.json()['id']}").status_code == 204
    assert client.delete(f"/api/v1/traffic-policies/{tp_id}").status_code == 204


def test_domains_and_requests(client: TestClient) -> None:
    _login(client)
    dom = client.post(
        "/api/v1/domains/registered",
        json={"domain_name": "newbrand.example.com", "auto_renew": True, "transfer_lock": True},
    )
    assert dom.status_code == 201
    dom_id = dom.json()["id"]
    assert dom.json()["domain_name"] == "newbrand.example.com."

    patched = client.patch(
        f"/api/v1/domains/registered/{dom_id}",
        json={"auto_renew": False, "transfer_lock": False},
    )
    assert patched.status_code == 200
    assert patched.json()["auto_renew"] is False
    assert patched.json()["transfer_lock"] is False

    reqs = client.get("/api/v1/domains/requests").json()
    assert any(
        r["domain_name"] == "newbrand.example.com." and r["operation_type"] == "REGISTER_DOMAIN"
        for r in reqs
    )


def test_resolver_and_dns_firewall_and_dnssec(client: TestClient) -> None:
    _login(client)

    # Create a private zone associated with a mocked VPC so its count is >= 1
    pz = client.post(
        "/api/v1/hostedzones",
        json={
            "name": "vpc-check.local",
            "is_private": True,
            "vpc": {"vpc_id": "vpc-0a1b2c3d4e5f00001", "region": "us-east-1"},
        },
    )
    assert pz.status_code == 201

    # Resolver VPCs
    vpcs = client.get("/api/v1/resolver/vpcs").json()
    assert len(vpcs) >= 3
    assert any(v["private_hosted_zone_count"] >= 1 for v in vpcs)

    # Endpoints filter + CRUD
    inbound = client.get("/api/v1/resolver/endpoints?direction=INBOUND").json()
    assert len(inbound) == 2
    ep = client.post(
        "/api/v1/resolver/endpoints",
        json={
            "name": "test-out",
            "direction": "OUTBOUND",
            "vpc_id": "vpc-0a1b2c3d4e5f00001",
            "region": "us-east-1",
            "ip_addresses": [{"subnet_id": "subnet-1", "ip": "10.0.5.10", "az": "us-east-1a"}],
        },
    )
    assert ep.status_code == 201
    ep_id = ep.json()["id"]

    # Rule + Query log
    rule = client.post(
        "/api/v1/resolver/rules",
        json={
            "name": "partner-fwd",
            "domain_name": "partner.local",
            "rule_type": "FORWARD",
            "target_ips": [{"ip": "10.99.0.53", "port": 53}],
            "outbound_endpoint_id": ep_id,
        },
    )
    assert rule.status_code == 201
    assert rule.json()["domain_name"] == "partner.local."
    assert client.delete(f"/api/v1/resolver/rules/{rule.json()['id']}").status_code == 204
    assert client.delete(f"/api/v1/resolver/endpoints/{ep_id}").status_code == 204

    qlog = client.post(
        "/api/v1/resolver/query-logging",
        json={
            "name": "test-qlog",
            "destination_type": "S3",
            "destination_arn": "arn:aws:s3:::test-qlog-bucket",
            "vpc_id": "vpc-0a1b2c3d4e5f00001",
        },
    )
    assert qlog.status_code == 201
    assert client.delete(f"/api/v1/resolver/query-logging/{qlog.json()['id']}").status_code == 204

    # DNS Firewall domain lists: managed protected, custom editable
    lists = client.get("/api/v1/dns-firewall/domain-lists").json()
    managed = next(item for item in lists if item["is_managed"])
    assert (
        client.put(
            f"/api/v1/dns-firewall/domain-lists/{managed['id']}",
            json={"domains": ["x.com"]},
        ).status_code
        == 400
    )
    assert client.delete(f"/api/v1/dns-firewall/domain-lists/{managed['id']}").status_code == 400

    fdl = client.post(
        "/api/v1/dns-firewall/domain-lists",
        json={"name": "custom-block", "domains": ["bad.example."]},
    )
    assert fdl.status_code == 201
    fdl_id = fdl.json()["id"]
    upd_fdl = client.put(
        f"/api/v1/dns-firewall/domain-lists/{fdl_id}",
        json={"domains": ["bad.example.", "worse.example."]},
    )
    assert upd_fdl.status_code == 200
    assert len(upd_fdl.json()["domains"]) == 2

    frg = client.post(
        "/api/v1/dns-firewall/rule-groups",
        json={
            "name": "custom-rg",
            "rules": [
                {
                    "name": "r1",
                    "priority": 100,
                    "action": "BLOCK",
                    "domain_list_id": fdl_id,
                    "domain_list_name": "custom-block",
                }
            ],
        },
    )
    assert frg.status_code == 201
    assert client.delete(f"/api/v1/dns-firewall/rule-groups/{frg.json()['id']}").status_code == 204
    assert client.delete(f"/api/v1/dns-firewall/domain-lists/{fdl_id}").status_code == 204

    # Zone DNSSEC toggle
    dnssec_on = client.get("/api/v1/hostedzones/Z0123456789EXA/dnssec")
    assert dnssec_on.status_code == 200
    assert dnssec_on.json()["status"] == "SIGNING"

    toggled_off = client.put(
        "/api/v1/hostedzones/Z0123456789EXA/dnssec",
        json={"enabled": False},
    )
    assert toggled_off.status_code == 200
    assert toggled_off.json()["status"] == "NOT_SIGNING"
    assert toggled_off.json()["ds_record"] == ""

    toggled_on = client.put(
        "/api/v1/hostedzones/Z0123456789EXA/dnssec",
        json={"enabled": True, "ksk_name": "rotated-ksk"},
    )
    assert toggled_on.status_code == 200
    assert toggled_on.json()["status"] == "SIGNING"
    assert "IN DS" in toggled_on.json()["ds_record"]


def test_extras_owner_isolation(client: TestClient) -> None:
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
    assert client.get("/api/v1/health-checks").json() == []
    assert client.get("/api/v1/profiles").json() == []
    assert client.delete("/api/v1/health-checks/hc-01a2b3c4d5e6f0001").status_code == 404
    assert client.get("/api/v1/hostedzones/Z0123456789EXA/dnssec").status_code == 404
