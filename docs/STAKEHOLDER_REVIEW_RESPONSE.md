# Response to stakeholder review

## Current implementation versus claims

| Review point | What the repository implements today | What remains to prove or change |
|---|---|---|
| Trial account provisions resources in a different main account | It does not. `scripts/aws_trial.sh` deploys and deletes only `LabelVoiceTrial` in the account of the selected profile. Production uses a separate CDK stack and deploys directly into the account ID returned by the selected production credentials; there is no cross-account assume-role path. A separate trial account is optional isolation, not a prerequisite. | Before deployment, inspect `aws sts get-caller-identity --profile <profile>`, type the verified account ID, and let the CDK entry point confirm that it matches the credentials. |
| The audience is older people; prefer mobile | The responsive web app now has a PWA manifest and Android/iPhone home-screen instructions. It remains browser software, not a Play Store/App Store native package. | Validate install, camera permission, large text, audio controls and return-to-app behavior on actual supported phones. Decide native packaging from device studies. |
| Has Tesseract been verified on a phone? | No. A 2560×1180 La Vie bottle photo on desktop Edge took about 8.1 seconds at 42% confidence; cropping the text panel and rerunning took 5.1 seconds at 54%. Both stayed below the 70% usable-text threshold and remained unverified drafts. This difficult single desktop sample says nothing about phone performance or accuracy across devices. | Measure first download, model caching, peak memory, OCR latency, battery/heat and transcription accuracy on a low-end Android phone and an iPhone. Report results by device; do not treat the code limits as device validation. |
| What serves the frontend? | `LabelVoiceSiteHandler` currently reads HTML/CSS/JavaScript, PWA files and OCR assets from its Lambda deployment package and returns them through API Gateway. `GET /v1/health` returns handler status/version/mode and whether cloud speech is configured; it does not test DynamoDB, Open Food Facts or Google TTS reachability. | For a public mobile product, evaluate S3 + CloudFront + WAF for static delivery. Keep dynamic product/speech routes behind an API. |
| Missing network/WAF layers | Production is a public API Gateway HTTP API directly invoking isolated Lambdas; no VPC, subnet, WAF, CloudFront, or Route 53 resource is defined. IAM scoping, API throttling, Lambda concurrency/quotas and browser security headers are present. | Add controls for evidenced threats and use cases. Lambda needs no VPC just to access public APIs and AWS-managed DynamoDB; private networking should follow an actual private-resource requirement. |
| A web app is weaker than an app | The PWA can be added to the phone home screen. Barcode scanning (ZXing, 362,150 raw bytes) and OCR (Tesseract loader, 62,961 raw bytes) are loaded only when those features are first used, reducing the initial page payload by about 425 KB before compression. The first scan/OCR therefore has extra loading time; resources can then be cached for later use. It still has browser-managed camera, storage and speech behavior, and no native distribution. | A PWA is the low-cost mobile validation stage, not proof that a PWA is the final product. Consider a native wrapper after real-device testing establishes which browser capabilities fail the use case. |
| Why use LabelVoice rather than ChatGPT? | Camera/OCR and voice by themselves are not differentiators. Product lookup by GTIN, explicit source/evidence states, deterministic allergy-relevant summaries, and remembered household products are plausible reasons to return. | These hypotheses are unvalidated. Interview and observe older shoppers/caregivers; measure repeat weekly use, lookup completion, correction rate and trust before claiming product-market fit. |
| Voice and generated text | The browser formats product JSON into short, fixed Vietnamese sentences; no LLM is called. It reads `/v1/health` to learn whether cloud speech is configured. If disabled, it uses a Vietnamese device voice without posting speech text. If enabled, it POSTs selected text to `/v1/speech`; Speech Lambda reads the server-side key from Secrets Manager and sends that text to Google Cloud Text-to-Speech. If unavailable, the browser falls back to device speech. The source photo is not sent; selected text can include OCR output. | Keep source values and uncertainty intact. Enabling cloud speech sends user-selected speech text (possibly OCR text) through LabelVoice to Google and can incur provider charges. Oversized text receives an error instead of falling back. If natural-language generation is later tested, constrain it to grounded explanations, retain original values/citations, and compare error rates against deterministic summaries. |

## Production front-door options

The current edge is intentionally small: API Gateway HTTP API → three Lambdas. It
is suitable for a bounded prototype and makes product, site and speech failures
independent. It does not yet match the proposed static-site, WAF-protected mobile
front door.

For a public site, compare:

1. **S3 + CloudFront + AWS WAF for the PWA shell and OCR assets.** Keep the S3
   bucket private and grant the distribution read access with Origin Access Control
   (OAC). This WAF protects requests that pass through CloudFront. It does not stop
   clients from calling the current public API Gateway HTTP API endpoint directly;
   the existing API throttling and application quotas would still protect that path.
2. If WAF must also inspect API calls, migrate the API to **API Gateway REST API**
   and associate a regional WAF web ACL with its stage, or design another verifiable
   private-origin path. A CloudFront WAF alone is not evidence that the API origin
   cannot be bypassed. A REST migration changes API features and pricing and needs
   behavior, latency, and cost review.

AWS documents WAF protection for CloudFront and API Gateway REST API stages, and
documents OAC as the recommended way to restrict an S3 origin to CloudFront. HTTP
APIs target a smaller feature set than REST APIs. See [WAF-supported resources](https://docs.aws.amazon.com/waf/latest/developerguide/how-aws-waf-works-resources.html),
[WAF for API Gateway REST APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-control-access-aws-waf.html),
[private S3 origins with OAC](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html),
and [REST API versus HTTP API](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html).

Before enabling these services, compare the added CloudFront, WAF, S3 request/data
transfer, and API Gateway costs with measured traffic. The current architecture
diagram remains an inventory of code-defined resources, not this proposed target.

## Product validation before a native-app commitment

Run observed tasks with older adults and a caregiver using their own phone and a
small set of familiar products. Record whether they can install/open the PWA, scan
or photograph a label, hear the ingredient summary, replay/stop speech, identify
when information is missing, and recover when OCR/API fails. Measure task success,
time, needed assistance, correction rate, and intent to reuse. Include low-end
Android and iPhone hardware. The reviewer’s concern about low usage remains open
until this evidence exists.

The physical-phone test procedure and current workstation limitation are recorded
in [Phone and product validation plan](PHONE_AND_PRODUCT_VALIDATION_PLAN.md).

### Voice implementation evidence

- `backend/src/labelvoice/web/app.js` builds read-aloud text from product fields and fixed templates.
- `backend/src/labelvoice/web/features.js` can send the on-device OCR transcript to the same speech function, with a reminder that OCR text must be checked.
- `backend/src/labelvoice/web/speech.js` POSTs text to `/v1/speech` only when health reports cloud speech enabled, plays returned audio, and otherwise uses `SpeechSynthesisUtterance` on-device.
- `backend/src/labelvoice/aws_site_handler.py` reports only whether cloud speech is enabled; `infra/cdk/lib/labelvoice-production-stack.js` gives the Site and Speech Lambdas the same flag based on the optional secret ARN.
- `backend/src/labelvoice/aws_speech_handler.py` validates requests, reserves speech quota, loads an optional Secrets Manager key, and invokes the Google TTS helper.
- `backend/src/labelvoice/google_tts.py` sends `input.text` to Google Cloud Text-to-Speech and decodes its MP3 response.
- `infra/cdk/lib/labelvoice-production-stack.js` enables the Google key only when a Secrets Manager ARN is supplied.
