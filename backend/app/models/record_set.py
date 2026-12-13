from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.hosted_zone import HostedZone


class RecordSet(Base):
    """Route 53 resource record set (name + type + optional set_identifier)."""

    __tablename__ = "record_sets"
    __table_args__ = (
        UniqueConstraint(
            "zone_id", "name", "type", "set_identifier", name="uq_record_sets_identity"
        ),
        CheckConstraint("is_alias IN (0, 1)", name="ck_record_sets_is_alias"),
        CheckConstraint(
            "(is_alias = 1 AND ttl IS NULL AND alias_target IS NOT NULL) "
            "OR (is_alias = 0 AND ttl IS NOT NULL)",
            name="ck_record_sets_alias_ttl",
        ),
        Index("ix_records_zone_name", "zone_id", "name"),
        Index("ix_records_zone_type", "zone_id", "type"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    zone_id: Mapped[str] = mapped_column(
        Text, ForeignKey("hosted_zones.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    type: Mapped[str] = mapped_column(Text, nullable=False)
    ttl: Mapped[int | None] = mapped_column(Integer, nullable=True)
    routing_policy: Mapped[str] = mapped_column(
        Text, nullable=False, default="simple", server_default="simple"
    )
    set_identifier: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=""
    )
    routing_config: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_alias: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    alias_target: Mapped[str | None] = mapped_column(Text, nullable=True)
    alias_hosted_zone_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    evaluate_target_health: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    health_check_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_system: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    created_at: Mapped[str] = mapped_column(Text, nullable=False)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False)

    zone: Mapped["HostedZone"] = relationship(back_populates="record_sets")
    values: Mapped[list["RecordValue"]] = relationship(
        back_populates="record_set",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="RecordValue.position",
    )


class RecordValue(Base):
    """Ordered value row belonging to a RecordSet."""

    __tablename__ = "record_values"
    __table_args__ = (
        UniqueConstraint("record_set_id", "position", name="uq_record_values_position"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    record_set_id: Mapped[str] = mapped_column(
        Text, ForeignKey("record_sets.id", ondelete="CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    value: Mapped[str] = mapped_column(Text, nullable=False)

    record_set: Mapped["RecordSet"] = relationship(back_populates="values")
