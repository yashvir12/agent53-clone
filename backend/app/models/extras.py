from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class HealthCheck(Base):
    """Route 53 health check."""

    __tablename__ = "health_checks"
    __table_args__ = (Index("ix_health_checks_owner", "owner_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    type: Mapped[str] = mapped_column(Text, nullable=False)
    ip_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    domain_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    port: Mapped[int | None] = mapped_column(Integer, nullable=True)
    resource_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    request_interval: Mapped[int] = mapped_column(
        Integer, nullable=False, default=30, server_default="30"
    )
    failure_threshold: Mapped[int] = mapped_column(
        Integer, nullable=False, default=3, server_default="3"
    )
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="Healthy", server_default="Healthy"
    )
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class Route53Profile(Base):
    """Route 53 Profile."""

    __tablename__ = "route53_profiles"
    __table_args__ = (Index("ix_profiles_owner", "owner_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="COMPLETE", server_default="COMPLETE"
    )
    vpc_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    resource_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    description: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class CidrCollection(Base):
    """Route 53 IP-based routing CIDR collection."""

    __tablename__ = "cidr_collections"
    __table_args__ = (Index("ix_cidr_collections_owner", "owner_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    arn: Mapped[str] = mapped_column(Text, nullable=False)
    locations_json: Mapped[str] = mapped_column(
        Text, nullable=False, default="[]", server_default="[]"
    )
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class TrafficPolicy(Base):
    """Route 53 Traffic Flow policy."""

    __tablename__ = "traffic_policies"
    __table_args__ = (Index("ix_traffic_policies_owner", "owner_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    latest_version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default="1"
    )
    comment: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    document_json: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class TrafficPolicyInstance(Base):
    """Route 53 Traffic Policy Instance (policy record)."""

    __tablename__ = "traffic_policy_instances"
    __table_args__ = (Index("ix_traffic_policy_instances_owner", "owner_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    hosted_zone_id: Mapped[str] = mapped_column(Text, nullable=False)
    hosted_zone_name: Mapped[str] = mapped_column(Text, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    record_type: Mapped[str] = mapped_column(Text, nullable=False)
    traffic_policy_id: Mapped[str] = mapped_column(Text, nullable=False)
    traffic_policy_name: Mapped[str] = mapped_column(Text, nullable=False)
    traffic_policy_version: Mapped[int] = mapped_column(Integer, nullable=False)
    ttl: Mapped[int] = mapped_column(Integer, nullable=False, default=300, server_default="300")
    state: Mapped[str] = mapped_column(
        Text, nullable=False, default="Applied", server_default="Applied"
    )
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class RegisteredDomain(Base):
    """Route 53 Registered Domain."""

    __tablename__ = "registered_domains"
    __table_args__ = (
        CheckConstraint("auto_renew IN (0, 1)", name="ck_registered_domains_auto_renew"),
        CheckConstraint("transfer_lock IN (0, 1)", name="ck_registered_domains_transfer_lock"),
        Index("ix_registered_domains_owner", "owner_id"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    domain_name: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="Active", server_default="Active"
    )
    auto_renew: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    transfer_lock: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default="1"
    )
    expires_at: Mapped[str] = mapped_column(Text, nullable=False)
    registrar: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="Amazon Registrar, Inc.",
        server_default="Amazon Registrar, Inc.",
    )
    name_servers_json: Mapped[str] = mapped_column(
        Text, nullable=False, default="[]", server_default="[]"
    )
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class DomainRequest(Base):
    """Route 53 Domain Registration/Transfer/Renewal request."""

    __tablename__ = "domain_requests"
    __table_args__ = (Index("ix_domain_requests_owner", "owner_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    domain_name: Mapped[str] = mapped_column(Text, nullable=False)
    operation_type: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="SUCCESSFUL", server_default="SUCCESSFUL"
    )
    message: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    submitted_at: Mapped[str] = mapped_column(Text, nullable=False)


class ResolverEndpoint(Base):
    """Route 53 Resolver Inbound/Outbound Endpoint."""

    __tablename__ = "resolver_endpoints"
    __table_args__ = (Index("ix_resolver_endpoints_owner", "owner_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    direction: Mapped[str] = mapped_column(Text, nullable=False)
    vpc_id: Mapped[str] = mapped_column(Text, nullable=False)
    region: Mapped[str] = mapped_column(Text, nullable=False)
    ip_addresses_json: Mapped[str] = mapped_column(
        Text, nullable=False, default="[]", server_default="[]"
    )
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="OPERATIONAL", server_default="OPERATIONAL"
    )
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class ResolverRule(Base):
    """Route 53 Resolver Forwarding/System Rule."""

    __tablename__ = "resolver_rules"
    __table_args__ = (Index("ix_resolver_rules_owner", "owner_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    domain_name: Mapped[str] = mapped_column(Text, nullable=False)
    rule_type: Mapped[str] = mapped_column(Text, nullable=False)
    target_ips_json: Mapped[str] = mapped_column(
        Text, nullable=False, default="[]", server_default="[]"
    )
    outbound_endpoint_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="COMPLETE", server_default="COMPLETE"
    )
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class ResolverQueryLog(Base):
    """Route 53 Resolver Query Logging Configuration."""

    __tablename__ = "resolver_query_logs"
    __table_args__ = (Index("ix_resolver_query_logs_owner", "owner_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    destination_type: Mapped[str] = mapped_column(Text, nullable=False)
    destination_arn: Mapped[str] = mapped_column(Text, nullable=False)
    vpc_id: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="CREATED", server_default="CREATED"
    )
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class FirewallDomainList(Base):
    """Route 53 DNS Firewall Domain List."""

    __tablename__ = "firewall_domain_lists"
    __table_args__ = (
        CheckConstraint("is_managed IN (0, 1)", name="ck_firewall_domain_lists_is_managed"),
        Index("ix_firewall_domain_lists_owner", "owner_id"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    is_managed: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    domains_json: Mapped[str] = mapped_column(
        Text, nullable=False, default="[]", server_default="[]"
    )
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class FirewallRuleGroup(Base):
    """Route 53 DNS Firewall Rule Group."""

    __tablename__ = "firewall_rule_groups"
    __table_args__ = (Index("ix_firewall_rule_groups_owner", "owner_id"),)

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    owner_account: Mapped[str] = mapped_column(Text, nullable=False)
    share_status: Mapped[str] = mapped_column(
        Text, nullable=False, default="NOT_SHARED", server_default="NOT_SHARED"
    )
    rules_json: Mapped[str] = mapped_column(
        Text, nullable=False, default="[]", server_default="[]"
    )
    created_at: Mapped[str] = mapped_column(Text, nullable=False)


class ZoneDnssecConfig(Base):
    """Route 53 DNSSEC signing configuration for a hosted zone."""

    __tablename__ = "zone_dnssec_configs"

    zone_id: Mapped[str] = mapped_column(
        Text, ForeignKey("hosted_zones.id", ondelete="CASCADE"), primary_key=True
    )
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="NOT_SIGNING", server_default="NOT_SIGNING"
    )
    ksk_name: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    kms_key_arn: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    ds_record: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    updated_at: Mapped[str] = mapped_column(Text, nullable=False)
