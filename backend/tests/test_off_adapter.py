import json
import os
import sys
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(ROOT, "src"))

from labelvoice.evidence import Candidate, EvidenceState, SourceKind
from labelvoice.off import HTTPResult, OFFConfig, OpenFoodFactsClient, normalize_off_product


FIXTURE_PATH = os.path.join(ROOT, "fixtures", "off_responses", "product_found_v3.json")
GTIN = "000000000000"
CONTACT = "labelvoice-owner@invalid.example"


def found_response(gtin=GTIN):
    with open(FIXTURE_PATH, encoding="utf-8") as fixture:
        payload = json.load(fixture)
    payload["product"]["code"] = gtin
    return HTTPResult(200, {}, json.dumps(payload, ensure_ascii=False).encode())


def config(**kwargs):
    return OFFConfig(True, CONTACT, max_per_minute=kwargs.pop("max_per_minute", 10),
                     max_per_day=kwargs.pop("max_per_day", 500), **kwargs)


class OFFAdapterTests(unittest.TestCase):
    def test_config_defaults_to_disabled_without_contact(self):
        with patch.dict(os.environ, {"LABELVOICE_OFF_ENABLED": "false"}, clear=False):
            os.environ.pop("LABELVOICE_OFF_CONTACT_EMAIL", None)
            self.assertFalse(OFFConfig.from_env().enabled)

    def test_recorded_contract_fixture_is_explicitly_synthetic(self):
        with open(FIXTURE_PATH, encoding="utf-8") as fixture:
            payload = json.load(fixture)
        self.assertTrue(payload["_test_fixture"])
        self.assertIn("TEST ONLY", payload["product"]["product_name"])

    def test_explicit_enable_requires_real_contact_format(self):
        with patch.dict(os.environ, {"LABELVOICE_OFF_ENABLED": "true", "LABELVOICE_OFF_CONTACT_EMAIL": ""}, clear=False):
            with self.assertRaises(ValueError):
                OFFConfig.from_env()

    def test_enabled_config_rejects_non_off_host_and_invalid_limits(self):
        with self.assertRaises(ValueError):
            OFFConfig(True, CONTACT, "https://example.org")
        with self.assertRaises(ValueError):
            OFFConfig(True, CONTACT, max_per_minute=0)

    def test_disabled_client_never_invokes_fetcher(self):
        calls = []
        client = OpenFoodFactsClient(OFFConfig(False), fetcher=lambda code: calls.append(code))
        self.assertEqual("disabled", client.lookup(GTIN).outcome)
        self.assertEqual([], calls)

    def test_normalizer_preserves_source_and_does_not_treat_missing_as_absence(self):
        product = json.loads(found_response().body)["product"]
        result = normalize_off_product(GTIN, product, "2026-11-08T00:00:00Z")
        self.assertEqual("open_food_facts", result["data_mode"])
        self.assertEqual("PRESENT", result["fields"]["ingredients_text"]["evidence_state"])
        self.assertEqual("PRESENT", result["fields"]["nutrition"]["evidence_state"])
        self.assertEqual("PRESENT", result["fields"]["allergens"]["evidence_state"])
        self.assertEqual("MAY_CONTAIN", result["fields"]["may_contain_allergens"]["evidence_state"])
        self.assertEqual("en:peanuts", result["fields"]["may_contain_allergens"]["value"])
        self.assertEqual("off:000000000000:1700000000", result["fields"]["name"]["source_refs"][0])
        self.assertTrue(result["display_claims_are_not_safety_assurance"])

    def test_empty_fields_remain_unknown_and_blank_strings_are_not_claims(self):
        product = {"code": GTIN, "product_name": "  ", "ingredients_text": "", "allergens": "",
                   "traces": "", "nutriments": {}}
        result = normalize_off_product(GTIN, product)
        for field in result["fields"].values():
            self.assertEqual("UNKNOWN", field["evidence_state"])
            self.assertIsNone(field["value"])

    def test_allergen_taxonomy_keeps_declared_and_trace_claims_separate(self):
        fields = normalize_off_product(GTIN, {
            "code": GTIN,
            "allergens_tags": ["en:fish", "en:soybeans", "en:fish"],
            "traces_tags": ["en:eggs"],
            "categories_tags": ["en:canned-fishes"],
        })["fields"]
        self.assertEqual(("PRESENT", "cá, đậu nành"), (fields["allergens"]["evidence_state"], fields["allergens"]["value"]))
        self.assertEqual(("MAY_CONTAIN", "trứng"), (fields["may_contain_allergens"]["evidence_state"], fields["may_contain_allergens"]["value"]))
        self.assertEqual("canned_fish", fields["food_group"]["value"])
        self.assertIsNone(fields["serving_suggestion"]["value"])

    def test_none_tags_are_not_positive_allergen_claims(self):
        fields = normalize_off_product(GTIN, {
            "code": GTIN, "allergens": "none", "allergens_tags": ["en:none"], "traces_tags": [],
        })["fields"]
        self.assertEqual("UNKNOWN", fields["allergens"]["evidence_state"])
        self.assertEqual("UNKNOWN", fields["may_contain_allergens"]["evidence_state"])

    def test_meal_groups_require_specific_categories(self):
        for categories, expected in (
            (["en:milks", "en:uht-milks"], "milk"),
            (["en:milks", "en:uht-milks", "en:flavoured-milks"], None),
            (["en:canned-legumes"], "canned_legumes"),
            (["en:canned-foods"], None),
        ):
            with self.subTest(categories=categories):
                record = normalize_off_product(GTIN, {"code": GTIN, "categories_tags": categories})
                self.assertEqual(expected, record["fields"]["food_group"]["value"])

    def test_blank_vietnamese_text_falls_back_to_nonblank_source_text(self):
        product = {
            "code": GTIN,
            "product_name_vi": "  ",
            "product_name": "Plain biscuits",
            "ingredients_text_vi": "\t",
            "ingredients_text": "Wheat flour, sugar",
        }
        result = normalize_off_product(GTIN, product)
        self.assertEqual("Plain biscuits", result["fields"]["name"]["value"])
        self.assertEqual("Wheat flour, sugar", result["fields"]["ingredients_text"]["value"])
        self.assertEqual("PRESENT", result["fields"]["name"]["evidence_state"])
        self.assertEqual("PRESENT", result["fields"]["ingredients_text"]["evidence_state"])

    def test_reviewed_evidence_conflicting_with_off_is_exposed_with_both_values(self):
        product = json.loads(found_response().body)["product"]
        reviewed = Candidate("không chứa gluten", EvidenceState.EXPLICIT_ABSENCE_CLAIM,
                             "review:12", SourceKind.CURATED, "2026-10-01")
        result = normalize_off_product(GTIN, product, reviewed_fields={"ingredients_text": [reviewed]})
        field = result["fields"]["ingredients_text"]
        self.assertEqual("CONFLICT", field["evidence_state"])
        self.assertIsNone(field["value"])
        self.assertEqual({"CHỈ DÙNG KIỂM THỬ: văn bản thành phần mẫu", "không chứa gluten"},
                         {item["value"] for item in field["alternatives"]})
        self.assertEqual({"off:000000000000:1700000000", "review:12"}, set(field["source_refs"]))

    def test_positive_result_is_cached_and_cache_hit_costs_no_upstream_call(self):
        calls = []
        client = OpenFoodFactsClient(config(), fetcher=lambda code: calls.append(code) or found_response(code), clock=lambda: 10_000)
        first, second = client.lookup(GTIN), client.lookup(GTIN)
        self.assertEqual("found", first.outcome)
        self.assertEqual(first.product, second.product)
        self.assertIsNot(first.product, second.product)
        first.product["fields"]["name"]["value"] = "mutated"
        self.assertEqual("Sản phẩm minh họa (TEST ONLY)", client.lookup(GTIN).product["fields"]["name"]["value"])
        self.assertEqual([GTIN], calls)

    def test_positive_cache_expires_at_seven_days(self):
        now, calls = [1_000.0], []
        client = OpenFoodFactsClient(config(), fetcher=lambda code: calls.append(code) or found_response(code),
                                     clock=lambda: now[0])
        client.lookup(GTIN)
        now[0] += 7 * 24 * 3600 - 1
        self.assertEqual("found", client.lookup(GTIN).outcome)
        self.assertEqual(1, len(calls))
        now[0] += 2
        self.assertEqual("found", client.lookup(GTIN).outcome)
        self.assertEqual(2, len(calls))

    def test_confirmed_404_is_negative_cached_but_503_is_not(self):
        now = [20_000.0]
        calls = []
        client = OpenFoodFactsClient(config(), fetcher=lambda code: calls.append(code) or HTTPResult(404, {}, b""), clock=lambda: now[0])
        self.assertEqual("not_found", client.lookup(GTIN).outcome)
        self.assertEqual("not_found", client.lookup(GTIN).outcome)
        self.assertEqual(1, len(calls))
        now[0] += 6 * 3600 + 1
        self.assertEqual("not_found", client.lookup(GTIN).outcome)
        self.assertEqual(2, len(calls))

        failures = []
        unavailable = OpenFoodFactsClient(config(), fetcher=lambda code: failures.append(code) or HTTPResult(503, {}, b""), clock=lambda: now[0])
        unavailable.lookup(GTIN)
        unavailable.lookup(GTIN)
        self.assertEqual(2, len(failures))

    def test_timeout_does_not_become_a_cached_not_found(self):
        calls = []
        def fail(_):
            calls.append(1)
            raise TimeoutError()
        client = OpenFoodFactsClient(config(), fetcher=fail)
        self.assertEqual("unavailable", client.lookup(GTIN).outcome)
        self.assertEqual("unavailable", client.lookup(GTIN).outcome)
        self.assertEqual(2, len(calls))

    def test_minute_and_daily_caps_fail_closed_before_fetch(self):
        now = [86_400.0]
        calls = []
        client = OpenFoodFactsClient(config(max_per_minute=2, max_per_day=3),
                                     fetcher=lambda code: calls.append(code) or HTTPResult(404, {}, b""),
                                     clock=lambda: now[0])
        # distinct barcodes avoid negative cache hits
        codes = ["4006381333931", "4006381333948", "4006381333955"]
        for code in codes[:2]:
            self.assertEqual("not_found", client.lookup(code).outcome)
        self.assertEqual("rate_limited", client.lookup(codes[2]).outcome)
        self.assertEqual(2, len(calls))
        now[0] += 86_400
        self.assertEqual("not_found", client.lookup(codes[2]).outcome)
        self.assertEqual(3, len(calls))

    def test_1000_unique_gtin_flood_is_bounded_to_ten_provider_calls(self):
        calls = []
        def valid_gtin(index):
            body = f"{index:012d}"
            total = sum(int(d) * (3 if (len(body) - i) % 2 else 1) for i, d in enumerate(body))
            return body + str((-total) % 10)
        client = OpenFoodFactsClient(config(max_per_minute=10, max_per_day=500),
                                     fetcher=lambda code: calls.append(code) or HTTPResult(404, {}, b""),
                                     clock=lambda: 100_000.0)
        outcomes = [client.lookup(valid_gtin(i)).outcome for i in range(1_000)]
        self.assertEqual(10, outcomes.count("not_found"))
        self.assertEqual(990, outcomes.count("rate_limited"))
        self.assertEqual(10, len(calls))

    def test_cache_memory_is_bounded_to_500_entries(self):
        calls = []
        client = OpenFoodFactsClient(config(max_per_minute=1_000, max_per_day=1_000),
                                     fetcher=lambda code: calls.append(code) or HTTPResult(404, {}, b""),
                                     clock=lambda: 100_000.0)
        for index in range(501):
            client.lookup(f"demo-{index}")
        self.assertEqual(500, len(client._cache))
        client.lookup("demo-0")
        self.assertEqual(502, len(calls))

    def test_upstream_429_sets_bounded_retry_after_circuit(self):
        now = [10_000.0]
        calls = []
        def fetch(_):
            calls.append(1)
            return HTTPResult(429, {"Retry-After": "30"}, b"")
        client = OpenFoodFactsClient(config(), fetcher=fetch, clock=lambda: now[0])
        self.assertEqual(30, client.lookup(GTIN).retry_after)
        self.assertEqual("rate_limited", client.lookup("4006381333948").outcome)
        self.assertEqual(1, len(calls))
        now[0] += 31
        self.assertEqual(30, client.lookup(GTIN).retry_after)
        self.assertEqual(2, len(calls))

    def test_malformed_oversized_and_mismatched_payloads_fail_closed(self):
        payloads = [
            HTTPResult(200, {}, b"not json"),
            HTTPResult(200, {}, json.dumps({"product": {"code": "000000000001"}}).encode()),
            HTTPResult(200, {}, b"x" * (1_048_576 + 1)),
        ]
        for response in payloads:
            with self.subTest(status=response.status):
                client = OpenFoodFactsClient(config(), fetcher=lambda code, response=response: response)
                self.assertEqual("unavailable", client.lookup(GTIN).outcome)

    def test_explicit_provider_failure_status_is_not_accepted_with_stale_product_body(self):
        body = json.dumps({"status": "failure", "product": json.loads(found_response().body)["product"]}).encode()
        client = OpenFoodFactsClient(config(), fetcher=lambda code: HTTPResult(200, {}, body))
        self.assertEqual("unavailable", client.lookup(GTIN).outcome)

    def test_nonstandard_json_nan_fails_closed(self):
        body = f'{{"status":"success","product":{{"code":"{GTIN}","nutriments":{{"sugars_100g":NaN}}}}}}'.encode()
        client = OpenFoodFactsClient(config(), fetcher=lambda code: HTTPResult(200, {}, body))
        self.assertEqual("unavailable", client.lookup(GTIN).outcome)

    def test_same_concurrent_miss_fetches_only_once(self):
        calls = []
        def fetch(code):
            calls.append(code)
            time.sleep(0.02)
            return found_response(code)
        client = OpenFoodFactsClient(config(), fetcher=fetch)
        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(lambda _: client.lookup(GTIN), range(8)))
        self.assertTrue(all(result.outcome == "found" for result in results))
        self.assertEqual([GTIN], calls)

    def test_real_fetch_builds_small_staging_request_with_contact_user_agent(self):
        client = OpenFoodFactsClient(config())
        class Response:
            status = 200
            headers = {"Content-Type": "application/json"}
            def __enter__(self): return self
            def __exit__(self, *_): return False
            def read(self, _): return found_response().body
        with patch("labelvoice.off.urlopen", return_value=Response()) as mocked:
            self.assertEqual("found", client.lookup(GTIN).outcome)
        request = mocked.call_args.args[0]
        self.assertIn("/api/v3/product/000000000000?", request.full_url)
        self.assertIn("fields=", request.full_url)
        self.assertEqual(f"LabelVoice/0.1 ({CONTACT})", request.get_header("User-agent"))
        self.assertEqual("Basic b2ZmOm9mZg==", request.get_header("Authorization"))


if __name__ == "__main__":
    unittest.main()
