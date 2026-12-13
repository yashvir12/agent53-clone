from fastapi.testclient import TestClient

from app.config import settings


def _login(client: TestClient) -> None:
    resp = client.post(
        "/api/v1/auth/login",
        json={
            "account": "demo-account",
            "username": "admin",
            "password": settings.DEMO_PASSWORD,
        },
    )
    assert resp.status_code == 200


def _create_zone(client: TestClient, name: str = "rec.example.com") -> str:
    resp = client.post("/api/v1/hostedzones", json={"name": name})
    assert resp.status_code == 201
    return str(resp.json()["id"])


def test_record_crud_and_cname_exclusivity(client: TestClient) -> None:
    _login(client)
    zid = _create_zone(client)

    # Create A record
    a_resp = client.post(
        f"/api/v1/hostedzones/{zid}/records",
        json={"name": "www", "type": "A", "ttl": 300, "values": ["192.0.2.1", "192.0.2.2"]},
    )
    assert a_resp.status_code == 201
    a_data = a_resp.json()
    assert a_data["fqdn"] == "www.rec.example.com."
    assert a_data["name"] == "www"
    assert a_data["values"] == ["192.0.2.1", "192.0.2.2"]

    # Duplicate simple (name, type) -> 409 RecordSetAlreadyExists
    dup = client.post(
        f"/api/v1/hostedzones/{zid}/records",
        json={"name": "www", "type": "A", "ttl": 300, "values": ["192.0.2.3"]},
    )
    assert dup.status_code == 409
    assert dup.json()["error"]["code"] == "RecordSetAlreadyExists"

    # CNAME at same name -> 409 ConflictingRecordType
    cname_conflict = client.post(
        f"/api/v1/hostedzones/{zid}/records",
        json={"name": "www", "type": "CNAME", "ttl": 300, "values": ["other.example.com"]},
    )
    assert cname_conflict.status_code == 409
    assert cname_conflict.json()["error"]["code"] == "ConflictingRecordType"

    # Create CNAME at new name, then try A at same name -> 409
    cname_ok = client.post(
        f"/api/v1/hostedzones/{zid}/records",
        json={"name": "blog", "type": "CNAME", "ttl": 300, "values": ["cdn.example.com"]},
    )
    assert cname_ok.status_code == 201

    a_conflict = client.post(
        f"/api/v1/hostedzones/{zid}/records",
        json={"name": "blog", "type": "A", "ttl": 300, "values": ["192.0.2.9"]},
    )
    assert a_conflict.status_code == 409
    assert a_conflict.json()["error"]["code"] == "ConflictingRecordType"

    # CNAME at apex -> 400
    apex_cname = client.post(
        f"/api/v1/hostedzones/{zid}/records",
        json={"name": "", "type": "CNAME", "ttl": 300, "values": ["other.example.com"]},
    )
    assert apex_cname.status_code == 400

    # Get & update A record
    rid = a_data["id"]
    got = client.get(f"/api/v1/hostedzones/{zid}/records/{rid}")
    assert got.status_code == 200
    assert got.json()["id"] == rid

    # Name/type immutable -> 400 ImmutableField
    bad_put = client.put(
        f"/api/v1/hostedzones/{zid}/records/{rid}",
        json={"name": "other", "type": "A", "ttl": 600, "values": ["192.0.2.10"]},
    )
    assert bad_put.status_code == 400
    assert bad_put.json()["error"]["code"] == "ImmutableField"

    good_put = client.put(
        f"/api/v1/hostedzones/{zid}/records/{rid}",
        json={"name": "www", "type": "A", "ttl": 600, "values": ["192.0.2.10"]},
    )
    assert good_put.status_code == 200
    assert good_put.json()["ttl"] == 600
    assert good_put.json()["values"] == ["192.0.2.10"]


def test_weighted_alias_and_system_record_protection(client: TestClient) -> None:
    _login(client)
    zid = _create_zone(client)

    # Weighted records with distinct set_identifiers
    for sid, weight, ip in [("east", 70, "192.0.2.10"), ("west", 30, "192.0.2.20")]:
        r = client.post(
            f"/api/v1/hostedzones/{zid}/records",
            json={
                "name": "app",
                "type": "A",
                "routing_policy": "weighted",
                "set_identifier": sid,
                "routing_config": {"weight": weight},
                "ttl": 60,
                "values": [ip],
            },
        )
        assert r.status_code == 201

    # Alias record at apex (A)
    alias_r = client.post(
        f"/api/v1/hostedzones/{zid}/records",
        json={
            "name": "",
            "type": "A",
            "ttl": None,
            "values": [],
            "alias": {
                "target": "d111111abcdef8.cloudfront.net",
                "hosted_zone_id": "Z2FDTNDATAQYW2",
                "evaluate_target_health": False,
            },
        },
    )
    assert alias_r.status_code == 201
    assert alias_r.json()["ttl"] is None
    assert alias_r.json()["alias"]["target"] == "d111111abcdef8.cloudfront.net."

    # Alias with TTL -> 400
    bad_alias = client.post(
        f"/api/v1/hostedzones/{zid}/records",
        json={
            "name": "badalias",
            "type": "A",
            "ttl": 300,
            "values": [],
            "alias": {
                "target": "d111111abcdef8.cloudfront.net",
                "hosted_zone_id": "Z2FDTNDATAQYW2",
                "evaluate_target_health": False,
            },
        },
    )
    assert bad_alias.status_code == 400

    # System NS/SOA cannot be deleted, but can be edited
    recs = client.get(f"/api/v1/hostedzones/{zid}/records").json()["items"]
    sys_ns = next(r for r in recs if r["is_system"] and r["type"] == "NS")
    del_sys = client.delete(f"/api/v1/hostedzones/{zid}/records/{sys_ns['id']}")
    assert del_sys.status_code == 400
    assert del_sys.json()["error"]["code"] == "RecordSetProtected"

    edit_sys = client.put(
        f"/api/v1/hostedzones/{zid}/records/{sys_ns['id']}",
        json={"name": "", "type": "NS", "ttl": 86400, "values": sys_ns["values"]},
    )
    assert edit_sys.status_code == 200
    assert edit_sys.json()["ttl"] == 86400


def test_batch_create_and_batch_delete_atomicity(client: TestClient) -> None:
    _login(client)
    zid = _create_zone(client)

    # Batch create with 2nd item invalid -> atomic rollback, error prefixed with records[1].
    bad_batch = client.post(
        f"/api/v1/hostedzones/{zid}/records:batch",
        json={
            "records": [
                {"name": "ok1", "type": "A", "ttl": 300, "values": ["192.0.2.1"]},
                {"name": "bad", "type": "A", "ttl": 300, "values": ["999.999.999.999"]},
            ]
        },
    )
    assert bad_batch.status_code == 400
    assert bad_batch.json()["error"]["fields"][0]["field"].startswith("records[1].")
    # Ensure ok1 was rolled back
    assert client.get(f"/api/v1/hostedzones/{zid}/records").json()["total"] == 2

    # Valid batch create
    ok_batch = client.post(
        f"/api/v1/hostedzones/{zid}/records:batch",
        json={
            "records": [
                {"name": "ok1", "type": "A", "ttl": 300, "values": ["192.0.2.1"]},
                {"name": "ok2", "type": "A", "ttl": 300, "values": ["192.0.2.2"]},
            ]
        },
    )
    assert ok_batch.status_code == 201
    created_ids = [r["id"] for r in ok_batch.json()]

    # Batch delete including a system record -> rolls back everything
    all_recs = client.get(f"/api/v1/hostedzones/{zid}/records").json()["items"]
    sys_id = next(r["id"] for r in all_recs if r["is_system"])
    bad_del = client.post(
        f"/api/v1/hostedzones/{zid}/records:batch-delete",
        json={"ids": [created_ids[0], sys_id]},
    )
    assert bad_del.status_code == 400
    assert bad_del.json()["error"]["code"] == "RecordSetProtected"
    assert sys_id in bad_del.json()["error"]["message"]
    assert client.get(f"/api/v1/hostedzones/{zid}/records").json()["total"] == 4

    # Valid batch delete
    ok_del = client.post(
        f"/api/v1/hostedzones/{zid}/records:batch-delete",
        json={"ids": created_ids},
    )
    assert ok_del.status_code == 204
    assert client.get(f"/api/v1/hostedzones/{zid}/records").json()["total"] == 2


def test_list_records_search_filters_and_pagination_on_seeded_zones(client: TestClient) -> None:
    _login(client)
    # Seeded example.com. zone
    by_val = client.get("/api/v1/hostedzones/Z0123456789EXA/records?q=v=DMARC1")
    assert by_val.status_code == 200
    assert by_val.json()["total"] == 1
    assert by_val.json()["items"][0]["name"] == "_dmarc"

    # Multi-type filter + alias=no
    filtered = client.get(
        "/api/v1/hostedzones/Z0123456789EXA/records?type=MX&type=CAA&alias=no"
    )
    assert filtered.status_code == 200
    assert {r["type"] for r in filtered.json()["items"]} <= {"MX", "CAA"}

    # 150-record zone pagination
    p1 = client.get("/api/v1/hostedzones/Z0123456789BIG/records?page=1&page_size=50")
    p4 = client.get("/api/v1/hostedzones/Z0123456789BIG/records?page=4&page_size=50")
    assert p1.status_code == 200
    assert p1.json()["total"] >= 152
    assert len(p1.json()["items"]) == 50
    assert p1.json()["items"][0]["name"] == ""  # Apex first by default DNS sort
    assert len(p4.json()["items"]) >= 2
