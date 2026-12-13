from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.record_set import RecordSet


class HostedZone(Base):
    """Route 53 hosted zone (public or private)."""

    __tablename__ = "hosted_zones"
    __table_args__ = (
        CheckConstraint("is_private IN (0, 1)", name="ck_hosted_zones_is_private"),
        Index("ix_zones_owner_name", "owner_id", "name"),
    )

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    is_private: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    comment: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=""
    )
    created_by: Mapped[str] = mapped_column(
        Text, nullable=False, default="Route 53", server_default="Route 53"
    )
    created_at: Mapped[str] = mapped_column(Text, nullable=False)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False)

    vpcs: Mapped[list["HostedZoneVpc"]] = relationship(
        back_populates="zone",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    tags: Mapped[list["HostedZoneTag"]] = relationship(
        back_populates="zone",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    record_sets: Mapped[list["RecordSet"]] = relationship(
        back_populates="zone",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class HostedZoneVpc(Base):
    """VPC association for a private hosted zone."""

    __tablename__ = "hosted_zone_vpcs"

    zone_id: Mapped[str] = mapped_column(
        Text, ForeignKey("hosted_zones.id", ondelete="CASCADE"), primary_key=True
    )
    vpc_id: Mapped[str] = mapped_column(Text, primary_key=True)
    region: Mapped[str] = mapped_column(Text, nullable=False)

    zone: Mapped["HostedZone"] = relationship(back_populates="vpcs")


class HostedZoneTag(Base):
    """Key-value tag attached to a hosted zone."""

    __tablename__ = "hosted_zone_tags"

    zone_id: Mapped[str] = mapped_column(
        Text, ForeignKey("hosted_zones.id", ondelete="CASCADE"), primary_key=True
    )
    key: Mapped[str] = mapped_column(Text, primary_key=True)
    value: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=""
    )

    zone: Mapped["HostedZone"] = relationship(back_populates="tags")
