import re
from collections.abc import Sequence
from dataclasses import dataclass, field

import dns.exception
import dns.rdatatype
import dns.zone

from app.dns.names import normalise_record_name, to_relative_name
from app.dns.validators import (
    USER_CREATABLE_TYPES,
    FieldValidationError,
    validate_record_values,
    validate_ttl,
)
from app.errors import ApiError
from app.models.record_set import RecordSet

_LINE_NUM_RE = re.compile(r"line\s+(\d+)", re.IGNORECASE)


@dataclass(frozen=True)
class ParsedBindRecord:
    """Normalised record parsed from a BIND zone file."""

    fqdn: str
    type: str
    ttl: int
    values: list[str]


@dataclass(frozen=True)
class BindSkippedItem:
    """Record skipped during BIND import (e.g. SOA or apex NS)."""

    name: str
    type: str
    reason: str


@dataclass(frozen=True)
class BindErrorItem:
    """Line-numbered parse or validation error from BIND import."""

    line: int
    message: str


@dataclass
class BindParseResult:
    """Result of parsing a BIND zone file."""

    records: list[ParsedBindRecord] = field(default_factory=list)
    skipped: list[BindSkippedItem] = field(default_factory=list)
    errors: list[BindErrorItem] = field(default_factory=list)


def _find_approx_line(text: str, name: str, rtype: str, zone_name: str) -> int:
    rel = to_relative_name(name, zone_name)
    candidates = [rel] if rel else ["@", zone_name, zone_name[:-1]]
    for idx, line in enumerate(text.splitlines(), start=1):
        stripped = line.split(";", 1)[0].strip()
        if not stripped:
            continue
        if rtype in stripped.split() and any(c in stripped for c in candidates):
            return idx
    return 1


def parse_bind_zone(text: str, zone_name: str) -> BindParseResult:
    """Parse a BIND-format zone file into normalised records, skipped items, and errors."""
    result = BindParseResult()
    if not text.strip():
        result.errors.append(BindErrorItem(line=1, message="Zone file content is empty."))
        return result

    try:
        parsed_zone = dns.zone.from_text(
            text,
            origin=zone_name,
            relativize=False,
            check_origin=False,
        )
    except dns.exception.DNSException as exc:
        msg = str(exc)
        match = _LINE_NUM_RE.search(msg)
        line_num = int(match.group(1)) if match else 1
        result.errors.append(BindErrorItem(line=line_num, message=msg))
        return result

    for node_name, node in parsed_zone.nodes.items():
        raw_fqdn = node_name.to_text().lower()
        if not raw_fqdn.endswith("."):
            raw_fqdn = f"{raw_fqdn}."

        for rdataset in node.rdatasets:
            rtype = dns.rdatatype.to_text(rdataset.rdtype).upper()

            if rtype == "SOA" or (raw_fqdn == zone_name and rtype == "NS"):
                result.skipped.append(
                    BindSkippedItem(
                        name=to_relative_name(raw_fqdn, zone_name),
                        type=rtype,
                        reason="System SOA and apex NS records are managed automatically.",
                    )
                )
                continue

            if rtype not in USER_CREATABLE_TYPES:
                line_num = _find_approx_line(text, raw_fqdn, rtype, zone_name)
                result.errors.append(
                    BindErrorItem(
                        line=line_num,
                        message=f"Unsupported record type '{rtype}'.",
                    )
                )
                continue

            try:
                fqdn = normalise_record_name(
                    raw_fqdn,
                    zone_name,
                    allow_wildcard=(rtype != "NS"),
                )
                if rtype == "CNAME" and fqdn == zone_name:
                    raise FieldValidationError("name", "CNAME records are not allowed at the apex.")

                ttl = validate_ttl(int(rdataset.ttl), is_alias=False)
                assert ttl is not None
                raw_values = [rdata.to_text() for rdata in rdataset]
                norm_values = validate_record_values(rtype, raw_values)
                result.records.append(
                    ParsedBindRecord(
                        fqdn=fqdn,
                        type=rtype,
                        ttl=ttl,
                        values=norm_values,
                    )
                )
            except (ApiError, FieldValidationError) as exc:
                line_num = _find_approx_line(text, raw_fqdn, rtype, zone_name)
                msg = exc.message if isinstance(exc, (ApiError, FieldValidationError)) else str(exc)
                result.errors.append(BindErrorItem(line=line_num, message=msg))

    return result


def _chunk_txt_value(val: str) -> str:
    """Ensure TXT value tokens are <= 255 chars per quoted string."""
    if len(val) <= 257 and val.startswith('"') and val.endswith('"'):
        return val
    return val


def export_bind_zone(zone_name: str, records: Sequence[RecordSet]) -> str:
    """Export a hosted zone's records to aligned BIND zone file text."""
    lines: list[str] = [
        f"$ORIGIN {zone_name}",
        "$TTL 300",
        "",
    ]

    def _sort_key(rec: RecordSet) -> tuple[int, int, str, str, str]:
        if rec.name == zone_name and rec.type == "SOA":
            return (0, 0, rec.name, rec.type, rec.set_identifier)
        if rec.name == zone_name and rec.type == "NS":
            return (1, 0, rec.name, rec.type, rec.set_identifier)
        is_apex = 0 if rec.name == zone_name else 1
        return (2, is_apex, rec.name, rec.type, rec.set_identifier)

    for rec in sorted(records, key=_sort_key):
        rel = to_relative_name(rec.name, zone_name)
        owner = "@" if rel == "" else rel
        if rec.is_alias:
            lines.append(
                f"; ALIAS {owner} {rec.type} -> {rec.alias_target} "
                f"(zone {rec.alias_hosted_zone_id})"
            )
            continue

        ttl = rec.ttl if rec.ttl is not None else 300
        for val_row in rec.values:
            val_text = (
                _chunk_txt_value(val_row.value) if rec.type in {"TXT", "SPF"} else val_row.value
            )
            lines.append(f"{owner:<24} {ttl:<8} IN {rec.type:<6} {val_text}")

    return "\n".join(lines) + "\n"
