from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.hosted_zone import HostedZoneSummary


# --- Health Checks ---
class HealthCheckCreate(BaseModel):
    """Create a Route 53 health check."""

    name: str = Field(..., min_length=1, max_length=128)
    type: Literal["HTTP", "HTTPS", "TCP", "CALCULATED"]
    ip_address: str | None = Field(default=None, max_length=64)
    domain_name: str | None = Field(default=None, max_length=255)
    port: int | None = Field(default=None, ge=1, le=65535)
    resource_path: str | None = Field(default=None, max_length=255)
    request_interval: int = Field(default=30, ge=10, le=30)
    failure_threshold: int = Field(default=3, ge=1, le=10)


class HealthCheckPatch(BaseModel):
    """Update mutable health check fields."""

    status: Literal["Healthy", "Unhealthy"] | None = None
    request_interval: int | None = Field(default=None, ge=10, le=30)
    failure_threshold: int | None = Field(default=None, ge=1, le=10)


class HealthCheckOut(BaseModel):
    """Health check response."""

    id: str
    name: str
    type: str
    ip_address: str | None
    domain_name: str | None
    port: int | None
    resource_path: str | None
    request_interval: int
    failure_threshold: int
    status: str
    created_at: str


# --- Profiles ---
class Route53ProfileCreate(BaseModel):
    """Create a Route 53 profile."""

    name: str = Field(..., min_length=1, max_length=128)
    description: str = Field(default="", max_length=256)
    vpc_count: int = Field(default=0, ge=0, le=100)
    resource_count: int = Field(default=0, ge=0, le=1000)


class Route53ProfileOut(BaseModel):
    """Route 53 profile response."""

    id: str
    name: str
    status: str
    vpc_count: int
    resource_count: int
    description: str
    created_at: str


# --- CIDR Collections ---
class CidrLocation(BaseModel):
    """CIDR collection location entry."""

    location_name: str = Field(..., min_length=1, max_length=64)
    cidr_blocks: list[str] = Field(default_factory=list)


class CidrCollectionCreate(BaseModel):
    """Create a CIDR collection."""

    name: str = Field(..., min_length=1, max_length=128)
    locations: list[CidrLocation] = Field(default_factory=list)


class CidrCollectionOut(BaseModel):
    """CIDR collection response."""

    id: str
    name: str
    arn: str
    locations: list[CidrLocation]
    created_at: str


# --- Traffic Policies & Policy Records ---
class TrafficPolicyCreate(BaseModel):
    """Create a traffic policy."""

    name: str = Field(..., min_length=1, max_length=128)
    comment: str = Field(default="", max_length=256)
    document: dict[str, Any] = Field(default_factory=dict)


class TrafficPolicyOut(BaseModel):
    """Traffic policy response."""

    id: str
    name: str
    latest_version: int
    comment: str
    document: dict[str, Any]
    created_at: str


class TrafficPolicyInstanceCreate(BaseModel):
    """Create a traffic policy instance (policy record)."""

    hosted_zone_id: str = Field(..., min_length=1)
    name: str = Field(default="", max_length=255)
    record_type: str = Field(default="A", min_length=1, max_length=16)
    traffic_policy_id: str = Field(..., min_length=1)
    traffic_policy_version: int = Field(default=1, ge=1)
    ttl: int = Field(default=300, ge=0, le=2_147_483_647)


class TrafficPolicyInstanceOut(BaseModel):
    """Traffic policy instance response."""

    id: str
    hosted_zone_id: str
    hosted_zone_name: str
    name: str
    record_type: str
    traffic_policy_id: str
    traffic_policy_name: str
    traffic_policy_version: int
    ttl: int
    state: str
    created_at: str


# --- Domains & Requests ---
class RegisteredDomainCreate(BaseModel):
    """Register a domain."""

    domain_name: str = Field(..., min_length=1, max_length=255)
    auto_renew: bool = True
    transfer_lock: bool = True


class RegisteredDomainPatch(BaseModel):
    """Update domain auto-renew or transfer lock."""

    auto_renew: bool | None = None
    transfer_lock: bool | None = None


class RegisteredDomainOut(BaseModel):
    """Registered domain response."""

    id: str
    domain_name: str
    status: str
    auto_renew: bool
    transfer_lock: bool
    expires_at: str
    registrar: str
    name_servers: list[str]
    created_at: str


class DomainRequestOut(BaseModel):
    """Domain operation request response."""

    id: str
    domain_name: str
    operation_type: str
    status: str
    message: str
    submitted_at: str


# --- Resolver ---
class ResolverVpcOut(BaseModel):
    """VPC enriched with DNS resolver status and private zone count."""

    vpc_id: str
    region: str
    name: str
    dns_support: bool
    dns_hostnames: bool
    private_hosted_zone_count: int


class ResolverIpAddress(BaseModel):
    """IP address entry on a Resolver endpoint."""

    subnet_id: str = Field(..., min_length=1, max_length=64)
    ip: str = Field(..., min_length=1, max_length=64)
    az: str = Field(..., min_length=1, max_length=32)


class ResolverEndpointCreate(BaseModel):
    """Create a Resolver endpoint."""

    name: str = Field(..., min_length=1, max_length=128)
    direction: Literal["INBOUND", "OUTBOUND"]
    vpc_id: str = Field(..., min_length=1, max_length=64)
    region: str = Field(..., min_length=1, max_length=64)
    ip_addresses: list[ResolverIpAddress] = Field(default_factory=list)


class ResolverEndpointOut(BaseModel):
    """Resolver endpoint response."""

    id: str
    name: str
    direction: str
    vpc_id: str
    region: str
    ip_addresses: list[ResolverIpAddress]
    status: str
    created_at: str


class ResolverTargetIp(BaseModel):
    """Target IP for a Resolver forwarding rule."""

    ip: str = Field(..., min_length=1, max_length=64)
    port: int = Field(default=53, ge=1, le=65535)


class ResolverRuleCreate(BaseModel):
    """Create a Resolver rule."""

    name: str = Field(..., min_length=1, max_length=128)
    domain_name: str = Field(..., min_length=1, max_length=255)
    rule_type: Literal["FORWARD", "SYSTEM"] = "FORWARD"
    target_ips: list[ResolverTargetIp] = Field(default_factory=list)
    outbound_endpoint_id: str | None = None


class ResolverRuleOut(BaseModel):
    """Resolver rule response."""

    id: str
    name: str
    domain_name: str
    rule_type: str
    target_ips: list[ResolverTargetIp]
    outbound_endpoint_id: str | None
    status: str
    created_at: str


class ResolverQueryLogCreate(BaseModel):
    """Create a Resolver query logging configuration."""

    name: str = Field(..., min_length=1, max_length=128)
    destination_type: Literal["CLOUDWATCH_LOGS", "S3", "KINESIS_DATA_FIREHOSE"]
    destination_arn: str = Field(..., min_length=1, max_length=255)
    vpc_id: str = Field(..., min_length=1, max_length=64)


class ResolverQueryLogOut(BaseModel):
    """Resolver query logging configuration response."""

    id: str
    name: str
    destination_type: str
    destination_arn: str
    vpc_id: str
    status: str
    created_at: str


# --- DNS Firewall ---
class FirewallDomainListCreate(BaseModel):
    """Create a DNS Firewall domain list."""

    name: str = Field(..., min_length=1, max_length=128)
    domains: list[str] = Field(default_factory=list)


class FirewallDomainListUpdate(BaseModel):
    """Replace domains in a DNS Firewall domain list."""

    domains: list[str] = Field(default_factory=list)


class FirewallDomainListOut(BaseModel):
    """DNS Firewall domain list response."""

    id: str
    name: str
    is_managed: bool
    domains: list[str]
    created_at: str


class FirewallRuleItem(BaseModel):
    """Rule inside a DNS Firewall rule group."""

    name: str = Field(..., min_length=1, max_length=128)
    priority: int = Field(..., ge=1, le=65535)
    action: Literal["ALLOW", "BLOCK", "ALERT"]
    domain_list_id: str = Field(..., min_length=1)
    domain_list_name: str = Field(default="")


class FirewallRuleGroupCreate(BaseModel):
    """Create a DNS Firewall rule group."""

    name: str = Field(..., min_length=1, max_length=128)
    rules: list[FirewallRuleItem] = Field(default_factory=list)


class FirewallRuleGroupOut(BaseModel):
    """DNS Firewall rule group response."""

    id: str
    name: str
    owner_account: str
    share_status: str
    rules: list[FirewallRuleItem]
    created_at: str


# --- DNSSEC ---
class ZoneDnssecUpdate(BaseModel):
    """Enable or disable DNSSEC signing on a hosted zone."""

    enabled: bool
    ksk_name: str | None = Field(default=None, max_length=128)


class ZoneDnssecOut(BaseModel):
    """Hosted zone DNSSEC status and DS record."""

    zone_id: str
    status: str
    ksk_name: str
    kms_key_arn: str
    ds_record: str
    updated_at: str


# --- Dashboard ---
class DashboardCounts(BaseModel):
    """Aggregate resource counts for the Route 53 dashboard."""

    hosted_zones: int
    total_records: int
    health_checks_total: int
    health_checks_healthy: int
    health_checks_unhealthy: int
    registered_domains: int
    resolver_endpoints: int
    resolver_rules: int
    firewall_rule_groups: int
    profiles: int
    cidr_collections: int
    traffic_policies: int


class DashboardResponse(BaseModel):
    """Route 53 dashboard summary payload."""

    counts: DashboardCounts
    recent_zones: list[HostedZoneSummary]
    health_checks: list[HealthCheckOut]
