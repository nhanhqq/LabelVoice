"""Small, explicitly sourced manufacturer cross-checks for local lookups."""

from labelvoice.evidence import Candidate, EvidenceState, SourceKind


VINAMILK_GTIN = "8934673576390"
VINAMILK_URL = "https://www.vinamilk.com.vn/products/sua-tuoi-tiet-trung-khong-duong"
VINAMILK_REF = f"curated:{VINAMILK_URL}"
VINAMILK_REVIEWED_AT = "2026-11-09T00:00:00Z"


def reviewed_fields_for(gtin: str) -> dict[str, list[Candidate]]:
    if gtin != VINAMILK_GTIN:
        return {}
    def candidate(value: str) -> Candidate:
        return Candidate(
            value,
            EvidenceState.PRESENT,
            VINAMILK_REF,
            SourceKind.CURATED,
            VINAMILK_REVIEWED_AT,
        )

    return {
        "name": [candidate("Sữa tươi tiệt trùng 100% Không đường")],
        "ingredients_text": [candidate(
            "Sữa từ 100% sữa tươi (99,7%), chất ổn định (471, 460(i), 407, 466), "
            "vitamin (A,D3), khoáng chất/ mineral (natri selenit/ sodium selenite)."
        )],
        "brands": [candidate("Vinamilk")],
        "quantity": [candidate("1 l")],
    }
