"""Spoonacular recipe suggestions with a bounded set of ingredient queries."""

import json
import re
from threading import Lock
from time import monotonic
from urllib.parse import urlencode
from urllib.request import Request, urlopen


ENDPOINT = "https://api.spoonacular.com/recipes/findByIngredients"
MAX_RESPONSE_BYTES = 64 * 1024
QUERIES = {
    "milk": ("milk,oats,banana", r"(?:whole |skim(?:med)? |(?:low|reduced)[ -]fat |(?:1|2)% |cow'?s? )?milk"),
    "canned_legumes": ("canned beans,rice,tomato", r"(?:\w+ )*(?:beans|chickpeas|lentils)"),
    "canned_fish": ("canned fish,rice,cucumber", r"canned (?:fish|tuna|salmon|sardines|herring|mackerel)"),
    "herring": ("herring,rice,cucumber", r"(?:\w+ )*herring(?: fillets?)?"),
}


def _recipes_from_payload(payload: object, ingredient_pattern: str) -> list[dict]:
    if not isinstance(payload, list):
        raise ValueError("Expected a recipe list")
    recipes = {}
    for item in payload[:3]:
        if not isinstance(item, dict):
            continue
        recipe_id, title, used = item.get("id"), item.get("title"), item.get("usedIngredients")
        if type(recipe_id) is not int or not 0 < recipe_id < 10**12 or not isinstance(title, str):
            continue
        title = " ".join(title.split())
        if not 0 < len(title) <= 160 or not isinstance(used, list):
            continue
        if any(
            isinstance(ingredient, dict) and isinstance(ingredient.get("name"), str)
            and re.fullmatch(ingredient_pattern, ingredient["name"].strip(), re.IGNORECASE)
            for ingredient in used
        ):
            recipes[recipe_id] = {"title": title, "url": f"https://spoonacular.com/recipes/recipe-{recipe_id}"}
    return list(recipes.values())[:2]


class RecipeClient:
    def __init__(self, api_key: str, fetcher=urlopen):
        self._api_key = api_key.strip()
        self._fetcher = fetcher
        self._cache: dict[str, tuple[float, list[dict] | None]] = {}
        self._locks = {group: Lock() for group in QUERIES}

    @property
    def enabled(self) -> bool:
        return bool(self._api_key)

    def lookup(self, group: str) -> list[dict] | None:
        """Return None on a disabled or unavailable upstream, or a list of matches."""
        ingredients, ingredient_pattern = QUERIES[group]
        if not self.enabled:
            return None
        with self._locks[group]:
            cached = self._cache.get(group)
            if cached and monotonic() < cached[0]:
                return cached[1]
            params = urlencode({"ingredients": ingredients, "number": 3, "ranking": 2, "ignorePantry": "true"})
            request = Request(f"{ENDPOINT}?{params}", headers={"Accept": "application/json"})
            request.add_unredirected_header("x-api-key", self._api_key)
            try:
                with self._fetcher(request, timeout=3) as response:
                    body = response.read(MAX_RESPONSE_BYTES + 1)
                if len(body) > MAX_RESPONSE_BYTES:
                    raise ValueError("Recipe response too large")
                recipes = _recipes_from_payload(json.loads(body), ingredient_pattern)
            except (OSError, ValueError):
                self._cache[group] = (monotonic() + 60, None)
                return None
            self._cache[group] = (monotonic() + 600, recipes)
            return recipes
