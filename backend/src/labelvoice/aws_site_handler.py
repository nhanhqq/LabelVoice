"""Web-only Lambda: no product database or external provider permissions."""

import base64
import gzip
import json
import os

from labelvoice import __version__
from labelvoice.web_assets import ASSETS, ROOT, CSP, content_type


def response(status, body, mime="application/json; charset=utf-8", *, binary=False, headers=None):
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": mime, "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": CSP,
            "Permissions-Policy": "camera=(self), microphone=(), geolocation=()",
            **(headers or {}),
        },
        "body": body, "isBase64Encoded": binary,
    }


def handler(event, context):
    route = event.get("routeKey", "")
    path = event.get("rawPath") or route.removeprefix("GET ")
    if route == "GET /v1/health":
        return response(200, json.dumps({"status": "ok", "version": __version__,
                                        "mode": os.environ.get("APP_MODE", "aws-web"),
                                        "speech_cloud_enabled": os.environ.get(
                                            "LABELVOICE_GOOGLE_TTS_ENABLED", "false").strip().lower() == "true"}))
    method = event.get("requestContext", {}).get("http", {}).get("method", "GET")
    if method != "GET" or not route.startswith("GET ") or path not in ASSETS:
        return response(404, '{"code":"NOT_FOUND"}')
    filename = ASSETS[path]
    try:
        data = (ROOT / filename).read_bytes()
    except OSError:
        return response(503, '{"code":"WEB_ASSET_UNAVAILABLE"}')
    headers = {"Cache-Control": "no-cache" if filename in {"index.html", "sw.js", "manifest.webmanifest"} else "public, max-age=300",
               "Vary": "Accept-Encoding"}
    request_headers = {key.lower(): value for key, value in (event.get("headers") or {}).items()}
    # An HTTP API v2 decodes binary proxy responses. Compress large source files
    # before base64 encoding so OCR downloads fit Lambda's synchronous payload.
    accepts_gzip = any(part.strip().lower() == "gzip" for part in
                       request_headers.get("accept-encoding", "").split(","))
    binary = filename.endswith((".gz", ".png", ".wasm"))
    if len(data) > 256_000 and not binary and accepts_gzip:
        data = gzip.compress(data, mtime=0)
        headers["Content-Encoding"] = "gzip"
        binary = True
    body = base64.b64encode(data).decode("ascii") if binary else data.decode("utf-8")
    result = response(200, body, content_type(filename), binary=binary, headers=headers)
    if len(json.dumps(result).encode("utf-8")) >= 6 * 1024 * 1024:
        return response(503, '{"code":"WEB_ASSET_TOO_LARGE"}')
    return result
