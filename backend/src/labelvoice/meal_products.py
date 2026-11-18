"""Exact retail products that can be used with a known food group."""

from dataclasses import dataclass


@dataclass(frozen=True)
class MealProduct:
    name: str
    quantity: str
    retailer: str
    url: str


MEAL_PRODUCTS = {
    "8936096740709": MealProduct(
        "Gạo ST25 Bảo Minh", "3 kg", "LOTTE Mart",
        "https://www.lottemart.vn/vi-bdg/product/gao-st25-bao-minh-thom-thuong-hang-tui-3kg-8936096740709-p231542",
    ),
    "4892347004386": MealProduct(
        "Yến mạch Quaker cán dẹt", "800 g", "LYM",
        "https://lym.vn/san-pham/yen-mach-nguyen-hat-can-det-quaker-goi-800-g-whole-rolled-oats/",
    ),
}

_PAIRINGS = {
    "canned_fish": ("8936096740709", "Nấu cơm ăn cùng cá hộp và rau."),
    "canned_legumes": ("8936096740709", "Nấu cơm ăn cùng đậu và rau."),
    "milk": ("4892347004386", "Nấu cháo yến mạch với sữa."),
}


def meal_product_for(product: dict) -> dict | None:
    if product.get("local_only") or product.get("data_mode") == "synthetic_fixture":
        return None
    group = product.get("fields", {}).get("food_group", {})
    if group.get("evidence_state") != "PRESENT" or not isinstance(group.get("value"), str):
        return None
    pairing = _PAIRINGS.get(group["value"])
    if not pairing or pairing[0] == product.get("gtin"):
        return None
    gtin, use = pairing
    match = MEAL_PRODUCTS[gtin]
    return {"gtin": gtin, "name": match.name, "quantity": match.quantity,
            "retailer": match.retailer, "url": match.url, "use": use}
