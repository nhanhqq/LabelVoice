"""Temporary AWS website/API handler for synthetic-data smoke tests only."""

import json
import logging
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

import boto3
from boto3.dynamodb.conditions import Attr
from botocore.exceptions import ClientError

from labelvoice import __version__
from labelvoice.catalog import get_product
from labelvoice.gtin import InvalidGTIN, parse_gtin


LOGGER = logging.getLogger()
LOGGER.setLevel(logging.INFO)
_TABLE = None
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
    return _response(status, json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False), headers=headers)


def _reserve_daily_lookup(table, now: datetime) -> int:
    next_day = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    seconds_to_reset = max(1, int((next_day - now).total_seconds()))
    key = f"quota#{now.strftime('%Y%m%d')}"
    limit = int(os.environ.get("DAILY_LOOKUP_LIMIT", "100"))
    table.update_item(
        Key={"pk": key},
        UpdateExpression="SET #count = if_not_exists(#count, :zero) + :one, expiresAt = :expires",
        ExpressionAttributeNames={"#count": "count"},
        ExpressionAttributeValues={
            ":zero": 0,
            ":one": 1,
            ":expires": int((next_day + timedelta(days=2)).timestamp()),
        },
        ConditionExpression=Attr("count").not_exists() | Attr("count").lt(limit),
    )
    return seconds_to_reset


def handler(event, context):
    route = event.get("routeKey", "")
    request_id = getattr(context, "aws_request_id", "unknown")

    if route in _ASSETS:
        filename, content_type = _ASSETS[route]
        try:
            return _response(200, (_ASSET_ROOT / filename).read_text(encoding="utf-8"), content_type,
                             {"Cache-Control": "public, max-age=300" if filename != "index.html" else "no-cache"})
        except OSError:
            return _json_response(503, {"code": "WEB_ASSET_UNAVAILABLE"})

    if route == "GET /v1/health":
        return _json_response(200, {"status": "ok", "version": __version__, "mode": "aws-synthetic-trial"})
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
        try:
            retry_after = _reserve_daily_lookup(table, now)
        except table.meta.client.exceptions.ConditionalCheckFailedException:
            return _json_response(429, {"code": "DAILY_LIMIT_REACHED"}, {"Retry-After": str(retry_after)})

        result = table.get_item(Key={"pk": f"product#{gtin}"}, ConsistentRead=False)
        item = result.get("Item")
        if item is None:
            LOGGER.info(json.dumps({"event": "lookup", "result": "not_found", "requestId": request_id}))
            return _json_response(404, {"code": "LOCAL_DEMO_NOT_FOUND", "data_mode": "aws-synthetic-trial"})
        product = json.loads(item["payload"])
        if product.get("gtin") != gtin or product.get("data_mode") != "synthetic_fixture":
            raise ValueError("Stored trial item failed its synthetic-data contract")
        LOGGER.info(json.dumps({"event": "lookup", "result": "found", "requestId": request_id}))
        return _json_response(200, product)
    except ClientError:
        LOGGER.exception(json.dumps({"event": "lookup", "result": "dependency_error", "requestId": request_id}))
        return _json_response(503, {"code": "UPSTREAM_UNAVAILABLE"})
    except (KeyError, TypeError, ValueError, json.JSONDecodeError):
        LOGGER.exception(json.dumps({"event": "lookup", "result": "invalid_stored_item", "requestId": request_id}))
        return _json_response(503, {"code": "UPSTREAM_UNAVAILABLE"})
