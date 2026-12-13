"""route53_extras

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-13 12:35:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0002"
down_revision: str | Sequence[str] | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema with Route 53 extra service tables."""
    op.create_table(
        "health_checks",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("type", sa.Text(), nullable=False),
        sa.Column("ip_address", sa.Text(), nullable=True),
        sa.Column("domain_name", sa.Text(), nullable=True),
        sa.Column("port", sa.Integer(), nullable=True),
        sa.Column("resource_path", sa.Text(), nullable=True),
        sa.Column("request_interval", sa.Integer(), server_default="30", nullable=False),
        sa.Column("failure_threshold", sa.Integer(), server_default="3", nullable=False),
        sa.Column("status", sa.Text(), server_default="Healthy", nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_health_checks_owner", "health_checks", ["owner_id"], unique=False)

    op.create_table(
        "route53_profiles",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), server_default="COMPLETE", nullable=False),
        sa.Column("vpc_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("resource_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("description", sa.Text(), server_default="", nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_profiles_owner", "route53_profiles", ["owner_id"], unique=False)

    op.create_table(
        "cidr_collections",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("arn", sa.Text(), nullable=False),
        sa.Column("locations_json", sa.Text(), server_default="[]", nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_cidr_collections_owner", "cidr_collections", ["owner_id"], unique=False)

    op.create_table(
        "traffic_policies",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("latest_version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("comment", sa.Text(), server_default="", nullable=False),
        sa.Column("document_json", sa.Text(), nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_traffic_policies_owner", "traffic_policies", ["owner_id"], unique=False)

    op.create_table(
        "traffic_policy_instances",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("hosted_zone_id", sa.Text(), nullable=False),
        sa.Column("hosted_zone_name", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("record_type", sa.Text(), nullable=False),
        sa.Column("traffic_policy_id", sa.Text(), nullable=False),
        sa.Column("traffic_policy_name", sa.Text(), nullable=False),
        sa.Column("traffic_policy_version", sa.Integer(), nullable=False),
        sa.Column("ttl", sa.Integer(), server_default="300", nullable=False),
        sa.Column("state", sa.Text(), server_default="Applied", nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_traffic_policy_instances_owner",
        "traffic_policy_instances",
        ["owner_id"],
        unique=False,
    )

    op.create_table(
        "registered_domains",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("domain_name", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), server_default="Active", nullable=False),
        sa.Column("auto_renew", sa.Integer(), server_default="1", nullable=False),
        sa.Column("transfer_lock", sa.Integer(), server_default="1", nullable=False),
        sa.Column("expires_at", sa.Text(), nullable=False),
        sa.Column(
            "registrar",
            sa.Text(),
            server_default="Amazon Registrar, Inc.",
            nullable=False,
        ),
        sa.Column("name_servers_json", sa.Text(), server_default="[]", nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.CheckConstraint("auto_renew IN (0, 1)", name="ck_registered_domains_auto_renew"),
        sa.CheckConstraint("transfer_lock IN (0, 1)", name="ck_registered_domains_transfer_lock"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_registered_domains_owner", "registered_domains", ["owner_id"], unique=False)

    op.create_table(
        "domain_requests",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("domain_name", sa.Text(), nullable=False),
        sa.Column("operation_type", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), server_default="SUCCESSFUL", nullable=False),
        sa.Column("message", sa.Text(), server_default="", nullable=False),
        sa.Column("submitted_at", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_domain_requests_owner", "domain_requests", ["owner_id"], unique=False)

    op.create_table(
        "resolver_endpoints",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("direction", sa.Text(), nullable=False),
        sa.Column("vpc_id", sa.Text(), nullable=False),
        sa.Column("region", sa.Text(), nullable=False),
        sa.Column("ip_addresses_json", sa.Text(), server_default="[]", nullable=False),
        sa.Column("status", sa.Text(), server_default="OPERATIONAL", nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_resolver_endpoints_owner", "resolver_endpoints", ["owner_id"], unique=False)

    op.create_table(
        "resolver_rules",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("domain_name", sa.Text(), nullable=False),
        sa.Column("rule_type", sa.Text(), nullable=False),
        sa.Column("target_ips_json", sa.Text(), server_default="[]", nullable=False),
        sa.Column("outbound_endpoint_id", sa.Text(), nullable=True),
        sa.Column("status", sa.Text(), server_default="COMPLETE", nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_resolver_rules_owner", "resolver_rules", ["owner_id"], unique=False)

    op.create_table(
        "resolver_query_logs",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("destination_type", sa.Text(), nullable=False),
        sa.Column("destination_arn", sa.Text(), nullable=False),
        sa.Column("vpc_id", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), server_default="CREATED", nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_resolver_query_logs_owner", "resolver_query_logs", ["owner_id"], unique=False
    )

    op.create_table(
        "firewall_domain_lists",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("is_managed", sa.Integer(), server_default="0", nullable=False),
        sa.Column("domains_json", sa.Text(), server_default="[]", nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.CheckConstraint("is_managed IN (0, 1)", name="ck_firewall_domain_lists_is_managed"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_firewall_domain_lists_owner", "firewall_domain_lists", ["owner_id"], unique=False
    )

    op.create_table(
        "firewall_rule_groups",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("owner_account", sa.Text(), nullable=False),
        sa.Column("share_status", sa.Text(), server_default="NOT_SHARED", nullable=False),
        sa.Column("rules_json", sa.Text(), server_default="[]", nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_firewall_rule_groups_owner", "firewall_rule_groups", ["owner_id"], unique=False
    )

    op.create_table(
        "zone_dnssec_configs",
        sa.Column("zone_id", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), server_default="NOT_SIGNING", nullable=False),
        sa.Column("ksk_name", sa.Text(), server_default="", nullable=False),
        sa.Column("kms_key_arn", sa.Text(), server_default="", nullable=False),
        sa.Column("ds_record", sa.Text(), server_default="", nullable=False),
        sa.Column("updated_at", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["zone_id"], ["hosted_zones.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("zone_id"),
    )


def downgrade() -> None:
    """Downgrade schema by dropping Route 53 extra service tables."""
    op.drop_table("zone_dnssec_configs")
    op.drop_index("ix_firewall_rule_groups_owner", table_name="firewall_rule_groups")
    op.drop_table("firewall_rule_groups")
    op.drop_index("ix_firewall_domain_lists_owner", table_name="firewall_domain_lists")
    op.drop_table("firewall_domain_lists")
    op.drop_index("ix_resolver_query_logs_owner", table_name="resolver_query_logs")
    op.drop_table("resolver_query_logs")
    op.drop_index("ix_resolver_rules_owner", table_name="resolver_rules")
    op.drop_table("resolver_rules")
    op.drop_index("ix_resolver_endpoints_owner", table_name="resolver_endpoints")
    op.drop_table("resolver_endpoints")
    op.drop_index("ix_domain_requests_owner", table_name="domain_requests")
    op.drop_table("domain_requests")
    op.drop_index("ix_registered_domains_owner", table_name="registered_domains")
    op.drop_table("registered_domains")
    op.drop_index("ix_traffic_policy_instances_owner", table_name="traffic_policy_instances")
    op.drop_table("traffic_policy_instances")
    op.drop_index("ix_traffic_policies_owner", table_name="traffic_policies")
    op.drop_table("traffic_policies")
    op.drop_index("ix_cidr_collections_owner", table_name="cidr_collections")
    op.drop_table("cidr_collections")
    op.drop_index("ix_profiles_owner", table_name="route53_profiles")
    op.drop_table("route53_profiles")
    op.drop_index("ix_health_checks_owner", table_name="health_checks")
    op.drop_table("health_checks")
