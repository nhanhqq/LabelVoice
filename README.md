# LabelVoice

LabelVoice is an installable mobile-first web app (PWA) for looking up Vietnamese packaged-food label
information. It supports manual barcode entry, optional browser camera scanning,
source/evidence status, speech playback, side-by-side comparison, optional local
scan history, and on-device Vietnamese OCR. The PWA installs from a compatible
browser and caches its app shell and OCR assets after use. It is not a native App
Store/Play Store application.

The local site and API run together; cloud providers are disabled by default.
Product lookup uses one clearly marked synthetic fixture unless a real data source
is explicitly configured. See [web scope](WEB_SCOPE.md) and the
[implementation plan](LabelVoice_Master_Implementation_Plan_v3.md).

## Architecture

[![LabelVoice AWS architecture: browser processing, production API, cache, monitoring and deployment](docs/diagrams/LabelVoice_Combined_Flows.png)](docs/diagrams/LabelVoice_Combined_Flows.png)

[Editable Draw.io diagram](docs/diagrams/LabelVoice_Combined_Flows.drawio) ·
[SVG version](docs/diagrams/LabelVoice_Combined_Flows.svg) ·
[AWS service inventory](docs/diagrams/AWS_SERVICE_INVENTORY.md)
[Stakeholder review response](docs/STAKEHOLDER_REVIEW_RESPONSE.md)
[Vietnamese stakeholder response](docs/STAKEHOLDER_REVIEW_RESPONSE_VI.md)
[Phone and product validation plan](docs/PHONE_AND_PRODUCT_VALIDATION_PLAN.md)

The diagram shows the browser, local-development and CDK production paths: three
production Lambda functions and one independent trial function. It lists seven core
AWS services plus optional Secrets Manager for Google voice credentials; AWS CDK
is tooling. Resources shown are code-defined, not an assertion of live deployment.

The reader starts with large text and slow speech. Scan a barcode or photograph a
label. The app automatically looks up any barcode in the photo. When the photo
text is unclear, it reads the ingredient information from the lookup when available.

On Android, use **Cài ứng dụng** when the browser offers it, or open the browser
menu and choose “Thêm vào màn hình chính”. On iPhone, open the site in Safari,
choose **Chia sẻ → Thêm vào màn hình chính**. After the first use, the app shell and
OCR resources can be reused offline; product lookup still needs a connection.

## Run locally

```sh
cd backend
PYTHONPATH=src python3 -m labelvoice.server
```

Open `http://127.0.0.1:8080/`. The API health check is at
`http://127.0.0.1:8080/v1/health`.

## Temporary phone preview on Render

To inspect the PWA on a phone without deploying AWS resources, create a Render
Blueprint from this repository and select the Free plan. The root `render.yaml`
starts the existing Python site/API on Render's assigned port and serves only the
synthetic demo catalogue. Public-demo mode refuses to start if Open Food Facts or
Google Cloud TTS is enabled. Open the resulting HTTPS URL on the phone; camera
scanning and OCR run in the browser, while speech uses the device voice. The URL is
public, so do not enter personal data. Free Render services can sleep when idle and
may take about a minute to wake; see [Render's free-service limits](https://render.com/docs/free).

This preview is for UI and device-flow feedback, not production or user research.
It creates no AWS resources and does not look up real products. Render deploys the
public GitHub repository as a web service and runs the checked-in `render.yaml`;
see [Render Blueprints](https://render.com/docs/infrastructure-as-code).

The only product record is synthetic test data at GTIN `000000000000`; it is not a
real product and has no ingredient, allergen, or nutrition evidence. The website
labels it as a test fixture and never interprets missing data as absence.

The interface can compare records without scoring them, enlarge evidence text, and
read fields aloud. Optional recent history is off by default and stores only barcode
plus timestamp in this browser; clear it from the page. The label photo reader uses
locally bundled Tesseract.js and a Vietnamese model. The browser processes photos
and reads recognized text with the device voice. See the [third-party notices](backend/src/labelvoice/web/vendor/THIRD_PARTY_NOTICES.md)
for licenses. A personal watch list can search exact phrases in product ingredient,
allergen and nutrition records and is saved only after opt-in. Product results can
also be downloaded as a plain-text summary with evidence states and source notes.

An optional Open Food Facts adapter is disabled by default. When explicitly enabled
with a real project contact email, it uses conservative request limits and an
in-memory cache; it is for local testing and does not establish a production-wide
spend cap.

Product results can include general guidance for older adults from NHS or the
National Institute on Aging. Drinking water guidance requires a specific product
category or a manufacturer label. A protein note requires a recorded amount or
reliable evidence that the product contains fish. Allergen data distinguishes
declared ingredients from possible traces. Serving suggestions link to a reviewed
product source or an NHS reference for a known food group.

For local recipe suggestions, set `SPOONACULAR_API_KEY` before starting the
Python server. The server uses [Spoonacular Find Recipes by Ingredients](https://spoonacular.com/food-api/docs/find-recipes-by-ingredients)
with predefined terms for supported food groups. Without a key or a matching
recipe, the app displays its reviewed serving suggestion. Products to buy
alongside a meal have their own retailer links and barcodes.

In PowerShell, enter the key when prompted in the same window you use to start
the server.

```powershell
$env:SPOONACULAR_API_KEY = [System.Net.NetworkCredential]::new('', (Read-Host 'Spoonacular API key' -AsSecureString)).Password
```

Google Cloud Text-to-Speech is also opt-in. It requires the optional dependencies
in `backend/requirements-tts.txt`, an enabled Cloud Text-to-Speech API, billing,
and local Application Default Credentials. When enabled, selected text is sent to
Google Cloud to create MP3 audio; otherwise the website uses an available
Vietnamese browser voice.

## Verify

```sh
make test
make smoke
```

The 90-day cost scenario is in `scripts/finops/aws_price_inputs.csv`, with its
workload assumptions and exclusions in `scripts/finops/ASSUMPTIONS.md`. It uses
published Singapore rates for eight billable meters, assumes no free-tier credits,
and models 100,000 API requests per month. It is a planning scenario, not an account
quote or a billing cap. Run `make estimate` to recalculate it; update the dated rates
and workload assumptions before relying on the result.

## Source package

After committing, run `scripts/package_source.sh`. It creates a ZIP from the commit
and a SHA-256 file under `dist/`; ignored environment files, credentials, build
outputs, and dependency directories are not included.

Do not put AWS access keys in source control or `.env` files. Use IAM Identity
Center or short-lived role credentials supplied by the local environment when
cloud work is authorized.

## Temporary AWS smoke trial

The optional CDK trial serves this website and its read-only API over the HTTPS
API Gateway endpoint, backed by one on-demand DynamoDB table. Its routes are public
because the only data is synthetic; do not use this stack for real products, user
data, or production traffic. It caps valid lookups at 100 per day and configures
short log retention. `scripts/aws_trial.sh trial` creates a unique private,
encrypted S3 staging bucket for the Lambda ZIP, inspects a CloudFormation change
set against a reviewed resource allowlist, checks the page/assets/API, runs a
Chromium interaction smoke test, then deletes the stack and staging bucket even if
a smoke check fails. It does not bootstrap CDK or leave a hosting bucket behind.

For a physical phone check, run `scripts/aws_trial.sh phone` from an interactive
terminal instead. It performs the same synthetic-data smoke checks, prints the
temporary HTTPS URL, and keeps the stack and staging bucket alive until you press
Enter, press Ctrl+C, or the 30-minute session timeout starts cleanup. Open that URL
on the phone to try camera/OCR and PWA installation. The phone action creates
billable AWS resources; charges may accrue while the site is open, and cleanup
cannot reverse charges already incurred.
Use synthetic data only. Do not use this trial for real product records or personal
label photos. The ordinary `trial` action still tears down immediately after smoke
checks and is not suitable for a hands-on phone session.

The HTTP API throttle and DynamoDB daily cap are controls, not a hard billing
ceiling. The daily lookup cap covers only valid product requests; it does not cap
health or static asset requests. The trial does not set Lambda reserved concurrency.

Prerequisites are AWS CLI v2, Python 3 (or the Windows `py` launcher), Node.js 22
or newer, `jq`, `curl`, and headless Chromium. On Windows, run the script from
Git Bash; `aws_trial.sh` supports the Python launcher when `python3` is not on
Git Bash's `PATH`. Install CDK
dependencies once with `cd infra/cdk && npm ci`. Copy `.env.example` to `.env`,
set `AWS_PROFILE` to an authenticated local profile and `LV_AWS_REGION` to the
target region, then load those variables with `set -a; source .env; set +a`.
Choose `scripts/aws_trial.sh trial` for the short smoke test or
`scripts/aws_trial.sh phone` to keep the temporary HTTPS site open for a phone
session. If Node.js is not on `PATH`, set `LV_NODE_DIR` to its `bin` directory. `.env`
must contain profile and region names only; never put access keys or secret keys
in it. The stack template is account-portable and re-synthesizes against the
selected profile's account. Usage charges can still occur during the short test;
cleanup prevents ongoing stack/storage charges, not charges already incurred.
This synthetic-data smoke stack is not the production LabelVoice service or a real
product catalogue.

## Production stack (deployed directly to its target account)

`LabelVoiceProduction` is a separate CDK stack for the account selected by the
production AWS profile. It is not included in the temporary trial and is never
deployed by `scripts/aws_trial.sh`. There is no cross-account deployment role or
assume-role path: CDK synthesizes the account ID from the selected credentials and
CloudFormation deploys the stack into that same account. A trial account is useful
only for an isolated smoke test; it is not a required staging hop. If the project
has one intended AWS account, select that account's profile for production and
deploy `LabelVoiceProduction` there directly.
It uses API Gateway HTTP API, three independent ARM Lambda functions, and one
encrypted on-demand DynamoDB cache with TTL, deletion protection, and stack
termination protection. HTTP traffic is throttled at 10 requests/second
with a burst of 20 to accommodate parallel OCR asset downloads. In the default
`reserved` mode, the site, product and speech functions reserve 8, 2 and 1
concurrent executions respectively. For a region with a low Lambda concurrency
quota, deploy with `--parameters LabelVoiceProduction:LambdaConcurrencyMode=shared`.
Product lookups default to 100/day, and uncached Open Food Facts
reads are capped at 10/minute and 25/day. These are abuse and usage controls, not a
hard AWS billing ceiling. No custom domain, login, image hosting, or user data is
included.

Optional production Google voice uses `LabelVoiceSpeechHandler` and a server-only
API key in an existing Secrets Manager secret. Set
`LABELVOICE_GOOGLE_TTS_SECRET_ARN` before CDK synth/deploy to enable it. The secret
must contain the raw API key, restricted to Cloud Text-to-Speech; use the default
Secrets Manager encryption key. Without an ARN, cloud speech is disabled and the
reader falls back to an available Vietnamese device voice. Speech requests are
capped at 5/minute and 100/day, each at most 4,500 UTF-8 bytes. This does not make
Google voice free. Local Google speech continues to use ADC as described above.

Production synthesis/deployment deliberately fails closed unless the operator has
provided a real project contact, selected the official production OFF endpoint,
and explicitly attested that provider usage and licensing were reviewed. The
production stack is not ready to deploy until those values are real and the OFF
API usage requirements are met.

```sh
cd infra/cdk
npm ci
export AWS_PROFILE=labelvoice-production
export LV_AWS_REGION=ap-southeast-1
aws sts get-caller-identity --profile "$AWS_PROFILE"
# Type the 12-digit Account value you verified in the output above.
read -r -p 'Expected production account ID: ' LABELVOICE_EXPECTED_AWS_ACCOUNT
export LABELVOICE_EXPECTED_AWS_ACCOUNT
export CDK_DEFAULT_REGION="$LV_AWS_REGION"
export CDK_DEFAULT_ACCOUNT="$(aws --profile "$AWS_PROFILE" sts get-caller-identity --query Account --output text)"
export LV_BUILD_TRIAL_STACK=false
export LV_BUILD_PRODUCTION_STACK=true
export LABELVOICE_OFF_ENABLED=true
export LABELVOICE_OFF_CONTACT_EMAIL='replace-with-a-real-project-contact@example.org'
export LABELVOICE_OFF_BASE_URL=https://world.openfoodfacts.org
export LABELVOICE_OFF_PRODUCTION_APPROVED=true
npx cdk synth LabelVoiceProduction --strict
npx cdk diff LabelVoiceProduction
npx cdk bootstrap "aws://$CDK_DEFAULT_ACCOUNT/$LV_AWS_REGION" --profile "$AWS_PROFILE"
npx cdk deploy LabelVoiceProduction --profile "$AWS_PROFILE"
```

Review the resulting workload estimate and account budget before keeping the stack
online. The contact address is placed in the Lambda environment for the provider
User-Agent; use an address controlled by the project. This stack is intended for
the selected production account. Keep the temporary trial account empty after its
smoke test unless it is intentionally retained for a separate purpose.

To inspect or remove a previously interrupted trial, run
`scripts/aws_trial.sh status` or `scripts/aws_trial.sh destroy` with the same
profile and region. Destruction is limited to the `LabelVoiceTrial` CloudFormation
stack; it does not touch unrelated account resources.
