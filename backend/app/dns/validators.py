import ipaddress
import re
from dataclasses import dataclass
from typing import Any

from app.routers.meta import MOCK_ALIAS_TARGETS

SUPPORTED_RECORD_TYPES: frozenset[str] = frozenset(
    {"A", "AAAA", "CNAME", "TXT", "MX", "NS", "PTR", "SRV", "CAA", "SPF", "NAPTR", "SOA"}
)
USER_CREATABLE_TYPES: frozenset[str] = SUPPORTED_RECORD_TYPES - {"SOA"}
ALIAS_ALLOWED_TYPES: frozenset[str] = frozenset({"A", "AAAA", "CNAME"})
ROUTING_POLICIES: frozenset[str] = frozenset(
    {"simple", "weighted", "latency", "failover", "geolocation", "multivalue"}
)
LATENCY_REGIONS: frozenset[str] = frozenset(
    {
        "us-east-1",
        "us-east-2",
        "us-west-1",
        "us-west-2",
        "ca-central-1",
        "eu-west-1",
        "eu-west-2",
        "eu-west-3",
        "eu-central-1",
        "eu-north-1",
        "ap-south-1",
        "ap-southeast-1",
        "ap-southeast-2",
        "ap-northeast-1",
        "ap-northeast-2",
        "sa-east-1",
    }
)

MAX_TTL = 2_147_483_647
_HOSTNAME_LABEL_RE = re.compile(r"^[a-z0-9_-]+$")
_MX_RE = re.compile(r"^(\d+)\s+(\S+)$")
_SRV_RE = re.compile(r"^(\d+)\s+(\d+)\s+(\d+)\s+(\S+)$")
_CAA_RE = re.compile(r'^(\d+)\s+([A-Za-z0-9]+)\s+("(?:[^"\\]|\\.)*")$')
_NAPTR_RE = re.compile(
    r'^(\d+)\s+(\d+)\s+("(?:[^"\\]|\\.)*")\s+("(?:[^"\\]|\\.)*")\s+("(?:[^"\\]|\\.)*")\s+(\S+)$'
)
_SOA_RE = re.compile(r"^(\S+)\s+(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)$")
_KNOWN_ALIAS_TARGETS: frozenset[str] = frozenset(item.target for item in MOCK_ALIAS_TARGETS)
_CASE_INSENSITIVE_DEDUP_TYPES: frozenset[str] = frozenset(
    {"A", "AAAA", "CNAME", "NS", "PTR", "MX", "SRV", "SOA"}
)


@dataclass(frozen=True)
class FieldValidationError(Exception):
    """Raised when a record field or value fails DNS validation."""

    field: str
    message: str


def validate_hostname_value(raw: str, field: str = "values") -> str:
    """Validate and normalise a DNS hostname value to lowercase FQDN with trailing dot."""
    stripped = raw.strip()
    if not stripped:
        raise FieldValidationError(field, "Hostname value cannot be empty.")
    if not stripped.isascii():
        raise FieldValidationError(
            field,
            "Hostname must contain ASCII characters only (use Punycode for IDNs).",
        )
    lowered = stripped.lower()
    if "*" in lowered:
        raise FieldValidationError(field, "Wildcards are not allowed in target hostnames.")
    trimmed = lowered[:-1] if lowered.endswith(".") else lowered
    if not trimmed or trimmed.endswith("."):
        raise FieldValidationError(field, "Hostname contains an empty label.")
    fqdn = f"{trimmed}."
    if len(fqdn.encode("ascii")) > 255:
        raise FieldValidationError(field, "Hostname must not exceed 255 bytes.")
    for label in trimmed.split("."):
        if not label or len(label) > 63:
            raise FieldValidationError(field, "Each hostname label must be 1 to 63 bytes.")
        if not _HOSTNAME_LABEL_RE.match(label):
            raise FieldValidationError(
                field,
                f"Hostname label '{label}' contains invalid characters.",
            )
    return fqdn


def _parse_txt_tokens(raw: str, field: str = "values") -> str:
    stripped = raw.strip()
    if not stripped:
        raise FieldValidationError(field, "TXT value cannot be empty.")
    if not stripped.isascii():
        raise FieldValidationError(field, "TXT value must contain ASCII characters only.")

    if not stripped.startswith('"'):
        escaped = stripped.replace("\\", "\\\\").replace('"', '\\"')
        if len(stripped.encode("ascii")) > 255:
            raise FieldValidationError(
                field,
                "Each quoted string in a TXT record must not exceed 255 characters.",
            )
        normalised = f'"{escaped}"'
        if len(normalised) > 4000:
            raise FieldValidationError(field, "TXT record value must not exceed 4000 characters.")
        return normalised

    tokens: list[str] = []
    idx = 0
    n = len(stripped)
    while idx < n:
        while idx < n and stripped[idx].isspace():
            idx += 1
        if idx >= n:
            break
        if stripped[idx] != '"':
            raise FieldValidationError(
                field,
                "TXT values with quotes must consist of space-separated quoted strings.",
            )
        start = idx
        idx += 1
        unescaped_len = 0
        closed = False
        while idx < n:
            ch = stripped[idx]
            if ch == "\\":
                if idx + 1 >= n:
                    raise FieldValidationError(field, "Trailing backslash in TXT string.")
                if idx + 3 < n and stripped[idx + 1 : idx + 4].isdigit():
                    idx += 4
                else:
                    idx += 2
                unescaped_len += 1
            elif ch == '"':
                idx += 1
                closed = True
                break
            else:
                idx += 1
                unescaped_len += 1
        if not closed:
            raise FieldValidationError(field, "Unclosed quote in TXT record value.")
        if unescaped_len > 255:
            raise FieldValidationError(
                field,
                "Each quoted string in a TXT record must not exceed 255 characters.",
            )
        tokens.append(stripped[start:idx])

    if not tokens:
        raise FieldValidationError(field, "TXT value cannot be empty.")
    normalised = " ".join(tokens)
    if len(normalised) > 4000:
        raise FieldValidationError(field, "TXT record value must not exceed 4000 characters.")
    return normalised


def _validate_single_value(rtype: str, raw: str, field: str = "values") -> str:
    val = raw.strip()
    if not val:
        raise FieldValidationError(field, "Record value cannot be blank.")

    if rtype == "A":
        try:
            addr = ipaddress.IPv4Address(val)
        except ipaddress.AddressValueError as exc:
            raise FieldValidationError(field, f"Invalid IPv4 address: '{val}'.") from exc
        return str(addr)

    if rtype == "AAAA":
        try:
            addr6 = ipaddress.IPv6Address(val)
        except ipaddress.AddressValueError as exc:
            raise FieldValidationError(field, f"Invalid IPv6 address: '{val}'.") from exc
        return addr6.compressed.lower()

    if rtype in {"CNAME", "NS", "PTR"}:
        return validate_hostname_value(val, field=field)

    if rtype in {"TXT", "SPF"}:
        return _parse_txt_tokens(raw, field=field)

    if rtype == "MX":
        m = _MX_RE.match(val)
        if not m:
            raise FieldValidationError(
                field,
                "MX value must be '<priority> <hostname>', e.g. '10 mail.example.com'.",
            )
        priority = int(m.group(1))
        if priority > 65535:
            raise FieldValidationError(field, "MX priority must be between 0 and 65535.")
        host = validate_hostname_value(m.group(2), field=field)
        return f"{priority} {host}"

    if rtype == "SRV":
        m = _SRV_RE.match(val)
        if not m:
            raise FieldValidationError(
                field,
                "SRV value must be '<priority> <weight> <port> <target>'.",
            )
        prio, weight, port = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if prio > 65535 or weight > 65535 or port > 65535:
            raise FieldValidationError(
                field,
                "SRV priority, weight, and port must be between 0 and 65535.",
            )
        target_raw = m.group(4)
        target = "." if target_raw == "." else validate_hostname_value(target_raw, field=field)
        return f"{prio} {weight} {port} {target}"

    if rtype == "CAA":
        m = _CAA_RE.match(val)
        if not m:
            raise FieldValidationError(
                field,
                'CAA value must be \'<flags> <tag> "<value>"\', '
                'e.g. \'0 issue "letsencrypt.org"\'.',
            )
        flags = int(m.group(1))
        if flags > 255:
            raise FieldValidationError(field, "CAA flags must be between 0 and 255.")
        tag = m.group(2)
        quoted_val = m.group(3)
        return f"{flags} {tag} {quoted_val}"

    if rtype == "NAPTR":
        m = _NAPTR_RE.match(val)
        if not m:
            raise FieldValidationError(
                field,
                'NAPTR value must be \'<order> <pref> "<flags>" "<service>" '
                '"<regexp>" <replacement>\'.',
            )
        order_num, pref = int(m.group(1)), int(m.group(2))
        if order_num > 65535 or pref > 65535:
            raise FieldValidationError(field, "NAPTR order and preference must be 0..65535.")
        repl_raw = m.group(6)
        repl = "." if repl_raw == "." else validate_hostname_value(repl_raw, field=field)
        return f"{order_num} {pref} {m.group(3)} {m.group(4)} {m.group(5)} {repl}"

    if rtype == "SOA":
        m = _SOA_RE.match(val)
        if not m:
            raise FieldValidationError(
                field,
                "SOA value must be "
                "'<mname> <rname> <serial> <refresh> <retry> <expire> <minimum>'.",
            )
        mname = validate_hostname_value(m.group(1), field=field)
        rname = validate_hostname_value(m.group(2), field=field)
        nums = [int(m.group(i)) for i in range(3, 8)]
        if any(num > 4_294_967_295 for num in nums):
            raise FieldValidationError(field, "SOA numeric fields must be 32-bit integers.")
        return f"{mname} {rname} {nums[0]} {nums[1]} {nums[2]} {nums[3]} {nums[4]}"

    raise FieldValidationError("type", f"Unsupported record type '{rtype}'.")


def validate_record_values(
    rtype: str,
    values: list[str],
    field: str = "values",
) -> list[str]:
    """Validate and deduplicate record values for the given DNS record type."""
    if not values:
        raise FieldValidationError(field, "At least one value is required.")

    normalised: list[str] = []
    seen: set[str] = set()
    case_insensitive = rtype in _CASE_INSENSITIVE_DEDUP_TYPES

    for raw in values:
        norm = _validate_single_value(rtype, raw, field=field)
        dedup_key = norm.lower() if case_insensitive else norm
        if dedup_key not in seen:
            seen.add(dedup_key)
            normalised.append(norm)

    if rtype == "CNAME" and len(normalised) != 1:
        raise FieldValidationError(field, "CNAME records must have exactly one value.")
    if rtype == "SOA" and len(normalised) != 1:
        raise FieldValidationError(field, "SOA records must have exactly one value.")

    return normalised


def validate_ttl(ttl: int | None, is_alias: bool) -> int | None:
    """Validate TTL constraints for alias vs non-alias records."""
    if is_alias:
        if ttl is not None:
            raise FieldValidationError("ttl", "TTL cannot be specified for an Alias record.")
        return None
    if ttl is None:
        raise FieldValidationError("ttl", "TTL is required for non-Alias records.")
    if ttl < 0 or ttl > MAX_TTL:
        raise FieldValidationError("ttl", f"TTL must be between 0 and {MAX_TTL}.")
    return ttl


def validate_alias_target(raw_target: str, field: str = "alias.target") -> str:
    """Validate and normalise an alias target DNS name."""
    fqdn = validate_hostname_value(raw_target, field=field)
    if fqdn in _KNOWN_ALIAS_TARGETS:
        return fqdn
    if (
        fqdn.endswith(".amazonaws.com.")
        or fqdn.endswith(".cloudfront.net.")
        or fqdn.endswith(".elb.amazonaws.com.")
    ):
        return fqdn
    raise FieldValidationError(
        field,
        "Alias target must be a valid AWS resource DNS name "
        "(e.g. *.cloudfront.net or *.amazonaws.com).",
    )


def validate_routing(
    rtype: str,
    routing_policy: str,
    set_identifier: str,
    routing_config: dict[str, Any] | None,
) -> tuple[str, str, dict[str, Any] | None]:
    """Validate routing policy, set_identifier, and routing_config."""
    if routing_policy not in ROUTING_POLICIES:
        raise FieldValidationError(
            "routing_policy",
            f"Unsupported routing policy '{routing_policy}'.",
        )
    if rtype == "NS" and routing_policy != "simple":
        raise FieldValidationError(
            "routing_policy",
            "NS records only support simple routing.",
        )

    ident = set_identifier.strip()
    if routing_policy == "simple":
        if ident:
            raise FieldValidationError(
                "set_identifier",
                "Differentiator (set_identifier) must be empty for simple routing.",
            )
        if routing_config is not None:
            raise FieldValidationError(
                "routing_config",
                "routing_config must be null for simple routing.",
            )
        return routing_policy, "", None

    if not ident:
        raise FieldValidationError(
            "set_identifier",
            "Differentiator (set_identifier) is required for non-simple routing policies.",
        )
    if len(ident) > 128:
        raise FieldValidationError(
            "set_identifier",
            "Differentiator (set_identifier) must not exceed 128 characters.",
        )

    cfg = routing_config or {}
    if routing_policy == "weighted":
        weight = cfg.get("weight")
        if isinstance(weight, bool) or not isinstance(weight, int) or weight < 0 or weight > 255:
            raise FieldValidationError(
                "routing_config.weight",
                "Weight must be an integer between 0 and 255.",
            )
        return routing_policy, ident, {"weight": weight}

    if routing_policy == "latency":
        region = cfg.get("region")
        if not isinstance(region, str) or region not in LATENCY_REGIONS:
            raise FieldValidationError(
                "routing_config.region",
                "A valid AWS region is required for latency routing.",
            )
        return routing_policy, ident, {"region": region}

    if routing_policy == "failover":
        role = cfg.get("failover")
        if role not in {"PRIMARY", "SECONDARY"}:
            raise FieldValidationError(
                "routing_config.failover",
                "Failover role must be 'PRIMARY' or 'SECONDARY'.",
            )
        return routing_policy, ident, {"failover": role}

    if routing_policy == "geolocation":
        country = cfg.get("country")
        continent = cfg.get("continent")
        subdivision = cfg.get("subdivision")
        if not any(isinstance(v, str) and v.strip() for v in (country, continent, subdivision)):
            raise FieldValidationError(
                "routing_config",
                "Geolocation routing requires at least one of country, continent, or subdivision.",
            )
        clean_geo: dict[str, Any] = {}
        if isinstance(country, str) and country.strip():
            clean_geo["country"] = country.strip().upper()
        if isinstance(continent, str) and continent.strip():
            clean_geo["continent"] = continent.strip().upper()
        if isinstance(subdivision, str) and subdivision.strip():
            clean_geo["subdivision"] = subdivision.strip().upper()
        return routing_policy, ident, clean_geo

    # multivalue
    return routing_policy, ident, None
