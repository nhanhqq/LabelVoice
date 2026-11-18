# Accessible reader upgrade

The main path is **scan or photograph → product/text → listen**. Large text and
0.8× playback are defaults, including when browser storage is blocked. Explicitly
saved preferences remain respected. Barcode numbers can still be entered directly.

The web client now has an installable PWA manifest, home-screen instructions for
Android/iPhone, safe-area layout and a service worker. The shell and OCR libraries
are cached on use for repeat/offline visits. Lookup and health responses, barcode
records, selected photos, and Google speech requests are excluded from the offline
cache. The repository's Tesseract core JavaScript file is 4,750,805 bytes; its
compressed Vietnamese model is 422,453 bytes. OCR resources are cached only after
first use. Offline OCR after first use still depends on browser storage space and
the device's browser implementation.

The health response indicates whether Google Cloud Text-to-Speech is configured.
When it is disabled, read-aloud uses the device voice without sending selected text
to the server. When enabled, the interface explains that selected speech text may
be sent through LabelVoice to Google; the source photo stays on the device.

A barcode found in a photograph starts lookup automatically. A temporary HTTP 202
response triggers at most three lookup attempts inside a 10-second overall window.
Newer requests cancel older ones. Unknown products, unavailable sources and OCR
uncertainty remain explicit; the reader does not invent product data.

Photo text can be listened to without linking it to a product. Field classification,
the comparison checkbox and adding text to the product view are inside an optional
disclosure. Recognition mode and crop tools are also optional. Completing a crop
starts recognition immediately. Low-confidence drafts still need an explicit
decision to edit/use them and are never automatically spoken as factual ingredients.

## AWS execution paths

| Production function | HTTP routes | Dependencies and bounds |
|---|---|---|
| LabelVoiceSiteHandler | GET /, GET /{proxy+}, GET /v1/health | Explicit asset allowlist, OCR workers/model, gzip/base64 support; no DynamoDB or secrets permissions; concurrency 8, timeout 5s |
| LabelVoiceProductionHandler | GET /v1/products/{gtin} | Product-only entry point; persistent DynamoDB cache, quotas and locks; Open Food Facts; concurrency 2, timeout 5s |
| LabelVoiceSpeechHandler | POST /v1/speech | Optional Google voice; DynamoDB request budgets; exact Secrets Manager ARN; concurrency 1, timeout 10s |

`LabelVoiceTrialHandler` remains the separate fourth function, using synthetic
fixtures with external product lookup disabled. Its new asset proxy route uses the
same explicit asset allowlist. The deployment change-set allowlist includes that
route. Trial does not enable cloud speech.

There are no Lambda-to-Lambda calls. API Gateway routes directly to the appropriate
function. Photos stay in the browser; selected text can be sent to Google when the
operator enables cloud speech. A browser voice is managed by the browser/OS and may
itself be a remote voice; it is not guaranteed to operate offline.

## Optional production voice configuration

1. Enable Google Cloud Text-to-Speech and billing in the intended Google project.
2. Create an API key restricted to Cloud Text-to-Speech. Put the raw key in an AWS
   Secrets Manager secret in the deployment region/account, using the default
   Secrets Manager encryption key. Do not paste it into code, screenshots or CDK context.
3. Set `LABELVOICE_GOOGLE_TTS_SECRET_ARN` to the complete secret ARN and synthesize
   the production stack. Inspect the diff before deployment.

The handler reads only that secret, sends the key in `x-goog-api-key` and never
returns it. Requests accept at most 4,500 UTF-8 text bytes and audio at most 4 MiB.
Persistent caps are 5 requests/minute and 100/day for the entire deployment, including
failed upstream attempts. At most 450,000 input bytes/day can reach the provider.
These caps bound use, not a hard cloud billing ceiling. No audio or text is stored
in DynamoDB or logs. Secret retrieval has one-second connect/read timeouts; the
Google call has a six-second socket timeout. Device fallback is bounded by the
browser's existing twelve-second overall speech timeout. Pausing, stopping or a
new reading request prevents stale audio from starting.

## Verification

- `py -3 -m unittest discover -s backend/tests`: handler isolation, complete asset
  roundtrips (including gzip and binary language data), synchronous payload sizes,
  traversal rejection, bounded speech input/output, quotas and provider failures.
- `cd infra/cdk && npm test`: synthesized function counts, route targets, isolated
  roles, optional secret scope and trial asset routing. No AWS calls are made.
- Production and trial CDK synthesis with `--strict` checks infrastructure and
  cdk-nag findings without deploying resources.
- `backend/tests/browser/run_reviews.ps1`: real Chromium journeys, generated barcode
  decoding, actual Vietnamese OCR, mocked device/cloud audio, cancellation, recovery,
  persistence and 320/390/768/1024/1440px layouts. Server must run with OFF enabled.
- `py -3 scripts/generate_architecture.py`: regenerates the one-page Draw.io/SVG
  from embedded official AWS icons. PNG is rendered from the SVG in Chromium.
- The app-shell icons are rasterized from the project SVG with Chromium for the PWA manifest.

No live AWS deployment or paid Google request is part of these checks. Physical
Android/iPhone installation, camera access, CPU/RAM, OCR time and playback have not
been measured yet; responsive desktop emulation is not phone verification. Browser
audio mocks prove controls and fallback behavior, not real pronunciation or speaker
output. Usability with older participants still needs real-device testing.
Automated checks cannot establish that all defects are absent.

Implementation references: [HTTP API binary proxy responses](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-develop-integrations-lambda.html),
[Lambda synchronous payload limit](https://docs.aws.amazon.com/lambda/latest/api/API_Invoke.html),
[Google API-key request header](https://docs.cloud.google.com/docs/authentication/api-keys-use),
[Google TTS API-key example](https://www.skills.google/focuses/67215?parent=catalog).
