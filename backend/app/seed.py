import json
import uuid
from typing import NotRequired, TypedDict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models.extras import (
    CidrCollection,
    DomainRequest,
    FirewallDomainList,
    FirewallRuleGroup,
    HealthCheck,
    RegisteredDomain,
    ResolverEndpoint,
    ResolverQueryLog,
    ResolverRule,
    Route53Profile,
    TrafficPolicy,
    TrafficPolicyInstance,
    ZoneDnssecConfig,
)
from app.models.hosted_zone import HostedZone, HostedZoneTag, HostedZoneVpc
from app.models.record_set import RecordSet, RecordValue
from app.models.user import User
from app.security import format_utc, hash_password, utc_now


class _SeedRecord(TypedDict):
    name: str
    rtype: str
    values: list[str]
    ttl: int | None
    routing_policy: NotRequired[str]
    set_identifier: NotRequired[str]
    routing_config: NotRequired[dict[str, object] | None]
    is_alias: NotRequired[int]
    alias_target: NotRequired[str | None]
    alias_hosted_zone_id: NotRequired[str | None]
    evaluate_target_health: NotRequired[int]


def _add_record(
    db: Session,
    *,
    zone_id: str,
    name: str,
    rtype: str,
    values: list[str],
    ttl: int | None = 300,
    routing_policy: str = "simple",
    set_identifier: str = "",
    routing_config: dict[str, object] | None = None,
    is_alias: int = 0,
    alias_target: str | None = None,
    alias_hosted_zone_id: str | None = None,
    evaluate_target_health: int = 0,
    is_system: int = 0,
    now_iso: str,
) -> None:
    record_id = uuid.uuid4().hex
    record = RecordSet(
        id=record_id,
        zone_id=zone_id,
        name=name,
        type=rtype,
        ttl=None if is_alias else ttl,
        routing_policy=routing_policy,
        set_identifier=set_identifier,
        routing_config=json.dumps(routing_config) if routing_config is not None else None,
        is_alias=is_alias,
        alias_target=alias_target,
        alias_hosted_zone_id=alias_hosted_zone_id,
        evaluate_target_health=evaluate_target_health,
        is_system=is_system,
        created_at=now_iso,
        updated_at=now_iso,
    )
    db.add(record)
    for pos, val in enumerate(values):
        db.add(RecordValue(record_set_id=record_id, position=pos, value=val))


def _add_system_ns_soa(db: Session, zone_id: str, zone_name: str, now_iso: str) -> None:
    ns_servers = [
        "ns-101.awsdns-12.com.",
        "ns-642.awsdns-16.net.",
        "ns-1284.awsdns-32.org.",
        "ns-1926.awsdns-48.co.uk.",
    ]
    _add_record(
        db,
        zone_id=zone_id,
        name=zone_name,
        rtype="NS",
        values=ns_servers,
        ttl=172800,
        is_system=1,
        now_iso=now_iso,
    )
    _add_record(
        db,
        zone_id=zone_id,
        name=zone_name,
        rtype="SOA",
        values=[f"{ns_servers[0]} awsdns-hostmaster.amazon.com. 1 7200 900 1209600 86400"],
        ttl=900,
        is_system=1,
        now_iso=now_iso,
    )


def seed_extras(db: Session, user: User) -> None:
    """Seed realistic data for all Route 53 extra sections idempotently."""
    existing_hc = db.scalars(
        select(HealthCheck.id).where(HealthCheck.owner_id == user.id).limit(1)
    ).first()
    if existing_hc is not None:
        return

    now_iso = format_utc(utc_now())

    # 1. Health checks (3 Healthy, 1 Unhealthy)
    db.add_all(
        [
            HealthCheck(
                id="hc-01a2b3c4d5e6f0001",
                owner_id=user.id,
                name="api-prod-https",
                type="HTTPS",
                domain_name="api.example.com",
                port=443,
                resource_path="/health",
                request_interval=30,
                failure_threshold=3,
                status="Healthy",
                created_at=now_iso,
            ),
            HealthCheck(
                id="hc-01a2b3c4d5e6f0002",
                owner_id=user.id,
                name="web-alb-http",
                type="HTTP",
                ip_address="192.0.2.10",
                port=80,
                resource_path="/status",
                request_interval=30,
                failure_threshold=3,
                status="Healthy",
                created_at=now_iso,
            ),
            HealthCheck(
                id="hc-01a2b3c4d5e6f0003",
                owner_id=user.id,
                name="eu-failover-tcp",
                type="TCP",
                ip_address="198.51.100.42",
                port=443,
                request_interval=10,
                failure_threshold=2,
                status="Healthy",
                created_at=now_iso,
            ),
            HealthCheck(
                id="hc-01a2b3c4d5e6f0004",
                owner_id=user.id,
                name="legacy-worker-http",
                type="HTTP",
                domain_name="legacy.example.com",
                port=8080,
                resource_path="/ping",
                request_interval=30,
                failure_threshold=3,
                status="Unhealthy",
                created_at=now_iso,
            ),
        ]
    )

    # 2. Route 53 Profiles
    db.add_all(
        [
            Route53Profile(
                id="rp-01a2b3c4d5e6f0001",
                owner_id=user.id,
                name="corp-baseline-profile",
                status="COMPLETE",
                vpc_count=2,
                resource_count=4,
                description="Baseline DNS Firewall and private hosted zone associations",
                created_at=now_iso,
            ),
            Route53Profile(
                id="rp-01a2b3c4d5e6f0002",
                owner_id=user.id,
                name="dev-sandbox-profile",
                status="COMPLETE",
                vpc_count=1,
                resource_count=2,
                description="Sandbox profile for non-production VPCs",
                created_at=now_iso,
            ),
        ]
    )

    # 3. CIDR Collections
    db.add_all(
        [
            CidrCollection(
                id="cc-01a2b3c4d5e6f0001",
                owner_id=user.id,
                name="office-and-cdn-cidrs",
                arn=f"arn:aws:route53::{user.account_id}:cidrcollection/cc-01a2b3c4d5e6f0001",
                locations_json=json.dumps(
                    [
                        {
                            "location_name": "US-East",
                            "cidr_blocks": ["192.0.2.0/24", "198.51.100.0/24"],
                        },
                        {"location_name": "EU-West", "cidr_blocks": ["203.0.113.0/24"]},
                        {"location_name": "APAC", "cidr_blocks": ["10.40.0.0/16"]},
                    ]
                ),
                created_at=now_iso,
            ),
            CidrCollection(
                id="cc-01a2b3c4d5e6f0002",
                owner_id=user.id,
                name="partner-allowlist-cidrs",
                arn=f"arn:aws:route53::{user.account_id}:cidrcollection/cc-01a2b3c4d5e6f0002",
                locations_json=json.dumps(
                    [
                        {"location_name": "Partner-HQ", "cidr_blocks": ["172.16.0.0/12"]},
                    ]
                ),
                created_at=now_iso,
            ),
        ]
    )

    # 4. Traffic Policies & Policy Records
    tp1_doc = {
        "AWSPolicyFormatVersion": "2015-10-01",
        "RecordType": "A",
        "StartRule": "geo-root",
        "Endpoints": {
            "ep-us": {"Type": "value", "Value": "192.0.2.10"},
            "ep-eu": {"Type": "value", "Value": "198.51.100.10"},
        },
        "Rules": {
            "geo-root": {
                "RuleType": "geo",
                "Locations": [
                    {"Country": "US", "EndpointReference": "ep-us"},
                    {"Continent": "EU", "EndpointReference": "ep-eu"},
                    {"IsDefault": True, "EndpointReference": "ep-us"},
                ],
            }
        },
    }
    tp2_doc = {
        "AWSPolicyFormatVersion": "2015-10-01",
        "RecordType": "A",
        "StartRule": "weighted-split",
        "Endpoints": {
            "blue": {"Type": "value", "Value": "192.0.2.50"},
            "green": {"Type": "value", "Value": "192.0.2.60"},
        },
        "Rules": {
            "weighted-split": {
                "RuleType": "weighted",
                "Items": [
                    {"Weight": 90, "EndpointReference": "blue"},
                    {"Weight": 10, "EndpointReference": "green"},
                ],
            }
        },
    }
    db.add_all(
        [
            TrafficPolicy(
                id="tp-01a2b3c4d5e6f0001",
                owner_id=user.id,
                name="geo-weighted-api",
                latest_version=2,
                comment="Route API traffic by geography with US fallback",
                document_json=json.dumps(tp1_doc),
                created_at=now_iso,
            ),
            TrafficPolicy(
                id="tp-01a2b3c4d5e6f0002",
                owner_id=user.id,
                name="blue-green-web",
                latest_version=1,
                comment="90/10 blue-green canary split for web tier",
                document_json=json.dumps(tp2_doc),
                created_at=now_iso,
            ),
        ]
    )
    db.add_all(
        [
            TrafficPolicyInstance(
                id="tpi-01a2b3c4d5e6f0001",
                owner_id=user.id,
                hosted_zone_id="Z0123456789EXA",
                hosted_zone_name="example.com.",
                name="api.example.com.",
                record_type="A",
                traffic_policy_id="tp-01a2b3c4d5e6f0001",
                traffic_policy_name="geo-weighted-api",
                traffic_policy_version=2,
                ttl=60,
                state="Applied",
                created_at=now_iso,
            ),
            TrafficPolicyInstance(
                id="tpi-01a2b3c4d5e6f0002",
                owner_id=user.id,
                hosted_zone_id="Z0123456789EXA",
                hosted_zone_name="example.com.",
                name="www.example.com.",
                record_type="A",
                traffic_policy_id="tp-01a2b3c4d5e6f0002",
                traffic_policy_name="blue-green-web",
                traffic_policy_version=1,
                ttl=300,
                state="Applied",
                created_at=now_iso,
            ),
        ]
    )

    # 5. Registered Domains & Domain Requests
    default_ns = [
        "ns-101.awsdns-12.com.",
        "ns-642.awsdns-16.net.",
        "ns-1284.awsdns-32.org.",
        "ns-1926.awsdns-48.co.uk.",
    ]
    db.add_all(
        [
            RegisteredDomain(
                id="dom-01a2b3c4d5e6f0001",
                owner_id=user.id,
                domain_name="example.com.",
                status="Active",
                auto_renew=1,
                transfer_lock=1,
                expires_at="2028-05-14T00:00:00Z",
                registrar="Amazon Registrar, Inc.",
                name_servers_json=json.dumps(default_ns),
                created_at=now_iso,
            ),
            RegisteredDomain(
                id="dom-01a2b3c4d5e6f0002",
                owner_id=user.id,
                domain_name="example.org.",
                status="Active",
                auto_renew=1,
                transfer_lock=1,
                expires_at="2027-11-20T00:00:00Z",
                registrar="Amazon Registrar, Inc.",
                name_servers_json=json.dumps(default_ns),
                created_at=now_iso,
            ),
            RegisteredDomain(
                id="dom-01a2b3c4d5e6f0003",
                owner_id=user.id,
                domain_name="internal-portal.net.",
                status="ExpiringSoon",
                auto_renew=0,
                transfer_lock=1,
                expires_at="2027-01-05T00:00:00Z",
                registrar="Amazon Registrar, Inc.",
                name_servers_json=json.dumps(default_ns),
                created_at=now_iso,
            ),
        ]
    )
    db.add_all(
        [
            DomainRequest(
                id="req-01a2b3c4d5e6f0001",
                owner_id=user.id,
                domain_name="example.com.",
                operation_type="REGISTER_DOMAIN",
                status="SUCCESSFUL",
                message="Domain registration completed",
                submitted_at=now_iso,
            ),
            DomainRequest(
                id="req-01a2b3c4d5e6f0002",
                owner_id=user.id,
                domain_name="example.org.",
                operation_type="RENEW_DOMAIN",
                status="SUCCESSFUL",
                message="Domain renewed for 1 year",
                submitted_at=now_iso,
            ),
            DomainRequest(
                id="req-01a2b3c4d5e6f0003",
                owner_id=user.id,
                domain_name="internal-portal.net.",
                operation_type="TRANSFER_IN",
                status="IN_PROGRESS",
                message="Awaiting losing registrar approval",
                submitted_at=now_iso,
            ),
        ]
    )

    # 6. Resolver Endpoints, Rules, Query Logs
    db.add_all(
        [
            ResolverEndpoint(
                id="rslvr-in-01a2b3c4d5e601",
                owner_id=user.id,
                name="corp-inbound-us-east-1",
                direction="INBOUND",
                vpc_id="vpc-0a1b2c3d4e5f00001",
                region="us-east-1",
                ip_addresses_json=json.dumps(
                    [
                        {"subnet_id": "subnet-0111a", "ip": "10.0.1.10", "az": "us-east-1a"},
                        {"subnet_id": "subnet-0111b", "ip": "10.0.2.10", "az": "us-east-1b"},
                    ]
                ),
                status="OPERATIONAL",
                created_at=now_iso,
            ),
            ResolverEndpoint(
                id="rslvr-in-01a2b3c4d5e602",
                owner_id=user.id,
                name="dmz-inbound-us-west-2",
                direction="INBOUND",
                vpc_id="vpc-0a1b2c3d4e5f00003",
                region="us-west-2",
                ip_addresses_json=json.dumps(
                    [
                        {"subnet_id": "subnet-0222a", "ip": "10.2.1.10", "az": "us-west-2a"},
                        {"subnet_id": "subnet-0222b", "ip": "10.2.2.10", "az": "us-west-2b"},
                    ]
                ),
                status="OPERATIONAL",
                created_at=now_iso,
            ),
            ResolverEndpoint(
                id="rslvr-out-01a2b3c4d5e601",
                owner_id=user.id,
                name="corp-outbound-us-east-1",
                direction="OUTBOUND",
                vpc_id="vpc-0a1b2c3d4e5f00001",
                region="us-east-1",
                ip_addresses_json=json.dumps(
                    [
                        {"subnet_id": "subnet-0111a", "ip": "10.0.1.20", "az": "us-east-1a"},
                        {"subnet_id": "subnet-0111b", "ip": "10.0.2.20", "az": "us-east-1b"},
                    ]
                ),
                status="OPERATIONAL",
                created_at=now_iso,
            ),
            ResolverEndpoint(
                id="rslvr-out-01a2b3c4d5e602",
                owner_id=user.id,
                name="hybrid-outbound-eu-west-1",
                direction="OUTBOUND",
                vpc_id="vpc-0a1b2c3d4e5f00004",
                region="eu-west-1",
                ip_addresses_json=json.dumps(
                    [
                        {"subnet_id": "subnet-0333a", "ip": "10.4.1.20", "az": "eu-west-1a"},
                        {"subnet_id": "subnet-0333b", "ip": "10.4.2.20", "az": "eu-west-1b"},
                    ]
                ),
                status="OPERATIONAL",
                created_at=now_iso,
            ),
        ]
    )
    db.add_all(
        [
            ResolverRule(
                id="rslvr-rr-01a2b3c4d5e601",
                owner_id=user.id,
                name="onprem-corp-forward",
                domain_name="onprem.corp.local.",
                rule_type="FORWARD",
                target_ips_json=json.dumps([{"ip": "10.100.0.53", "port": 53}]),
                outbound_endpoint_id="rslvr-out-01a2b3c4d5e601",
                status="COMPLETE",
                created_at=now_iso,
            ),
            ResolverRule(
                id="rslvr-rr-01a2b3c4d5e602",
                owner_id=user.id,
                name="ad-internal-forward",
                domain_name="ad.internal.net.",
                rule_type="FORWARD",
                target_ips_json=json.dumps(
                    [{"ip": "10.100.1.53", "port": 53}, {"ip": "10.100.2.53", "port": 53}]
                ),
                outbound_endpoint_id="rslvr-out-01a2b3c4d5e601",
                status="COMPLETE",
                created_at=now_iso,
            ),
            ResolverRule(
                id="rslvr-rr-01a2b3c4d5e603",
                owner_id=user.id,
                name="aws-default-internet",
                domain_name=".",
                rule_type="SYSTEM",
                target_ips_json="[]",
                outbound_endpoint_id=None,
                status="COMPLETE",
                created_at=now_iso,
            ),
        ]
    )
    db.add_all(
        [
            ResolverQueryLog(
                id="rslvr-qlc-01a2b3c4d5e601",
                owner_id=user.id,
                name="prod-vpc-dns-logs",
                destination_type="CLOUDWATCH_LOGS",
                destination_arn=f"arn:aws:logs:us-east-1:{user.account_id}:log-group:/aws/route53/prod-vpc",
                vpc_id="vpc-0a1b2c3d4e5f00001",
                status="CREATED",
                created_at=now_iso,
            ),
            ResolverQueryLog(
                id="rslvr-qlc-01a2b3c4d5e602",
                owner_id=user.id,
                name="security-audit-s3-logs",
                destination_type="S3",
                destination_arn="arn:aws:s3:::corp-dns-security-audit-logs",
                vpc_id="vpc-0a1b2c3d4e5f00003",
                status="CREATED",
                created_at=now_iso,
            ),
        ]
    )

    # 7. DNS Firewall Domain Lists & Rule Groups
    db.add_all(
        [
            FirewallDomainList(
                id="rslvr-fdl-01a2b3c4d5e601",
                owner_id=user.id,
                name="AWSManagedDomainsBotnetCommandandControl",
                is_managed=1,
                domains_json=json.dumps(["c2-bad.example.invalid.", "botnet.example.invalid."]),
                created_at=now_iso,
            ),
            FirewallDomainList(
                id="rslvr-fdl-01a2b3c4d5e602",
                owner_id=user.id,
                name="AWSManagedDomainsMalwareDomainList",
                is_managed=1,
                domains_json=json.dumps(
                    ["malware-drop.example.invalid.", "phish.example.invalid."]
                ),
                created_at=now_iso,
            ),
            FirewallDomainList(
                id="rslvr-fdl-01a2b3c4d5e603",
                owner_id=user.id,
                name="blocked-social-and-ads",
                is_managed=0,
                domains_json=json.dumps(["ads.tracker.example.", "social.distraction.example."]),
                created_at=now_iso,
            ),
        ]
    )
    db.add_all(
        [
            FirewallRuleGroup(
                id="rslvr-frg-01a2b3c4d5e601",
                owner_id=user.id,
                name="prod-egress-baseline",
                owner_account=user.account_id,
                share_status="NOT_SHARED",
                rules_json=json.dumps(
                    [
                        {
                            "name": "block-botnet-c2",
                            "priority": 100,
                            "action": "BLOCK",
                            "domain_list_id": "rslvr-fdl-01a2b3c4d5e601",
                            "domain_list_name": "AWSManagedDomainsBotnetCommandandControl",
                        },
                        {
                            "name": "alert-malware",
                            "priority": 200,
                            "action": "ALERT",
                            "domain_list_id": "rslvr-fdl-01a2b3c4d5e602",
                            "domain_list_name": "AWSManagedDomainsMalwareDomainList",
                        },
                    ]
                ),
                created_at=now_iso,
            ),
            FirewallRuleGroup(
                id="rslvr-frg-01a2b3c4d5e602",
                owner_id=user.id,
                name="strict-compliance-rules",
                owner_account=user.account_id,
                share_status="NOT_SHARED",
                rules_json=json.dumps(
                    [
                        {
                            "name": "block-social-ads",
                            "priority": 100,
                            "action": "BLOCK",
                            "domain_list_id": "rslvr-fdl-01a2b3c4d5e603",
                            "domain_list_name": "blocked-social-and-ads",
                        }
                    ]
                ),
                created_at=now_iso,
            ),
        ]
    )

    # 8. DNSSEC configs for seeded zones
    db.add_all(
        [
            ZoneDnssecConfig(
                zone_id="Z0123456789EXA",
                status="SIGNING",
                ksk_name="example-com-ksk-2026",
                kms_key_arn=f"arn:aws:kms:us-east-1:{user.account_id}:key/1234abcd-12ab-34cd-56ef-1234567890ab",
                ds_record=(
                    "example.com. 3600 IN DS 12345 13 2 "
                    "A1B2C3D4E5F60718293A4B5C6D7E8F90123456789ABCDEF0123456789ABCDEF0"
                ),
                updated_at=now_iso,
            ),
            ZoneDnssecConfig(
                zone_id="Z0123456789BIG",
                status="NOT_SIGNING",
                ksk_name="",
                kms_key_arn="",
                ds_record="",
                updated_at=now_iso,
            ),
        ]
    )
    db.commit()


def seed_demo(db: Session) -> None:
    """Seed demo user, hosted zones, and DNS records if the database has no users."""
    existing_user = db.scalars(select(User).order_by(User.id.asc()).limit(1)).first()
    if existing_user is not None:
        seed_extras(db, existing_user)
        return

    now_iso = format_utc(utc_now())

    admin = User(
        account_id="123456789012",
        account_alias="demo-account",
        username="admin",
        password_hash=hash_password(settings.DEMO_PASSWORD),
        display_name="admin",
        created_at=now_iso,
    )
    db.add(admin)
    db.flush()

    # 1. Public zone: example.com. (~40 varied records)
    example_zone = HostedZone(
        id="Z0123456789EXA",
        owner_id=admin.id,
        name="example.com.",
        is_private=0,
        comment="Primary production domain",
        created_by="Route 53",
        created_at=now_iso,
        updated_at=now_iso,
    )
    db.add(example_zone)
    db.add(HostedZoneTag(zone_id=example_zone.id, key="Environment", value="production"))
    db.add(HostedZoneTag(zone_id=example_zone.id, key="Team", value="platform"))
    _add_system_ns_soa(db, example_zone.id, example_zone.name, now_iso)

    example_records: list[_SeedRecord] = [
        {
            "name": "example.com.",
            "rtype": "A",
            "values": ["192.0.2.10", "192.0.2.11", "192.0.2.12"],
            "ttl": 300,
        },
        {
            "name": "example.com.",
            "rtype": "AAAA",
            "values": ["2001:db8::10", "2001:db8::11"],
            "ttl": 300,
        },
        {
            "name": "example.com.",
            "rtype": "MX",
            "values": ["10 mail1.example.com.", "20 mail2.example.com."],
            "ttl": 3600,
        },
        {
            "name": "example.com.",
            "rtype": "TXT",
            "values": [
                '"v=spf1 include:_spf.example.com ~all"',
                '"google-site-verification=demo-token-123456"',
            ],
            "ttl": 300,
        },
        {
            "name": "example.com.",
            "rtype": "CAA",
            "values": ['0 issue "letsencrypt.org"', '0 iodef "mailto:security@example.com"'],
            "ttl": 3600,
        },
        {"name": "www.example.com.", "rtype": "CNAME", "values": ["example.com."], "ttl": 300},
        {
            "name": "blog.example.com.",
            "rtype": "CNAME",
            "values": ["ghost.example.net."],
            "ttl": 300,
        },
        {
            "name": "cdn.example.com.",
            "rtype": "CNAME",
            "values": ["d111111abcdef8.cloudfront.net."],
            "ttl": 300,
        },
        {
            "name": "_dmarc.example.com.",
            "rtype": "TXT",
            "values": ['"v=DMARC1; p=quarantine; rua=mailto:dmarc@example.com"'],
            "ttl": 3600,
        },
        {
            "name": "_sip._tcp.example.com.",
            "rtype": "SRV",
            "values": ["10 60 5060 sip1.example.com.", "20 40 5060 sip2.example.com."],
            "ttl": 300,
        },
        {"name": "*.apps.example.com.", "rtype": "A", "values": ["192.0.2.50"], "ttl": 60},
        {"name": "mail1.example.com.", "rtype": "A", "values": ["192.0.2.21"], "ttl": 3600},
        {"name": "mail2.example.com.", "rtype": "A", "values": ["192.0.2.22"], "ttl": 3600},
        {"name": "sip1.example.com.", "rtype": "A", "values": ["192.0.2.31"], "ttl": 300},
        {"name": "sip2.example.com.", "rtype": "A", "values": ["192.0.2.32"], "ttl": 300},
        {
            "name": "api.example.com.",
            "rtype": "A",
            "values": ["192.0.2.40"],
            "ttl": 60,
            "routing_policy": "weighted",
            "set_identifier": "api-v1",
            "routing_config": {"weight": 80},
        },
        {
            "name": "api.example.com.",
            "rtype": "A",
            "values": ["192.0.2.41"],
            "ttl": 60,
            "routing_policy": "weighted",
            "set_identifier": "api-v2",
            "routing_config": {"weight": 20},
        },
        {
            "name": "edge.example.com.",
            "rtype": "A",
            "values": [],
            "ttl": None,
            "is_alias": 1,
            "alias_target": "d111111abcdef8.cloudfront.net.",
            "alias_hosted_zone_id": "Z2FDTNDATAQYW2",
            "evaluate_target_health": 0,
        },
        {"name": "docs.example.com.", "rtype": "A", "values": ["192.0.2.60"], "ttl": 300},
        {
            "name": "status.example.com.",
            "rtype": "CNAME",
            "values": ["statuspage.example.org."],
            "ttl": 300,
        },
        {"name": "auth.example.com.", "rtype": "A", "values": ["192.0.2.61"], "ttl": 300},
        {"name": "auth.example.com.", "rtype": "AAAA", "values": ["2001:db8::61"], "ttl": 300},
        {
            "name": "assets.example.com.",
            "rtype": "CNAME",
            "values": ["cdn.example.com."],
            "ttl": 300,
        },
        {"name": "metrics.example.com.", "rtype": "A", "values": ["192.0.2.62"], "ttl": 300},
        {
            "name": "grafana.example.com.",
            "rtype": "CNAME",
            "values": ["metrics.example.com."],
            "ttl": 300,
        },
        {"name": "staging.example.com.", "rtype": "A", "values": ["198.51.100.10"], "ttl": 60},
        {"name": "dev.example.com.", "rtype": "A", "values": ["198.51.100.11"], "ttl": 60},
        {"name": "qa.example.com.", "rtype": "A", "values": ["198.51.100.12"], "ttl": 60},
        {"name": "sandbox.example.com.", "rtype": "A", "values": ["198.51.100.13"], "ttl": 60},
        {"name": "webhook.example.com.", "rtype": "A", "values": ["192.0.2.70"], "ttl": 300},
        {"name": "smtp.example.com.", "rtype": "A", "values": ["192.0.2.71"], "ttl": 3600},
        {"name": "imap.example.com.", "rtype": "A", "values": ["192.0.2.72"], "ttl": 3600},
        {"name": "pop.example.com.", "rtype": "A", "values": ["192.0.2.73"], "ttl": 3600},
        {
            "name": "ns1.sub.example.com.",
            "rtype": "A",
            "values": ["192.0.2.80"],
            "ttl": 3600,
        },
        {
            "name": "sub.example.com.",
            "rtype": "NS",
            "values": ["ns1.sub.example.com."],
            "ttl": 172800,
        },
        {
            "name": "10.2.0.192.in-addr.arpa.example.com.",
            "rtype": "PTR",
            "values": ["web10.example.com."],
            "ttl": 3600,
        },
        {
            "name": "_acme-challenge.example.com.",
            "rtype": "TXT",
            "values": ['"acme-validation-placeholder"'],
            "ttl": 60,
        },
        {
            "name": "vpn.example.com.",
            "rtype": "A",
            "values": ["192.0.2.90"],
            "ttl": 300,
        },
    ]

    for rec in example_records:
        _add_record(
            db,
            zone_id=example_zone.id,
            name=rec["name"],
            rtype=rec["rtype"],
            values=rec["values"],
            ttl=rec["ttl"],
            routing_policy=rec.get("routing_policy", "simple"),
            set_identifier=rec.get("set_identifier", ""),
            routing_config=rec.get("routing_config"),
            is_alias=rec.get("is_alias", 0),
            alias_target=rec.get("alias_target"),
            alias_hosted_zone_id=rec.get("alias_hosted_zone_id"),
            evaluate_target_health=rec.get("evaluate_target_health", 0),
            now_iso=now_iso,
        )

    # 2. Private zone: internal.example.local.
    private_zone = HostedZone(
        id="Z0123456789INT",
        owner_id=admin.id,
        name="internal.example.local.",
        is_private=1,
        comment="Private VPC service discovery",
        created_by="Route 53",
        created_at=now_iso,
        updated_at=now_iso,
    )
    db.add(private_zone)
    db.add(
        HostedZoneVpc(
            zone_id=private_zone.id,
            vpc_id="vpc-0a1b2c3d4e5f60001",
            region="us-east-1",
        )
    )
    _add_system_ns_soa(db, private_zone.id, private_zone.name, now_iso)
    for host, ip in [
        ("db.internal.example.local.", "10.0.10.10"),
        ("redis.internal.example.local.", "10.0.10.20"),
        ("api.internal.example.local.", "10.0.20.10"),
    ]:
        _add_record(
            db,
            zone_id=private_zone.id,
            name=host,
            rtype="A",
            values=[ip],
            ttl=60,
            now_iso=now_iso,
        )

    # 3. Large public zone: big.example.org. (system NS + SOA + 150 A records)
    big_zone = HostedZone(
        id="Z0123456789BIG",
        owner_id=admin.id,
        name="big.example.org.",
        is_private=0,
        comment="Large zone for pagination and search testing",
        created_by="Route 53",
        created_at=now_iso,
        updated_at=now_iso,
    )
    db.add(big_zone)
    _add_system_ns_soa(db, big_zone.id, big_zone.name, now_iso)
    for idx in range(1, 151):
        _add_record(
            db,
            zone_id=big_zone.id,
            name=f"record{idx:03d}.big.example.org.",
            rtype="A",
            values=[f"192.0.2.{(idx % 250) + 1}"],
            ttl=300,
            now_iso=now_iso,
        )

    db.flush()
    seed_extras(db, admin)
    db.commit()
