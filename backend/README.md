# LabelVoice local website and API

Photo reading first tries local EAN-13/EAN-8/UPC-A barcode decoding using bundled
ZXing 0.23.0 and validates the GTIN checksum. The user explicitly starts lookup
after seeing the decoded code. QR links are not treated as product barcodes.
Text mode supports selecting a rectangular region on the photo, scaling and
grayscale preprocessing. OCR first tries block layout on color pixels, then sparse
layout on grayscale pixels when uncertain. Results at confidence 70+ enter the
editable field; 35–69 remain an optional uncertain draft that users can explicitly
bring into the editor. Very low confidence output is not automatically spoken.
Confidence measures the engine's estimate, not image quality. This is a usability gate,
not a guarantee that accepted text is correct; users still review the label.
Photo pixels remain in the browser. Only the decoded barcode is sent on lookup.

The local server hosts the responsive website and local API on the same origin.
It binds to loopback and makes no cloud-provider calls by default. The product
lookup API is read-only; an optional speech route synthesizes audio. There is no
native/installable app. Product lookup uses one clearly
marked synthetic fixture. Open Food Facts (OFF) is disabled by default; enable it
only with a real project contact email.

## Run

```sh
PYTHONPATH=src python3 -m labelvoice.server
```

Open `http://127.0.0.1:8080/`. The site supports manual GTIN entry and, in browsers
with `BarcodeDetector`, optional camera scanning over HTTPS or localhost. Camera
frames stay in the browser. Try `GET /v1/health` and
`GET /v1/products/000000000000` for the API. The product is synthetic test data,
not real food data. `LOCAL_DEMO_NOT_FOUND` means only that the current catalogue has
no record; it does not imply a real-world product miss.

## Verify

```sh
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

The UPC-E helper is tested independently. Since a bare HTTP GTIN path does not
carry barcode symbology, the website only accepts scanner formats that can be
validated as supported GTIN lengths/check digits; users can enter a canonical
barcode manually when browser scanning is unavailable.

## Optional Open Food Facts reads

The adapter is opt-in and uses the OFF v3 **staging** host by default, including
the documented staging Basic Auth header. It sends a small field list and a
contact-bearing User-Agent, allows at most 10 uncached reads per minute and 500
per local process day, caches found products for 7 days and confirmed 404 misses
for 6 hours, and does not retry network failures. This local limiter/cache resets
on restart. The AWS Lambda handler adds persistent DynamoDB single-flight locks,
10 global OFF reads per minute, 25 per UTC day, a bounded daily lookup budget,
and shared positive/negative cache records. The temporary AWS trial hard-disables
OFF; its provider behavior is covered by mocked tests, not a live provider call.

```sh
export LABELVOICE_OFF_ENABLED=true
export LABELVOICE_OFF_CONTACT_EMAIL='your-real-project-contact@example.org'
make run
```

Replace the example with a real address controlled by the project. Do not enable
the adapter without one. Any move to production OFF must be deliberate and should
include the API usage form, attribution/share-alike review, a persistent
cross-instance quota, and a current provider contract check. OFF data is ODbL and
individual contents are under the Database Contents License; this site does not
download or redistribute product images. See the [OFF API guide](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/)
and [license guide](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/).

## Optional Google Cloud Text-to-Speech

The production AWS entry point now uses a separate speech Lambda with an optional
Secrets Manager API key, while local usage below keeps ADC. See
[accessible upgrade](../docs/ACCESSIBLE_UPGRADE.md) for the production route map,
configuration, quotas and verification. Photos remain processed in the browser.

The web player requests Vietnamese MP3 audio from the local `/v1/speech` route.
Google Cloud Text-to-Speech is disabled by default; when disabled, the website
falls back to a Vietnamese voice available in the browser. Google Cloud requires
the API to be enabled with billing and authenticated Application Default
Credentials. Install the optional auth package, set up ADC using the Google Cloud
CLI, then enable the provider for the local server:

```powershell
py -3 -m pip install -r requirements-tts.txt
gcloud init
gcloud auth application-default login
$env:LABELVOICE_GOOGLE_TTS_ENABLED = "true"
```

Use a Google Cloud project with the Cloud Text-to-Speech API enabled. Do not put
credentials or access tokens in this repository. The server uses the Vietnamese
`vi-VN-Neural2-A` voice; selected product text is sent to Google only when the
provider is enabled.
