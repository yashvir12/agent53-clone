import re

from fastapi import status

from app.errors import ApiError

_ZONE_LABEL_RE = re.compile(r"^[a-z0-9_-]+$")
_RECORD_LABEL_TOKEN_RE = re.compile(r"^(?:[a-z0-9_*-]|\\[0-9]{3})+$")


def _raise_invalid_domain(
    message: str,
    field: str = "name",
    code: str = "InvalidDomainName",
) -> None:
    raise ApiError(
        code=code,
        message=message,
        status_code=status.HTTP_400_BAD_REQUEST,
        fields=[{"field": field, "message": message}],
    )


def normalise_zone_name(raw: str, field: str = "name") -> str:
    """Normalise and validate a hosted zone domain name into lowercase FQDN with trailing dot."""
    stripped = raw.strip()
    if not stripped:
        _raise_invalid_domain("Domain name is required.", field=field)
    if not stripped.isascii():
        _raise_invalid_domain(
            "Domain name must contain ASCII characters only. "
            "Use Punycode (xn--...) for internationalized domain names.",
            field=field,
        )

    lowered = stripped.lower()
    if "*" in lowered:
        _raise_invalid_domain(
            "Wildcards (*) are not allowed in hosted zone names.",
            field=field,
        )

    trimmed = lowered[:-1] if lowered.endswith(".") else lowered

    if not trimmed or trimmed.endswith("."):
        _raise_invalid_domain("Domain name contains an empty label.", field=field)

    if "." not in trimmed:
        _raise_invalid_domain(
            "Top-level domains cannot be hosted. Enter a domain or subdomain such as example.com.",
            field=field,
            code="TLDNotAllowed",
        )

    fqdn = f"{trimmed}."
    if len(fqdn.encode("ascii")) > 255:
        _raise_invalid_domain(
            "Domain name must not exceed 255 bytes.",
            field=field,
        )

    labels = trimmed.split(".")
    for label in labels:
        if not label or len(label) > 63:
            _raise_invalid_domain(
                "Each label in a domain name must be between 1 and 63 bytes.",
                field=field,
            )
        if not _ZONE_LABEL_RE.match(label):
            _raise_invalid_domain(
                f"Domain label '{label}' contains invalid characters.",
                field=field,
            )

    return fqdn


def normalise_record_name(
    raw: str,
    zone_name: str,
    allow_wildcard: bool = True,
    field: str = "name",
) -> str:
    """Normalise and validate a DNS record name relative to zone_name."""
    stripped = raw.strip()
    if not stripped.isascii():
        _raise_invalid_domain(
            "Record name must contain ASCII characters only. "
            "Use Punycode (xn--...) for internationalized domain names.",
            field=field,
        )

    lowered = stripped.lower()
    if "@" in lowered:
        _raise_invalid_domain(
            "Leave the record name blank for the zone apex instead of '@'.",
            field=field,
        )

    if not lowered:
        return zone_name

    zone_bare = zone_name[:-1]
    if lowered in (zone_name, zone_bare):
        fqdn = zone_name
    elif lowered.endswith(f".{zone_name}"):
        fqdn = lowered
    elif lowered.endswith(f".{zone_bare}"):
        fqdn = f"{lowered}."
    elif lowered.endswith("."):
        _raise_invalid_domain(
            f"Record name '{lowered}' is outside the hosted zone '{zone_name}'.",
            field=field,
            code="NameOutsideZone",
        )
    else:
        fqdn = f"{lowered}.{zone_name}"

    if len(fqdn.encode("ascii")) > 255:
        _raise_invalid_domain(
            "Record name must not exceed 255 bytes.",
            field=field,
        )

    trimmed = fqdn[:-1]
    if not trimmed:
        _raise_invalid_domain("Record name cannot be empty.", field=field)

    labels = trimmed.split(".")
    for idx, label in enumerate(labels):
        if not label or len(label) > 63:
            _raise_invalid_domain(
                "Each label in a record name must be between 1 and 63 bytes.",
                field=field,
            )
        if not _RECORD_LABEL_TOKEN_RE.match(label):
            _raise_invalid_domain(
                f"Record label '{label}' contains invalid characters.",
                field=field,
            )
        if "*" in label:
            if idx != 0 or label != "*":
                _raise_invalid_domain(
                    "Wildcard '*' is only allowed as the entire leftmost label.",
                    field=field,
                )
            if not allow_wildcard:
                _raise_invalid_domain(
                    "Wildcard '*' is not allowed for this record type.",
                    field=field,
                )

    if fqdn != zone_name and not fqdn.endswith(f".{zone_name}"):
        _raise_invalid_domain(
            f"Record name '{fqdn}' is outside the hosted zone '{zone_name}'.",
            field=field,
            code="NameOutsideZone",
        )

    return fqdn


def to_relative_name(fqdn: str, zone_name: str) -> str:
    """Convert an FQDN within zone_name to a relative name ('' for apex)."""
    if fqdn == zone_name:
        return ""
    suffix = f".{zone_name}"
    if fqdn.endswith(suffix):
        return fqdn[: -len(suffix)]
    return fqdn
