"""Bounded, optional Google speech endpoint isolated from product lookups."""

import base64
import json
import os
from datetime import datetime, timedelta, timezone

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from labelvoice.aws_web_handler import _json_response, _reserve_counter, _table
from labelvoice.aws_site_handler import response
from labelvoice.google_tts import (
    MAX_TEXT_BYTES, SpeechNotConfigured, SpeechRateLimited,
    SpeechUpstreamUnavailable, synthesize_vietnamese,
)

MAX_BODY_BYTES = MAX_TEXT_BYTES * 6 + 256


def handler(event, context):
    if event.get("routeKey") != "POST /v1/speech":
        return _json_response(404, {"code": "NOT_FOUND"})
    try:
        raw = event.get("body") or ""
        if not isinstance(raw, str) or len(raw.encode("utf-8")) > MAX_BODY_BYTES * 2:
            raise ValueError
        data = base64.b64decode(raw, validate=True) if event.get("isBase64Encoded") else raw.encode("utf-8")
        if len(data) > MAX_BODY_BYTES:
            raise ValueError
        payload = json.loads(data, parse_constant=lambda _: (_ for _ in ()).throw(ValueError()))
        text = payload.get("text") if isinstance(payload, dict) else None
        if not isinstance(text, str) or not text.strip():
            raise ValueError
        if len(text.encode("utf-8")) > MAX_TEXT_BYTES:
            return _json_response(413, {"code": "SPEECH_TEXT_TOO_LONG",
                                       "message": "Đoạn cần đọc quá dài. Hãy đọc riêng từng mục."})
    except (ValueError, TypeError, UnicodeError):
        return _json_response(400, {"code": "INVALID_SPEECH_REQUEST"})

    secret_arn = os.environ.get("GOOGLE_TTS_SECRET_ARN", "")
    if os.environ.get("LABELVOICE_GOOGLE_TTS_ENABLED", "false").lower() != "true" or not secret_arn:
        return _json_response(503, {"code": "GOOGLE_TTS_NOT_READY"})
    try:
        now = datetime.now(timezone.utc)
        minute = now.replace(second=0, microsecond=0) + timedelta(minutes=1)
        day = now.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
        table = _table()
        # Reserve before any paid request; failed attempts still consume budget.
        for period, bucket, limit, reset in (
            ("minute", now.strftime("%Y%m%d%H%M"), 5, minute),
            ("day", now.strftime("%Y%m%d"), 100, day),
        ):
            if not _reserve_counter(table, f"quota#speech#{period}#{bucket}", limit,
                                    int((reset + timedelta(days=2)).timestamp())):
                return _json_response(429, {"code": "GOOGLE_TTS_RATE_LIMITED"},
                                      {"Retry-After": str(max(1, int((reset - now).total_seconds())))})
        secrets = boto3.client("secretsmanager", config=Config(
            connect_timeout=1, read_timeout=1, retries={"max_attempts": 0}))
        key = secrets.get_secret_value(SecretId=secret_arn).get("SecretString", "").strip()
        if not key or len(key) > 512 or any(char.isspace() for char in key):
            raise SpeechNotConfigured
        audio = synthesize_vietnamese(text, api_key=key, timeout=6)
        if len(audio) > 4 * 1024 * 1024:
            raise SpeechUpstreamUnavailable
        return response(200, base64.b64encode(audio).decode("ascii"), "audio/mpeg", binary=True)
    except SpeechRateLimited:
        return _json_response(429, {"code": "GOOGLE_TTS_RATE_LIMITED"}, {"Retry-After": "60"})
    except SpeechNotConfigured:
        return _json_response(503, {"code": "GOOGLE_TTS_NOT_READY"})
    except (SpeechUpstreamUnavailable, BotoCoreError, ClientError, ValueError, KeyError):
        return _json_response(503, {"code": "GOOGLE_TTS_UNAVAILABLE"})
