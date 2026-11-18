"""Local HTTP service with opt-in product lookup and Google speech."""

import json
import mimetypes
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from labelvoice import __version__
from labelvoice.catalog import get_product
from labelvoice.gtin import InvalidGTIN, parse_gtin
from labelvoice.google_tts import (
    MAX_TEXT_BYTES,
    SpeechNotConfigured,
    SpeechRateLimited,
    SpeechUpstreamUnavailable,
    synthesize_vietnamese,
)
from labelvoice.meal_products import MEAL_PRODUCTS, meal_product_for
from labelvoice.off import OFFConfig, OpenFoodFactsClient
from labelvoice.recipes import QUERIES, RecipeClient
from labelvoice.reviewed import reviewed_product_for


def _reject_json_constant(value: str):
    raise ValueError(f"invalid JSON numeric constant: {value}")


class Handler(BaseHTTPRequestHandler):
    server_version = "LabelVoiceLocal/0.1"
    sys_version = ""
    off_client = OpenFoodFactsClient(OFFConfig(False))
    recipe_client = RecipeClient("")
    web_root = Path(__file__).with_name("web")
    from labelvoice.web_assets import ASSETS as web_assets

    def log_message(self, _format: str, *_args: object) -> None:
        # Barcode values can reveal shopping/health interests; do not log request paths.
        return

    def _send(self, status: int, payload: dict, headers: dict[str, str] | None = None) -> None:
        encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self) -> None:
        path = urlsplit(self.path).path
        if path in self.web_assets:
            self._serve_web_asset(path)
            return
        if path == "/v1/health":
            mode = "local-fixtures+off" if self.off_client.enabled else "local-fixtures"
            self._send(200, {
                "status": "ok", "version": __version__, "mode": mode,
                "speech_cloud_enabled": os.environ.get("LABELVOICE_GOOGLE_TTS_ENABLED", "false").strip().lower() == "true",
                "recipes_enabled": self.recipe_client.enabled,
            })
            return
        if path.startswith("/v1/recipes/"):
            group = path.removeprefix("/v1/recipes/")
            if group not in QUERIES:
                self._send(404, {"code": "UNKNOWN_RECIPE_GROUP"})
            elif not self.recipe_client.enabled:
                self._send(503, {"code": "RECIPES_NOT_CONFIGURED"})
            else:
                recipes = self.recipe_client.lookup(group)
                if recipes is None:
                    self._send(503, {"code": "RECIPES_UNAVAILABLE"})
                else:
                    self._send(200, {"source": "spoonacular", "recipes": recipes})
            return
        prefix = "/v1/products/"
        if not path.startswith(prefix):
            self._send(404, {"code": "NOT_FOUND", "message": "Route not found"})
            return
        raw_gtin = unquote(path[len(prefix):])
        if len(raw_gtin) > 14:
            self._send(400, {"code": "INVALID_GTIN", "message": "GTIN is too long"})
            return
        try:
            parsed = parse_gtin(raw_gtin)
        except InvalidGTIN:
            self._send(400, {"code": "INVALID_GTIN", "message": "Barcode is invalid; check the digits and try again"})
            return
        product = get_product(parsed.canonical)
        if product is None:
            result = self.off_client.lookup(parsed.canonical)
            if result.outcome == "found":
                self._send_product(result.product)
                return
            if result.outcome == "not_found" or (self.off_client.enabled and parsed.canonical in MEAL_PRODUCTS):
                reviewed = reviewed_product_for(parsed.canonical)
                if reviewed is not None:
                    self._send_product(reviewed)
                    return
            if result.outcome == "not_found":
                self._send(404, {"code": "PRODUCT_NOT_FOUND", "message": "Product barcode was not found by Open Food Facts", "data_mode": "open_food_facts"})
                return
            if result.outcome == "rate_limited":
                extra = {"Retry-After": str(result.retry_after)} if result.retry_after is not None else None
                self._send(429, {"code": "RATE_LIMITED", "message": "Lookup limit reached; use local mode and retry later"}, extra)
                return
            if result.outcome == "unavailable":
                self._send(503, {"code": "UPSTREAM_UNAVAILABLE", "message": "Product source is temporarily unavailable"})
                return
            self._send(404, {
                "code": "LOCAL_DEMO_NOT_FOUND",
                "message": "No product in the local synthetic demo catalogue",
                "gtin": parsed.canonical,
                "data_mode": "local-fixtures",
            })
            return
        self._send(200, product)

    def _send_product(self, product: dict) -> None:
        pairing = meal_product_for(product)
        self._send(200, {**product, "meal_product": pairing} if pairing else product)

    def _serve_web_asset(self, request_path: str, head_only: bool = False) -> None:
        filename = self.web_assets[request_path]
        asset = self.web_root / filename
        try:
            body = asset.read_bytes()
        except OSError:
            self._send(503, {"code": "WEB_ASSET_UNAVAILABLE"})
            return
        if filename.endswith(".wasm"):
            content_type = "application/wasm"
        elif filename.endswith(".traineddata.gz"):
            content_type = "application/gzip"
        else:
            content_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"
        charset = "; charset=utf-8" if filename.endswith((".html", ".css", ".js", ".md")) else ""
        self.send_response(200)
        self.send_header("Content-Type", f"{content_type}{charset}")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache" if filename in {"index.html", "sw.js", "manifest.webmanifest"} else "public, max-age=300")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "camera=(self), microphone=(), geolocation=()")
        self.end_headers()
        if not head_only:
            self.wfile.write(body)

    def do_POST(self) -> None:
        if urlsplit(self.path).path != "/v1/speech":
            self._send(405, {"code": "METHOD_NOT_ALLOWED", "message": "Route is read-only"},
                       {"Allow": "GET, HEAD"})
            return
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            content_length = 0
        if content_length <= 0 or content_length > MAX_TEXT_BYTES * 4 + 256:
            self._send(400, {"code": "INVALID_SPEECH_REQUEST", "message": "Speech text is empty or too long"})
            return
        try:
            payload = json.loads(self.rfile.read(content_length), parse_constant=_reject_json_constant)
            text = payload.get("text") if isinstance(payload, dict) else None
            if not isinstance(text, str) or not text.strip():
                raise ValueError("Speech text is empty")
            if len(text.encode("utf-8")) > MAX_TEXT_BYTES:
                self._send(413, {"code": "SPEECH_TEXT_TOO_LONG", "message": "Đoạn cần đọc quá dài. Hãy đọc riêng từng mục."})
                return
            audio = synthesize_vietnamese(text)
        except SpeechNotConfigured:
            self._send(503, {"code": "GOOGLE_TTS_NOT_READY", "message": "Google Cloud Text-to-Speech chưa được cấu hình"})
            return
        except SpeechRateLimited:
            self._send(429, {"code": "GOOGLE_TTS_RATE_LIMITED", "message": "Google Cloud Text-to-Speech đang giới hạn yêu cầu"})
            return
        except SpeechUpstreamUnavailable:
            self._send(502, {"code": "GOOGLE_TTS_UNAVAILABLE", "message": "Google Cloud Text-to-Speech hiện không khả dụng"})
            return
        except (UnicodeDecodeError, json.JSONDecodeError, TypeError, ValueError):
            self._send(400, {"code": "INVALID_SPEECH_REQUEST", "message": "Đoạn văn bản cần đọc không hợp lệ"})
            return
        self.send_response(200)
        self.send_header("Content-Type", "audio/mpeg")
        self.send_header("Content-Length", str(len(audio)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(audio)

    def _method_not_allowed(self) -> None:
        self._send(405, {"code": "METHOD_NOT_ALLOWED", "message": "Method not allowed"},
                   {"Allow": "GET, HEAD, POST"})

    def do_PUT(self) -> None:
        self._method_not_allowed()

    def do_DELETE(self) -> None:
        self._method_not_allowed()

    def do_PATCH(self) -> None:
        self._method_not_allowed()

    def do_OPTIONS(self) -> None:
        self._method_not_allowed()

    def do_HEAD(self) -> None:
        path = urlsplit(self.path).path
        if path in self.web_assets:
            self._serve_web_asset(path, head_only=True)
            return
        if path == "/v1/health" or path.startswith(("/v1/products/", "/v1/recipes/")):
            self.send_response(200 if path == "/v1/health" else 405)
            self.send_header("Content-Length", "0")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Allow", "GET")
            self.end_headers()
            return
        self.send_response(404)
        self.send_header("Content-Length", "0")
        self.end_headers()


def main() -> None:
    host = os.environ.get("LABELVOICE_HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", os.environ.get("LABELVOICE_PORT", "8080")))
    public_demo = os.environ.get("LABELVOICE_PUBLIC_DEMO", "false").strip().lower() == "true"
    if host not in {"127.0.0.1", "localhost"}:
        if not public_demo or host != "0.0.0.0":
            raise SystemExit("External binding requires LABELVOICE_PUBLIC_DEMO=true and LABELVOICE_HOST=0.0.0.0")
    try:
        Handler.off_client = OpenFoodFactsClient(OFFConfig.from_env())
    except ValueError as error:
        raise SystemExit(str(error)) from error
    cloud_speech_enabled = os.environ.get("LABELVOICE_GOOGLE_TTS_ENABLED", "false").strip().lower() == "true"
    if public_demo and (Handler.off_client.enabled or cloud_speech_enabled):
        raise SystemExit("Public demo only supports synthetic fixtures with Open Food Facts and cloud speech disabled")
    Handler.recipe_client = RecipeClient("" if public_demo else os.environ.get("SPOONACULAR_API_KEY", ""))
    server = ThreadingHTTPServer((host, port), Handler)
    mode = "fixtures + opt-in OFF" if Handler.off_client.enabled else "synthetic fixtures only"
    print(f"LabelVoice local demo listening on http://{host}:{port} ({mode})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
