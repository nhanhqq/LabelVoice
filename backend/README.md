# LabelVoice local website and API

The local server hosts the responsive website and its read-only API on the same
origin. It binds to loopback and has no AWS SDK, cloud credentials, or AWS billable
operations. There is no native/installable app. Product lookup uses one clearly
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

The adapter is opt-in and uses the OFF v3 **staging** host by default. It sends a
small field list, a contact-bearing User-Agent, allows at most 10 uncached reads
per minute and 500 per process day, caches found products for 7 days and confirmed
404 misses for 6 hours, and does not retry network failures. This limiter/cache is
process-local and resets on restart; it is not a distributed production spend cap.
The adapter is tested with mocked responses only; no live OFF request is part of
the test suite.

```sh
export LABELVOICE_OFF_ENABLED=true
export LABELVOICE_OFF_CONTACT_EMAIL='your-real-project-contact@example.org'
make run
```

Replace the example with a real address controlled by the project. Do not enable
the adapter without one. Any move to production OFF must be deliberate and should
include the API usage registration, license review, a persistent cross-instance
quota, and a current provider contract check.
