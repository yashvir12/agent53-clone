import hashlib
import json
import uuid
from datetime import timedelta
from typing import Any

from fastapi import status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.dns.defaults import generate_name_servers
from app.dns.names import normalise_record_name, normalise_zone_name
from app.errors import ApiError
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
from app.models.hosted_zone import HostedZone, HostedZoneVpc
from app.models.record_set import RecordSet
from app.models.user import User
from app.routers.meta import MOCK_VPCS
from app.schemas.extras import (
    CidrCollectionCreate,
    CidrCollectionOut,
    CidrLocation,
    DashboardCounts,
    DashboardResponse,
    DomainRequestOut,
    FirewallDomainListCreate,
    FirewallDomainListOut,
    FirewallDomainListUpdate,
    FirewallRuleGroupCreate,
    FirewallRuleGroupOut,
    FirewallRuleItem,
    HealthCheckCreate,
    HealthCheckOut,
    HealthCheckPatch,
    RegisteredDomainCreate,
    RegisteredDomainOut,
    RegisteredDomainPatch,
    ResolverEndpointCreate,
    ResolverEndpointOut,
    ResolverIpAddress,
    ResolverQueryLogCreate,
    ResolverQueryLogOut,
    ResolverRuleCreate,
    ResolverRuleOut,
    ResolverTargetIp,
    ResolverVpcOut,
    Route53ProfileCreate,
    Route53ProfileOut,
    TrafficPolicyCreate,
    TrafficPolicyInstanceCreate,
    TrafficPolicyInstanceOut,
    TrafficPolicyOut,
    ZoneDnssecOut,
    ZoneDnssecUpdate,
)
from app.schemas.hosted_zone import HostedZoneSummary
from app.security import format_utc, utc_now
from app.services.zones import get_owned_zone


def _short_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:14]}"


def _get_owned_or_404[ModelT](
    db: Session,
    model: type[ModelT],
    item_id: str,
    owner_id: int,
    label: str,
) -> ModelT:
    stmt = select(model).where(
        getattr(model, "id") == item_id,  # noqa: B009
        getattr(model, "owner_id") == owner_id,  # noqa: B009
    )
    obj = db.scalars(stmt).first()
    if obj is None:
        raise ApiError(
            "ResourceNotFound",
            f"{label} '{item_id}' not found.",
            status.HTTP_404_NOT_FOUND,
        )
    return obj


# --- Dashboard ---
def get_dashboard(db: Session, user: User) -> DashboardResponse:
    """Aggregate Route 53 dashboard counts, recent hosted zones, and health checks."""
    hz_count = db.scalar(
        select(func.count(HostedZone.id)).where(HostedZone.owner_id == user.id)
    ) or 0
    rec_count = (
        db.scalar(
            select(func.count(RecordSet.id))
            .join(HostedZone, RecordSet.zone_id == HostedZone.id)
            .where(HostedZone.owner_id == user.id)
        )
        or 0
    )

    hcs = db.scalars(
        select(HealthCheck)
        .where(HealthCheck.owner_id == user.id)
        .order_by(HealthCheck.created_at.desc(), HealthCheck.name.asc())
    ).all()
    healthy = sum(1 for h in hcs if h.status == "Healthy")
    unhealthy = len(hcs) - healthy

    dom_count = db.scalar(
        select(func.count(RegisteredDomain.id)).where(RegisteredDomain.owner_id == user.id)
    ) or 0
    ep_count = db.scalar(
        select(func.count(ResolverEndpoint.id)).where(ResolverEndpoint.owner_id == user.id)
    ) or 0
    rule_count = db.scalar(
        select(func.count(ResolverRule.id)).where(ResolverRule.owner_id == user.id)
    ) or 0
    frg_count = db.scalar(
        select(func.count(FirewallRuleGroup.id)).where(FirewallRuleGroup.owner_id == user.id)
    ) or 0
    prof_count = db.scalar(
        select(func.count(Route53Profile.id)).where(Route53Profile.owner_id == user.id)
    ) or 0
    cidr_count = db.scalar(
        select(func.count(CidrCollection.id)).where(CidrCollection.owner_id == user.id)
    ) or 0
    tp_count = db.scalar(
        select(func.count(TrafficPolicy.id)).where(TrafficPolicy.owner_id == user.id)
    ) or 0

    rc_subq = (
        select(
            RecordSet.zone_id.label("zone_id"),
            func.count(RecordSet.id).label("record_count"),
        )
        .group_by(RecordSet.zone_id)
        .subquery()
    )
    rc_expr = func.coalesce(rc_subq.c.record_count, 0)
    zone_rows = db.execute(
        select(HostedZone, rc_expr.label("rc"))
        .outerjoin(rc_subq, HostedZone.id == rc_subq.c.zone_id)
        .where(HostedZone.owner_id == user.id)
        .order_by(HostedZone.updated_at.desc(), HostedZone.name.asc())
        .limit(5)
    ).all()

    recent_zones = [
        HostedZoneSummary(
            id=z.id,
            name=z.name,
            is_private=bool(z.is_private),
            comment=z.comment,
            created_by=z.created_by,
            record_count=int(rc),
            created_at=z.created_at,
            updated_at=z.updated_at,
        )
        for z, rc in zone_rows
    ]

    return DashboardResponse(
        counts=DashboardCounts(
            hosted_zones=int(hz_count),
            total_records=int(rec_count),
            health_checks_total=len(hcs),
            health_checks_healthy=healthy,
            health_checks_unhealthy=unhealthy,
            registered_domains=int(dom_count),
            resolver_endpoints=int(ep_count),
            resolver_rules=int(rule_count),
            firewall_rule_groups=int(frg_count),
            profiles=int(prof_count),
            cidr_collections=int(cidr_count),
            traffic_policies=int(tp_count),
        ),
        recent_zones=recent_zones,
        health_checks=[_hc_out(h) for h in hcs],
    )


# --- Health Checks ---
def _hc_out(h: HealthCheck) -> HealthCheckOut:
    return HealthCheckOut(
        id=h.id,
        name=h.name,
        type=h.type,
        ip_address=h.ip_address,
        domain_name=h.domain_name,
        port=h.port,
        resource_path=h.resource_path,
        request_interval=h.request_interval,
        failure_threshold=h.failure_threshold,
        status=h.status,
        created_at=h.created_at,
    )


def list_health_checks(db: Session, user: User) -> list[HealthCheckOut]:
    rows = db.scalars(
        select(HealthCheck)
        .where(HealthCheck.owner_id == user.id)
        .order_by(HealthCheck.name.asc())
    ).all()
    return [_hc_out(r) for r in rows]


def create_health_check(db: Session, user: User, payload: HealthCheckCreate) -> HealthCheckOut:
    now_iso = format_utc(utc_now())
    hc = HealthCheck(
        id=_short_id("hc"),
        owner_id=user.id,
        name=payload.name.strip(),
        type=payload.type,
        ip_address=payload.ip_address,
        domain_name=payload.domain_name,
        port=payload.port,
        resource_path=payload.resource_path,
        request_interval=payload.request_interval,
        failure_threshold=payload.failure_threshold,
        status="Healthy",
        created_at=now_iso,
    )
    db.add(hc)
    db.flush()
    return _hc_out(hc)


def update_health_check(
    db: Session, user: User, hc_id: str, payload: HealthCheckPatch
) -> HealthCheckOut:
    hc = _get_owned_or_404(db, HealthCheck, hc_id, user.id, "Health check")
    if payload.status is not None:
        hc.status = payload.status
    if payload.request_interval is not None:
        hc.request_interval = payload.request_interval
    if payload.failure_threshold is not None:
        hc.failure_threshold = payload.failure_threshold
    db.flush()
    return _hc_out(hc)


def delete_health_check(db: Session, user: User, hc_id: str) -> None:
    hc = _get_owned_or_404(db, HealthCheck, hc_id, user.id, "Health check")
    db.delete(hc)
    db.flush()


# --- Profiles ---
def _profile_out(p: Route53Profile) -> Route53ProfileOut:
    return Route53ProfileOut(
        id=p.id,
        name=p.name,
        status=p.status,
        vpc_count=p.vpc_count,
        resource_count=p.resource_count,
        description=p.description,
        created_at=p.created_at,
    )


def list_profiles(db: Session, user: User) -> list[Route53ProfileOut]:
    rows = db.scalars(
        select(Route53Profile)
        .where(Route53Profile.owner_id == user.id)
        .order_by(Route53Profile.name.asc())
    ).all()
    return [_profile_out(r) for r in rows]


def create_profile(
    db: Session, user: User, payload: Route53ProfileCreate
) -> Route53ProfileOut:
    prof = Route53Profile(
        id=_short_id("rp"),
        owner_id=user.id,
        name=payload.name.strip(),
        status="COMPLETE",
        vpc_count=payload.vpc_count,
        resource_count=payload.resource_count,
        description=payload.description,
        created_at=format_utc(utc_now()),
    )
    db.add(prof)
    db.flush()
    return _profile_out(prof)


def delete_profile(db: Session, user: User, prof_id: str) -> None:
    prof = _get_owned_or_404(db, Route53Profile, prof_id, user.id, "Profile")
    db.delete(prof)
    db.flush()


# --- CIDR Collections ---
def _cidr_out(c: CidrCollection) -> CidrCollectionOut:
    raw = json.loads(c.locations_json) if c.locations_json else []
    locs = [CidrLocation(**item) for item in raw]
    return CidrCollectionOut(
        id=c.id,
        name=c.name,
        arn=c.arn,
        locations=locs,
        created_at=c.created_at,
    )


def list_cidr_collections(db: Session, user: User) -> list[CidrCollectionOut]:
    rows = db.scalars(
        select(CidrCollection)
        .where(CidrCollection.owner_id == user.id)
        .order_by(CidrCollection.name.asc())
    ).all()
    return [_cidr_out(r) for r in rows]


def create_cidr_collection(
    db: Session, user: User, payload: CidrCollectionCreate
) -> CidrCollectionOut:
    cid = _short_id("cc")
    col = CidrCollection(
        id=cid,
        owner_id=user.id,
        name=payload.name.strip(),
        arn=f"arn:aws:route53::{user.account_id}:cidrcollection/{cid}",
        locations_json=json.dumps([loc.model_dump() for loc in payload.locations]),
        created_at=format_utc(utc_now()),
    )
    db.add(col)
    db.flush()
    return _cidr_out(col)


def delete_cidr_collection(db: Session, user: User, cid: str) -> None:
    col = _get_owned_or_404(db, CidrCollection, cid, user.id, "CIDR collection")
    db.delete(col)
    db.flush()


# --- Traffic Policies & Policy Records ---
def _tp_out(tp: TrafficPolicy) -> TrafficPolicyOut:
    doc: dict[str, Any] = json.loads(tp.document_json) if tp.document_json else {}
    return TrafficPolicyOut(
        id=tp.id,
        name=tp.name,
        latest_version=tp.latest_version,
        comment=tp.comment,
        document=doc,
        created_at=tp.created_at,
    )


def list_traffic_policies(db: Session, user: User) -> list[TrafficPolicyOut]:
    rows = db.scalars(
        select(TrafficPolicy)
        .where(TrafficPolicy.owner_id == user.id)
        .order_by(TrafficPolicy.name.asc())
    ).all()
    return [_tp_out(r) for r in rows]


def create_traffic_policy(
    db: Session, user: User, payload: TrafficPolicyCreate
) -> TrafficPolicyOut:
    tp = TrafficPolicy(
        id=_short_id("tp"),
        owner_id=user.id,
        name=payload.name.strip(),
        latest_version=1,
        comment=payload.comment,
        document_json=json.dumps(payload.document),
        created_at=format_utc(utc_now()),
    )
    db.add(tp)
    db.flush()
    return _tp_out(tp)


def delete_traffic_policy(db: Session, user: User, tp_id: str) -> None:
    tp = _get_owned_or_404(db, TrafficPolicy, tp_id, user.id, "Traffic policy")
    db.delete(tp)
    db.flush()


def _tpi_out(tpi: TrafficPolicyInstance) -> TrafficPolicyInstanceOut:
    return TrafficPolicyInstanceOut(
        id=tpi.id,
        hosted_zone_id=tpi.hosted_zone_id,
        hosted_zone_name=tpi.hosted_zone_name,
        name=tpi.name,
        record_type=tpi.record_type,
        traffic_policy_id=tpi.traffic_policy_id,
        traffic_policy_name=tpi.traffic_policy_name,
        traffic_policy_version=tpi.traffic_policy_version,
        ttl=tpi.ttl,
        state=tpi.state,
        created_at=tpi.created_at,
    )


def list_policy_records(db: Session, user: User) -> list[TrafficPolicyInstanceOut]:
    rows = db.scalars(
        select(TrafficPolicyInstance)
        .where(TrafficPolicyInstance.owner_id == user.id)
        .order_by(TrafficPolicyInstance.name.asc())
    ).all()
    return [_tpi_out(r) for r in rows]


def create_policy_record(
    db: Session, user: User, payload: TrafficPolicyInstanceCreate
) -> TrafficPolicyInstanceOut:
    zone = get_owned_zone(db, payload.hosted_zone_id, user.id)
    tp = _get_owned_or_404(
        db, TrafficPolicy, payload.traffic_policy_id, user.id, "Traffic policy"
    )
    fqdn = normalise_record_name(payload.name, zone.name)
    tpi = TrafficPolicyInstance(
        id=_short_id("tpi"),
        owner_id=user.id,
        hosted_zone_id=zone.id,
        hosted_zone_name=zone.name,
        name=fqdn,
        record_type=payload.record_type.upper(),
        traffic_policy_id=tp.id,
        traffic_policy_name=tp.name,
        traffic_policy_version=payload.traffic_policy_version,
        ttl=payload.ttl,
        state="Applied",
        created_at=format_utc(utc_now()),
    )
    db.add(tpi)
    db.flush()
    return _tpi_out(tpi)


def delete_policy_record(db: Session, user: User, tpi_id: str) -> None:
    tpi = _get_owned_or_404(db, TrafficPolicyInstance, tpi_id, user.id, "Policy record")
    db.delete(tpi)
    db.flush()


# --- Domains & Requests ---
def _domain_out(d: RegisteredDomain) -> RegisteredDomainOut:
    ns: list[str] = json.loads(d.name_servers_json) if d.name_servers_json else []
    return RegisteredDomainOut(
        id=d.id,
        domain_name=d.domain_name,
        status=d.status,
        auto_renew=bool(d.auto_renew),
        transfer_lock=bool(d.transfer_lock),
        expires_at=d.expires_at,
        registrar=d.registrar,
        name_servers=ns,
        created_at=d.created_at,
    )


def list_registered_domains(db: Session, user: User) -> list[RegisteredDomainOut]:
    rows = db.scalars(
        select(RegisteredDomain)
        .where(RegisteredDomain.owner_id == user.id)
        .order_by(RegisteredDomain.domain_name.asc())
    ).all()
    return [_domain_out(r) for r in rows]


def register_domain(
    db: Session, user: User, payload: RegisteredDomainCreate
) -> RegisteredDomainOut:
    fqdn = normalise_zone_name(payload.domain_name, field="domain_name")
    now = utc_now()
    now_iso = format_utc(now)
    expires_iso = format_utc(now + timedelta(days=365))
    dom = RegisteredDomain(
        id=_short_id("dom"),
        owner_id=user.id,
        domain_name=fqdn,
        status="Active",
        auto_renew=1 if payload.auto_renew else 0,
        transfer_lock=1 if payload.transfer_lock else 0,
        expires_at=expires_iso,
        registrar="Amazon Registrar, Inc.",
        name_servers_json=json.dumps(generate_name_servers()),
        created_at=now_iso,
    )
    req = DomainRequest(
        id=_short_id("req"),
        owner_id=user.id,
        domain_name=fqdn,
        operation_type="REGISTER_DOMAIN",
        status="SUCCESSFUL",
        message="Domain registration completed",
        submitted_at=now_iso,
    )
    db.add(dom)
    db.add(req)
    db.flush()
    return _domain_out(dom)


def update_registered_domain(
    db: Session, user: User, dom_id: str, payload: RegisteredDomainPatch
) -> RegisteredDomainOut:
    dom = _get_owned_or_404(db, RegisteredDomain, dom_id, user.id, "Registered domain")
    if payload.auto_renew is not None:
        dom.auto_renew = 1 if payload.auto_renew else 0
    if payload.transfer_lock is not None:
        dom.transfer_lock = 1 if payload.transfer_lock else 0
    db.flush()
    return _domain_out(dom)


def list_domain_requests(db: Session, user: User) -> list[DomainRequestOut]:
    rows = db.scalars(
        select(DomainRequest)
        .where(DomainRequest.owner_id == user.id)
        .order_by(DomainRequest.submitted_at.desc())
    ).all()
    return [
        DomainRequestOut(
            id=r.id,
            domain_name=r.domain_name,
            operation_type=r.operation_type,
            status=r.status,
            message=r.message,
            submitted_at=r.submitted_at,
        )
        for r in rows
    ]


# --- Resolver ---
def list_resolver_vpcs(db: Session, user: User) -> list[ResolverVpcOut]:
    counts_rows = db.execute(
        select(HostedZoneVpc.vpc_id, func.count(HostedZoneVpc.zone_id))
        .join(HostedZone, HostedZoneVpc.zone_id == HostedZone.id)
        .where(HostedZone.owner_id == user.id)
        .group_by(HostedZoneVpc.vpc_id)
    ).all()
    counts = {vpc_id: int(cnt) for vpc_id, cnt in counts_rows}
    return [
        ResolverVpcOut(
            vpc_id=v.vpc_id,
            region=v.region,
            name=v.name,
            dns_support=True,
            dns_hostnames=True,
            private_hosted_zone_count=counts.get(v.vpc_id, 0),
        )
        for v in MOCK_VPCS
    ]


def _ep_out(ep: ResolverEndpoint) -> ResolverEndpointOut:
    raw = json.loads(ep.ip_addresses_json) if ep.ip_addresses_json else []
    ips = [ResolverIpAddress(**item) for item in raw]
    return ResolverEndpointOut(
        id=ep.id,
        name=ep.name,
        direction=ep.direction,
        vpc_id=ep.vpc_id,
        region=ep.region,
        ip_addresses=ips,
        status=ep.status,
        created_at=ep.created_at,
    )


def list_resolver_endpoints(
    db: Session, user: User, direction: str | None = None
) -> list[ResolverEndpointOut]:
    stmt = select(ResolverEndpoint).where(ResolverEndpoint.owner_id == user.id)
    if direction:
        stmt = stmt.where(ResolverEndpoint.direction == direction.upper())
    rows = db.scalars(stmt.order_by(ResolverEndpoint.name.asc())).all()
    return [_ep_out(r) for r in rows]


def create_resolver_endpoint(
    db: Session, user: User, payload: ResolverEndpointCreate
) -> ResolverEndpointOut:
    prefix = "rslvr-in" if payload.direction == "INBOUND" else "rslvr-out"
    ep = ResolverEndpoint(
        id=_short_id(prefix),
        owner_id=user.id,
        name=payload.name.strip(),
        direction=payload.direction,
        vpc_id=payload.vpc_id,
        region=payload.region,
        ip_addresses_json=json.dumps([ip.model_dump() for ip in payload.ip_addresses]),
        status="OPERATIONAL",
        created_at=format_utc(utc_now()),
    )
    db.add(ep)
    db.flush()
    return _ep_out(ep)


def delete_resolver_endpoint(db: Session, user: User, ep_id: str) -> None:
    ep = _get_owned_or_404(db, ResolverEndpoint, ep_id, user.id, "Resolver endpoint")
    db.delete(ep)
    db.flush()


def _rule_out(r: ResolverRule) -> ResolverRuleOut:
    raw = json.loads(r.target_ips_json) if r.target_ips_json else []
    targets = [ResolverTargetIp(**item) for item in raw]
    return ResolverRuleOut(
        id=r.id,
        name=r.name,
        domain_name=r.domain_name,
        rule_type=r.rule_type,
        target_ips=targets,
        outbound_endpoint_id=r.outbound_endpoint_id,
        status=r.status,
        created_at=r.created_at,
    )


def list_resolver_rules(db: Session, user: User) -> list[ResolverRuleOut]:
    rows = db.scalars(
        select(ResolverRule)
        .where(ResolverRule.owner_id == user.id)
        .order_by(ResolverRule.name.asc())
    ).all()
    return [_rule_out(r) for r in rows]


def create_resolver_rule(
    db: Session, user: User, payload: ResolverRuleCreate
) -> ResolverRuleOut:
    domain = payload.domain_name.strip().lower()
    if domain != "." and not domain.endswith("."):
        domain = f"{domain}."
    rule = ResolverRule(
        id=_short_id("rslvr-rr"),
        owner_id=user.id,
        name=payload.name.strip(),
        domain_name=domain,
        rule_type=payload.rule_type,
        target_ips_json=json.dumps([t.model_dump() for t in payload.target_ips]),
        outbound_endpoint_id=payload.outbound_endpoint_id,
        status="COMPLETE",
        created_at=format_utc(utc_now()),
    )
    db.add(rule)
    db.flush()
    return _rule_out(rule)


def delete_resolver_rule(db: Session, user: User, rule_id: str) -> None:
    rule = _get_owned_or_404(db, ResolverRule, rule_id, user.id, "Resolver rule")
    db.delete(rule)
    db.flush()


def _qlog_out(q: ResolverQueryLog) -> ResolverQueryLogOut:
    return ResolverQueryLogOut(
        id=q.id,
        name=q.name,
        destination_type=q.destination_type,
        destination_arn=q.destination_arn,
        vpc_id=q.vpc_id,
        status=q.status,
        created_at=q.created_at,
    )


def list_resolver_query_logs(db: Session, user: User) -> list[ResolverQueryLogOut]:
    rows = db.scalars(
        select(ResolverQueryLog)
        .where(ResolverQueryLog.owner_id == user.id)
        .order_by(ResolverQueryLog.name.asc())
    ).all()
    return [_qlog_out(r) for r in rows]


def create_resolver_query_log(
    db: Session, user: User, payload: ResolverQueryLogCreate
) -> ResolverQueryLogOut:
    qlog = ResolverQueryLog(
        id=_short_id("rslvr-qlc"),
        owner_id=user.id,
        name=payload.name.strip(),
        destination_type=payload.destination_type,
        destination_arn=payload.destination_arn.strip(),
        vpc_id=payload.vpc_id,
        status="CREATED",
        created_at=format_utc(utc_now()),
    )
    db.add(qlog)
    db.flush()
    return _qlog_out(qlog)


def delete_resolver_query_log(db: Session, user: User, qlog_id: str) -> None:
    qlog = _get_owned_or_404(db, ResolverQueryLog, qlog_id, user.id, "Query logging config")
    db.delete(qlog)
    db.flush()


# --- DNS Firewall ---
def _fdl_out(fdl: FirewallDomainList) -> FirewallDomainListOut:
    domains: list[str] = json.loads(fdl.domains_json) if fdl.domains_json else []
    return FirewallDomainListOut(
        id=fdl.id,
        name=fdl.name,
        is_managed=bool(fdl.is_managed),
        domains=domains,
        created_at=fdl.created_at,
    )


def list_firewall_domain_lists(db: Session, user: User) -> list[FirewallDomainListOut]:
    rows = db.scalars(
        select(FirewallDomainList)
        .where(FirewallDomainList.owner_id == user.id)
        .order_by(FirewallDomainList.is_managed.desc(), FirewallDomainList.name.asc())
    ).all()
    return [_fdl_out(r) for r in rows]


def create_firewall_domain_list(
    db: Session, user: User, payload: FirewallDomainListCreate
) -> FirewallDomainListOut:
    clean_domains = [d.strip().lower() for d in payload.domains if d.strip()]
    fdl = FirewallDomainList(
        id=_short_id("rslvr-fdl"),
        owner_id=user.id,
        name=payload.name.strip(),
        is_managed=0,
        domains_json=json.dumps(clean_domains),
        created_at=format_utc(utc_now()),
    )
    db.add(fdl)
    db.flush()
    return _fdl_out(fdl)


def update_firewall_domain_list(
    db: Session, user: User, fdl_id: str, payload: FirewallDomainListUpdate
) -> FirewallDomainListOut:
    fdl = _get_owned_or_404(db, FirewallDomainList, fdl_id, user.id, "Firewall domain list")
    if fdl.is_managed:
        raise ApiError(
            "InvalidInput",
            "AWS managed domain lists cannot be modified.",
            status.HTTP_400_BAD_REQUEST,
        )
    clean_domains = [d.strip().lower() for d in payload.domains if d.strip()]
    fdl.domains_json = json.dumps(clean_domains)
    db.flush()
    return _fdl_out(fdl)


def delete_firewall_domain_list(db: Session, user: User, fdl_id: str) -> None:
    fdl = _get_owned_or_404(db, FirewallDomainList, fdl_id, user.id, "Firewall domain list")
    if fdl.is_managed:
        raise ApiError(
            "InvalidInput",
            "AWS managed domain lists cannot be deleted.",
            status.HTTP_400_BAD_REQUEST,
        )
    db.delete(fdl)
    db.flush()


def _frg_out(frg: FirewallRuleGroup) -> FirewallRuleGroupOut:
    raw = json.loads(frg.rules_json) if frg.rules_json else []
    rules = [FirewallRuleItem(**item) for item in raw]
    return FirewallRuleGroupOut(
        id=frg.id,
        name=frg.name,
        owner_account=frg.owner_account,
        share_status=frg.share_status,
        rules=rules,
        created_at=frg.created_at,
    )


def list_firewall_rule_groups(db: Session, user: User) -> list[FirewallRuleGroupOut]:
    rows = db.scalars(
        select(FirewallRuleGroup)
        .where(FirewallRuleGroup.owner_id == user.id)
        .order_by(FirewallRuleGroup.name.asc())
    ).all()
    return [_frg_out(r) for r in rows]


def create_firewall_rule_group(
    db: Session, user: User, payload: FirewallRuleGroupCreate
) -> FirewallRuleGroupOut:
    frg = FirewallRuleGroup(
        id=_short_id("rslvr-frg"),
        owner_id=user.id,
        name=payload.name.strip(),
        owner_account=user.account_id,
        share_status="NOT_SHARED",
        rules_json=json.dumps([r.model_dump() for r in payload.rules]),
        created_at=format_utc(utc_now()),
    )
    db.add(frg)
    db.flush()
    return _frg_out(frg)


def delete_firewall_rule_group(db: Session, user: User, frg_id: str) -> None:
    frg = _get_owned_or_404(db, FirewallRuleGroup, frg_id, user.id, "Firewall rule group")
    db.delete(frg)
    db.flush()


# --- Zone DNSSEC ---
def get_zone_dnssec(db: Session, user: User, zone_id: str) -> ZoneDnssecOut:
    zone = get_owned_zone(db, zone_id, user.id)
    cfg = db.scalars(select(ZoneDnssecConfig).where(ZoneDnssecConfig.zone_id == zone.id)).first()
    if cfg is None:
        return ZoneDnssecOut(
            zone_id=zone.id,
            status="NOT_SIGNING",
            ksk_name="",
            kms_key_arn="",
            ds_record="",
            updated_at=zone.updated_at,
        )
    return ZoneDnssecOut(
        zone_id=cfg.zone_id,
        status=cfg.status,
        ksk_name=cfg.ksk_name,
        kms_key_arn=cfg.kms_key_arn,
        ds_record=cfg.ds_record,
        updated_at=cfg.updated_at,
    )


def update_zone_dnssec(
    db: Session, user: User, zone_id: str, payload: ZoneDnssecUpdate
) -> ZoneDnssecOut:
    zone = get_owned_zone(db, zone_id, user.id)
    now_iso = format_utc(utc_now())
    cfg = db.scalars(select(ZoneDnssecConfig).where(ZoneDnssecConfig.zone_id == zone.id)).first()
    if cfg is None:
        cfg = ZoneDnssecConfig(zone_id=zone.id, updated_at=now_iso)
        db.add(cfg)

    if payload.enabled:
        ksk = (payload.ksk_name or "").strip() or f"{zone.name.rstrip('.')}-ksk"
        digest = hashlib.sha256(f"{zone.id}:{ksk}".encode()).hexdigest().upper()
        cfg.status = "SIGNING"
        cfg.ksk_name = ksk
        cfg.kms_key_arn = (
            f"arn:aws:kms:us-east-1:{user.account_id}:key/{uuid.uuid4()}"
        )
        cfg.ds_record = f"{zone.name} 3600 IN DS 12345 13 2 {digest}"
    else:
        cfg.status = "NOT_SIGNING"
        cfg.ksk_name = ""
        cfg.kms_key_arn = ""
        cfg.ds_record = ""

    cfg.updated_at = now_iso
    db.flush()
    return ZoneDnssecOut(
        zone_id=cfg.zone_id,
        status=cfg.status,
        ksk_name=cfg.ksk_name,
        kms_key_arn=cfg.kms_key_arn,
        ds_record=cfg.ds_record,
        updated_at=cfg.updated_at,
    )
