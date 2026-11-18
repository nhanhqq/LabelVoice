import io
import json
import unittest
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

from labelvoice.meal_products import meal_product_for
from labelvoice.recipes import ENDPOINT, MAX_RESPONSE_BYTES, RecipeClient


def recipe(recipe_id, name, ingredient):
    return {"id": recipe_id, "title": name, "usedIngredients": [{"name": ingredient}]}


class RecipeClientTests(unittest.TestCase):
    def test_fixed_query_filters_unused_primary_ingredients_and_reuses_response(self):
        calls = []

        def fetch(request, timeout):
            calls.append(request)
            self.assertEqual(3, timeout)
            return io.BytesIO(json.dumps([
                recipe(1, "Banana pancakes", "oat milk"),
                recipe(2, "  Banana porridge  ", "whole milk"),
                recipe(3, "Oats with milk", "milk"),
            ]).encode())

        client = RecipeClient("test-key", fetch)
        expected = [
            {"title": "Banana porridge", "url": "https://spoonacular.com/recipes/recipe-2"},
            {"title": "Oats with milk", "url": "https://spoonacular.com/recipes/recipe-3"},
        ]
        self.assertEqual(expected, client.lookup("milk"))
        self.assertEqual(expected, client.lookup("milk"))
        self.assertEqual(1, len(calls))
        request = calls[0]
        self.assertEqual(ENDPOINT, request.full_url.split("?")[0])
        self.assertEqual({"ingredients": ["milk,oats,banana"], "ranking": ["2"], "number": ["3"],
                          "ignorePantry": ["true"]}, parse_qs(urlsplit(request.full_url).query))
        self.assertEqual("test-key", request.get_header("X-api-key"))
        self.assertNotIn("X-api-key", request.headers)

    def test_malformed_result_ids_are_excluded_and_herring_matches(self):
        payload = [recipe(True, "Bad ID", "herring"), recipe(2, "Tuna salad", "tuna"),
                   recipe(3, "Herring salad", "herring fillets")]
        client = RecipeClient("test-key", lambda *_args, **_kwargs: io.BytesIO(json.dumps(payload).encode()))
        self.assertEqual([{"title": "Herring salad", "url": "https://spoonacular.com/recipes/recipe-3"}],
                         client.lookup("herring"))

    def test_unavailable_and_invalid_responses_use_cooldown(self):
        for response in (b"{", b"{}", b"[" * (MAX_RESPONSE_BYTES + 1), TimeoutError(),
                         HTTPError(ENDPOINT, 429, "quota", {}, None)):
            calls = []

            def fetch(*_args, **_kwargs):
                calls.append(True)
                if isinstance(response, OSError):
                    raise response
                return io.BytesIO(response)

            with self.subTest(error=type(response)):
                client = RecipeClient("test-key", fetch)
                self.assertIsNone(client.lookup("canned_legumes"))
                self.assertIsNone(client.lookup("canned_legumes"))
                self.assertEqual(1, len(calls))

    def test_disabled_configuration_does_not_call_upstream(self):
        client = RecipeClient(" ", lambda *_args, **_kwargs: self.fail("Unexpected upstream call"))
        self.assertFalse(client.enabled)
        self.assertIsNone(client.lookup("milk"))


class MealProductTests(unittest.TestCase):
    def test_pairing_only_for_confirmed_food_group_and_different_code(self):
        for group, gtin in (("milk", "4892347004386"), ("canned_fish", "8936096740709"),
                            ("canned_legumes", "8936096740709"), ("plain_water", None)):
            with self.subTest(group=group):
                product = {"fields": {"food_group": {"value": group, "evidence_state": "PRESENT"}}}
                self.assertEqual(gtin, (meal_product_for(product) or {}).get("gtin"))
                self.assertIsNone(meal_product_for({**product, "gtin": gtin}))
                self.assertIsNone(meal_product_for({**product, "local_only": True}))
                product["fields"]["food_group"]["evidence_state"] = "CONFLICT"
                self.assertIsNone(meal_product_for(product))
