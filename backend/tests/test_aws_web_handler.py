import importlib
import json
import os
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))


class ConditionalCheckFailedException(Exception):
    pass


class FakeCondition:
    def __init__(self, operation, attribute=None, value=None, left=None, right=None):
        self.operation = operation
        self.attribute = attribute
        self.value = value
        self.left = left
        self.right = right

    def __or__(self, other):
        return FakeCondition("or", left=self, right=other)


class FakeAttr:
    def __init__(self, attribute):
        self.attribute = attribute

    def not_exists(self):
        return FakeCondition("not_exists", self.attribute)

    def lt(self, value):
        return FakeCondition("lt", self.attribute, value)

    def eq(self, value):
        return FakeCondition("eq", self.attribute, value)


def condition_matches(condition, item):
    if condition is None:
        return True
    if condition.operation == "or":
        return condition_matches(condition.left, item) or condition_matches(condition.right, item)
    if condition.operation == "not_exists":
        return condition.attribute not in item
    if condition.operation == "lt":
        return condition.attribute in item and item[condition.attribute] < condition.value
    if condition.operation == "eq":
        return item.get(condition.attribute) == condition.value
    raise AssertionError(f"Unexpected condition: {condition.operation}")


class FakeTable:
    def __init__(self):
        self.items = {}
        self.get_calls = 0
        self.meta = types.SimpleNamespace(client=types.SimpleNamespace(
            exceptions=types.SimpleNamespace(ConditionalCheckFailedException=ConditionalCheckFailedException),
        ))

    def get_item(self, *, Key, **_kwargs):
        self.get_calls += 1
        item = self.items.get(Key["pk"])
        return {"Item": deepcopy(item)} if item else {}

    def update_item(self, *, Key, UpdateExpression, ExpressionAttributeNames,
                    ExpressionAttributeValues, ConditionExpression, **_kwargs):
        pk = Key["pk"]
        item = self.items.get(pk, {"pk": pk})
        if not condition_matches(ConditionExpression, item):
            raise ConditionalCheckFailedException()
        count_name = next(iter(ExpressionAttributeNames.values()))
        item[count_name] = item.get(count_name, ExpressionAttributeValues[":zero"]) + ExpressionAttributeValues[":one"]
        item["expiresAt"] = ExpressionAttributeValues[":expires"]
        self.items[pk] = item

    def put_item(self, *, Item, ConditionExpression=None, **_kwargs):
        pk = Item["pk"]
        existing = self.items.get(pk, {})
        if not condition_matches(ConditionExpression, existing):
            raise ConditionalCheckFailedException()
        self.items[pk] = deepcopy(Item)

    def delete_item(self, *, Key, ConditionExpression=None, **_kwargs):
        pk = Key["pk"]
        existing = self.items.get(pk, {})
        if not condition_matches(ConditionExpression, existing):
            raise ConditionalCheckFailedException()
        self.items.pop(pk, None)


fake_boto3 = types.ModuleType("boto3")
fake_boto3.__path__ = []
fake_boto3.dynamodb = types.ModuleType("boto3.dynamodb")
fake_boto3.dynamodb.__path__ = []
fake_boto3.dynamodb.conditions = types.ModuleType("boto3.dynamodb.conditions")
fake_boto3.dynamodb.conditions.Attr = FakeAttr
fake_botocore = types.ModuleType("botocore")
fake_botocore.__path__ = []
fake_botocore.exceptions = types.ModuleType("botocore.exceptions")


class ClientError(Exception):
    pass


fake_botocore.exceptions.ClientError = ClientError
with patch.dict(sys.modules, {
    "boto3": fake_boto3,
    "boto3.dynamodb": fake_boto3.dynamodb,
    "boto3.dynamodb.conditions": fake_boto3.dynamodb.conditions,
    "botocore": fake_botocore,
    "botocore.exceptions": fake_botocore.exceptions,
}):
    aws_handler = importlib.import_module("labelvoice.aws_web_handler")


class FakeOFFClient:
    def __init__(self, result):
        self.result = result
        self.calls = []

    def lookup(self, gtin):
        self.calls.append(gtin)
        return self.result


class Context:
    aws_request_id = "request-test-1"


def product_event(gtin):
    return {"routeKey": "GET /v1/products/{gtin}", "pathParameters": {"gtin": gtin}}


class AwsWebHandlerTests(unittest.TestCase):
    def setUp(self):
        self.table = FakeTable()
        aws_handler._TABLE = self.table
        aws_handler._OFF_CLIENT = None
        aws_handler._OFF_CONFIG_ERROR = False
        self.environ = patch.dict(os.environ, {
            "AWS_REGION": "ap-southeast-1",
            "DATA_TABLE": "LabelVoiceTest",
            "DAILY_LOOKUP_LIMIT": "100",
            "LABELVOICE_OFF_ENABLED": "false",
            "LABELVOICE_OFF_CONTACT_EMAIL": "",
            "LABELVOICE_OFF_BASE_URL": "https://world.openfoodfacts.net",
            "OFF_MAX_PER_MINUTE": "10",
            "OFF_MAX_PER_DAY": "25",
        }, clear=False)
        self.environ.start()

    def tearDown(self):
        self.environ.stop()
        aws_handler._TABLE = None
        aws_handler._OFF_CLIENT = None
        aws_handler._OFF_CONFIG_ERROR = False

    def invoke(self, gtin):
        return aws_handler.handler(product_event(gtin), Context())

    def test_health_and_website_load_without_cloud_table_access(self):
        with patch.dict(os.environ, {"APP_MODE": "aws-production"}):
            health = aws_handler.handler({"routeKey": "GET /v1/health"}, Context())
        self.assertEqual(200, health["statusCode"])
        self.assertEqual("ok", json.loads(health["body"])["status"])
        self.assertEqual("aws-production", json.loads(health["body"])["mode"])
        home = aws_handler.handler({"routeKey": "GET /"}, Context())
        self.assertEqual(200, home["statusCode"])
        self.assertIn("LabelVoice", home["body"])
        self.assertEqual(0, self.table.get_calls)

    def test_invalid_gtin_is_rejected_before_database_or_provider(self):
        result = self.invoke("123")
        self.assertEqual(400, result["statusCode"])
        self.assertEqual("INVALID_GTIN", json.loads(result["body"])["code"])
        self.assertEqual(0, self.table.get_calls)
        self.assertEqual({}, self.table.items)

    def test_synthetic_fixture_is_read_only_and_lookup_budgeted(self):
        fixture = {
            "schema_version": "3.0", "gtin": "000000000000", "data_mode": "synthetic_fixture",
            "fields": {"name": {"value": "Fixture", "evidence_state": "PRESENT"}},
        }
        self.table.items["product#000000000000"] = {
            "pk": "product#000000000000",
            "payload": json.dumps(fixture),
        }
        result = self.invoke("000000000000")
        self.assertEqual(200, result["statusCode"])
        self.assertEqual("synthetic_fixture", json.loads(result["body"])["data_mode"])
        day = datetime.now(timezone.utc).strftime("%Y%m%d")
        self.assertEqual(1, self.table.items[f"quota#lookup#day#{day}"]["count"])

    def test_unknown_code_stays_local_when_provider_is_disabled(self):
        result = self.invoke("4006381333931")
        self.assertEqual(404, result["statusCode"])
        self.assertEqual("LOCAL_DEMO_NOT_FOUND", json.loads(result["body"])["code"])
        self.assertFalse(any(key.startswith("quota#off#") for key in self.table.items))

    def test_missing_contact_fails_closed_instead_of_looking_like_a_product_miss(self):
        os.environ["LABELVOICE_OFF_ENABLED"] = "true"
        os.environ["LABELVOICE_OFF_CONTACT_EMAIL"] = ""
        result = self.invoke("4006381333931")
        self.assertEqual(503, result["statusCode"])
        self.assertEqual("UPSTREAM_UNAVAILABLE", json.loads(result["body"])["code"])
        self.assertFalse(any(key.startswith("quota#off#") for key in self.table.items))

    def test_found_provider_product_is_persisted_and_reused_across_requests(self):
        from labelvoice.off import LookupResult

        gtin = "4006381333931"
        normalized = {"schema_version": "3.0", "gtin": gtin, "data_mode": "open_food_facts", "fields": {}}
        fake_off = FakeOFFClient(LookupResult("found", normalized))
        aws_handler._OFF_CLIENT = fake_off
        os.environ["LABELVOICE_OFF_ENABLED"] = "true"
        os.environ["LABELVOICE_OFF_CONTACT_EMAIL"] = "owner@example.org"

        first = self.invoke(gtin)
        second = self.invoke(gtin)
        self.assertEqual(200, first["statusCode"])
        self.assertEqual(200, second["statusCode"])
        self.assertEqual(gtin, json.loads(second["body"])["gtin"])
        self.assertEqual([gtin], fake_off.calls)
        self.assertIn("expiresAt", self.table.items[f"product#{gtin}"])
        self.assertFalse(any(key.startswith("lock#") for key in self.table.items))

    def test_confirmed_provider_miss_is_negative_cached(self):
        from labelvoice.off import LookupResult

        gtin = "4006381333931"
        fake_off = FakeOFFClient(LookupResult("not_found"))
        aws_handler._OFF_CLIENT = fake_off
        os.environ["LABELVOICE_OFF_ENABLED"] = "true"
        os.environ["LABELVOICE_OFF_CONTACT_EMAIL"] = "owner@example.org"

        first = self.invoke(gtin)
        second = self.invoke(gtin)
        self.assertEqual(404, first["statusCode"])
        self.assertEqual("PRODUCT_NOT_FOUND", json.loads(first["body"])["code"])
        self.assertEqual(404, second["statusCode"])
        self.assertEqual([gtin], fake_off.calls)
        self.assertTrue(self.table.items[f"product#{gtin}"]["negative"])

    def test_provider_unavailable_is_not_reported_as_a_product_miss(self):
        from labelvoice.off import LookupResult

        gtin = "4006381333931"
        fake_off = FakeOFFClient(LookupResult("unavailable"))
        aws_handler._OFF_CLIENT = fake_off
        os.environ["LABELVOICE_OFF_ENABLED"] = "true"
        os.environ["LABELVOICE_OFF_CONTACT_EMAIL"] = "owner@example.org"
        result = self.invoke(gtin)
        self.assertEqual(503, result["statusCode"])
        self.assertEqual("UPSTREAM_UNAVAILABLE", json.loads(result["body"])["code"])
        self.assertNotIn(f"product#{gtin}", self.table.items)

    def test_global_off_minute_budget_caps_calls(self):
        from labelvoice.off import LookupResult

        fake_off = FakeOFFClient(LookupResult("not_found"))
        aws_handler._OFF_CLIENT = fake_off
        os.environ["LABELVOICE_OFF_ENABLED"] = "true"
        os.environ["LABELVOICE_OFF_CONTACT_EMAIL"] = "owner@example.org"
        os.environ["OFF_MAX_PER_MINUTE"] = "1"
        first = self.invoke("4006381333931")
        second = self.invoke("5901234123457")
        self.assertEqual(404, first["statusCode"])
        self.assertEqual(429, second["statusCode"])
        self.assertIn("Retry-After", second["headers"])
        self.assertEqual(1, len(fake_off.calls))

    def test_active_global_lock_returns_pending_without_provider_call(self):
        gtin = "4006381333931"
        import time
        self.table.items[f"lock#off#{gtin}"] = {
            "pk": f"lock#off#{gtin}", "owner": "another-request",
            "lockExpiresAt": int(time.time()) + 30,
        }
        fake_off = FakeOFFClient(None)
        aws_handler._OFF_CLIENT = fake_off
        os.environ["LABELVOICE_OFF_ENABLED"] = "true"
        os.environ["LABELVOICE_OFF_CONTACT_EMAIL"] = "owner@example.org"
        result = self.invoke(gtin)
        self.assertEqual(202, result["statusCode"])
        self.assertEqual("LOOKUP_PENDING", json.loads(result["body"])["code"])
        self.assertEqual("2", result["headers"]["Retry-After"])
        self.assertEqual([], fake_off.calls)

    def test_expired_cache_can_be_replaced_after_source_refresh(self):
        from labelvoice.off import LookupResult

        gtin = "4006381333931"
        self.table.items[f"product#{gtin}"] = {
            "pk": f"product#{gtin}", "payload": json.dumps({"gtin": gtin, "data_mode": "open_food_facts-old"}),
            "expiresAt": 1,
        }
        normalized = {"gtin": gtin, "data_mode": "open_food_facts", "fields": {}}
        fake_off = FakeOFFClient(LookupResult("found", normalized))
        aws_handler._OFF_CLIENT = fake_off
        os.environ["LABELVOICE_OFF_ENABLED"] = "true"
        os.environ["LABELVOICE_OFF_CONTACT_EMAIL"] = "owner@example.org"
        result = self.invoke(gtin)
        self.assertEqual(200, result["statusCode"])
        self.assertEqual("open_food_facts", json.loads(result["body"])["data_mode"])
        self.assertEqual([gtin], fake_off.calls)


if __name__ == "__main__":
    unittest.main()
