"""Product information reviewed against manufacturer and retailer sources."""

from labelvoice.evidence import Candidate, EvidenceState, SourceKind, resolve_field
from labelvoice.meal_products import MEAL_PRODUCTS


VINAMILK_GTIN = "8934673576390"
VINAMILK_URL = "https://www.vinamilk.com.vn/products/sua-tuoi-tiet-trung-khong-duong"
VINAMILK_REF = f"curated:{VINAMILK_URL}"
VINAMILK_REVIEWED_AT = "2026-11-09T00:00:00Z"
LAVIE_GTIN = "8935005801135"
LAVIE_URL = (
    "https://www.laviewater.com/media/product-self-declaration/"
    "01_2026.%20B%E1%BA%A2N%20T%E1%BB%B0%20C%C3%94NG%20B%E1%BB%90%20S%E1%BA%A2N%20PH%E1%BA%A8M_"
    "N%C6%B0%E1%BB%9Bc%20kho%C3%A1ng%20thi%C3%AAn%20nhi%C3%AAn%20La%20Vie%20kh%C3%B4ng%20ga%20"
    "%28them%20CV%20thong%20bao%20nhan%20Tet%202027%29.pdf"
)
SEA_CROWN_GTIN = "8935105810259"
SEA_CROWN_URL = "https://www.lottemart.vn/vi-ntg/product/ca-trich-ngam-dau-seacrown-125g-8935105810259-p20113"
SEA_CROWN_PAIRING_URL = "https://www.lottemart.vn/vi-bdh/product/ca-trich-ngam-dau-seacrown-125g-8935105810259-p20113"


def reviewed_fields_for(gtin: str) -> dict[str, list[Candidate]]:
    if gtin == SEA_CROWN_GTIN:
        fields = {
            key: [Candidate(value, EvidenceState.PRESENT, f"curated:{SEA_CROWN_URL}", SourceKind.CURATED,
                            "2026-11-18T00:00:00Z")]
            for key, value in {
                "name": "Cá trích ngâm dầu Sea Crown",
                "quantity": "125 g",
                "ingredients_text": "Cá trích 72%, dầu đậu nành 24%, nước và muối.",
                "food_group": "canned_fish",
            }.items()
        }
        fields["serving_suggestion"] = [Candidate(
            "Ăn với cơm và rau xà lách, hoặc dùng làm nhân bánh mì.",
            EvidenceState.PRESENT, f"curated:{SEA_CROWN_PAIRING_URL}", SourceKind.CURATED,
            "2026-11-18T00:00:00Z",
        )]
        return fields
    if gtin == LAVIE_GTIN:
        def lavie_candidate(value: str) -> Candidate:
            return Candidate(value, EvidenceState.PRESENT, f"curated:{LAVIE_URL}", SourceKind.CURATED,
                             "2026-11-18T00:00:00Z")

        return {
            "food_group": [lavie_candidate("plain_water")],
            "ingredients_text": [lavie_candidate(
                "Nước khoáng thiên nhiên không ga. Hồ sơ nhãn ghi hydrocarbonat, natri, canxi, "
                "magie, kali, florua và iodua. Xem hàm lượng trên chai đang dùng."
            )],
        }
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
        "food_group": [candidate("milk")],
    }


def reviewed_product_for(gtin: str) -> dict | None:
    """Return an exact-code record only when a reviewed source names the product."""
    reviewed = reviewed_fields_for(gtin)
    meal_product = MEAL_PRODUCTS.get(gtin)
    if meal_product:
        reviewed.update({
            key: [Candidate(value, EvidenceState.PRESENT, f"curated:{meal_product.url}",
                            SourceKind.CURATED, "2026-11-18T00:00:00Z")]
            for key, value in {"name": meal_product.name, "quantity": meal_product.quantity}.items()
        })
    name = resolve_field(reviewed.get("name", []))
    if name.state != EvidenceState.PRESENT or not name.value:
        return None
    return {
        "schema_version": "3.0",
        "gtin": gtin,
        "revision": 0,
        "resolver_version": "local-reviewed-1",
        "data_mode": "reviewed_source",
        "fields": {key: resolve_field(candidates).as_dict() for key, candidates in reviewed.items()},
        "freshness": {"source_fetched_at": None, "stale": None},
        "source_license": "Reviewed product facts from the linked sources",
        "display_claims_are_not_safety_assurance": True,
    }
