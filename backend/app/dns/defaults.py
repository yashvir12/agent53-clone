import secrets
import string

_ZONE_ID_ALPHABET = string.ascii_uppercase + string.digits
_NS_TLDS = ("com", "net", "org", "co.uk")


def generate_zone_id() -> str:
    """Generate a Route 53 style hosted zone ID: 'Z' + 13 uppercase alphanumeric chars."""
    suffix = "".join(secrets.choice(_ZONE_ID_ALPHABET) for _ in range(13))
    return f"Z{suffix}"


def generate_name_servers() -> list[str]:
    """Generate 4 Route 53 style authoritative name servers (one per TLD family)."""
    servers: list[str] = []
    for tld in _NS_TLDS:
        host_num = secrets.randbelow(2048)
        net_num = secrets.randbelow(64)
        servers.append(f"ns-{host_num}.awsdns-{net_num:02d}.{tld}.")
    return servers


def generate_soa_value(primary_ns: str) -> str:
    """Generate the default Route 53 SOA record value for a hosted zone."""
    return f"{primary_ns} awsdns-hostmaster.amazon.com. 1 7200 900 1209600 86400"
