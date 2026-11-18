"""Shared, explicit public asset registry and browser security policy."""

from pathlib import Path

ROOT = Path(__file__).with_name("web")
ASSETS = {
    "/": "index.html", "/index.html": "index.html",
    "/styles.css": "styles.css", "/app.js": "app.js",
    "/features.js": "features.js", "/speech.js": "speech.js",
    "/pwa.js": "pwa.js", "/sw.js": "sw.js",
    "/manifest.webmanifest": "manifest.webmanifest",
    "/icons/labelvoice.svg": "icons/labelvoice.svg",
    "/icons/labelvoice-192.png": "icons/labelvoice-192.png",
    "/icons/labelvoice-512.png": "icons/labelvoice-512.png",
    "/icons/labelvoice-maskable-512.png": "icons/labelvoice-maskable-512.png",
    **{f"/{name}": name for name in (
        "vendor/zxing/zxing.min.js", "vendor/zxing/LICENSE",
        "vendor/THIRD_PARTY_NOTICES.md", "vendor/tesseract/LICENSE.md",
        "vendor/tesseract/tesseract.min.js.LICENSE.txt",
        "vendor/tesseract/worker.min.js.LICENSE.txt", "vendor/core/LICENSE",
        "vendor/licenses/TESSDATA_FAST_LICENSE",
        "vendor/tesseract/tesseract.min.js", "vendor/tesseract/worker.min.js",
        "vendor/core/tesseract-core.wasm.js", "vendor/tessdata/vie.traineddata.gz",
    )},
}
CSP = (
    "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; "
    "object-src 'none'; img-src 'self' data: blob:; media-src 'self' blob:; "
    "connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; "
    "worker-src 'self'; style-src 'self'"
)


def content_type(filename):
    if filename.endswith(".webmanifest"):
        return "application/manifest+json"
    if filename.endswith(".svg"):
        return "image/svg+xml"
    if filename.endswith(".png"):
        return "image/png"
    if filename.endswith(".html"):
        return "text/html; charset=utf-8"
    if filename.endswith(".css"):
        return "text/css; charset=utf-8"
    if filename.endswith(".js"):
        return "text/javascript; charset=utf-8"
    if filename.endswith(".gz"):
        return "application/gzip"
    return "text/plain; charset=utf-8"
