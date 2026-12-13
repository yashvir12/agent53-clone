import json
import uuid
from typing import Any, Literal

from fastapi import status
from sqlalchemy import case, exists, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.dns.names import normalise_record_name, to_relative_name
from app.dns.validators import (
    ALIAS_ALLOWED_TYPES,
    USER_CREATABLE_TYPES,
    FieldValidationError,
    validate_alias_target,
    validate_record_values,
    validate_routing,
    validate_ttl,
)
from app.errors import ApiError
from app.models.hosted_zone import HostedZone
from app.models.record_set import RecordSet, RecordValue
from app.models.user import User
from app.schemas.record_set import (
    AliasInput,
    RecordSetCreate,
    RecordSetListResponse,
    RecordSetOut,
)
from app.security import format_utc, utc_now
from app.services.zones import get_owned_zone


def to_record_out(record: RecordSet, zone_name: str) -> RecordSetOut:
    """Convert a RecordSet ORM model into a RecordSetOut schema."""
    alias_obj: AliasInput | None = None
    if record.is_alias:
        alias_obj = AliasInput(
            target=record.alias_target or "",
            hosted_zone_id=record.alias_hosted_zone_id or "",
            evaluate_target_health=bool(record.evaluate_target_health),
        )
    routing_cfg: dict[str, Any] | None = (
        json.loads(record.routing_config) if record.routing_config else None
    )
    return RecordSetOut(
        id=record.id,
        zone_id=record.zone_id,
        name=to_relative_name(record.name, zone_name),
        fqdn=record.name,
        type=record.type,
        routing_policy=record.routing_policy,
        set_identifier=record.set_identifier,
        routing_config=routing_cfg,
        ttl=record.ttl,
        values=[v.value for v in record.values],
        alias=alias_obj,
        health_check_id=record.health_check_id,
        is_system=bool(record.is_system),
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


def _prefix_fields(fields: list[dict[str, str]], prefix: str) -> list[dict[str, str]]:
    if not prefix:
        return fields
    return [{"field": f"{prefix}.{item['field']}", "message": item["message"]} for item in fields]


def _validate_and_prepare_record(
    zone: HostedZone,
    payload: RecordSetCreate,
    *,
    allow_soa: bool = False,
) -> dict[str, Any]:
    rtype = payload.type.strip().upper()
    if not allow_soa and rtype == "SOA":
        raise ApiError(
            "InvalidChangeBatch",
            "SOA records are managed by the system and cannot be created directly.",
            status.HTTP_400_BAD_REQUEST,
            [{"field": "type", "message": "SOA records cannot be created directly."}],
        )
    if rtype not in USER_CREATABLE_TYPES and not (allow_soa and rtype == "SOA"):
        raise ApiError(
            "InvalidChangeBatch",
            f"Unsupported record type '{rtype}'.",
            status.HTTP_400_BAD_REQUEST,
            [{"field": "type", "message": f"Unsupported record type '{rtype}'."}],
        )

    fqdn = normalise_record_name(
        payload.name,
        zone.name,
        allow_wildcard=(rtype != "NS"),
        field="name",
    )

    if rtype == "CNAME" and fqdn == zone.name:
        raise ApiError(
            "InvalidChangeBatch",
            "CNAME records are not allowed at the zone apex.",
            status.HTTP_400_BAD_REQUEST,
            [{"field": "name", "message": "CNAME records cannot be created at the zone apex."}],
        )

    try:
        routing_policy, set_identifier, routing_config = validate_routing(
            rtype,
            payload.routing_policy.strip().lower(),
            payload.set_identifier,
            payload.routing_config,
        )

        is_alias = payload.alias is not None
        if is_alias:
            assert payload.alias is not None
            if rtype not in ALIAS_ALLOWED_TYPES:
                raise FieldValidationError(
                    "alias",
                    f"Alias records are not supported for type '{rtype}'.",
                )
            ttl = validate_ttl(payload.ttl, is_alias=True)
            alias_target = validate_alias_target(payload.alias.target, field="alias.target")
            alias_hz_id = payload.alias.hosted_zone_id.strip()
            eval_health = 1 if payload.alias.evaluate_target_health else 0
            if payload.values:
                raise FieldValidationError(
                    "values",
                    "Values must be empty when Alias is enabled.",
                )
            values: list[str] = []
        else:
            ttl = validate_ttl(payload.ttl, is_alias=False)
            alias_target = None
            alias_hz_id = None
            eval_health = 0
            values = validate_record_values(rtype, payload.values, field="values")
    except FieldValidationError as exc:
        raise ApiError(
            "InvalidChangeBatch",
            exc.message,
            status.HTTP_400_BAD_REQUEST,
            [{"field": exc.field, "message": exc.message}],
        ) from exc

    return {
        "fqdn": fqdn,
        "type": rtype,
        "routing_policy": routing_policy,
        "set_identifier": set_identifier,
        "routing_config": json.dumps(routing_config) if routing_config is not None else None,
        "ttl": ttl,
        "is_alias": 1 if is_alias else 0,
        "alias_target": alias_target,
        "alias_hosted_zone_id": alias_hz_id,
        "evaluate_target_health": eval_health,
        "health_check_id": payload.health_check_id,
        "values": values,
    }


def _check_cross_row_rules(
    db: Session,
    zone_id: str,
    fqdn: str,
    rtype: str,
    set_identifier: str,
    *,
    exclude_record_id: str | None = None,
) -> None:
    same_name_stmt = select(RecordSet).where(
        RecordSet.zone_id == zone_id,
        RecordSet.name == fqdn,
    )
    if exclude_record_id is not None:
        same_name_stmt = same_name_stmt.where(RecordSet.id != exclude_record_id)
    existing_at_name = db.scalars(same_name_stmt).all()

    if rtype == "CNAME":
        if any(r.type != "CNAME" for r in existing_at_name):
            raise ApiError(
                "ConflictingRecordType",
                f"A CNAME record cannot coexist with other record types at '{fqdn}'.",
                status.HTTP_409_CONFLICT,
                [
                    {
                        "field": "type",
                        "message": "CNAME conflicts with existing records at this name.",
                    }
                ],
            )
    else:
        if any(r.type == "CNAME" for r in existing_at_name):
            raise ApiError(
                "ConflictingRecordType",
                f"Cannot create {rtype} record because a CNAME record already exists at '{fqdn}'.",
                status.HTTP_409_CONFLICT,
                [
                    {
                        "field": "type",
                        "message": "Conflicts with an existing CNAME record at this name.",
                    }
                ],
            )

    for existing in existing_at_name:
        if existing.type == rtype and existing.set_identifier == set_identifier:
            raise ApiError(
                "RecordSetAlreadyExists",
                f"A {rtype} record set for '{fqdn}' with differentiator "
                f"'{set_identifier}' already exists.",
                status.HTTP_409_CONFLICT,
                [{"field": "name", "message": "Record set already exists."}],
            )


def _insert_record(
    db: Session,
    zone: HostedZone,
    prepared: dict[str, Any],
    now_iso: str,
    *,
    is_system: int = 0,
) -> RecordSet:
    record_id = uuid.uuid4().hex
    record = RecordSet(
        id=record_id,
        zone_id=zone.id,
        name=prepared["fqdn"],
        type=prepared["type"],
        ttl=prepared["ttl"],
        routing_policy=prepared["routing_policy"],
        set_identifier=prepared["set_identifier"],
        routing_config=prepared["routing_config"],
        is_alias=prepared["is_alias"],
        alias_target=prepared["alias_target"],
        alias_hosted_zone_id=prepared["alias_hosted_zone_id"],
        evaluate_target_health=prepared["evaluate_target_health"],
        health_check_id=prepared["health_check_id"],
        is_system=is_system,
        created_at=now_iso,
        updated_at=now_iso,
    )
    db.add(record)
    db.flush()

    for pos, val in enumerate(prepared["values"]):
        db.add(RecordValue(record_set_id=record_id, position=pos, value=val))
    db.flush()
    db.refresh(record)
    return record


def list_records(
    db: Session,
    current_user: User,
    zone_id: str,
    *,
    q: str | None = None,
    types: list[str] | None = None,
    routing_policy: str | None = None,
    alias: Literal["yes", "no"] | None = None,
    sort: Literal["name", "type", "ttl"] | None = None,
    order: Literal["asc", "desc"] = "asc",
    page: int = 1,
    page_size: int = 50,
) -> RecordSetListResponse:
    """List DNS record sets in a hosted zone with filtering, sorting, and pagination."""
    zone = get_owned_zone(db, zone_id, current_user.id)

    filters: list[Any] = [RecordSet.zone_id == zone.id]
    if q:
        pattern = f"%{q.strip()}%"
        val_exists = exists(
            select(RecordValue.id).where(
                RecordValue.record_set_id == RecordSet.id,
                RecordValue.value.ilike(pattern),
            )
        )
        filters.append(
            or_(
                RecordSet.name.ilike(pattern),
                RecordSet.alias_target.ilike(pattern),
                val_exists,
            )
        )

    if types:
        upper_types = [t.strip().upper() for t in types if t.strip()]
        if upper_types:
            filters.append(RecordSet.type.in_(upper_types))

    if routing_policy:
        filters.append(RecordSet.routing_policy == routing_policy.strip().lower())

    if alias == "yes":
        filters.append(RecordSet.is_alias == 1)
    elif alias == "no":
        filters.append(RecordSet.is_alias == 0)

    total = db.scalar(select(func.count(func.distinct(RecordSet.id))).where(*filters)) or 0

    if sort is None:
        apex_first = case((RecordSet.name == zone.name, 0), else_=1)
        order_clauses = [
            apex_first.asc(),
            RecordSet.name.asc(),
            RecordSet.type.asc(),
            RecordSet.set_identifier.asc(),
        ]
    else:
        sort_col = {"name": RecordSet.name, "type": RecordSet.type, "ttl": RecordSet.ttl}[sort]
        primary = sort_col.desc() if order == "desc" else sort_col.asc()
        order_clauses = [primary, RecordSet.name.asc(), RecordSet.type.asc()]

    stmt = (
        select(RecordSet)
        .options(selectinload(RecordSet.values))
        .where(*filters)
        .order_by(*order_clauses)
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    records = db.scalars(stmt).all()
    items = [to_record_out(rec, zone.name) for rec in records]
    return RecordSetListResponse(items=items, total=int(total), page=page, page_size=page_size)


def get_record(db: Session, current_user: User, zone_id: str, record_id: str) -> RecordSetOut:
    """Get a single DNS record set by ID."""
    zone = get_owned_zone(db, zone_id, current_user.id)
    record = db.scalars(
        select(RecordSet)
        .options(selectinload(RecordSet.values))
        .where(RecordSet.id == record_id, RecordSet.zone_id == zone.id)
    ).first()
    if record is None:
        raise ApiError(
            "NoSuchRecordSet",
            f"No record set found with ID: {record_id}",
            status.HTTP_404_NOT_FOUND,
        )
    return to_record_out(record, zone.name)


def create_record(
    db: Session,
    current_user: User,
    zone_id: str,
    payload: RecordSetCreate,
) -> RecordSetOut:
    """Create a single DNS record set in a hosted zone."""
    zone = get_owned_zone(db, zone_id, current_user.id)
    prepared = _validate_and_prepare_record(zone, payload)
    _check_cross_row_rules(
        db,
        zone.id,
        prepared["fqdn"],
        prepared["type"],
        prepared["set_identifier"],
    )
    now_iso = format_utc(utc_now())
    record = _insert_record(db, zone, prepared, now_iso)
    zone.updated_at = now_iso
    db.flush()
    return to_record_out(record, zone.name)


def create_records_batch(
    db: Session,
    current_user: User,
    zone_id: str,
    records_payload: list[RecordSetCreate],
) -> list[RecordSetOut]:
    """Create multiple DNS record sets atomically in a single transaction."""
    zone = get_owned_zone(db, zone_id, current_user.id)
    now_iso = format_utc(utc_now())
    created: list[RecordSet] = []

    for idx, item in enumerate(records_payload):
        try:
            prepared = _validate_and_prepare_record(zone, item)
            _check_cross_row_rules(
                db,
                zone.id,
                prepared["fqdn"],
                prepared["type"],
                prepared["set_identifier"],
            )
            rec = _insert_record(db, zone, prepared, now_iso)
            created.append(rec)
        except ApiError as exc:
            db.rollback()
            raise ApiError(
                exc.code,
                exc.message,
                exc.status_code,
                _prefix_fields(exc.fields, f"records[{idx}]"),
            ) from exc

    zone.updated_at = now_iso
    db.flush()
    return [to_record_out(rec, zone.name) for rec in created]


def update_record(
    db: Session,
    current_user: User,
    zone_id: str,
    record_id: str,
    payload: RecordSetCreate,
) -> RecordSetOut:
    """Replace mutable fields of a DNS record set (name and type are immutable)."""
    zone = get_owned_zone(db, zone_id, current_user.id)
    record = db.scalars(
        select(RecordSet)
        .options(selectinload(RecordSet.values))
        .where(RecordSet.id == record_id, RecordSet.zone_id == zone.id)
    ).first()
    if record is None:
        raise ApiError(
            "NoSuchRecordSet",
            f"No record set found with ID: {record_id}",
            status.HTTP_404_NOT_FOUND,
        )

    req_type = payload.type.strip().upper()
    if req_type != record.type:
        raise ApiError(
            "ImmutableField",
            "Record type cannot be changed after creation.",
            status.HTTP_400_BAD_REQUEST,
            [{"field": "type", "message": "Record type is immutable."}],
        )

    req_fqdn = normalise_record_name(
        payload.name,
        zone.name,
        allow_wildcard=(record.type != "NS"),
        field="name",
    )
    if req_fqdn != record.name:
        raise ApiError(
            "ImmutableField",
            "Record name cannot be changed after creation.",
            status.HTTP_400_BAD_REQUEST,
            [{"field": "name", "message": "Record name is immutable."}],
        )

    prepared = _validate_and_prepare_record(zone, payload, allow_soa=(record.type == "SOA"))
    _check_cross_row_rules(
        db,
        zone.id,
        prepared["fqdn"],
        prepared["type"],
        prepared["set_identifier"],
        exclude_record_id=record.id,
    )

    now_iso = format_utc(utc_now())
    record.ttl = prepared["ttl"]
    record.routing_policy = prepared["routing_policy"]
    record.set_identifier = prepared["set_identifier"]
    record.routing_config = prepared["routing_config"]
    record.is_alias = prepared["is_alias"]
    record.alias_target = prepared["alias_target"]
    record.alias_hosted_zone_id = prepared["alias_hosted_zone_id"]
    record.evaluate_target_health = prepared["evaluate_target_health"]
    record.health_check_id = prepared["health_check_id"]
    record.updated_at = now_iso

    existing_vals = db.scalars(
        select(RecordValue).where(RecordValue.record_set_id == record.id)
    ).all()
    for val_row in existing_vals:
        db.delete(val_row)
    db.flush()

    for pos, val in enumerate(prepared["values"]):
        db.add(RecordValue(record_set_id=record.id, position=pos, value=val))
    zone.updated_at = now_iso
    db.flush()
    db.refresh(record)
    return to_record_out(record, zone.name)


def delete_record(db: Session, current_user: User, zone_id: str, record_id: str) -> None:
    """Delete a single non-system DNS record set."""
    zone = get_owned_zone(db, zone_id, current_user.id)
    record = db.scalars(
        select(RecordSet).where(RecordSet.id == record_id, RecordSet.zone_id == zone.id)
    ).first()
    if record is None:
        raise ApiError(
            "NoSuchRecordSet",
            f"No record set found with ID: {record_id}",
            status.HTTP_404_NOT_FOUND,
        )
    if record.is_system:
        raise ApiError(
            "RecordSetProtected",
            "Required system NS and SOA records cannot be deleted.",
            status.HTTP_400_BAD_REQUEST,
        )
    db.delete(record)
    zone.updated_at = format_utc(utc_now())
    db.flush()


def delete_records_batch(
    db: Session,
    current_user: User,
    zone_id: str,
    record_ids: list[str],
) -> None:
    """Atomically delete multiple DNS record sets; rejects if any is protected or missing."""
    zone = get_owned_zone(db, zone_id, current_user.id)
    unique_ids = list(dict.fromkeys(record_ids))
    records = db.scalars(
        select(RecordSet).where(RecordSet.zone_id == zone.id, RecordSet.id.in_(unique_ids))
    ).all()
    by_id = {r.id: r for r in records}

    missing = [rid for rid in unique_ids if rid not in by_id]
    if missing:
        raise ApiError(
            "NoSuchRecordSet",
            f"Record sets not found: {', '.join(missing)}",
            status.HTTP_404_NOT_FOUND,
        )

    protected = [rid for rid in unique_ids if by_id[rid].is_system]
    if protected:
        raise ApiError(
            "RecordSetProtected",
            f"Cannot delete protected system record sets: {', '.join(protected)}",
            status.HTTP_400_BAD_REQUEST,
            [{"field": "ids", "message": f"Protected record IDs: {', '.join(protected)}"}],
        )

    for rid in unique_ids:
        db.delete(by_id[rid])
    zone.updated_at = format_utc(utc_now())
    db.flush()
