"""Exercise API v2 payloads and isolated handler failures without AWS calls."""

import base64
import gzip
import importlib
import io
import json
import os
import sys
import types
import unittest
from unittest.mock import patch, Mock

from test_aws_web_handler import FakeTable, Context, aws_handler, fake_boto3, ClientError
from labelvoice import aws_site_handler as site
with patch.dict(sys.modules, {"labelvoice.aws_web_handler": aws_handler}):
    product = importlib.import_module("labelvoice.aws_product_handler")
from labelvoice.web_assets import ASSETS, ROOT
from labelvoice import google_tts

fake_config = types.ModuleType("botocore.config")
fake_config.Config = lambda **kwargs: kwargs
fake_errors = types.ModuleType("botocore.exceptions")
fake_errors.ClientError = ClientError
fake_errors.BotoCoreError = type("BotoCoreError", (Exception,), {})
with patch.dict(sys.modules, {"labelvoice.aws_web_handler": aws_handler,
                              "boto3": fake_boto3, "botocore.config": fake_config,
                              "botocore.exceptions": fake_errors}):
    speech = importlib.import_module("labelvoice.aws_speech_handler")


class SiteTests(unittest.TestCase):
    def test_all_assets_roundtrip_and_fit_lambda_response(self):
        for path, name in ASSETS.items():
            for accept in ("gzip, deflate, br", "identity"):
                with self.subTest(path=path, accept=accept):
                    result = site.handler({"routeKey": "GET /{proxy+}", "rawPath": path,
                                           "headers": {"accept-encoding": accept}}, Context())
                    self.assertEqual(200, result["statusCode"])
                    data = base64.b64decode(result["body"]) if result["isBase64Encoded"] else result["body"].encode()
                    if result["headers"].get("Content-Encoding") == "gzip":
                        data = gzip.decompress(data)
                    self.assertEqual((ROOT / name).read_bytes(), data)
                    self.assertLess(len(json.dumps(result).encode()), 6 * 1024 * 1024)
                    self.assertIn("worker-src 'self'", result["headers"]["Content-Security-Policy"])
                    self.assertIn("'wasm-unsafe-eval'", result["headers"]["Content-Security-Policy"])

    def test_no_arbitrary_file_or_api_fallthrough(self):
        for path in ("/../server.py", "/%2e%2e/server.py", "/vendor/../../server.py", "/v1/products/123", "/v1/speech"):
            result = site.handler({"routeKey": "GET /{proxy+}", "rawPath": path}, Context())
            self.assertEqual(404, result["statusCode"])
        self.assertEqual(404, site.handler({"routeKey": "POST /", "rawPath": "/"}, Context())["statusCode"])

    def test_product_function_cannot_serve_site_or_speech(self):
        for route in ("GET /", "GET /v1/health", "POST /v1/speech"):
            self.assertEqual(404, product.handler({"routeKey": route}, Context())["statusCode"])


class SpeechTests(unittest.TestCase):
    def setUp(self):
        self.table = FakeTable()
        self.env = patch.dict(os.environ, {"LABELVOICE_GOOGLE_TTS_ENABLED": "true",
                                          "GOOGLE_TTS_SECRET_ARN": "arn:aws:secretsmanager:region:account:secret:test"})
        self.env.start()
        self.table_patch = patch.object(speech, "_table", return_value=self.table)
        self.table_patch.start()
        self.client = Mock()
        self.client.get_secret_value.return_value = {"SecretString": "test-key-for-unit-tests"}
        self.client_patch = patch.object(speech.boto3, "client", return_value=self.client, create=True)
        self.client_patch.start()
        self.synth = patch.object(speech, "synthesize_vietnamese", return_value=b"ID3test-audio").start()

    def tearDown(self):
        patch.stopall()
        self.env.stop()

    def invoke(self, text="Sữa bò tươi.", *, binary=False):
        raw = json.dumps({"text": text}, ensure_ascii=False)
        return speech.handler({"routeKey": "POST /v1/speech", "body":
                               base64.b64encode(raw.encode()).decode() if binary else raw,
                               "isBase64Encoded": binary}, Context())

    def test_binary_audio_and_binary_input(self):
        for binary in (True, False):
            result = self.invoke(binary=binary)
            self.assertEqual(200, result["statusCode"])
            self.assertTrue(result["isBase64Encoded"])
            self.assertEqual(b"ID3test-audio", base64.b64decode(result["body"]))
            self.assertEqual("no-store", result["headers"]["Cache-Control"])
        self.synth.assert_called_with("Sữa bò tươi.", api_key="test-key-for-unit-tests", timeout=6)

    def test_invalid_inputs_do_not_spend_budget(self):
        for text in (None, "", "   ", 42, [], {}):
            self.assertEqual(400, self.invoke(text)["statusCode"])
        self.assertEqual(413, self.invoke("ữ" * 2000)["statusCode"])
        for body, binary in (("{", False), ('{"text":NaN}', False), ("%%%", True), ("[]", False)):
            self.assertEqual(400, speech.handler({"routeKey": "POST /v1/speech", "body": body,
                                                 "isBase64Encoded": binary}, Context())["statusCode"])
        self.assertFalse(self.table.items)
        self.client.get_secret_value.assert_not_called()
        self.synth.assert_not_called()

    def test_missing_configuration_has_no_external_calls(self):
        for changes in ({"LABELVOICE_GOOGLE_TTS_ENABLED": "false"}, {"GOOGLE_TTS_SECRET_ARN": ""}):
            with patch.dict(os.environ, changes):
                self.assertEqual(503, self.invoke()["statusCode"])
        self.assertFalse(self.table.items)
        self.synth.assert_not_called()

    def test_persistent_minute_budget_bounds_paid_calls(self):
        for _ in range(5):
            self.assertEqual(200, self.invoke()["statusCode"])
        limited = self.invoke()
        self.assertEqual(429, limited["statusCode"])
        self.assertIn("Retry-After", limited["headers"])
        self.assertEqual(5, self.synth.call_count)

    def test_persistent_daily_budget_survives_cold_start(self):
        from datetime import datetime, timezone
        day = datetime.now(timezone.utc).strftime("%Y%m%d")
        self.table.items[f"quota#speech#day#{day}"] = {"count": 100}
        self.assertEqual(429, self.invoke()["statusCode"])
        self.synth.assert_not_called()

    def test_failed_upstream_and_credentials_return_generic_errors(self):
        for error, status in ((google_tts.SpeechRateLimited(), 429),
                              (google_tts.SpeechNotConfigured(), 503),
                              (google_tts.SpeechUpstreamUnavailable(), 503)):
            self.synth.side_effect = error
            result = self.invoke()
            self.assertEqual(status, result["statusCode"])
            self.assertNotIn("test-key", result["body"])
            self.assertNotIn("Sữa", result["body"])

    def test_oversized_audio_is_not_returned_to_gateway(self):
        self.synth.return_value = b"x" * (4 * 1024 * 1024 + 1)
        self.assertEqual(503, self.invoke()["statusCode"])

    def test_speech_cannot_serve_product_or_assets(self):
        self.assertEqual(404, speech.handler({"routeKey": "GET /"}, Context())["statusCode"])
        self.synth.assert_not_called()


class GoogleKeyTransportTests(unittest.TestCase):
    def test_server_key_stays_in_header_and_uses_bounded_timeout(self):
        body = json.dumps({"audioContent": base64.b64encode(b"ID3audio").decode()}).encode()
        with patch.dict(os.environ, {"LABELVOICE_GOOGLE_TTS_ENABLED": "true"}), \
                patch.object(google_tts, "urlopen", return_value=io.BytesIO(body)) as transport:
            self.assertEqual(b"ID3audio", google_tts.synthesize_vietnamese("Thành phần", api_key="unit-test-key", timeout=6))
        request = transport.call_args.args[0]
        self.assertNotIn("unit-test-key", request.full_url)
        self.assertEqual("unit-test-key", request.get_header("X-goog-api-key"))
        self.assertEqual(6, transport.call_args.kwargs["timeout"])
