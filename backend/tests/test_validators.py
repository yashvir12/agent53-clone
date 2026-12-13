import pytest

from app.dns.names import normalise_record_name, normalise_zone_name, to_relative_name
from app.dns.validators import (
    FieldValidationError,
    validate_alias_target,
    validate_record_values,
    validate_routing,
    validate_ttl,
)
from app.errors import ApiError


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("example.com", "example.com."),
        ("EXAMPLE.COM.", "example.com."),
        ("  sub.domain.co.uk  ", "sub.domain.co.uk."),
        ("xn--bcher-kva.example", "xn--bcher-kva.example."),
        ("_sip.example.com", "_sip.example.com."),
    ],
)
def test_normalise_zone_name_valid(raw: str, expected: str) -> None:
    assert normalise_zone_name(raw) == expected


@pytest.mark.parametrize(
    ("raw", "expected_code"),
    [
        ("", "InvalidDomainName"),
        ("   ", "InvalidDomainName"),
        ("com", "TLDNotAllowed"),
        ("com.", "TLDNotAllowed"),
        ("*.example.com", "InvalidDomainName"),
        ("bücher.de", "InvalidDomainName"),
        ("a..b.com", "InvalidDomainName"),
        ("a" * 64 + ".com", "InvalidDomainName"),
        (("a" * 60 + ".") * 5 + "com", "InvalidDomainName"),
        ("bad!name.com", "InvalidDomainName"),
    ],
)
def test_normalise_zone_name_invalid(raw: str, expected_code: str) -> None:
    with pytest.raises(ApiError) as exc_info:
        normalise_zone_name(raw)
    assert exc_info.value.code == expected_code


@pytest.mark.parametrize(
    ("raw", "allow_wildcard", "expected"),
    [
        ("", True, "example.com."),
        ("   ", True, "example.com."),
        ("www", True, "www.example.com."),
        ("WWW.EXAMPLE.COM", True, "www.example.com."),
        ("www.example.com.", True, "www.example.com."),
        ("*.apps", True, "*.apps.example.com."),
        ("*", True, "*.example.com."),
        ("_dmarc", True, "_dmarc.example.com."),
        ("sub\\040name", True, "sub\\040name.example.com."),
    ],
)
def test_normalise_record_name_valid(
    raw: str, allow_wildcard: bool, expected: str
) -> None:
    assert normalise_record_name(raw, "example.com.", allow_wildcard=allow_wildcard) == expected


@pytest.mark.parametrize(
    ("raw", "allow_wildcard", "expected_code"),
    [
        ("@", True, "InvalidDomainName"),
        ("*.sub", False, "InvalidDomainName"),
        ("a.*.example.com", True, "InvalidDomainName"),
        ("foo*.example.com", True, "InvalidDomainName"),
        ("other.org.", True, "NameOutsideZone"),
        ("notexample.com.", True, "NameOutsideZone"),
        ("bücher", True, "InvalidDomainName"),
        ("a..b", True, "InvalidDomainName"),
        ("a" * 64, True, "InvalidDomainName"),
    ],
)
def test_normalise_record_name_invalid(
    raw: str, allow_wildcard: bool, expected_code: str
) -> None:
    with pytest.raises(ApiError) as exc_info:
        normalise_record_name(raw, "example.com.", allow_wildcard=allow_wildcard)
    assert exc_info.value.code == expected_code


def test_to_relative_name() -> None:
    assert to_relative_name("example.com.", "example.com.") == ""
    assert to_relative_name("www.example.com.", "example.com.") == "www"
    assert to_relative_name("a.b.example.com.", "example.com.") == "a.b"


@pytest.mark.parametrize(
    ("rtype", "raw_values", "expected"),
    [
        # A (6 valid)
        ("A", ["192.0.2.1"], ["192.0.2.1"]),
        ("A", [" 192.0.2.1 ", "198.51.100.2", "192.0.2.1"], ["192.0.2.1", "198.51.100.2"]),
        ("A", ["0.0.0.0"], ["0.0.0.0"]),
        ("A", ["255.255.255.255"], ["255.255.255.255"]),
        ("A", ["10.0.0.1"], ["10.0.0.1"]),
        ("A", ["127.0.0.1"], ["127.0.0.1"]),
        # AAAA (6 valid)
        ("AAAA", ["2001:0db8:0000:0000:0000:0000:0000:0001"], ["2001:db8::1"]),
        ("AAAA", ["2001:DB8::1", "2001:db8::1"], ["2001:db8::1"]),
        ("AAAA", ["::1"], ["::1"]),
        ("AAAA", ["::"], ["::"]),
        ("AAAA", ["fe80::1"], ["fe80::1"]),
        ("AAAA", ["2001:db8:85a3::8a2e:370:7334"], ["2001:db8:85a3::8a2e:370:7334"]),
        # CNAME (6 valid)
        ("CNAME", ["www.example.com"], ["www.example.com."]),
        ("CNAME", ["WWW.EXAMPLE.COM."], ["www.example.com."]),
        ("CNAME", ["cdn.example.net"], ["cdn.example.net."]),
        ("CNAME", ["_acme.example.org."], ["_acme.example.org."]),
        ("CNAME", ["a-1.b-2.example.com"], ["a-1.b-2.example.com."]),
        ("CNAME", ["origin.example.co.uk."], ["origin.example.co.uk."]),
        # TXT (6 valid)
        ("TXT", ["hello world"], ['"hello world"']),
        (
            "TXT",
            ['"v=spf1 include:_spf.example.com ~all"'],
            ['"v=spf1 include:_spf.example.com ~all"'],
        ),
        ("TXT", ['"part1" "part2"'], ['"part1" "part2"']),
        ("TXT", ['"escaped \\"quote\\""'], ['"escaped \\"quote\\""']),
        ("TXT", ['"CasePreserved"'], ['"CasePreserved"']),
        ("TXT", ['"a"', '"A"'], ['"a"', '"A"']),
        # MX (6 valid)
        ("MX", ["10 mail.example.com"], ["10 mail.example.com."]),
        ("MX", ["0 MAIL.EXAMPLE.COM."], ["0 mail.example.com."]),
        ("MX", ["65535 mx2.example.net", "65535 MX2.EXAMPLE.NET."], ["65535 mx2.example.net."]),
        (
            "MX",
            ["5 mx1.example.com", "10 mx2.example.com"],
            ["5 mx1.example.com.", "10 mx2.example.com."],
        ),
        ("MX", ["20 alt1.aspmx.l.google.com."], ["20 alt1.aspmx.l.google.com."]),
        ("MX", ["100 backup.mail.example.org"], ["100 backup.mail.example.org."]),
        # NS (6 valid)
        ("NS", ["ns1.example.com"], ["ns1.example.com."]),
        ("NS", ["NS-101.AWSDNS-12.COM."], ["ns-101.awsdns-12.com."]),
        ("NS", ["ns1.example.com", "NS1.EXAMPLE.COM."], ["ns1.example.com."]),
        ("NS", ["ns1.example.net."], ["ns1.example.net."]),
        ("NS", ["ns2.example.org"], ["ns2.example.org."]),
        ("NS", ["ns3.example.co.uk."], ["ns3.example.co.uk."]),
        # PTR (6 valid)
        ("PTR", ["host1.example.com"], ["host1.example.com."]),
        ("PTR", ["HOST2.EXAMPLE.COM."], ["host2.example.com."]),
        ("PTR", ["mail.example.net"], ["mail.example.net."]),
        ("PTR", ["ptr-1.example.org."], ["ptr-1.example.org."]),
        ("PTR", ["a.b.c.example.com"], ["a.b.c.example.com."]),
        ("PTR", ["host1.example.com", "HOST1.EXAMPLE.COM."], ["host1.example.com."]),
        # SRV (6 valid)
        ("SRV", ["10 5 80 target.example.com"], ["10 5 80 target.example.com."]),
        ("SRV", ["0 0 443 TARGET.EXAMPLE.COM."], ["0 0 443 target.example.com."]),
        ("SRV", ["65535 65535 65535 ."], ["65535 65535 65535 ."]),
        ("SRV", ["10 20 5060 sip.example.com"], ["10 20 5060 sip.example.com."]),
        ("SRV", ["1 0 389 ldap.example.com."], ["1 0 389 ldap.example.com."]),
        (
            "SRV",
            ["5 10 8080 app.example.com", "5 10 8080 APP.EXAMPLE.COM."],
            ["5 10 8080 app.example.com."],
        ),
        # CAA (6 valid)
        ("CAA", ['0 issue "letsencrypt.org"'], ['0 issue "letsencrypt.org"']),
        ("CAA", ['0 issuewild "digicert.com"'], ['0 issuewild "digicert.com"']),
        ("CAA", ['128 iodef "mailto:sec@example.com"'], ['128 iodef "mailto:sec@example.com"']),
        ("CAA", ['255 issue ";"'], ['255 issue ";"']),
        ("CAA", ['0 issue "ca.example.net"'], ['0 issue "ca.example.net"']),
        ("CAA", ['1 issue "pki.goog"'], ['1 issue "pki.goog"']),
        # SPF (6 valid)
        ("SPF", ["v=spf1 -all"], ['"v=spf1 -all"']),
        ("SPF", ['"v=spf1 mx -all"'], ['"v=spf1 mx -all"']),
        ("SPF", ['"part1" "part2"'], ['"part1" "part2"']),
        ("SPF", ['"v=spf1 include:example.com ~all"'], ['"v=spf1 include:example.com ~all"']),
        ("SPF", ["v=spf1 a -all"], ['"v=spf1 a -all"']),
        ("SPF", ['"v=spf1 ip4:192.0.2.0/24 -all"'], ['"v=spf1 ip4:192.0.2.0/24 -all"']),
        # NAPTR (6 valid)
        (
            "NAPTR",
            ['100 10 "u" "E2U+sip" "!^.*$!sip:info@example.com!" .'],
            ['100 10 "u" "E2U+sip" "!^.*$!sip:info@example.com!" .'],
        ),
        (
            "NAPTR",
            ['10 20 "s" "SIP+D2U" "" _sip._udp.example.com'],
            ['10 20 "s" "SIP+D2U" "" _sip._udp.example.com.'],
        ),
        ("NAPTR", ['0 0 "" "" "" .'], ['0 0 "" "" "" .']),
        (
            "NAPTR",
            ['65535 65535 "a" "http+N2L" "" host.example.com.'],
            ['65535 65535 "a" "http+N2L" "" host.example.com.'],
        ),
        (
            "NAPTR",
            ['50 50 "p" "service" "" next.example.net'],
            ['50 50 "p" "service" "" next.example.net.'],
        ),
        ("NAPTR", ['1 2 "u" "tel" "" .'], ['1 2 "u" "tel" "" .']),
        # SOA (6 valid)
        (
            "SOA",
            ["ns1.example.com. hostmaster.example.com. 1 7200 900 1209600 86400"],
            ["ns1.example.com. hostmaster.example.com. 1 7200 900 1209600 86400"],
        ),
        (
            "SOA",
            ["NS1.EXAMPLE.COM HOSTMASTER.EXAMPLE.COM 42 3600 600 604800 300"],
            ["ns1.example.com. hostmaster.example.com. 42 3600 600 604800 300"],
        ),
        ("SOA", ["ns.a.com host.a.com 0 0 0 0 0"], ["ns.a.com. host.a.com. 0 0 0 0 0"]),
        (
            "SOA",
            ["ns.a.com host.a.com 4294967295 7200 900 1209600 86400"],
            ["ns.a.com. host.a.com. 4294967295 7200 900 1209600 86400"],
        ),
        (
            "SOA",
            ["a.ns.com b.ns.com 2026121301 7200 900 1209600 86400"],
            ["a.ns.com. b.ns.com. 2026121301 7200 900 1209600 86400"],
        ),
        (
            "SOA",
            ["ns1.awsdns-01.com. awsdns-hostmaster.amazon.com. 1 7200 900 1209600 86400"],
            ["ns1.awsdns-01.com. awsdns-hostmaster.amazon.com. 1 7200 900 1209600 86400"],
        ),
    ],
)
def test_validate_record_values_valid(
    rtype: str, raw_values: list[str], expected: list[str]
) -> None:
    assert validate_record_values(rtype, raw_values) == expected


@pytest.mark.parametrize(
    ("rtype", "raw_values"),
    [
        # A (6 invalid)
        ("A", ["999.0.0.1"]),
        ("A", ["192.0.2"]),
        ("A", ["192.0.02.1"]),
        ("A", ["2001:db8::1"]),
        ("A", ["not-an-ip"]),
        ("A", []),
        # AAAA (6 invalid)
        ("AAAA", ["192.0.2.1"]),
        ("AAAA", ["2001:db8:::1"]),
        ("AAAA", ["2001:db8::gggg"]),
        ("AAAA", ["not-ipv6"]),
        ("AAAA", ["12345::1"]),
        ("AAAA", []),
        # CNAME (6 invalid)
        ("CNAME", ["a.example.com", "b.example.com"],),
        ("CNAME", ["*.example.com"]),
        ("CNAME", ["bad host.com"]),
        ("CNAME", ["a..b.com"]),
        ("CNAME", [""]),
        ("CNAME", []),
        # TXT (6 invalid)
        ("TXT", ['"' + ("a" * 256) + '"']),
        ("TXT", [" ".join(['"' + ("x" * 200) + '"'] * 21)]),
        ("TXT", ['"unclosed']),
        ("TXT", ['"a" bare']),
        ("TXT", [""]),
        ("TXT", []),
        # MX (6 invalid)
        ("MX", ["mail.example.com"]),
        ("MX", ["-1 mail.example.com"]),
        ("MX", ["65536 mail.example.com"]),
        ("MX", ["10 bad..host"]),
        ("MX", ["10 *.example.com"]),
        ("MX", []),
        # NS (6 invalid)
        ("NS", ["ns!1.example.com"]),
        ("NS", ["bad..ns.com"]),
        ("NS", ["ns 1.example.com"]),
        ("NS", ["*.example.com"]),
        ("NS", [""]),
        ("NS", []),
        # PTR (6 invalid)
        ("PTR", ["ptr!1.example.com"]),
        ("PTR", ["bad..ptr.com"]),
        ("PTR", ["ptr host.com"]),
        ("PTR", ["*.example.com"]),
        ("PTR", [""]),
        ("PTR", []),
        # SRV (6 invalid)
        ("SRV", ["10 5 80"]),
        ("SRV", ["65536 5 80 host.example.com"]),
        ("SRV", ["10 65536 80 host.example.com"]),
        ("SRV", ["10 5 65536 host.example.com"]),
        ("SRV", ["10 5 80 *.example.com"]),
        ("SRV", []),
        # CAA (6 invalid)
        ("CAA", ["0 issue letsencrypt.org"]),
        ("CAA", ["256 issue \"letsencrypt.org\""]),
        ("CAA", ["0 bad-tag \"letsencrypt.org\""]),
        ("CAA", ["issue \"letsencrypt.org\""]),
        ("CAA", ["-1 issue \"letsencrypt.org\""]),
        ("CAA", []),
        # SPF (6 invalid)
        ("SPF", ['"' + ("a" * 256) + '"']),
        ("SPF", [" ".join(['"' + ("x" * 200) + '"'] * 21)]),
        ("SPF", ['"unclosed']),
        ("SPF", ['"a" bare']),
        ("SPF", [""]),
        ("SPF", []),
        # NAPTR (6 invalid)
        ("NAPTR", ["100 10 u E2U+sip . ."]),
        ("NAPTR", ["65536 10 \"u\" \"E2U\" \"\" ."]),
        ("NAPTR", ["100 65536 \"u\" \"E2U\" \"\" ."]),
        ("NAPTR", ["100 10 \"u\" \"E2U\" \"\" *.example.com"]),
        ("NAPTR", ["bad"]),
        ("NAPTR", []),
        # SOA (6 invalid)
        ("SOA", ["ns1.example.com hostmaster.example.com 1 7200 900 1209600"]),
        ("SOA", ["*.example.com hostmaster.example.com 1 7200 900 1209600 86400"]),
        ("SOA", ["ns1.example.com hostmaster.example.com 4294967296 7200 900 1209600 86400"]),
        ("SOA", ["ns1.example.com hostmaster.example.com a b c d e"]),
        ("SOA", ["ns1.example.com *.example.com 1 7200 900 1209600 86400"]),
        (
            "SOA",
            [
                "ns1.example.com hostmaster.example.com 1 7200 900 1209600 86400",
                "ns2.example.com hostmaster.example.com 1 7200 900 1209600 86400",
            ],
        ),
    ],
)
def test_validate_record_values_invalid(rtype: str, raw_values: list[str]) -> None:
    with pytest.raises(FieldValidationError):
        validate_record_values(rtype, raw_values)


def test_validate_ttl_and_alias_target() -> None:
    assert validate_ttl(300, is_alias=False) == 300
    assert validate_ttl(0, is_alias=False) == 0
    assert validate_ttl(2_147_483_647, is_alias=False) == 2_147_483_647
    assert validate_ttl(None, is_alias=True) is None

    with pytest.raises(FieldValidationError):
        validate_ttl(None, is_alias=False)
    with pytest.raises(FieldValidationError):
        validate_ttl(-1, is_alias=False)
    with pytest.raises(FieldValidationError):
        validate_ttl(2_147_483_648, is_alias=False)
    with pytest.raises(FieldValidationError):
        validate_ttl(300, is_alias=True)

    assert (
        validate_alias_target("d111111abcdef8.cloudfront.net")
        == "d111111abcdef8.cloudfront.net."
    )
    assert (
        validate_alias_target("my-alb.us-east-1.elb.amazonaws.com")
        == "my-alb.us-east-1.elb.amazonaws.com."
    )
    with pytest.raises(FieldValidationError):
        validate_alias_target("random.example.com")


def test_validate_routing_policies() -> None:
    assert validate_routing("A", "simple", "", None) == ("simple", "", None)
    assert validate_routing("A", "weighted", "w1", {"weight": 50}) == (
        "weighted",
        "w1",
        {"weight": 50},
    )
    assert validate_routing("A", "latency", "lat1", {"region": "us-east-1"}) == (
        "latency",
        "lat1",
        {"region": "us-east-1"},
    )
    assert validate_routing("A", "failover", "fo1", {"failover": "PRIMARY"}) == (
        "failover",
        "fo1",
        {"failover": "PRIMARY"},
    )
    assert validate_routing("A", "geolocation", "geo1", {"country": "US"}) == (
        "geolocation",
        "geo1",
        {"country": "US"},
    )
    assert validate_routing("A", "multivalue", "mv1", None) == ("multivalue", "mv1", None)

    for bad_args in [
        ("NS", "weighted", "w1", {"weight": 10}),
        ("A", "simple", "nonempty", None),
        ("A", "weighted", "", {"weight": 10}),
        ("A", "weighted", "w1", {"weight": 300}),
        ("A", "latency", "l1", {"region": "mars-1"}),
        ("A", "failover", "f1", {"failover": "TERTIARY"}),
        ("A", "geolocation", "g1", {}),
        ("A", "unknown", "x1", None),
    ]:
        with pytest.raises(FieldValidationError):
            validate_routing(*bad_args)
