"""AWS website and bounded product lookup handler.

The temporary deployment uses synthetic records only. Open Food Facts is opt-in;
when enabled, persistent DynamoDB limits and caches apply across Lambda instances.
"""

import json
import logging
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

import boto3
from boto3.dynamodb.conditions import Attr
from botocore.exceptions import ClientError

from labelvoice import __version__
from labelvoice.gtin import InvalidGTIN, parse_gtin
from labelvoice.off import OFFConfig, OpenFoodFactsClient


LOGGER = logging.getLogger()
LOGGER.setLevel(logging.INFO)
_TABLE = None
_OFF_CLIENT = None
_OFF_CONFIG_ERROR = False
_ASSET_ROOT = Path(__file__).with_name("web")
_ASSETS = {
    "GET /": ("index.html", "text/html; charset=utf-8"),
    "GET /index.html": ("index.html", "text/html; charset=utf-8"),
    "GET /styles.css": ("styles.css", "text/css; charset=utf-8"),
    "GET /app.js": ("app.js", "text/javascript; charset=utf-8"),
}


def _table():
    global _TABLE
    if _TABLE is None:
        _TABLE = boto3.resource("dynamodb", region_name=os.environ["AWS_REGION"]).Table(os.environ["DATA_TABLE"])
    return _TABLE


def _off_client():
    global _OFF_CLIENT, _OFF_CONFIG_ERROR
    if os.environ.get("LABELVOICE_OFF_ENABLED", "false").strip().lower() != "true":
        return None
    if _OFF_CLIENT is None and not _OFF_CONFIG_ERROR:
        try:
            _OFF_CLIENT = OpenFoodFactsClient(OFFConfig.from_env())
        except ValueError:
            _OFF_CONFIG_ERROR = True
            LOGGER.error("Open Food Facts is enabled but its contact/configuration is invalid; lookups fail closed.")
    return _OFF_CLIENT


def _response(status: int, body: str, content_type: str = "application/json; charset=utf-8", headers=None):
    response_headers = {
        "Content-Type": content_type,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; script-src 'self'; style-src 'self'",
        "Permissions-Policy": "camera=(self), microphone=(), geolocation=()",
    }
    response_headers.update(headers or {})
    return {"statusCode": status, "headers": response_headers, "body": body, "isBase64Encoded": False}


def _json_response(status: int, payload: dict, headers=None):
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    return _response(status, body, headers=headers)


def _reserve_counter(table, key: str, limit: int, expires_at: int) -> bool:
    try:
        table.update_item(
            Key={"pk": key},
            UpdateExpression="SET #count = if_not_exists(#count, :zero) + :one, expiresAt = :expires",
            ExpressionAttributeNames={"#count": "count"},
            ExpressionAttributeValues={":zero": 0, ":one": 1, ":expires": expires_at},
            ConditionExpression=Attr("count").not_exists() | Attr("count").lt(limit),
        )
        return True
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        return False


def _reserve_daily_lookup(table, now: datetime) -> int | None:
    next_day = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    seconds_to_reset = max(1, int((next_day - now).total_seconds()))
    key = f"quota#lookup#day#{now.strftime('%Y%m%d')}"
    limit = int(os.environ.get("DAILY_LOOKUP_LIMIT", "100"))
    expires_at = int((next_day + timedelta(days=2)).timestamp())
    if _reserve_counter(table, key, limit, expires_at):
        return None
    return seconds_to_reset


def _reserve_off_budget(table, now: datetime) -> int | None:
    minute_start = now.replace(second=0, microsecond=0)
    next_minute = minute_start + timedelta(minutes=1)
    minute_limit = int(os.environ.get("OFF_MAX_PER_MINUTE", "10"))
    minute_key = f"quota#off#minute#{minute_start.strftime('%Y%m%d%H%M')}"
    minute_expiry = int((next_minute + timedelta(days=2)).timestamp())
    if not _reserve_counter(table, minute_key, minute_limit, minute_expiry):
        return max(1, int((next_minute - now).total_seconds()))

    next_day = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    day_limit = int(os.environ.get("OFF_MAX_PER_DAY", "25"))
    day_key = f"quota#off#day#{now.strftime('%Y%m%d')}"
    day_expiry = int((next_day + timedelta(days=2)).timestamp())
    if not _reserve_counter(table, day_key, day_limit, day_expiry):
        return max(1, int((next_day - now).total_seconds()))
    return None


def _acquire_off_lock(table, gtin: str, owner: str, now: datetime) -> bool:
    lease_seconds = int(os.environ.get("OFF_LOCK_LEASE_SECONDS", "8"))
    lease_until = int(now.timestamp()) + lease_seconds
    try:
        table.put_item(
            Item={"pk": f"lock#off#{gtin}", "owner": owner, "lockExpiresAt": lease_until,
                  "expiresAt": lease_until + 60},
            ConditionExpression=Attr("pk").not_exists() | Attr("lockExpiresAt").lt(int(now.timestamp())),
        )
        return True
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        return False


def _release_off_lock(table, gtin: str, owner: str) -> None:
    try:
        table.delete_item(
            Key={"pk": f"lock#off#{gtin}"},
            ConditionExpression=Attr("owner").eq(owner),
        )
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        pass


def _read_product(table, gtin: str, now: datetime):
    item = table.get_item(Key={"pk": f"product#{gtin}"}, ConsistentRead=False).get("Item")
    if not item:
        return "miss", None
    expires_at = item.get("expiresAt")
    if expires_at is not None and int(expires_at) <= int(now.timestamp()):
        return "miss", None
    if item.get("negative") is True:
        return "negative", None
    product = json.loads(item["payload"])
    if product.get("gtin") != gtin:
        raise ValueError("Stored product record has a mismatched barcode")
    return "found", product


def _store_off_product(table, gtin: str, product: dict, now: datetime) -> None:
    ttl = int(os.environ.get("OFF_CACHE_TTL_SECONDS", str(7 * 24 * 3600)))
    table.put_item(
        Item={
            "pk": f"product#{gtin}",
            "payload": json.dumps(product, ensure_ascii=False, separators=(",", ":"), allow_nan=False),
            "expiresAt": int(now.timestamp()) + max(1, ttl),
        },
        ConditionExpression=Attr("pk").not_exists() | Attr("expiresAt").lt(int(now.timestamp())),
    )


def _store_off_miss(table, gtin: str, now: datetime) -> None:
    ttl = int(os.environ.get("OFF_NEGATIVE_TTL_SECONDS", str(6 * 3600)))
    table.put_item(
        Item={
            "pk": f"product#{gtin}",
            "negative": True,
            "source": "open_food_facts",
            "expiresAt": int(now.timestamp()) + max(1, ttl),
        },
        ConditionExpression=Attr("pk").not_exists() | Attr("expiresAt").lt(int(now.timestamp())),
    )


def _lookup_off(table, gtin: str, request_id: str, now: datetime):
    off = _off_client()
    if off is None:
        if _OFF_CONFIG_ERROR:
            return _json_response(503, {"code": "UPSTREAM_UNAVAILABLE"})
        return _json_response(404, {"code": "LOCAL_DEMO_NOT_FOUND", "data_mode": "local-fixtures"})

    try:
        status, product = _read_product(table, gtin, now)
        if status == "found":
            return _json_response(200, product)
        if status == "negative":
            return _json_response(404, {"code": "PRODUCT_NOT_FOUND", "data_mode": "open_food_facts"})

        if not _acquire_off_lock(table, gtin, request_id, now):
            status, product = _read_product(table, gtin, now)
            if status == "found":
                return _json_response(200, product)
            if status == "negative":
                return _json_response(404, {"code": "PRODUCT_NOT_FOUND", "data_mode": "open_food_facts"})
            return _json_response(202, {"code": "LOOKUP_PENDING"}, {"Retry-After": "2"})

        try:
            retry_after = _reserve_off_budget(table, now)
            if retry_after is not None:
                return _json_response(429, {"code": "RATE_LIMITED"}, {"Retry-After": str(retry_after)})
            result = off.lookup(gtin)
            if result.outcome == "found" and result.product is not None:
                _store_off_product(table, gtin, result.product, now)
                return _json_response(200, result.product)
            if result.outcome == "not_found":
                _store_off_miss(table, gtin, now)
                return _json_response(404, {"code": "PRODUCT_NOT_FOUND", "data_mode": "open_food_facts"})
            if result.outcome == "rate_limited":
                return _json_response(429, {"code": "RATE_LIMITED"}, {"Retry-After": str(result.retry_after or 60)})
            return _json_response(503, {"code": "UPSTREAM_UNAVAILABLE"})
        finally:
            _release_off_lock(table, gtin, request_id)
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        status, product = _read_product(table, gtin, now)
        if status == "found":
            return _json_response(200, product)
        if status == "negative":
            return _json_response(404, {"code": "PRODUCT_NOT_FOUND", "data_mode": "open_food_facts"})
        return _json_response(202, {"code": "LOOKUP_PENDING"}, {"Retry-After": "2"})


def handler(event, context):
    route = event.get("routeKey", "")
    request_id = getattr(context, "aws_request_id", "unknown")

    if route in _ASSETS:
        filename, content_type = _ASSETS[route]
        try:
            body = (_ASSET_ROOT / filename).read_text(encoding="utf-8")
            cache = "public, max-age=300" if filename != "index.html" else "no-cache"
            return _response(200, body, content_type, {"Cache-Control": cache})
        except OSError:
            return _json_response(503, {"code": "WEB_ASSET_UNAVAILABLE"})

    if route == "GET /v1/health":
        return _json_response(200, {
            "status": "ok",
            "version": __version__,
            "mode": os.environ.get("APP_MODE", "aws-web"),
        })
    if route != "GET /v1/products/{gtin}":
        return _json_response(404, {"code": "NOT_FOUND"})

    raw_gtin = event.get("pathParameters", {}).get("gtin", "")
    try:
        gtin = parse_gtin(raw_gtin).canonical
    except InvalidGTIN:
        return _json_response(400, {"code": "INVALID_GTIN", "message": "Barcode is invalid"})

    try:
        table = _table()
        now = datetime.now(timezone.utc)
        retry_after = _reserve_daily_lookup(table, now)
        if retry_after is not None:
            return _json_response(429, {"code": "DAILY_LIMIT_REACHED"}, {"Retry-After": str(retry_after)})

        status, product = _read_product(table, gtin, now)
        if status == "found":
            LOGGER.info(json.dumps({"event": "lookup", "result": "found", "requestId": request_id}))
            return _json_response(200, product)
        if status == "negative":
            LOGGER.info(json.dumps({"event": "lookup", "result": "provider_miss", "requestId": request_id}))
            return _json_response(404, {"code": "PRODUCT_NOT_FOUND", "data_mode": "open_food_facts"})

        return _lookup_off(table, gtin, request_id, now)
    except ClientError:
        LOGGER.exception(json.dumps({"event": "lookup", "result": "dependency_error", "requestId": request_id}))
        return _json_response(503, {"code": "UPSTREAM_UNAVAILABLE"})
    except (KeyError, TypeError, ValueError, json.JSONDecodeError):
        LOGGER.exception(json.dumps({"event": "lookup", "result": "invalid_stored_item", "requestId": request_id}))
        return _json_response(503, {"code": "UPSTREAM_UNAVAILABLE"})
