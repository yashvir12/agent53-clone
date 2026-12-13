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


def _create_zone(client: TestClient, name: str) -> str:
    resp = client.post("/api/v1/hostedzones", json={"name": name})
    assert resp.status_code == 201
    return str(resp.json()["id"])


_LONG_TXT_LINE = (
    '_long       IN TXT   "' + ("a" * 255) + '" "' + ("b" * 60) + '"'
)

MESSY_BIND_ZONE = (
    """\
; Messy real-world zone fixture
$ORIGIN import.example.com.
$TTL 300

@ 900 IN SOA ns1.import.example.com. hostmaster.import.example.com. (
    1       ; serial
    7200    ; refresh
    900     ; retry
    1209600 ; expire
    86400   ; minimum
)
@ 172800 IN NS ns-1.awsdns-01.com.
@ 172800 IN NS ns-2.awsdns-02.net.

@       300 IN A     192.0.2.10
@       300 IN A     192.0.2.11
www     600 IN CNAME import.example.com.
mail        IN MX    10 mx1.import.example.com.
_txt        IN TXT   "v=spf1 include:_spf.import.example.com ~all"
"""
    + _LONG_TXT_LINE
    + """
_escaped    IN TXT   "hello \\"quoted\\" world"

$ORIGIN sub.import.example.com.
api         IN A     198.51.100.5
"""
)


def test_import_dry_run_commit_skip_and_overwrite(client: TestClient) -> None:
    _login(client)
    zid = _create_zone(client, "import.example.com")

    # Dry run first
    dry = client.post(
        f"/api/v1/hostedzones/{zid}/import?mode=skip&dry_run=true",
        json={"content": MESSY_BIND_ZONE},
    )
    assert dry.status_code == 200
    dry_data = dry.json()
    assert dry_data["errors"] == []
    assert dry_data["to_create"] == 7
    assert dry_data["to_update"] == 0
    assert len(dry_data["skipped"]) >= 2  # SOA + apex NS
    # Dry run did not write to DB
    assert client.get(f"/api/v1/hostedzones/{zid}/records").json()["total"] == 2

    # Real import
    applied = client.post(
        f"/api/v1/hostedzones/{zid}/import?mode=skip&dry_run=false",
        json={"content": MESSY_BIND_ZONE},
    )
    assert applied.status_code == 200
    assert applied.json()["to_create"] == 7
    assert client.get(f"/api/v1/hostedzones/{zid}/records").json()["total"] == 9

    # Re-import with skip -> 0 created, skipped includes existing records
    skip_again = client.post(
        f"/api/v1/hostedzones/{zid}/import?mode=skip&dry_run=false",
        json={"content": "www 120 IN CNAME other.example.com.\n"},
    )
    assert skip_again.status_code == 200
    assert skip_again.json()["to_create"] == 0
    assert len(skip_again.json()["skipped"]) >= 1

    # Re-import with overwrite -> updates www TTL and target
    overwrite = client.post(
        f"/api/v1/hostedzones/{zid}/import?mode=overwrite&dry_run=false",
        json={"content": "www 120 IN CNAME other.example.com.\n"},
    )
    assert overwrite.status_code == 200
    assert overwrite.json()["to_update"] == 1
    www = client.get(f"/api/v1/hostedzones/{zid}/records?q=www").json()["items"][0]
    assert www["ttl"] == 120
    assert www["values"] == ["other.example.com."]


def test_import_malformed_returns_line_errors_and_no_partial_writes(client: TestClient) -> None:
    _login(client)
    zid = _create_zone(client, "badimport.example.com")

    bad_bind = """\
$ORIGIN badimport.example.com.
$TTL 300
good 300 IN A 192.0.2.1
bad 300 IN A 999.999.999.999
"""
    resp = client.post(
        f"/api/v1/hostedzones/{zid}/import?mode=skip&dry_run=false",
        json={"content": bad_bind},
    )
    assert resp.status_code == 400
    data = resp.json()
    assert data["error"]["code"] == "InvalidZoneFile"
    assert any(f["field"].startswith("line:") for f in data["error"]["fields"])
    # No partial writes: still only 2 system records
    assert client.get(f"/api/v1/hostedzones/{zid}/records").json()["total"] == 2


def test_export_bind_json_and_round_trip(client: TestClient) -> None:
    _login(client)
    zid1 = _create_zone(client, "rt.example.com")
    # Seed records into zone 1
    bind_input = """\
$ORIGIN rt.example.com.
$TTL 300
@ 300 IN A 192.0.2.1
www 600 IN AAAA 2001:db8::1
mail 300 IN MX 10 mail.rt.example.com.
_spf 300 IN TXT "v=spf1 include:_spf.rt.example.com ~all"
"""
    imp = client.post(
        f"/api/v1/hostedzones/{zid1}/import?mode=skip&dry_run=false",
        json={"content": bind_input},
    )
    assert imp.status_code == 200
    assert imp.json()["errors"] == []

    # Export BIND
    exp_bind_1 = client.get(f"/api/v1/hostedzones/{zid1}/export?format=bind")
    assert exp_bind_1.status_code == 200
    assert 'attachment; filename="rt.example.com.zone"' in exp_bind_1.headers["content-disposition"]

    # Export JSON
    exp_json = client.get(f"/api/v1/hostedzones/{zid1}/export?format=json")
    assert exp_json.status_code == 200
    assert 'attachment; filename="rt.example.com.json"' in exp_json.headers["content-disposition"]
    assert exp_json.json()["zone"]["name"] == "rt.example.com."
    assert len(exp_json.json()["records"]) == 6

    # Round trip: import exported BIND into a second zone -> export BIND -> compare non-system lines
    zid2 = _create_zone(client, "rt.example.com")
    imp2 = client.post(
        f"/api/v1/hostedzones/{zid2}/import?mode=skip&dry_run=false",
        json={"content": exp_bind_1.text},
    )
    assert imp2.status_code == 200
    assert imp2.json()["errors"] == []

    exp_bind_2 = client.get(f"/api/v1/hostedzones/{zid2}/export?format=bind")
    assert exp_bind_2.status_code == 200

    def _non_system_lines(text: str) -> list[str]:
        return [
            line
            for line in text.splitlines()
            if (
                line
                and not line.startswith("$")
                and " IN SOA " not in line
                and " IN NS " not in line
            )
        ]

    assert _non_system_lines(exp_bind_1.text) == _non_system_lines(exp_bind_2.text)
