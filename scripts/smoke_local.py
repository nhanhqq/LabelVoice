#!/usr/bin/env python3
"""Start the local API, check its main HTTP paths, and stop it cleanly."""

import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]


def request(url: str, method: str = "GET") -> tuple[int, dict, dict]:
    body = None if method == "GET" else b"{}"
    req = Request(url, data=body, method=method)
    try:
        response = urlopen(req, timeout=1)
    except HTTPError as error:
        response = error
    with response:
        payload = json.loads(response.read())
        return response.code, payload, response.headers


def request_text(url: str) -> tuple[int, str, dict]:
    with urlopen(url, timeout=1) as response:
        return response.code, response.read().decode("utf-8"), response.headers


def expect(checks: list[dict], name: str, actual: tuple[int, dict, dict], status: int,
           code: str | None = None) -> dict:
    got_status, payload, headers = actual
    if got_status != status:
        raise AssertionError(f"{name}: expected HTTP {status}, got {got_status}")
    if code is not None and payload.get("code") != code:
        raise AssertionError(f"{name}: expected code {code}, got {payload.get('code')!r}")
    result = {"check": name, "status": got_status}
    if code is not None:
        result["code"] = code
    checks.append(result)
    return payload


def run() -> None:
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]

    env = dict(os.environ)
    env.update({
        "PYTHONPATH": str(ROOT / "backend" / "src"),
        "LABELVOICE_HOST": "127.0.0.1",
        "LABELVOICE_PORT": str(port),
        "LABELVOICE_OFF_ENABLED": "false",
    })
    process = subprocess.Popen(
        [sys.executable, "-m", "labelvoice.server"], cwd=ROOT / "backend", env=env,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    base = f"http://127.0.0.1:{port}"
    checks: list[dict] = []
    failure: Exception | None = None
    stdout = stderr = ""
    windows_terminated = False

    try:
        deadline = time.monotonic() + 5
        while True:
            if process.poll() is not None:
                raise RuntimeError(f"service exited during startup: {process.communicate()}")
            try:
                health = request(base + "/v1/health")
                break
            except (URLError, TimeoutError, OSError):
                if time.monotonic() >= deadline:
                    raise RuntimeError("service did not become ready within five seconds")
                time.sleep(0.05)

        health_payload = expect(checks, "health", health, 200)
        if health_payload.get("status") != "ok" or health_payload.get("mode") != "local-fixtures":
            raise AssertionError("health must report local-fixtures mode with OFF disabled")

        web_status, html, web_headers = request_text(base + "/")
        if web_status != 200 or "LabelVoice" not in html or "text/html" not in web_headers.get("Content-Type", ""):
            raise AssertionError("website home page did not load with its expected document type")
        if web_headers.get("X-Content-Type-Options") != "nosniff" or "default-src 'self'" not in web_headers.get("Content-Security-Policy", ""):
            raise AssertionError("website security headers are missing")
        checks.append({"check": "website_home", "status": web_status})
        for asset in ("/styles.css", "/app.js", "/features.js", "/speech.js",
                      "/vendor/zxing/zxing.min.js", "/vendor/tesseract/worker.min.js"):
            asset_status, asset_body, _ = request_text(base + asset)
            if asset_status != 200 or not asset_body:
                raise AssertionError(f"website asset failed to load: {asset}")
        checks.append({"check": "website_assets", "status": 200})

        product = expect(checks, "synthetic_fixture", request(base + "/v1/products/000000000000"), 200)
        if product.get("data_mode") != "synthetic_fixture":
            raise AssertionError("smoke product must be marked synthetic")
        if product.get("fields", {}).get("allergens", {}).get("evidence_state") != "UNKNOWN":
            raise AssertionError("fixture must not invent allergen evidence")

        expect(checks, "invalid_gtin", request(base + "/v1/products/4006381333932"),
               400, "INVALID_GTIN")
        expect(checks, "unknown_valid_gtin", request(base + "/v1/products/4006381333931"),
               404, "LOCAL_DEMO_NOT_FOUND")
        write_status, write_body, write_headers = request(base + "/v1/products/000000000000", "POST")
        expect(checks, "write_rejected", (write_status, write_body, write_headers),
               405, "METHOD_NOT_ALLOWED")
        if write_headers.get("Allow") != "GET, HEAD":
            raise AssertionError("read-only endpoint must advertise only GET and HEAD")
    except Exception as error:
        failure = error
    finally:
        if process.poll() is None:
            if os.name == "nt":
                # SIGINT is not supported by Popen.send_signal on Windows.
                process.terminate()
                windows_terminated = True
            else:
                process.send_signal(signal.SIGINT)
        try:
            stdout, stderr = process.communicate(timeout=3)
        except subprocess.TimeoutExpired:
            process.kill()
            stdout, stderr = process.communicate(timeout=3)
            failure = failure or RuntimeError("service failed to stop")

    if process.returncode != 0 and not (windows_terminated and process.returncode == 1):
        failure = failure or RuntimeError(f"service shutdown returned {process.returncode}: {stderr.strip()}")
    if failure:
        raise failure

    print(json.dumps({
        "checks": checks,
        "service_stopped": True,
        "exit_code": process.returncode,
        "startup": stdout.strip(),
    }, ensure_ascii=False))


if __name__ == "__main__":
    run()
