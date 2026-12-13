import json
from typing import Any, Literal

from fastapi import status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.dns.bind import BindErrorItem, BindSkippedItem, export_bind_zone, parse_bind_zone
from app.errors import ApiError
from app.models.record_set import RecordSet, RecordValue
from app.models.user import User
from app.schemas.hosted_zone import HostedZoneDetail
from app.schemas.record_set import RecordSetOut
from app.security import format_utc, utc_now
from app.services.records import _insert_record, to_record_out
from app.services.zones import get_hosted_zone_detail, get_owned_zone


class BindImportRequest(BaseModel):
    """Request body for BIND zone file import."""

    content: str = Field(..., min_length=1)


class BindImportErrorOut(BaseModel):
    """Line-numbered import error."""

    line: int
    message: str


class BindImportSkippedOut(BaseModel):
    """Skipped record item during import."""

    name: str
    type: str
    reason: str


class BindImportResult(BaseModel):
    """Response for BIND import (dry-run or applied)."""

    to_create: int
    to_update: int
    skipped: list[BindImportSkippedOut]
    errors: list[BindImportErrorOut]
    applied: bool


class ZoneJsonExport(BaseModel):
    """JSON export format mirroring hosted zone and records API shapes."""

    zone: HostedZoneDetail
    records: list[RecordSetOut]


def import_bind_zone(
    db: Session,
    current_user: User,
    zone_id: str,
    content: str,
    *,
    mode: Literal["skip", "overwrite"] = "skip",
    dry_run: bool = False,
) -> BindImportResult:
    """Parse and optionally apply a BIND zone file to a hosted zone in one transaction."""
    zone = get_owned_zone(db, zone_id, current_user.id)
    parsed = parse_bind_zone(content, zone.name)

    existing_records = db.scalars(
        select(RecordSet)
        .options(selectinload(RecordSet.values))
        .where(RecordSet.zone_id == zone.id, RecordSet.routing_policy == "simple")
    ).all()
    existing_by_key: dict[tuple[str, str], RecordSet] = {
        (r.name, r.type): r for r in existing_records
    }
    existing_by_name: dict[str, set[str]] = {}
    for r in existing_records:
        existing_by_name.setdefault(r.name, set()).add(r.type)

    errors: list[BindErrorItem] = list(parsed.errors)
    skipped: list[BindSkippedItem] = list(parsed.skipped)

    to_create_list = []
    to_update_list: list[tuple[RecordSet, Any]] = []

    seen_in_file: set[tuple[str, str]] = set()
    for rec in parsed.records:
        key = (rec.fqdn, rec.type)
        if key in seen_in_file:
            errors.append(
                BindErrorItem(
                    line=1,
                    message=f"Duplicate {rec.type} record for '{rec.fqdn}' in zone file.",
                )
            )
            continue
        seen_in_file.add(key)

        types_at_name = existing_by_name.get(rec.fqdn, set())
        if rec.type == "CNAME" and any(t != "CNAME" for t in types_at_name):
            errors.append(
                BindErrorItem(
                    line=1,
                    message=f"CNAME at '{rec.fqdn}' conflicts with existing non-CNAME records.",
                )
            )
            continue
        if rec.type != "CNAME" and "CNAME" in types_at_name:
            errors.append(
                BindErrorItem(
                    line=1,
                    message=f"{rec.type} at '{rec.fqdn}' conflicts with an existing CNAME record.",
                )
            )
            continue

        if key in existing_by_key:
            if mode == "skip":
                skipped.append(
                    BindSkippedItem(
                        name=rec.fqdn,
                        type=rec.type,
                        reason="Record already exists (mode=skip).",
                    )
                )
            else:
                to_update_list.append((existing_by_key[key], rec))
        else:
            to_create_list.append(rec)

    if errors and not dry_run:
        raise ApiError(
            "InvalidZoneFile",
            "Zone file import failed due to parse or validation errors.",
            status.HTTP_400_BAD_REQUEST,
            [{"field": f"line:{e.line}", "message": e.message} for e in errors],
        )

    if not dry_run:
        now_iso = format_utc(utc_now())
        for rec in to_create_list:
            prepared = {
                "fqdn": rec.fqdn,
                "type": rec.type,
                "routing_policy": "simple",
                "set_identifier": "",
                "routing_config": None,
                "ttl": rec.ttl,
                "is_alias": 0,
                "alias_target": None,
                "alias_hosted_zone_id": None,
                "evaluate_target_health": 0,
                "health_check_id": None,
                "values": rec.values,
            }
            _insert_record(db, zone, prepared, now_iso)

        for existing, rec in to_update_list:
            existing.ttl = rec.ttl
            existing.updated_at = now_iso
            old_vals = db.scalars(
                select(RecordValue).where(RecordValue.record_set_id == existing.id)
            ).all()
            for v in old_vals:
                db.delete(v)
            db.flush()
            for pos, val in enumerate(rec.values):
                db.add(RecordValue(record_set_id=existing.id, position=pos, value=val))

        zone.updated_at = now_iso
        db.flush()

    return BindImportResult(
        to_create=len(to_create_list),
        to_update=len(to_update_list),
        skipped=[
            BindImportSkippedOut(name=s.name, type=s.type, reason=s.reason) for s in skipped
        ],
        errors=[BindImportErrorOut(line=e.line, message=e.message) for e in errors],
        applied=not dry_run,
    )


def export_zone(
    db: Session,
    current_user: User,
    zone_id: str,
    *,
    fmt: Literal["bind", "json"] = "bind",
) -> tuple[str, str, str]:
    """Export a hosted zone in BIND or JSON format. Returns (content, media_type, filename)."""
    zone = get_owned_zone(db, zone_id, current_user.id)
    records = db.scalars(
        select(RecordSet)
        .options(selectinload(RecordSet.values))
        .where(RecordSet.zone_id == zone.id)
    ).all()

    base_name = zone.name.rstrip(".")
    if fmt == "bind":
        content = export_bind_zone(zone.name, records)
        return content, "text/plain; charset=utf-8", f"{base_name}.zone"

    zone_detail = get_hosted_zone_detail(db, current_user, zone.id)
    payload = ZoneJsonExport(
        zone=zone_detail,
        records=[to_record_out(r, zone.name) for r in records],
    )
    return (
        json.dumps(payload.model_dump(), indent=2),
        "application/json",
        f"{base_name}.json",
    )
