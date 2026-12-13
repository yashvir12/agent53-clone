from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.models.user import User
from app.schemas.extras import (
    CidrCollectionCreate,
    CidrCollectionOut,
    DashboardResponse,
    DomainRequestOut,
    FirewallDomainListCreate,
    FirewallDomainListOut,
    FirewallDomainListUpdate,
    FirewallRuleGroupCreate,
    FirewallRuleGroupOut,
    HealthCheckCreate,
    HealthCheckOut,
    HealthCheckPatch,
    RegisteredDomainCreate,
    RegisteredDomainOut,
    RegisteredDomainPatch,
    ResolverEndpointCreate,
    ResolverEndpointOut,
    ResolverQueryLogCreate,
    ResolverQueryLogOut,
    ResolverRuleCreate,
    ResolverRuleOut,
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
from app.security import get_current_user
from app.services import extras as svc

router = APIRouter(prefix="/api/v1", tags=["extras"])


@router.get("/dashboard", response_model=DashboardResponse)
def get_dashboard_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> DashboardResponse:
    """Return Route 53 dashboard summary counts, recent zones, and health checks."""
    return svc.get_dashboard(db, current_user)


# --- Health Checks ---
@router.get("/health-checks", response_model=list[HealthCheckOut])
def list_health_checks_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[HealthCheckOut]:
    return svc.list_health_checks(db, current_user)


@router.post(
    "/health-checks", response_model=HealthCheckOut, status_code=status.HTTP_201_CREATED
)
def create_health_check_endpoint(
    payload: HealthCheckCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> HealthCheckOut:
    return svc.create_health_check(db, current_user, payload)


@router.patch("/health-checks/{hc_id}", response_model=HealthCheckOut)
def patch_health_check_endpoint(
    hc_id: str,
    payload: HealthCheckPatch,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> HealthCheckOut:
    return svc.update_health_check(db, current_user, hc_id, payload)


@router.delete("/health-checks/{hc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_health_check_endpoint(
    hc_id: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    svc.delete_health_check(db, current_user, hc_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Profiles ---
@router.get("/profiles", response_model=list[Route53ProfileOut])
def list_profiles_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[Route53ProfileOut]:
    return svc.list_profiles(db, current_user)


@router.post("/profiles", response_model=Route53ProfileOut, status_code=status.HTTP_201_CREATED)
def create_profile_endpoint(
    payload: Route53ProfileCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Route53ProfileOut:
    return svc.create_profile(db, current_user, payload)


@router.delete("/profiles/{prof_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_profile_endpoint(
    prof_id: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    svc.delete_profile(db, current_user, prof_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- CIDR Collections ---
@router.get("/cidr-collections", response_model=list[CidrCollectionOut])
def list_cidr_collections_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[CidrCollectionOut]:
    return svc.list_cidr_collections(db, current_user)


@router.post(
    "/cidr-collections", response_model=CidrCollectionOut, status_code=status.HTTP_201_CREATED
)
def create_cidr_collection_endpoint(
    payload: CidrCollectionCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> CidrCollectionOut:
    return svc.create_cidr_collection(db, current_user, payload)


@router.delete("/cidr-collections/{cid}", status_code=status.HTTP_204_NO_CONTENT)
def delete_cidr_collection_endpoint(
    cid: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    svc.delete_cidr_collection(db, current_user, cid)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Traffic Policies & Policy Records ---
@router.get("/traffic-policies", response_model=list[TrafficPolicyOut])
def list_traffic_policies_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[TrafficPolicyOut]:
    return svc.list_traffic_policies(db, current_user)


@router.post(
    "/traffic-policies", response_model=TrafficPolicyOut, status_code=status.HTTP_201_CREATED
)
def create_traffic_policy_endpoint(
    payload: TrafficPolicyCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> TrafficPolicyOut:
    return svc.create_traffic_policy(db, current_user, payload)


@router.delete("/traffic-policies/{tp_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_traffic_policy_endpoint(
    tp_id: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    svc.delete_traffic_policy(db, current_user, tp_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/policy-records", response_model=list[TrafficPolicyInstanceOut])
def list_policy_records_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[TrafficPolicyInstanceOut]:
    return svc.list_policy_records(db, current_user)


@router.post(
    "/policy-records",
    response_model=TrafficPolicyInstanceOut,
    status_code=status.HTTP_201_CREATED,
)
def create_policy_record_endpoint(
    payload: TrafficPolicyInstanceCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> TrafficPolicyInstanceOut:
    return svc.create_policy_record(db, current_user, payload)


@router.delete("/policy-records/{tpi_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_policy_record_endpoint(
    tpi_id: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    svc.delete_policy_record(db, current_user, tpi_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Domains & Requests ---
@router.get("/domains/registered", response_model=list[RegisteredDomainOut])
def list_registered_domains_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[RegisteredDomainOut]:
    return svc.list_registered_domains(db, current_user)


@router.post(
    "/domains/registered",
    response_model=RegisteredDomainOut,
    status_code=status.HTTP_201_CREATED,
)
def register_domain_endpoint(
    payload: RegisteredDomainCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> RegisteredDomainOut:
    return svc.register_domain(db, current_user, payload)


@router.patch("/domains/registered/{dom_id}", response_model=RegisteredDomainOut)
def update_registered_domain_endpoint(
    dom_id: str,
    payload: RegisteredDomainPatch,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> RegisteredDomainOut:
    return svc.update_registered_domain(db, current_user, dom_id, payload)


@router.get("/domains/requests", response_model=list[DomainRequestOut])
def list_domain_requests_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[DomainRequestOut]:
    return svc.list_domain_requests(db, current_user)


# --- Resolver ---
@router.get("/resolver/vpcs", response_model=list[ResolverVpcOut])
def list_resolver_vpcs_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[ResolverVpcOut]:
    return svc.list_resolver_vpcs(db, current_user)


@router.get("/resolver/endpoints", response_model=list[ResolverEndpointOut])
def list_resolver_endpoints_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    direction: str | None = Query(default=None),
) -> list[ResolverEndpointOut]:
    return svc.list_resolver_endpoints(db, current_user, direction=direction)


@router.post(
    "/resolver/endpoints",
    response_model=ResolverEndpointOut,
    status_code=status.HTTP_201_CREATED,
)
def create_resolver_endpoint_endpoint(
    payload: ResolverEndpointCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ResolverEndpointOut:
    return svc.create_resolver_endpoint(db, current_user, payload)


@router.delete("/resolver/endpoints/{ep_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_resolver_endpoint_endpoint(
    ep_id: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    svc.delete_resolver_endpoint(db, current_user, ep_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/resolver/rules", response_model=list[ResolverRuleOut])
def list_resolver_rules_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[ResolverRuleOut]:
    return svc.list_resolver_rules(db, current_user)


@router.post(
    "/resolver/rules", response_model=ResolverRuleOut, status_code=status.HTTP_201_CREATED
)
def create_resolver_rule_endpoint(
    payload: ResolverRuleCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ResolverRuleOut:
    return svc.create_resolver_rule(db, current_user, payload)


@router.delete("/resolver/rules/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_resolver_rule_endpoint(
    rule_id: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    svc.delete_resolver_rule(db, current_user, rule_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/resolver/query-logging", response_model=list[ResolverQueryLogOut])
def list_resolver_query_logs_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[ResolverQueryLogOut]:
    return svc.list_resolver_query_logs(db, current_user)


@router.post(
    "/resolver/query-logging",
    response_model=ResolverQueryLogOut,
    status_code=status.HTTP_201_CREATED,
)
def create_resolver_query_log_endpoint(
    payload: ResolverQueryLogCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ResolverQueryLogOut:
    return svc.create_resolver_query_log(db, current_user, payload)


@router.delete("/resolver/query-logging/{qlog_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_resolver_query_log_endpoint(
    qlog_id: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    svc.delete_resolver_query_log(db, current_user, qlog_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- DNS Firewall ---
@router.get("/dns-firewall/domain-lists", response_model=list[FirewallDomainListOut])
def list_firewall_domain_lists_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[FirewallDomainListOut]:
    return svc.list_firewall_domain_lists(db, current_user)


@router.post(
    "/dns-firewall/domain-lists",
    response_model=FirewallDomainListOut,
    status_code=status.HTTP_201_CREATED,
)
def create_firewall_domain_list_endpoint(
    payload: FirewallDomainListCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> FirewallDomainListOut:
    return svc.create_firewall_domain_list(db, current_user, payload)


@router.put("/dns-firewall/domain-lists/{fdl_id}", response_model=FirewallDomainListOut)
def update_firewall_domain_list_endpoint(
    fdl_id: str,
    payload: FirewallDomainListUpdate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> FirewallDomainListOut:
    return svc.update_firewall_domain_list(db, current_user, fdl_id, payload)


@router.delete("/dns-firewall/domain-lists/{fdl_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_firewall_domain_list_endpoint(
    fdl_id: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    svc.delete_firewall_domain_list(db, current_user, fdl_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/dns-firewall/rule-groups", response_model=list[FirewallRuleGroupOut])
def list_firewall_rule_groups_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[FirewallRuleGroupOut]:
    return svc.list_firewall_rule_groups(db, current_user)


@router.post(
    "/dns-firewall/rule-groups",
    response_model=FirewallRuleGroupOut,
    status_code=status.HTTP_201_CREATED,
)
def create_firewall_rule_group_endpoint(
    payload: FirewallRuleGroupCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> FirewallRuleGroupOut:
    return svc.create_firewall_rule_group(db, current_user, payload)


@router.delete("/dns-firewall/rule-groups/{frg_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_firewall_rule_group_endpoint(
    frg_id: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    svc.delete_firewall_rule_group(db, current_user, frg_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Zone DNSSEC ---
@router.get("/hostedzones/{zid}/dnssec", response_model=ZoneDnssecOut)
def get_zone_dnssec_endpoint(
    zid: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ZoneDnssecOut:
    return svc.get_zone_dnssec(db, current_user, zid)


@router.put("/hostedzones/{zid}/dnssec", response_model=ZoneDnssecOut)
def update_zone_dnssec_endpoint(
    zid: str,
    payload: ZoneDnssecUpdate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ZoneDnssecOut:
    return svc.update_zone_dnssec(db, current_user, zid, payload)
