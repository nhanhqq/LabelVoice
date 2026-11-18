import io
import json
import os
import subprocess
import sys
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from http.server import ThreadingHTTPServer
from threading import Thread

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(ROOT, "src"))

from labelvoice.catalog import get_product
from labelvoice.evidence import Candidate, EvidenceState, SourceKind, resolve_field
from labelvoice.gtin import InvalidGTIN, expand_upce, parse_barcode, parse_gtin
from labelvoice.off import LookupResult
from labelvoice.recipes import RecipeClient
from labelvoice.server import Handler


def check_digit(body: str) -> str:
    total = sum(int(d) * (3 if (len(body) - i) % 2 else 1) for i, d in enumerate(body))
    return str((-total) % 10)


class GTINTests(unittest.TestCase):
    def test_supported_formats_and_leading_zero_preservation(self):
        cases = [("0000000", "EAN-8"), ("00000000000", "UPC-A"), ("000000000000", "EAN-13")]
        for body, expected_format in cases:
            with self.subTest(body=body):
                raw = body + check_digit(body)
                parsed = parse_gtin(raw)
                self.assertEqual(expected_format, parsed.format)
                self.assertEqual(raw, parsed.raw)
                self.assertEqual(raw, parsed.canonical)
        upca_body = "00000000000"
        self.assertEqual("UPC-A", parse_gtin(upca_body + check_digit(upca_body)).format)

    def test_rejects_bad_input_and_checksum(self):
        for raw in ("", "１２３４５６７８", "1234567x", "123456789", "000000000001"):
            with self.subTest(raw=raw), self.assertRaises(InvalidGTIN):
                parse_gtin(raw)

    def test_upce_expansion_validates_check_digit(self):
        # Known UPC-E 04252614 expands to UPC-A 042100005264.
        self.assertEqual("042100005264", expand_upce("04252614"))
        parsed = parse_barcode("04252614", "UPC_E")
        self.assertEqual("UPC-E", parsed.format)
        self.assertEqual("042100005264", parsed.canonical)
        with self.assertRaises(InvalidGTIN):
            expand_upce("04252615")

    def test_upce_expansion_covers_each_compression_branch(self):
        for final_compressed_digit in "0123456789":
            ns, d1, d2, d3, d4, d5 = "0", "1", "2", "3", "4", "5"
            if final_compressed_digit in "012":
                body = ns + d1 + d2 + final_compressed_digit + "0000" + d3 + d4 + d5
            elif final_compressed_digit == "3":
                body = ns + d1 + d2 + d3 + "00000" + d4 + d5
            elif final_compressed_digit == "4":
                body = ns + d1 + d2 + d3 + d4 + "00000" + d5
            else:
                body = ns + d1 + d2 + d3 + d4 + d5 + "0000" + final_compressed_digit
            upce = ns + d1 + d2 + d3 + d4 + d5 + final_compressed_digit + check_digit(body)
            with self.subTest(upce=upce):
                expanded = expand_upce(upce)
                self.assertEqual(body + check_digit(body), expanded)

    def test_symbology_disambiguates_ean8_and_upce(self):
        raw = "00000000"
        self.assertEqual("EAN-8", parse_barcode(raw, "EAN_8").format)
        self.assertEqual("UPC-E", parse_barcode(raw, "UPC_E").format)
        with self.assertRaises(InvalidGTIN):
            parse_barcode(raw, "UPC_A")
        with self.assertRaises(InvalidGTIN):
            parse_barcode(raw, "UNKNOWN")

    def test_catalog_reads_are_isolated_from_mutation(self):
        product = get_product("000000000000")
        product["fields"]["name"]["value"] = "changed by caller"
        self.assertEqual(
            "Sản phẩm minh họa (TEST ONLY)",
            get_product("000000000000")["fields"]["name"]["value"],
        )


class EvidenceResolverTests(unittest.TestCase):
    def candidate(self, value, state, source, kind, **kwargs):
        return Candidate(value, EvidenceState(state), source, SourceKind(kind), **kwargs)

    def test_no_evidence_is_unknown_not_absence(self):
        result = resolve_field([])
        self.assertEqual(EvidenceState.UNKNOWN, result.state)
        self.assertIsNone(result.value)
        self.assertIn("NO_EVIDENCE", result.warnings)

    def test_missing_source_does_not_cancel_positive_evidence(self):
        result = resolve_field([
            self.candidate(None, "UNKNOWN", "off:1", "OFF"),
            self.candidate("đậu phộng", "PRESENT", "review:1", "CURATED"),
        ])
        self.assertEqual(EvidenceState.PRESENT, result.state)
        self.assertEqual("đậu phộng", result.value)

    def test_matching_sources_prefer_reviewed_and_keep_provenance(self):
        result = resolve_field([
            self.candidate("sữa", "PRESENT", "review:2", "CURATED", observed_at="2026-02-01"),
            self.candidate("sữa", "PRESENT", "off:1", "OFF", observed_at="2026-01-01"),
        ])
        self.assertEqual("review:2", result.source_refs[0])
        self.assertEqual({"off:1", "review:2"}, set(result.source_refs))
        self.assertEqual("2026-02-01", result.observed_at)

    def test_conflict_is_preserved_not_silently_resolved(self):
        result = resolve_field([
            self.candidate("có sữa", "PRESENT", "off:1", "OFF"),
            self.candidate("không chứa sữa", "EXPLICIT_ABSENCE_CLAIM", "label:2", "CURATED"),
        ])
        self.assertEqual(EvidenceState.CONFLICT, result.state)
        self.assertIsNone(result.value)
        self.assertEqual({"off:1", "label:2"}, set(result.source_refs))
        self.assertEqual({"có sữa", "không chứa sữa"}, {item["value"] for item in result.alternatives})

    def test_may_contain_is_not_collapsed_into_present(self):
        result = resolve_field([
            self.candidate("đậu phộng", "MAY_CONTAIN", "off:1", "OFF"),
            self.candidate("đậu phộng", "PRESENT", "review:1", "CURATED"),
        ])
        self.assertEqual(EvidenceState.CONFLICT, result.state)

    def test_variant_mismatch_cannot_be_auto_published(self):
        result = resolve_field([
            self.candidate("bánh quy", "PRESENT", "off:1", "OFF"),
            self.candidate("bánh quy", "PRESENT", "label:2", "CURATED", package_matches=False),
        ])
        self.assertEqual(EvidenceState.CONFLICT, result.state)
        self.assertIn("PACKAGE_VARIANT_MISMATCH", result.warnings)


class LocalHTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port = 18080
        env = dict(os.environ, PYTHONPATH=os.path.join(ROOT, "src"), LABELVOICE_PORT=str(cls.port),
                   LABELVOICE_OFF_ENABLED="false", SPOONACULAR_API_KEY="")
        cls.process = subprocess.Popen([sys.executable, "-m", "labelvoice.server"], cwd=ROOT, env=env,
                                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        cls.base = f"http://127.0.0.1:{cls.port}"
        for _ in range(60):
            if cls.process.poll() is not None:
                raise RuntimeError("local service exited before becoming ready")
            try:
                urlopen(cls.base + "/v1/health", timeout=0.2)
                break
            except Exception:
                time.sleep(0.05)
        else:
            cls.process.terminate()
            raise RuntimeError("local service did not become ready")

    @classmethod
    def tearDownClass(cls):
        cls.process.terminate()
        try:
            cls.process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            cls.process.kill()
            cls.process.wait(timeout=3)

    def get_json(self, path):
        with urlopen(self.base + path, timeout=2) as response:
            return response.status, json.load(response)

    def test_health_is_local_and_reports_mode(self):
        status, body = self.get_json("/v1/health")
        self.assertEqual(200, status)
        self.assertEqual("local-fixtures", body["mode"])
        self.assertFalse(body["recipes_enabled"])

    def test_recipe_route_requires_supported_group_and_configuration(self):
        for group, status, code in (
            ("milk", 503, "RECIPES_NOT_CONFIGURED"),
            ("unknown", 404, "UNKNOWN_RECIPE_GROUP"),
        ):
            with self.subTest(group=group):
                with self.assertRaises(HTTPError) as raised:
                    self.get_json(f"/v1/recipes/{group}")
                self.assertEqual(status, raised.exception.code)
                self.assertEqual(code, json.load(raised.exception)["code"])

    def test_website_assets_are_served_with_security_headers(self):
        for path, marker, content_type in (
            ("/", "LabelVoice — Đọc nhãn, hiểu rõ từng nguồn", "text/html"),
            ("/styles.css", ".lookup-panel", "text/css"),
            ("/app.js", "BarcodeDetector", "text/javascript"),
            ("/vendor/zxing/zxing.min.js", "MultiFormatReader", "text/javascript"),
        ):
            with self.subTest(path=path):
                with urlopen(self.base + path, timeout=2) as response:
                    body = response.read().decode()
                    self.assertEqual(200, response.status)
                    self.assertIn(marker, body)
                    self.assertIn(content_type, response.headers["Content-Type"])
                    self.assertEqual("nosniff", response.headers["X-Content-Type-Options"])
                    self.assertIn("default-src 'self'", response.headers["Content-Security-Policy"])
        with urlopen(self.base + "/", timeout=2) as response:
            self.assertIn("camera=(self)", response.headers["Permissions-Policy"])

    def test_website_does_not_serve_arbitrary_or_traversal_paths(self):
        for path in ("/missing.js", "/../server.py", "/%2e%2e/server.py"):
            with self.subTest(path=path), self.assertRaises(HTTPError) as raised:
                urlopen(self.base + path, timeout=2)
            self.assertEqual(404, raised.exception.code)

    def test_synthetic_fixture_keeps_unknown_fields_explicit(self):
        status, body = self.get_json("/v1/products/000000000000")
        self.assertEqual(200, status)
        self.assertEqual("synthetic_fixture", body["data_mode"])
        self.assertTrue(body["display_claims_are_not_safety_assurance"])
        self.assertEqual("UNKNOWN", body["fields"]["ingredients_text"]["evidence_state"])
        self.assertIsNone(body["fields"]["ingredients_text"]["value"])

    def test_invalid_barcode_is_400_without_lookup(self):
        with self.assertRaises(HTTPError) as raised:
            urlopen(self.base + "/v1/products/000000000001", timeout=2)
        self.assertEqual(400, raised.exception.code)
        self.assertEqual("INVALID_GTIN", json.load(raised.exception)["code"])

    def test_valid_but_unknown_code_is_not_claimed_as_provider_miss(self):
        code = "4006381333931"
        with self.assertRaises(HTTPError) as raised:
            urlopen(self.base + f"/v1/products/{code}", timeout=2)
        self.assertEqual(404, raised.exception.code)
        body = json.load(raised.exception)
        self.assertEqual("LOCAL_DEMO_NOT_FOUND", body["code"])

    def test_unknown_route_and_write_are_bounded(self):
        with self.assertRaises(HTTPError) as raised:
            urlopen(self.base + "/v1/unknown", timeout=2)
        self.assertEqual(404, raised.exception.code)
        request = Request(self.base + "/v1/products/000000000000", data=b"{}", method="POST")
        with self.assertRaises(HTTPError) as raised:
            urlopen(request, timeout=2)
        self.assertEqual(405, raised.exception.code)
        request = Request(self.base + "/v1/products/000000000000", method="OPTIONS")
        with self.assertRaises(HTTPError) as raised:
            urlopen(request, timeout=2)
        self.assertEqual(405, raised.exception.code)
        self.assertEqual("GET, HEAD, POST", raised.exception.headers["Allow"])

    def test_head_health_has_no_body_and_readable_status(self):
        request = Request(self.base + "/v1/health", method="HEAD")
        with urlopen(request, timeout=2) as response:
            self.assertEqual(200, response.status)
            self.assertEqual(b"", response.read())

    def test_startup_refuses_off_without_contact_before_binding(self):
        env = dict(os.environ, PYTHONPATH=os.path.join(ROOT, "src"), LABELVOICE_PORT="18082",
                   LABELVOICE_OFF_ENABLED="true", LABELVOICE_OFF_CONTACT_EMAIL="")
        result = subprocess.run([sys.executable, "-m", "labelvoice.server"], cwd=ROOT, env=env,
                                capture_output=True, text=True, timeout=3)
        self.assertNotEqual(0, result.returncode)
        self.assertIn("CONTACT_EMAIL is missing or invalid", result.stderr)
        sock = __import__("socket").socket()
        sock.settimeout(0.2)
        try:
            with self.assertRaises(OSError):
                sock.connect(("127.0.0.1", 18082))
        finally:
            sock.close()

    def test_overlong_gtin_is_rejected_before_catalog_lookup(self):
        with self.assertRaises(HTTPError) as raised:
            urlopen(self.base + "/v1/products/000000000000000", timeout=2)
        self.assertEqual(400, raised.exception.code)

    def test_parallel_local_reads_are_stable(self):
        def read_fixture(_):
            with urlopen(self.base + "/v1/products/000000000000", timeout=3) as response:
                body = json.load(response)
                return response.status, body["fields"]["name"]["value"]

        with ThreadPoolExecutor(max_workers=12) as pool:
            results = list(pool.map(read_fixture, range(48)))
        self.assertEqual({(200, "Sản phẩm minh họa (TEST ONLY)")}, set(results))


class OFFHTTPMappingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.stub = type("StubOFF", (), {"enabled": True, "result": LookupResult("disabled"),
                                        "lookup": lambda self, _gtin: self.result})()
        def fetch_recipe(_request, timeout):
            return io.BytesIO(b'[{"id":123,"title":"Milk Porridge","usedIngredients":[{"name":"milk"}]}]')

        handler = type("StubHandler", (Handler,), {"off_client": cls.stub,
                                                  "recipe_client": RecipeClient("test-key", fetch_recipe)})
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"
        cls.thread = Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def test_upstream_rate_limit_is_returned_with_retry_after(self):
        self.stub.result = LookupResult("rate_limited", retry_after=17)
        with self.assertRaises(HTTPError) as raised:
            urlopen(self.base + "/v1/products/4006381333931", timeout=2)
        self.assertEqual(429, raised.exception.code)
        self.assertEqual("17", raised.exception.headers["Retry-After"])
        self.assertEqual("RATE_LIMITED", json.load(raised.exception)["code"])

    def test_recipe_proxy_returns_only_recipe_title_and_public_url(self):
        with urlopen(self.base + "/v1/recipes/milk", timeout=2) as response:
            self.assertEqual("no-store", response.headers["Cache-Control"])
            self.assertEqual({"source": "spoonacular", "recipes": [{"title": "Milk Porridge",
                              "url": "https://spoonacular.com/recipes/recipe-123"}]}, json.load(response))

    def test_upstream_failure_is_not_reported_as_product_absence(self):
        self.stub.result = LookupResult("unavailable")
        with self.assertRaises(HTTPError) as raised:
            urlopen(self.base + "/v1/products/4006381333931", timeout=2)
        self.assertEqual(503, raised.exception.code)
        self.assertEqual("UPSTREAM_UNAVAILABLE", json.load(raised.exception)["code"])

    def test_found_payload_is_returned(self):
        product = {"data_mode": "open_food_facts", "gtin": "4006381333931"}
        self.stub.result = LookupResult("found", product=product)
        with urlopen(self.base + "/v1/products/4006381333931", timeout=2) as response:
            self.assertEqual(200, response.status)
            self.assertEqual(product, json.load(response))

    def test_reviewed_canned_fish_keeps_serving_source_when_off_has_no_record(self):
        self.stub.result = LookupResult("not_found")
        with urlopen(self.base + "/v1/products/8935105810259", timeout=2) as response:
            product = json.load(response)
        self.assertEqual("reviewed_source", product["data_mode"])
        fields = product["fields"]
        self.assertEqual("canned_fish", fields["food_group"]["value"])
        self.assertIn("dầu đậu nành", fields["ingredients_text"]["value"])
        self.assertIn("cơm", fields["serving_suggestion"]["value"])
        self.assertTrue(fields["serving_suggestion"]["source_refs"][0].startswith("curated:https://www.lottemart.vn/"))
        self.assertNotIn("allergens", fields)
        pairing = product["meal_product"]
        self.assertEqual("8936096740709", pairing["gtin"])
        with urlopen(self.base + f"/v1/products/{pairing['gtin']}", timeout=2) as response:
            rice = json.load(response)
        self.assertEqual(pairing["name"], rice["fields"]["name"]["value"])
        self.assertEqual(pairing["quantity"], rice["fields"]["quantity"]["value"])
        self.assertNotIn("meal_product", rice)
        with self.assertRaises(HTTPError) as raised:
            urlopen(self.base + "/v1/products/4006381333931", timeout=2)
        self.assertEqual(404, raised.exception.code)

    def test_verified_purchase_label_remains_available_during_off_outage(self):
        self.stub.result = LookupResult("unavailable")
        with urlopen(self.base + "/v1/products/8936096740709", timeout=2) as response:
            rice = json.load(response)
        self.assertEqual("reviewed_source", rice["data_mode"])
        self.assertEqual("Gạo ST25 Bảo Minh", rice["fields"]["name"]["value"])

    def test_invalid_gtin_never_reaches_upstream(self):
        calls = []
        original_lookup = self.stub.lookup
        self.stub.lookup = lambda gtin: calls.append(gtin) or original_lookup(gtin)
        try:
            with self.assertRaises(HTTPError) as raised:
                urlopen(self.base + "/v1/products/4006381333930", timeout=2)
            self.assertEqual(400, raised.exception.code)
            self.assertEqual([], calls)
        finally:
            self.stub.lookup = original_lookup


if __name__ == "__main__":
    unittest.main()
