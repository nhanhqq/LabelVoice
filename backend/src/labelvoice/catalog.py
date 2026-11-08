"""An explicitly synthetic in-memory catalogue for local smoke testing."""

from copy import deepcopy


TEST_PRODUCTS = {
    "000000000000": {
        "schema_version": "3.0",
        "gtin": "000000000000",
        "revision": 1,
        "resolver_version": "local-demo-0.1.0",
        "data_mode": "synthetic_fixture",
        "fields": {
            "name": {
                "value": "Sản phẩm minh họa (TEST ONLY)",
                "evidence_state": "PRESENT",
                "source_refs": ["fixture:synthetic-product-001"],
                "warnings": ["SYNTHETIC_DATA_NOT_A_REAL_PRODUCT"],
            },
            "ingredients_text": {
                "value": None,
                "evidence_state": "UNKNOWN",
                "source_refs": [],
                "warnings": ["NO_INGREDIENT_EVIDENCE"],
            },
            "allergens": {
                "value": None,
                "evidence_state": "UNKNOWN",
                "source_refs": [],
                "warnings": ["NO_ALLERGEN_EVIDENCE"],
            },
            "nutrition": {
                "value": None,
                "evidence_state": "UNKNOWN",
                "source_refs": [],
                "warnings": ["NO_NUTRITION_EVIDENCE"],
            },
        },
        "freshness": {"source_fetched_at": None, "stale": True},
        "source_license": "synthetic_test_fixture",
        "display_claims_are_not_safety_assurance": True,
    }
}


def get_product(gtin: str) -> dict | None:
    product = TEST_PRODUCTS.get(gtin)
    return deepcopy(product) if product is not None else None
