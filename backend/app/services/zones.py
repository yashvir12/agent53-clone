import uuid
from typing import Literal

from fastapi import status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.dns.defaults import generate_name_servers, generate_soa_value, generate_zone_id
from app.dns.names import normalise_zone_name
from app.errors import ApiError
from app.models.hosted_zone import HostedZone, HostedZoneTag, HostedZoneVpc
from app.models.record_set import RecordSet, RecordValue
from app.models.user import User
from app.schemas.hosted_zone import (
    HostedZoneCreate,
    HostedZoneDetail,
    HostedZoneListResponse,
    HostedZonePatch,
    HostedZoneSummary,
    TagItem,
    VpcInput,
)
from app.security import format_utc, utc_now


def get_owned_zone(db: Session, zone_id: str, owner_id: int) -> HostedZone:
    """Fetch a hosted zone owned by owner_id or raise 404 NoSuchHostedZone."""
    stmt = select(HostedZone).where(HostedZone.id == zone_id, HostedZone.owner_id == owner_id)
    zone = db.scalars(stmt).first()
    if zone is None:
        raise ApiError(
            "NoSuchHostedZone",
            f"No hosted zone found with ID: {zone_id}",
            status.HTTP_404_NOT_FOUND,
        )
    return zone


def _validate_unique_tag_keys(tags: list[TagItem], field_prefix: str = "tags") -> None:
    seen: set[str] = set()
    for idx, tag in enumerate(tags):
        if tag.key in seen:
            raise ApiError(
                "InvalidInput",
                f"Duplicate tag key '{tag.key}'.",
                status.HTTP_400_BAD_REQUEST,
                [{"field": f"{field_prefix}[{idx}].key", "message": "Duplicate tag key."}],
            )
        seen.add(tag.key)


def _build_zone_detail(db: Session, zone: HostedZone) -> HostedZoneDetail:
    record_count = db.scalar(
        select(func.count(RecordSet.id)).where(RecordSet.zone_id == zone.id)
    ) or 0
    ns_record = db.scalars(
        select(RecordSet)
        .options(selectinload(RecordSet.values))
        .where(
            RecordSet.zone_id == zone.id,
            RecordSet.name == zone.name,
            RecordSet.type == "NS",
            RecordSet.is_system == 1,
        )
    ).first()
    name_servers = [v.value for v in ns_record.values] if ns_record else []
    tags = [TagItem(key=t.key, value=t.value) for t in sorted(zone.tags, key=lambda t: t.key)]
    vpcs = [VpcInput(vpc_id=v.vpc_id, region=v.region) for v in zone.vpcs]

    return HostedZoneDetail(
        id=zone.id,
        name=zone.name,
        is_private=bool(zone.is_private),
        comment=zone.comment,
        created_by=zone.created_by,
        record_count=int(record_count),
        created_at=zone.created_at,
        updated_at=zone.updated_at,
        name_servers=name_servers,
        tags=tags,
        vpcs=vpcs,
    )


def list_hosted_zones(
    db: Session,
    current_user: User,
    *,
    q: str | None = None,
    zone_type: Literal["public", "private"] | None = None,
    name: str | None = None,
    sort: Literal["name", "type", "record_count", "created_by", "comment", "id"] = "name",
    order: Literal["asc", "desc"] = "asc",
    page: int = 1,
    page_size: int = 50,
) -> HostedZoneListResponse:
    """List hosted zones owned by current_user with search, filter, sort, and pagination."""
    rc_subq = (
        select(
            RecordSet.zone_id.label("zone_id"),
            func.count(RecordSet.id).label("record_count"),
        )
        .group_by(RecordSet.zone_id)
        .subquery()
    )

    record_count_expr = func.coalesce(rc_subq.c.record_count, 0)

    filters = [HostedZone.owner_id == current_user.id]
    if q:
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                HostedZone.name.ilike(pattern),
                HostedZone.id.ilike(pattern),
                HostedZone.comment.ilike(pattern),
            )
        )
    if zone_type == "public":
        filters.append(HostedZone.is_private == 0)
    elif zone_type == "private":
        filters.append(HostedZone.is_private == 1)

    if name:
        filters.append(HostedZone.name.ilike(f"%{name.strip().lower()}%"))

    total = db.scalar(select(func.count(HostedZone.id)).where(*filters)) or 0

    sort_map = {
        "name": HostedZone.name,
        "type": HostedZone.is_private,
        "record_count": record_count_expr,
        "created_by": HostedZone.created_by,
        "comment": HostedZone.comment,
        "id": HostedZone.id,
    }
    sort_col = sort_map[sort]
    order_clause = sort_col.desc() if order == "desc" else sort_col.asc()

    stmt = (
        select(HostedZone, record_count_expr.label("rc"))
        .outerjoin(rc_subq, HostedZone.id == rc_subq.c.zone_id)
        .where(*filters)
        .order_by(order_clause, HostedZone.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    rows = db.execute(stmt).all()

    items = [
        HostedZoneSummary(
            id=zone.id,
            name=zone.name,
            is_private=bool(zone.is_private),
            comment=zone.comment,
            created_by=zone.created_by,
            record_count=int(rc),
            created_at=zone.created_at,
            updated_at=zone.updated_at,
        )
        for zone, rc in rows
    ]
    return HostedZoneListResponse(items=items, total=int(total), page=page, page_size=page_size)


def create_hosted_zone(
    db: Session,
    current_user: User,
    payload: HostedZoneCreate,
) -> HostedZoneDetail:
    """Create a hosted zone atomically with system NS/SOA records, tags, and optional VPC."""
    fqdn = normalise_zone_name(payload.name, field="name")

    if payload.is_private and payload.vpc is None:
        raise ApiError(
            "InvalidInput",
            "A VPC is required when creating a private hosted zone.",
            status.HTTP_400_BAD_REQUEST,
            [{"field": "vpc", "message": "VPC is required for private hosted zones."}],
        )
    if not payload.is_private and payload.vpc is not None:
        raise ApiError(
            "InvalidInput",
            "Public hosted zones cannot be associated with a VPC.",
            status.HTTP_400_BAD_REQUEST,
            [{"field": "vpc", "message": "VPC is only allowed for private hosted zones."}],
        )

    _validate_unique_tag_keys(payload.tags, field_prefix="tags")

    now_iso = format_utc(utc_now())
    zone_id = generate_zone_id()
    zone = HostedZone(
        id=zone_id,
        owner_id=current_user.id,
        name=fqdn,
        is_private=1 if payload.is_private else 0,
        comment=payload.comment,
        created_by="Route 53",
        created_at=now_iso,
        updated_at=now_iso,
    )
    db.add(zone)
    db.flush()

    if payload.vpc is not None:
        db.add(
            HostedZoneVpc(
                zone_id=zone_id,
                vpc_id=payload.vpc.vpc_id,
                region=payload.vpc.region,
            )
        )

    for tag in payload.tags:
        db.add(HostedZoneTag(zone_id=zone_id, key=tag.key, value=tag.value))

    name_servers = generate_name_servers()
    ns_id = uuid.uuid4().hex
    ns_record = RecordSet(
        id=ns_id,
        zone_id=zone_id,
        name=fqdn,
        type="NS",
        ttl=172800,
        routing_policy="simple",
        set_identifier="",
        is_alias=0,
        is_system=1,
        created_at=now_iso,
        updated_at=now_iso,
    )
    db.add(ns_record)
    for pos, ns_val in enumerate(name_servers):
        db.add(RecordValue(record_set_id=ns_id, position=pos, value=ns_val))

    soa_id = uuid.uuid4().hex
    soa_record = RecordSet(
        id=soa_id,
        zone_id=zone_id,
        name=fqdn,
        type="SOA",
        ttl=900,
        routing_policy="simple",
        set_identifier="",
        is_alias=0,
        is_system=1,
        created_at=now_iso,
        updated_at=now_iso,
    )
    db.add(soa_record)
    db.add(RecordValue(record_set_id=soa_id, position=0, value=generate_soa_value(name_servers[0])))
    db.flush()

    db.refresh(zone)
    return _build_zone_detail(db, zone)


def get_hosted_zone_detail(db: Session, current_user: User, zone_id: str) -> HostedZoneDetail:
    """Return full detail for a hosted zone owned by current_user."""
    zone = db.scalars(
        select(HostedZone)
        .options(selectinload(HostedZone.tags), selectinload(HostedZone.vpcs))
        .where(HostedZone.id == zone_id, HostedZone.owner_id == current_user.id)
    ).first()
    if zone is None:
        raise ApiError(
            "NoSuchHostedZone",
            f"No hosted zone found with ID: {zone_id}",
            status.HTTP_404_NOT_FOUND,
        )
    return _build_zone_detail(db, zone)


def update_hosted_zone(
    db: Session,
    current_user: User,
    zone_id: str,
    payload: HostedZonePatch,
) -> HostedZoneDetail:
    """Update a hosted zone's comment."""
    zone = get_owned_zone(db, zone_id, current_user.id)
    zone.comment = payload.comment
    zone.updated_at = format_utc(utc_now())
    db.flush()
    return get_hosted_zone_detail(db, current_user, zone_id)


def delete_hosted_zone(db: Session, current_user: User, zone_id: str) -> None:
    """Delete a hosted zone if only required system NS/SOA records remain."""
    zone = get_owned_zone(db, zone_id, current_user.id)
    non_system_count = (
        db.scalar(
            select(func.count(RecordSet.id)).where(
                RecordSet.zone_id == zone.id,
                RecordSet.is_system == 0,
            )
        )
        or 0
    )
    if non_system_count > 0:
        raise ApiError(
            "HostedZoneNotEmpty",
            "The specified hosted zone contains non-required resource record sets "
            "and so cannot be deleted",
            status.HTTP_400_BAD_REQUEST,
        )
    db.delete(zone)
    db.flush()


def replace_hosted_zone_tags(
    db: Session,
    current_user: User,
    zone_id: str,
    tags: list[TagItem],
) -> list[TagItem]:
    """Replace the full tag set on a hosted zone."""
    zone = get_owned_zone(db, zone_id, current_user.id)
    _validate_unique_tag_keys(tags, field_prefix="body")

    existing = db.scalars(select(HostedZoneTag).where(HostedZoneTag.zone_id == zone.id)).all()
    for row in existing:
        db.delete(row)
    db.flush()

    for tag in tags:
        db.add(HostedZoneTag(zone_id=zone.id, key=tag.key, value=tag.value))
    zone.updated_at = format_utc(utc_now())
    db.flush()

    return sorted(tags, key=lambda t: t.key)
