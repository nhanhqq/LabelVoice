"""Small, dependency-free validation helpers for supported UPC/EAN formats."""

from dataclasses import dataclass


@dataclass(frozen=True)
class GTIN:
    raw: str
    format: str
    canonical: str


class InvalidGTIN(ValueError):
    pass


def _has_valid_check_digit(digits: str) -> bool:
    if not digits.isascii() or not digits.isdigit() or len(digits) < 2:
        return False
    body, check = digits[:-1], int(digits[-1])
    weighted_sum = sum(int(d) * (3 if (len(body) - i) % 2 else 1) for i, d in enumerate(body))
    return (10 - weighted_sum % 10) % 10 == check


def expand_upce(value: str) -> str:
    """Expand an 8-digit UPC-E value to its 12-digit UPC-A representation."""
    if len(value) != 8 or value[0] not in "01" or not value.isascii() or not value.isdigit():
        raise InvalidGTIN("UPC-E must contain 8 ASCII digits and a number system of 0 or 1")
    ns, d1, d2, d3, d4, d5, d6, check = value
    if d6 in "012":
        upca_body = ns + d1 + d2 + d6 + "0000" + d3 + d4 + d5
    elif d6 == "3":
        upca_body = ns + d1 + d2 + d3 + "00000" + d4 + d5
    elif d6 == "4":
        upca_body = ns + d1 + d2 + d3 + d4 + "00000" + d5
    else:
        upca_body = ns + d1 + d2 + d3 + d4 + d5 + "0000" + d6
    expanded = upca_body + check
    if not _has_valid_check_digit(expanded):
        raise InvalidGTIN("UPC-E check digit is invalid")
    return expanded


def parse_gtin(value: str) -> GTIN:
    """Parse an untyped GTIN path value without guessing 8-digit symbology."""
    return parse_barcode(value)


def parse_barcode(value: str, symbology: str | None = None) -> GTIN:
    """Validate decoded digits using scanner symbology when available.

    UPC-E and EAN-8 are both eight digits, so callers with camera metadata must
    supply ``symbology``. UPC-E is expanded to UPC-A for product lookup.
    """
    if not isinstance(value, str) or not value or not value.isascii() or not value.isdigit():
        raise InvalidGTIN("GTIN must be a non-empty string of ASCII digits")
    aliases = {
        "EAN8": "EAN-8", "EAN_8": "EAN-8", "EAN-8": "EAN-8",
        "UPCA": "UPC-A", "UPC_A": "UPC-A", "UPC-A": "UPC-A",
        "EAN13": "EAN-13", "EAN_13": "EAN-13", "EAN-13": "EAN-13",
        "UPCE": "UPC-E", "UPC_E": "UPC-E", "UPC-E": "UPC-E",
    }
    selected = aliases.get(symbology.upper()) if symbology else {
        8: "EAN-8", 12: "UPC-A", 13: "EAN-13"
    }.get(len(value))
    if selected is None:
        raise InvalidGTIN("Unsupported or missing barcode symbology")
    expected_length = {"EAN-8": 8, "UPC-E": 8, "UPC-A": 12, "EAN-13": 13}[selected]
    if len(value) != expected_length:
        raise InvalidGTIN(f"{selected} must contain {expected_length} digits")
    if selected == "UPC-E":
        expanded = expand_upce(value)
        return GTIN(value, selected, expanded)
    if not _has_valid_check_digit(value):
        raise InvalidGTIN(f"{selected} check digit is invalid")
    return GTIN(value, selected, value)
