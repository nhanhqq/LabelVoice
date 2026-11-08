# LABELVOICE — MASTER IMPLEMENTATION PLAN V3.0

> **Fusion edition:** Product-first + AWS-first delivery discipline + ultra-low-cost operating model.  
> **Version:** `3.0.0` · **Prepared:** `2026-11-08` · **Primary region:** `ap-southeast-1` (Singapore)  
> **Purpose:** AWS Cloud Journey Final Project, accessible web proof of value, and an incrementally operated 90-day pilot.
> **Inputs:** `LabelVoice_Master_Implementation_Plan(3).md` (v1.0, 2026-11-07); `LabelVoice_Master_Implementation_Plan_v2.md` (v2.0, 2026-11-08); user-selected “best score by criterion” comparison.  
> **Status:** planning specification only; **no AWS deployment, pilot, benchmark or pricing calculator estimate has been executed merely by writing this file**.  
> **Credits:** assume up to **US$100 available**, subject to verification of actual balance, credit eligibility, expiry, taxes and account status.  
> **Engineering spend envelope:** **target gross AWS charges ≤US$30 in the 90-day build+pilot window**; management escalation at US$30; **US$45 absolute planning approval ceiling**, not an automatic hard billing cap. Preserve at least US$55 of the assumed credits.  
> **Core promise:** the website must support keyboard and screen-reader use, manual barcode entry, clear evidence states, and optional browser camera/speech features. No installable or native app is in scope.
> **AWS promise:** deploy only a short-lived, low-cost test after local web verification; smoke-test it, then delete the stack and verify cleanup. Do not leave production resources running in the current account.

> **Scope correction (2026-11-08):** The user confirmed this project is **a website only**. Any Android, APK, CameraX, ML Kit, TalkBack-on-device, or app-store requirement below is superseded. The website is the product; camera and speech are optional browser capabilities with manual/visual fallbacks. Acceptance does not require an installed app or mobile-device build.

---

## 0. Executive decision — what v3 actually merges

### 0.1. Selection rule: keep the higher-scoring design, not merely the longer document

The ratings below are project-planning judgments, **not independently measured product quality**. The targets correspond to the user's comparison; they are not achieved scores.

| Evaluation dimension | v1.0 | v2.0 | V3 adoption / engineering requirement |
|---|---:|---:|---|
| Practical user value | 7.0 | **9.5** | **Take v2:** independent barcode acquisition, usable ingredient coverage, real-user feedback |
| AWS architecture | 9.0 | **9.2** | **Take v2:** separated trust boundaries + provenance; **retain v1's full 26-service inventory** |
| 90-day feasibility | 7.0 | **8.8** | **Take v2:** stage gates, pruning, explicit 1–2-person effort budget |
| Blind/low-vision accessibility | 7.5 | **9.5** | **Take v2:** TalkBack, non-visual scanning, speech/haptics coordinator |
| Data/API design | 8.0 | **9.3** | **Take v2:** source snapshots + reviewed revisions + conflict-aware resolved view |
| Testing/product evaluation | 7.0 | **9.5** | **Take v2:** separate datasets, Lookout baseline, human tasks and falsifiable gates |
| Cost optimization/control | 8.5 | **9.0** | **Take v2 + improve:** verified rate formulas, 26-service activation policy, spend controls, smaller US$30 target |
| Coding handoff readiness | **9.0** | 8.5 | **Take v1:** explicit week-by-week engineering path, tangible tickets, concrete test acceptance |
| AWS-first Final Project fit | **9.2** | 8.7 | **Take v1:** CDK/API/DynamoDB/Cognito/ops deploy in early sprints; evidence-driven service demonstrations |

**V3 operating rule:** `Product validity is not waived by an impressive AWS diagram; AWS delivery is not omitted simply because the offline prototype is useful.` Separate the **product go/no-go** from the **AWS course deliverable**. If product research fails, finish an honestly scoped AWS engineering demonstration with synthetic/test data, not a misleading claims-based consumer pilot.

### 0.2. Non-negotiable V3 decisions (ADR summary)

| ID | Decision | Why | Acceptance evidence |
|---|---|---|---|
| ADR-001 | Responsive accessible website; manual GTIN entry first, browser barcode scan where supported | Broad browser access; no install, no image upload | Keyboard/screen-reader flow and browser compatibility checks |
| ADR-002 | Lookup begins only after user submits a barcode; camera permission is optional and explicit | Keeps manual fallback available and avoids uploading camera frames | Browser test confirms no camera until user starts it |
| ADR-003 | AWS serverless core by **day 21–30**; staged from day 8 in parallel with user study | Makes FCJ deliverable real without allowing AWS to consume first two weeks entirely | CDK deployment outputs, authenticated API, logs, real DynamoDB access |
| ADR-004 | Store OFF source snapshots separately from reviewed contributions | Refresh must not silently replace human-reviewed fields | Conflict/revision test cases |
| ADR-005 | Five bounded DynamoDB tables (may coalesce only after measured patterns) | Simpler access/IAM than premature single-table design | PK/SK + query/load test catalog |
| ADR-006 | Cloud anonymous read initially disabled; **gated limited guest-read** when tested | Remove login friction without open-ended public API abuse | Abuse simulation + global daily counters + kill switch |
| ADR-007 | Strongly authenticated cloud write and admin via Cognito | Prevent self-publishing/cross-user access | Negative authorization tests |
| ADR-008 | 26 AWS services are **catalog**, not 26 continuously running resources | Genuine breadth without permanent spend | For each: deployed/exercised/disabled/removed + invoice evidence |
| ADR-009 | AI fallback deterministic; **Bedrock OFF by default** | Hallucination and token expenditure cannot gate core usage | AI flag OFF regression |
| ADR-010 | No NAT, EC2/ECS always-on, RDS, endpoints, WAF, OpenSearch, SageMaker, provisioned concurrency, custom domains in base plan | Avoid fixed charges | `cdk synth` resource policy checks |
| ADR-011 | One pilot AWS environment, local dev+tests, temporary demo stack | Prevent dev/staging/prod duplication | `list-stacks`, stack tags + teardown proof |
| ADR-012 | Budget alerts are **not hard spend caps** | Billing telemetry lags; throttling is best-effort | Configurable feature/global caps and manual shutdown runbook |
| ADR-013 | No absolute ingredient safety or counterfeiting claims | Sparse or inaccurate product data is safety-relevant | `UNKNOWN`/`CONFLICT` and critical-test zero false reassurance |
| ADR-014 | Keep user consent/retention and Open Food Facts licensing explicit | User trust and data-source compliance | Consent ledger, deletion tests, provenance and license report |

### 0.3. Definition of the 90-day promise

- The **90 days include development plus progressive pilot**, as in v1/v2—not an additional 90 days of full-feature production after the software is finished. A separate post-launch 90-day operation needs a new start date, workload forecast and spend authorization.
- **Pilot scale is hypothetical:** 100 daily active users × 10 logical scans/day × 30 days = **30,000 scans/month**. Physical scans do not equal cloud requests; many will be offline/cache hits.
- A student team of **1–2 people, roughly 15–20 h/person/week** is the planning assumption, not a known staffing commitment. Reduce optional breadth first if actual capacity is lower.
- Product usability and dataset results are **unknown until measured**. Never present acceptance thresholds as accomplished statistics.

### 0.4. Five conditions that cause scope change

1. **Vietnam food data insufficient:** switch to OCR-first, small verified catalog and honest missing-field messages; do not fabricate a useful-data hit.
2. **User cannot find barcode independently:** improve non-visual interaction, add guided OCR, manual input, optional helper mode; do not report raw decode accuracy as task success.
3. **Google Lookout/TalkBack already better on target task:** narrow differentiation, or treat research result as evidence of product non-viability.
4. **Gross costs exceed forecast:** disable optional AI and demo adapters, then contribution workflow, then guest cloud reads; keep low-cost D0 and bounded D1.
5. **Course requires more AWS service evidence than product use justifies:** execute separate short-lived, clearly labelled technical demonstrations with generated fixtures, then tear them down; **never hide them in the main production scan path**.

---

## 1. Product, user needs, scope and releases

### 1.1. Product statement

LabelVoice is a Vietnamese-speaking Android assistant for people who cannot comfortably read labels on packaged foods. The user can **locate and decode a barcode without seeing the screen**, hear product and ingredient information with source-status warnings, or directly read printed packaging using on-device OCR. It is an access tool, **not a device that certifies a food safe, healthy, allergy-free, authentic or suitable for an individual**.

### 1.2. Primary personas and jobs to be done

| Persona | Job | Failure to design against |
|---|---|---|
| Blind Android user with TalkBack | Open camera without sight, find code, listen to selected field | Camera points at wrong surface; TTS overlaps TalkBack; forced login |
| Low-vision user | Make labels accessible quickly at home/store | Glare, low contrast, fonts, timeouts |
| Older consumer with reading difficulty | Hear name/ingredients and repeat key number | Heavy setup, technical language, speech too fast |
| Volunteer / label contributor | Consent to image contribution after OCR, check uploaded data | PII in images; wrongly matched barcode |
| Admin / student operator | Review evidence, control spend, demonstrate system | Wrong-source publish, runaway logs, missed cost alert |

### 1.3. Releases and commitments

| Profile | Must deliver | Cloud? | Cut policy |
|---|---|---|---|
| **L0 — Accessible offline prototype** | Camera + assistive acquisition + OCR VN + TTS + Room + source/UNKNOWN + TalkBack | None | **Must never cut** |
| **L1 — AWS Core Final Project MVP** | HTTP API, Lambda, DynamoDB, OFF proxy/cache/limiter, CDK, IAM, CloudWatch, Budgets, write auth, signed/flagged read policy | Yes | **Mandatory engineering deliverable**, even if only curated demo set is usable |
| **L2 — Community and responsible admin** | S3 private upload, EventBridge, SQS, Step Functions, admin review, audit, delete | Yes | Deliver if L0/L1 stable; can limit to one end-to-end fixture |
| **L3 — AWS breadth/AI evidence** | Bedrock, Transcribe, Textract, Rekognition, Translate, Athena/Glue, CodePipeline/CodeBuild, X-Ray, CloudTrail, SNS | Ephemeral / low-volume | Demo separately, cut first if money/time tight |

**Explicit out of scope:** iOS, purchase flows, medical advice, nutritional risk scoring, allergen safety guarantees, full inventory of Vietnamese food, face recognition, image-based counterfeit claims, guaranteed offline speech recognition, own-hosted vector database, full RAG service and continuously running GPU endpoints.

### 1.4. Critical user flows (acceptance)

1. Launch → optional consent/onboarding → one large `Quét sản phẩm` control with TalkBack focus → camera ready.
2. Without placing barcode in frame beforehand, rotate package → app emits restrained haptic/voice cues → recognized checksum-valid GTIN confirmed once.
3. Room cache hit → short Vietnamese name + source + options; or validated and permitted cloud lookup → results with field-level status.
4. User presses `Đọc thành phần`, `Dinh dưỡng`, `Nghe lại`, `Quét nhãn`, or `Dừng đọc` without requiring sight.
5. Unknown barcode → **do not invent product identity** → local OCR or manual input fallback.
6. Suspicious ingredient or contradiction → speak what a source actually says and warning; never say "an toàn", "chắc chắn không chứa" or equivalent without an appropriate verified basis (and even then avoid an overall safety conclusion).
7. Offline → barcode local cache or OCR still functional; locally cached fields read with saved-at timestamp and stale notice.
8. User elects contribution (L2) → authenticated, consented private upload → review queue → admin approves a specific version → source resolver refreshes → public result changes with audit.

### 1.5. Product success definition (provisional thresholds)

| Measure | Initial decision threshold, NOT measured fact | Consequence if missed |
|---|---|---|
| Independent completion | Target ≥70% of controlled, non-pre-aligned scan/label tasks in small pilot | Redesign acquisition UX; no accessibility-ready claim |
| Useful ingredients coverage | Explore ≥50% for a **pre-selected** product strata sample | Narrow category, OCR-first, curated evidence |
| Critical false reassurance | **0** test cases claiming safety when missing/conflicted evidence | Block public pilot release |
| Improvement vs baseline | One meaningful repeated-task improvement over Lookout/OCR+TalkBack **or** documented niche unavailable in baseline | Revise value proposition; no broad superiority claim |
| D0 first useful audio | Define by **requested information**, not merely "nothing found" response | Benchmark device + TTS |
| D1 p95 cache-hit request | Starting target ≤1.5 seconds under documented load | Tune cache/code; don't hide cold-start tail |
| 90-day gross AWS spend | Target ≤US$30; escalation at US$30; no unauthorised >US$45 | Enter economic safe mode and review |

---

## 2. Accessibility/HMI engineering contract

### 2.1. Core principles

- TalkBack logical order, content descriptions, no unlabeled icon-only buttons, accessible touch target **at least 48 dp**, scalable fonts and no truncation of critical warnings.
- Support volume, Android TTS locale `vi-VN` **when installed**; test engine/voice pack at onboarding and offer installation guidance. Don't silently claim any engine always supports Vietnamese or offline voices.
- Voice coordinator owns `speak`, `queue`, `stop`, `replay` and temporary suppression while TalkBack talks. Avoid unsolicited re-speaking after refresh; haptics can convey nonverbal status.
- No action may depend entirely on color, visual preview or mic availability. Spoken intents have on-screen/accessible-button equivalents.
- Recognized text is **raw OCR evidence**, not validated manufacturer information. Always expose original crop and text for comparison when vision permits.
- Use haptic and audio feedback sparingly: suggested verbal guide cooldown 4–6 s configurable; repeated vibration needs fatigue study.

### 2.2. Assistive barcode state machine

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> CAMERA_READY: Start scan
    CAMERA_READY --> SEARCHING: Camera authorized
    SEARCHING --> POTENTIAL_BARCODE: ML Kit candidate bounding box
    POTENTIAL_BARCODE --> SEARCHING: Lost candidate / timeout
    POTENTIAL_BARCODE --> DECODING: More frames / optional zoom
    DECODING --> CONFIRMED: Valid format + checksum + cooldown
    DECODING --> SEARCHING: decode failed
    SEARCHING --> OCR_FALLBACK: User choice / long timeout
    OCR_FALLBACK --> SPEAKING: OCR raw text
    CONFIRMED --> LOOKUP: GTIN
    LOOKUP --> SPEAKING: Field provenance resolved
    LOOKUP --> OCR_FALLBACK: no data / offline / blocked
    SPEAKING --> IDLE: Stop / return
```

### 2.3. Scanner implementation

- Enable only EAN-8, EAN-13, UPC-A and UPC-E; preserve leading zero; per-format check digit and UPC-E verified expansion. Never treat QR value as GTIN.
- Prefer **ML Kit bundled barcode** model for no-download first run. Candidate detection: `enableAllPotentialBarcodes()` only at tested supported version; zoom suggestions with `setZoomSuggestionOptions()` where available; clamp against actual camera maximum.
- Crop/rotation mapping is mandatory before claiming bounding box "left/right" on the screen. **A barcode candidate in a camera frame does not identify the package face or physical orientation**.
- Avoid OCR on every frame; apply bounded frame processing/backpressure (`KEEP_ONLY_LATEST`), reasonable resolution and CPU profiling on low-end phones.
- Barcode confirmed once per unique code within 3s (configurable). One short confirm haptic + product name **only after lookup evidence**. Invalid checksum is not product found.
- After configurable 30–60 s guidance, offer `Quét chữ trên nhãn` / `Nhập mã` / `Nhờ người hỗ trợ`; no forced repeated scanning loop.
- Test microphone permission denied, no flashlight, camera unavailable, poor focus, glare, weak CPU and switch between TalkBack/TTS engines.

### 2.4. Audio templates

| Condition | Spoken response requirement |
|---|---|
| Successful resolved name | "[Tên], thông tin từ [nguồn], cập nhật [ngày]. Chọn mục muốn nghe." |
| Freshness stale | "Đây là dữ liệu đã lưu từ [ngày]; bao bì hiện tại có thể khác." |
| Ingredients missing | "Chưa có dữ liệu thành phần đáng tin cậy cho sản phẩm này. Bạn có thể quét chữ trên nhãn." |
| Claim PRESENT | "Nguồn [X] ghi trong thành phần có [Y]." |
| Label explicit absence | "Nhãn được ghi nhận **công bố** không chứa [Y]; ứng dụng không xác nhận sản phẩm an toàn." |
| MAY_CONTAIN | "Nhãn có cảnh báo **có thể chứa** [Y]." |
| CONFLICT | "Hai nguồn thông tin chưa thống nhất; cần đối chiếu bao bì đang cầm." |
| OCR only | "Ứng dụng đọc được trên ảnh: ... Nội dung chưa được xác minh." |
| Missing voice pack | Explain installation/support; allow UI/text actions; preserve user control |

### 2.5. Vietnamese numeric normalization

- Parse `100 g`, `100 ml`, `kcal`, `kJ`, `mg`, sodium/salt, decimal comma and percent with locale-sensitive rules. Preserve **original number, unit and measurement basis**.
- Never convert per-serving to per-100g without valid serving weight; null is not zero. Do not map "ít đường" to a numeric quantity unless evidence supports it.
- Version speech dictionary; regression test brand names, Vietnamese diacritics, allergens, abbreviations, letters and suspicious OCR character confusions.
- A screen reader should access raw values and warnings even when speech output is disabled.

### 2.6. Android modular design

```text
android/app/src/main/java/.../
  presentation/scan/ScanScreen.kt
  presentation/product/ProductScreen.kt
  presentation/label/LabelScreen.kt
  presentation/settings/SettingsScreen.kt
  camera/BarcodeAnalyzer.kt
  camera/CameraSession.kt
  accessibility/SpeechCoordinator.kt
  accessibility/HapticController.kt
  accessibility/Semantics.kt
  ocr/LabelTextRecognizer.kt
  data/local/RoomDatabase.kt
  data/local/CachePolicy.kt
  data/remote/ProductApi.kt
  data/remote/AuthInterceptor.kt
  domain/GTIN.kt
  domain/ProductEvidence.kt
  domain/IngredientRules.kt
  domain/ScanStateMachine.kt
  domain/VoiceFormatter.kt
```

Dependencies: `presentation -> domain/interfaces -> data`; business logic must not depend on AWS SDK. Build variants: `localDemo` (0 cloud), `pilot` (bounded cloud), `testFixture` (deterministic mock); no secrets inside an APK.

---

## 3. Data audit, user research, differentiation and safety gates

### 3.1. Independent datasets (do not blend evaluation objectives)

| Dataset | Plan | Sampling | Primary output |
|---|---|---|---|
| `coverage_audit.csv` | 150–300 packaged foods obtainable in Vietnam | Pre-register category × domestic/international brand × form factor × price stratum; collect without selecting on OFF availability | Name/ingredients/nutrition/allergen useful coverage with denominators |
| `ocr_labels.jsonl` | 50–100 real cropped label images + human transcription | Curved, reflective, small print, accent-rich, low light; avoid same product leaking across sets | CER, WER, field-level precision/recall/F1 and failure taxonomy |
| `user_tasks.csv` | Recruit 5–8 target users where feasible, 3–5 tasks each | Sight profile, device/TalkBack experience, task order counterbalanced, documented consent | Unassisted completion/time/audio-prompt burden/fatigue |
| `lookout_baseline.csv` | Same product/device/task where legal/practical | Verify actual feature availability in Vietnam and version/country setting | Measured competitor vs LabelVoice table |
| `regression_fixtures.jsonl` | ≥30 distinct edge cases | Broken GTIN, OFF errors, no ingredient, two contradictory sources, stale, offline, abusive requests | Critical invariant pass/fail |

#### Fields for coverage audit

`study_id, category, domestic_brand, package_format, price_band, sample_source, barcode_raw, gtin_valid, off_status, off_has_name, off_has_ingredients_vi, off_has_nutrition, off_has_allergen_info, ingredient_usable, packaging_match, observed_version, sampled_at, source_last_modified, ocr_usable, exclusion_reason`.

**Validity rules:** include misses in denominator; do not treat a GTIN lookup returning the wrong variant as success; record `unknown` distinctly from negative; maintain source license metadata; publish only anonymized/non-sensitive sample evidence when allowed.

#### Formulas and confidence

```text
coverage(field) = count(eligible products with usable field) / count(all eligible sampled products)
independent_completion = unassisted successful task attempts / all started task attempts
critical_false_reassurance_rate = critical cases falsely characterized as safe / all evaluated critical cases
CER = (character substitutions + deletions + insertions) / reference character count
WER = (word substitutions + deletions + insertions) / reference word count
```

Report actual `n`, denominators, stratum breakdown, selection bias and uncertainty; a pilot with 5–8 participants **cannot establish population-wide accessibility efficacy**.

### 3.2. Research scripts

1. **Task A:** participant receives an unfamiliar physical packaged food with barcode not pre-aligned; independently find+decode+hear ingredient field.
2. **Task B:** read a small Vietnamese ingredient label without usable OFF ingredient entry, use OCR to hear target text.
3. **Task C:** handle `UNKNOWN`, misleading absence, and conflicting information; ask participant what they believe the app concluded.
4. **Task D:** read per-100 g nutrition and repeat the value correctly, stop and replay audio.
5. **Task E (L2):** contribute a label image with understanding of consent/retention, or choose not to participate without loss of core function.

Observe whether human intervention was needed, task start/end, false positive, speech collision, prompts/min, speech comprehension and subjective fatigue. Avoid recording faces/voices unless needed and explicitly consented. Provide an easy withdraw/delete process.

### 3.3. Competitive baseline: Google Lookout, conventional OCR + TalkBack

- Confirm **actual available Lookout modes on the chosen Android device in Vietnam**. Do not assert Food Labels is globally supported simply from its marketing description.
- Use exactly comparable tasks, products, device conditions and counterbalanced task order where possible; do not allow LabelVoice users to memorize barcode location from baseline trial.
- Differentiate on measured independent acquisition, structured Vietnamese ingredient reading, source conflict warning or specific task availability—not vague "better AI" claims.
- If no benefit, scope to Vietnamese OCR-guided reader as research result, while the AWS proof remains a separate technical deliverable.

### 3.4. Product gates and definitions

| Gate | Target by | Evidence | Exit decision |
|---|---|---|---|
| `G0` Input feasibility | Day 7 | At least two devices/configurations under test, first 30–50 products, speech compatibility sheet | Proceed or revise testing environment |
| `G1` User need | Day 14 | Initial real user sessions where obtainable, Lookout feasibility, scan/acquisition baseline | Continue / narrow intended task |
| `G2` Data + scan | Day 30 | Sample audit, OCR/CER baseline, unassisted scanning prototype, critical cases | Choose barcode-primary vs OCR-first |
| `G3` AWS core | Day 30 | Deployed API/Lambda/DynamoDB/Cognito write, CDK, logs, measured cost, 10 safe fixture products | Final Project engineering baseline accepted |
| `G4` Product proof | Day 55 | Repeated user tasks and a meaningful baseline comparison | Expand L2 only if justified |
| `G5` Community viability | Day 70 | Real review operator, auditable contributions, deletion test | Enable limited L2 or disable |
| `G6` Final | Day 90 | APK, final AWS architecture, actual gross cost, evidence, demo, teardown | Release or document bounded engineering prototype |

**Crucial distinction:** a failed product gate is **not** permission to make false claims. It also does not require deleting the completed AWS engineering exercise; clearly describe the demonstrated system as a prototype, using fixtures where appropriate.

---

## 4. Reference architecture and trust boundaries

### 4.1. End-user request graph

```mermaid
flowchart TD
    U["Android + TalkBack user"] --> CA["CameraX / ML Kit / assistive guidance"]
    CA --> GT{Valid GTIN?}
    GT -- No --> OCR["ML Kit Vietnamese OCR local"]
    OCR --> TTS["Android TTS + source warning"]
    GT -- Yes --> ROOM{Room usable cached record?}
    ROOM -- Yes --> RES["Device display and rule-based field selection"]
    ROOM -- No --> POLICY{Cloud permitted and reachable?}
    POLICY -- No --> OCR
    POLICY -- Yes --> APIG["AWS API Gateway HTTP API"]
    APIG --> L["Lookup Lambda: auth/guest caps + locks"]
    L --> DDB[("DynamoDB: source / curated / current")]
    L --> OFF["Open Food Facts v3, global cap"]
    OFF --> DDB
    DDB --> RES
    RES --> TTS
```

**Device trust boundary:** Camera frames, spoken intent and local history stay on device by default. Backend normally receives a validated GTIN and policy/auth metadata, not raw image/audio. Never embed AWS keys, admin access or service tokens in APK.

### 4.2. Community event graph — optional and separately provisioned

```mermaid
flowchart LR
    MOBILE["Consented signed-in contributor"] --> API["API Gateway + upload-init Lambda"]
    API --> S3["S3 private quarantine + presigned POST"]
    S3 --> EB["EventBridge object event"]
    EB --> Q["SQS worker queue + DLQ"]
    Q --> START["Lambda starter / validate"]
    START --> SFN["Step Functions Standard short workflow"]
    SFN --> JOBS[("DynamoDB jobs and candidate")]
    JOBS --> ADMIN["CloudFront + private S3 admin SPA"]
    ADMIN --> REVIEW["Cognito-admin authorization"]
    REVIEW --> CUR[("Curated revision and outbox")]
    CUR --> R["Resolver recomputes CURRENT"]
```

At-least-once delivery applies to event notifications/queues; **all processing must be idempotent**. Standard workflow need not stay open while humans review. Outbox publish can be repeated; subscribers dedupe by `event_id`.

### 4.3. AWS management and observability graph

```mermaid
flowchart TD
    GIT["GitHub actions tests + OIDC"] --> CDK["AWS CDK v2 Python / CloudFormation"]
    CDK --> CORE["Core stack"]
    CDK --> COM["Community stack opt-in"]
    CDK --> DEMO["Demo adapters short-lived"]
    CORE --> CW["CloudWatch log/metric/alarm"]
    COM --> CW
    DEMO --> CW
    CW --> SNS["SNS email alert"]
    CTRL["Budgets + manual cost check"] --> KILL["Operator switches + stack stop/delete"]
    KILL --> DEMO
    TRACE["X-Ray sampled"] -.-> CW
    AUDIT["CloudTrail management event history/trail"] -.-> CORE
```

### 4.4. Boundary map and attack cases

| Trust boundary | Inputs | Validation | Failure behavior |
|---|---|---|---|
| Camera → app domain | GTIN / OCR | Symbology, checksum, OCR quality/consent | Explicit unknown/label-only mode |
| App → API Gateway | JSON/GTIN/JWT or guest capability | Body size, route permission, request caps | 401/403/413/429, never costly fallback |
| API → OFF | GTIN | User-Agent, timeout, global limiter, cache, rate-policy compliance | Stale/UNKNOWN on 429/503; do not negative-cache outages |
| User → S3 quarantine | Image + consent | Owner key, presigned POST size, actual magic, decode, EXIF stripping | Reject + lifecycle deletion |
| S3/EventBridge/SQS → worker | Event metadata | Job existence, key/version/hash, idempotent transaction | DLQ + manual review, bounded retries |
| Admin → publish | Review decision | Cognito JWT/admin group, version guards, source evidence | Reject unauthorized/replayed conflict |
| Any untrusted text → Bedrock | OCR/source text | Input data only, no tool permissions, schema+evidence validator | Deterministic answer fallback |

---

## 5. AWS 26-service strategy — maximize meaningful coverage, minimize paid runtime

### 5.1. Four activation classes

- **A — Core / retained for pilot:** stateless or low-cost resources used by actual user paths; keep deployed when needed. AWS service API calls are demand-based.
- **B — Community / event-driven:** deployed only after L1 is stable; charged primarily on events, objects or state transitions, but storage and log retention still cost money.
- **C — Timed demonstration / analytic batch:** provision/test/capture results **during a bounded demonstration window**, disable or delete afterward. May remain planned when user value/permissions or funds don't justify activation.
- **M — Infrastructure/management:** IAM, CloudFormation, budget service, etc. Create actual resources as needed; don't mistake "appears in architecture" for proven use. A service can be M and A, or M and C.

**Service accounting:** `planned`, `configured`, `deployed`, `exercised`, `disabled`, `removed`. Count services in the public final report only as actually **exercised** with CloudTrail/log/screenshot/evidence. Report the number remaining **deployed at day 90** separately.

### 5.2. Complete inventory: exact 26 retained from v1

| # | AWS service | Class / latest target | Real role | Cost-efficient implementation | Proof required | Shutdown control |
|---:|---|---|---|---|---|---|
| 01 | **Amazon S3** | A/B | CDK artifact, admin static assets, private contribution images, study exports | Standard small buckets, OAC, lifecycle 1–30d raw, 90d relevant audit only, no replication | Object operations/storage/lifecycle | Disable uploads, empty demo objects |
| 02 | **Amazon CloudFront** | B/C | Admin SPA static distribution; no public image gallery | One distribution, private S3 OAC, cached immutable assets, no custom domain | Actual HTTPS admin load + cache headers | Disable admin distribution/delete after demo if idle |
| 03 | **Amazon API Gateway** | A | Versioned HTTP API, throttling, JWT authorizer on protected routes | HTTP API rather than REST, route throttle; small JSON | API invoke, 401/429 tests | Feature flags and API stage disable |
| 04 | **AWS Lambda** | A/B | Lookup, contribution handlers, review, metrics export | No VPC/NAT, memory 128–256MB to start, short timeout, concurrency caps, no provisioned | Runtime logs + GB-seconds + invoked endpoints | Reserved concurrency 0 for optional functions |
| 05 | **Amazon DynamoDB** | A | Product snapshots/current/curated, users, jobs, atomic quotas | On-demand first, 5 tables, targeted queries, TTL+low GSIs, no PITR until justified | Conditional write, GSI query, costs | Keep bounded core; clean fixture TTL |
| 06 | **Amazon Cognito** | A/B | Auth of write/profile/contribution/admin; optionally test user login | Lite/Essentials suitability verified; invite-only, no SMS, avoid advanced paid features | Real JWT/deny unauthorized test | Disable signup/optional identities |
| 07 | **Amazon EventBridge** | B | S3 object events + optional scheduled cleanup report | Default bus filtering, no per-scan event, no unnecessary custom bus/archive | Image event → worker | Remove rule / disable uploader |
| 08 | **Amazon SQS** | B | Queue+DLQ for contribution async validation | Standard with batching and short retention, no idle polling loop outside Lambda integration | Duplicate message & DLQ replay | Disable source events; purge test data deliberately |
| 09 | **AWS Step Functions** | B | Short validated candidate workflow | Standard; few transitions; terminate before human review; no long waits | Bounded execution in console | Disable starter / remove temporary execution |
| 10 | **Amazon SNS** | A/B | Operator high-severity email alerts | Single topic, verified email, no SMS, alarm deduplication | Delivered test alert | Remove subscription / alarm action |
| 11 | **Amazon Bedrock** | C | Optional sourced Vietnamese explanation compared to deterministic template | Very cheap verified text-only model, max tokens, only ≤100–300 demo calls total, per-day limits | Prompt/response metrics, compare against template | `ENABLE_GENAI=false`, budget max |
| 12 | **Amazon Transcribe** | C | Batch STT sample speech flow | Small consented clips, no streaming always-on; investigate language/model and min bill duration | 2–10 annotated clips with speech accuracy and billed seconds | `ENABLE_CLOUD_STT=false` |
| 13 | **Amazon Textract** | C | OCR comparison **only for supported label languages** | Small test sample, never the Vietnamese OCR default | Compared supported-language samples and explicit coverage limitation | `ENABLE_TEXTRACT=false` |
| 14 | **Amazon Rekognition** | C | Image quality/label assistance in admin review, **not ingredient verification** | Simple DetectLabels/quality demo on ≤20–50 images, no Custom Labels endpoint | Human-reviewed false-positive report | `ENABLE_REKOGNITION=false` |
| 15 | **Amazon Translate** | C | Optional display translation with source preserved | ≤10k–30k demo chars, cache hash, no automatic ingredient safety inference | Before/after sample + quality notes | `ENABLE_TRANSLATE=false` |
| 16 | **Amazon Athena** | C | Manual aggregated, de-identified usage analytics over S3 | Small Parquet/CSV dataset, explicit workgroup bytes scanned limit, ≤2–4 demo queries | SQL result screenshot and scan bytes | Delete workgroup/demo tables as appropriate |
| 17 | **AWS Glue Data Catalog** | C | Schema for Athena | IaC tables only, no crawler/ETL jobs | Table metadata and Athena query | Delete temporary tables |
| 18 | **Amazon CloudWatch** | A | Log retention, few metrics/alarms and dashboard/console | 3–7d logs, log sampling, no payload dumps, ≤2 critical alarms, avoid expensive metric proliferation | Alarm + diagnosis | Lower log volume/retention |
| 19 | **AWS X-Ray** | C | Limited tracing of slow lookup/workflow | 1–5% or targeted sampled calls, no PII annotations | A sampled request trace | Tracing flag OFF |
| 20 | **AWS CloudTrail** | M/C | Management-plane provenance/audit | Use 90d Event History; optionally a *single* management-events trail + small S3 bucket, avoid data events/Lake | Authorized/denied management call history | Remove optional trail if redundant |
| 21 | **AWS IAM** | M/A | Roles and least-privilege execution/OIDC | Per-function narrow policy, no static long-lived keys, tag scoped resources | IAM policy static analysis and denied action test | Revoke temporary demo roles |
| 22 | **SSM Parameter Store** | M/A | Non-secret flags/caps/config | Standard String parameters, cached config; no advanced tier/high-frequency polling | Versioned value read + kill-switch demo | Set safe flags OFF |
| 23 | **AWS Budgets** | M/A | Cost monitoring, forecast/actual alerts | Free monitoring budgets; optional first eligible action-enabled if needed; avoid paid reports | Actual 1/5/10/20/30 USD alert config/simulation evidence | N/A: retain budgets for account safety |
| 24 | **AWS CodePipeline V2** | C | Demonstrate controlled infra/backend deploy | One small pipeline with approval, avoid frequent triggers; measure action-minutes | One successful pipeline run | Disable trigger/delete pipeline after evidence |
| 25 | **AWS CodeBuild** | C | Unit/CDK synth/backend deployment demo | `general1.small` or supported small runner; minimal runs/log; Android build in GitHub/local | Build success & duration | Stop triggers; delete caches |
| 26 | **AWS CloudFormation** | M/A | CDK stack deployments, diff and teardown | Single pilot core plus conditional community/demo stacks | Stack events and change sets | `cdk destroy` on optional stacks |

**Important nuance:** AWS resource count is not equivalent to technical capability or user value. `IAM`, `Budgets`, `CloudFormation` are legitimate AWS-service engineering evidence even when they have no substantial direct per-request charge. Some service proofs incur subsidiary costs (S3 objects, CloudWatch logs, data egress or other invoked AWS services). Account for those too.

### 5.3. Recommended activation profile at checkpoints

| Phase | Deployed/used during phase | OFF / cleanup |
|---|---|---|
| **Week 1** | AWS account/Budgets/IAM inventory; no paid resources necessary; Android local | Bedrock and all image/voice cloud adapters OFF |
| **Weeks 2–4 / L1 core** | IAM, CloudFormation, Budgets, API Gateway, Lambda, DynamoDB, SSM, CloudWatch; Cognito write + S3 CDK artifacts; SNS alarm test | Admin CloudFront, community workers, AI OFF |
| **Weeks 5–7 / L2** | Add S3 private uploads, EventBridge, SQS, Step Functions, Cognito admin, CloudFront admin (when needed) | Keep quotas tiny; pending media short TTL |
| **Weeks 8–11 / L3 lab sessions** | Short, separate Bedrock, STT, Textract, Rekognition, Translate, Athena/Glue, CodeBuild/Pipeline, X-Ray, CloudTrail trail experiments | Return adapter flags to OFF immediately after tests |
| **Week 12–day 90** | L0/L1 stable, L2 only if review operator exists, safety alarms and budget guardrails | Decommission demo stacks, delete temporary data, document 26-service status |

### 5.4. Proof-of-use register (mandatory template)

```csv
service_id,service_name,status,stack,first_exercised_at,feature_or_test,metric_or_cloudtrail_id,
regional_price_checked_at,gross_cost_observed_usd,cleanup_completed_at,owner,notes
```

Allow `planned` when no permission/availability; use `not_deployed` vs `exercised` correctly. Screenshots alone without tested API behavior are **not** acceptable for claiming a functional integration.

### 5.5. Anti-patterns explicitly blocked in CI

- NAT Gateway or VPC Lambda for ordinary internet OFF access; no need for VPC and NAT charges in this design.
- Always-on containers/EC2, RDS, OpenSearch, SageMaker, Bedrock provisioned throughput, expensive vector DBs or multi-region deployment.
- Public `S3` buckets, wildcard `*` write permissions, custom KMS key per bucket, default infinite CloudWatch retention, per-scan Step Functions or Bedrock calls.
- Duplicate CI (GitHub Action builds AND CodeBuild builds same commits without a clear purpose), unused CodePipeline left firing automatically, hourly Cost Explorer API polling.
- Keeping demo Textract/Rekognition/Transcribe/Translate enabled when language quality or cost was not validated.

---

## 6. Product data model, provenance, freshness and safe interpretation

### 6.1. Canonical identities

- GTIN: string of validated EAN/UPC symbology; preserve leading zeros and handle UPC-E conversion by actual standard. Reject arbitrary padded/incorrect check digits.
- Product identity: GTIN refers to an advertised trade item but packaging/ingredients may change across time/country/lot; don't infer current physically held batch is identical to an older online record.
- Source identity: `OFF` read response, `LABEL_IMAGE` contributed image, or `MANUAL_REVIEW` decision, each immutable/versioned with source timestamps and use terms.
- Display identity: **current resolved projection** is derived, not an independent truth source. All display claims trace back to evidence IDs.

### 6.2. Five-table low-complexity DynamoDB model

| Table | PK / SK | Key items | Allowed access / retention |
|---|---|---|---|
| `LVProducts` | `PK=GTIN#<gtin>`, `SK=SRC#OFF#<version>` / `CURATED#<revision>` / `CURRENT` / `NEG#OFF` | Source snapshots, approved fields, projection with revision+resolver version, negative lookup | `GetItem` CURRENT, version queries, conditional update; snapshots audit retention distinct from ephemeral cache |
| `LVUserData` | `PK=USER#<cognito_sub>`, `SK=PROFILE` / `SCAN#<timestamp>#<id>` | Profile and opt-in cloud history only | Owner-only; history TTL 30d, default no cloud history; deletion cascade |
| `LVJobs` | `PK=JOB#<uuid>`, `SK=META` / `EVENT#<timestamp>#<id>` | Contribution owner, object key, consent, candidate, state/revision | GSI1 `status#day` + timestamp for admin; max 3 images/job; TTL working jobs 30d |
| `LVControls` | `PK=QUOTA#<period>#<scope>` or `LOCK#<gtin>`, `SK=<service-or-key>` | Atomic budget counter, credits reservation, single-flight lock, global OFF limiter | Conditional UpdateItem; TTL cleanup only, application checks expiration |
| `LVAuditOutbox` | `PK=DAY#<yyyy-mm-dd>`, `SK=<ts>#<eventid>` | Actor pseudonym, action, subject, revision, publication cursor | 90d pilot unless legal retention policy changes; optional DDB Streams for real outbox consumer |

#### Access patterns and GSIs

| Function | Query | Forbidden alternative |
|---|---|---|
| Read GTIN | `GetItem PK=GTIN#, SK=CURRENT` | Scanning full product table |
| Latest source versions | `Query PK=GTIN#, begins_with(SK,'SRC#')` limited | Query without bounded `Limit` |
| Approval revision | Conditional put on `CURATED#revision` + current resolver version check | Blind `PutItem CURRENT` |
| Admin review queue | `GSI1PK=REVIEW#PENDING`, `GSI1SK=<createdAt>#<job>` | `Scan` all Jobs |
| Owner history | `Query USER#, begins_with(SCAN#)` paginated | Selecting by user field without key |
| Quota reservation | Conditional atomic UpdateItem `used + reserved <= cap` | Read-then-write counters |
| Lookup lock | Conditional PutItem with logical expiry lease | Depend on TTL deletion timing |

**DynamoDB caveat:** TTL deletion is eventual; do not treat TTL as clock-accurate expiry. On-demand request charges depend on read consistency, transaction type, item size and GSI writes; a cloud cache does not mean free writes.

### 6.3. Three-source resolver algorithm

```text
OFF immutable snapshot -------------+
                                    +--> field candidate collection
Admin-approved curated revision ----+
Current physical package OCR -------+      [OCR stays provisional; may not persist]
                                            |
                              normalize units + compare material conflicts
                                            |
                    +-----------------------+-------------------------+
                    |                       |                         |
              REVIEWED_MATCH          SOURCE_ONLY                CONFLICT/UNKNOWN
                    |                       |                         |
               with evidence           with attribution           warning + fallback
                    +-----------------------+-------------------------+
                                            |
                                       CURRENT view
```

Decision order must be implemented in deterministic `ProductResolver`:

1. Gather source candidates **per field** (name, ingredients, allergens, nutrition) and keep source version, language, timestamps, observed package variant and confidence/quality metadata.
2. Normalize only where semantic equivalence is defensible. Don't conflate `per serving` and `per 100g`, or `sodium` and `salt` with undocumented conversion.
3. If materially conflicting evidence remains, expose `CONFLICT` with both sources. Do **not** quietly privilege reviewed evidence if the physical packaging may have changed.
4. Else use meaningful reviewed evidence if current and applicable; else OFF field with attribution; else `UNKNOWN`.
5. A `MAY_CONTAIN` label is not `PRESENT`, and absent ingredient string is never the same as a true explicit absence claim.
6. Compute a versioned `CURRENT` view with resolver-version and material-change summary, using optimistic concurrency; do not let independent OFF refresh overwrite curated revisions.
7. Audio output receives `FieldEvidence` object, not just `str`, and must convey provenance and warnings.

### 6.4. Evidence enum, contract and fixture

| Enum | Meaning | What may be spoken |
|---|---|---|
| `PRESENT` | A source expressly lists the ingredient | "Nguồn ghi có..." |
| `MAY_CONTAIN` | Trace/possible-presence warning | "Nguồn cảnh báo có thể chứa..." |
| `EXPLICIT_ABSENCE_CLAIM` | Packaging source expressly declares not containing | "Nhãn công bố không chứa..." + no safety guarantee |
| `UNKNOWN` | Unavailable, untrustworthy, cannot determine | "Chưa xác minh được" |
| `CONFLICT` | Relevant authoritative/credible sources disagree | "Thông tin chưa thống nhất" |

```json
{
  "schema_version": "3.0",
  "gtin": "<valid-gtin-placeholder>",
  "revision": 12,
  "resolver_version": "3.0.0",
  "fields": {
    "name": {
      "value": "Sản phẩm minh họa (TEST ONLY)",
      "evidence_state": "PRESENT",
      "source_refs": ["off:src-123"],
      "observed_at": "2026-11-08T00:00:00Z",
      "warnings": []
    },
    "ingredients_text": {
      "value": null,
      "evidence_state": "UNKNOWN",
      "source_refs": [],
      "warnings": ["NO_INGREDIENT_EVIDENCE"]
    }
  },
  "freshness": {"source_fetched_at": "2026-11-08T00:00:00Z", "stale": false},
  "source_license": "check_off_odbl_policy",
  "display_claims_are_not_safety_assurance": true
}
```

The placeholder is deliberately not a real GTIN; demo fixtures with valid codes must be explicitly namespaced `test`, never published as actual products.

### 6.5. Cache, retention and conflict policy

| Data | Freshness | Retention | Failure behavior |
|---|---|---|---|
| OFF product metadata | Fresh up to ~7d initial default | Source version/history policy reviewed; old uncared source cache ≤30d | Stale + bounded refresh; 429/503 ≠ no product |
| OFF negative result | 6h initial | Small TTL | Only negative-cache confirmed product absent response, never transport errors |
| OFF single-flight lock | Lease ≈15s | TTL cleanup later | On concurrency return pending/stale; no stampede |
| Local Room | ≤200 recently referenced items; LRU | User-controlled history delete | Read offline with source/date + warning |
| OCR images on device | Session only unless explicit save | App-specific, user delete | Do not upload automatically |
| Contributed raw image | Quarantine until review/short lifecycle e.g. ≤7d | Delete EXIF + original as soon as processing allows | Rejected/abandoned jobs expire; audit retains non-image metadata only |
| Reviewed, de-identified evidence | Pilot review policy, not indefinite by default | Minimal needed proof/consent | Source changes and withdrawal handled transparently |
| API/access logs | 3–7d | Disallow barcode + user personal fields if unnecessary | CloudWatch aggregate metrics only |

**Data-source license gate:** OFF has reuse/licensing obligations; review ODbL attribution, derivative database conditions, image rights and share-alike obligations **before redistributing a derived catalog or contributing a mixed database**. Keep `LICENSES.md`, source URL and access dates, and don't represent third-party community data as manufacturer-certified.

---

## 7. Backend API, authentication, quotas and precise failure responses

### 7.1. Default access model

- `NO_LOGIN_LOCAL`: scanning, OCR, TTS, Room history and manual GTIN input; no cloud calls required.
- `SIGNED_IN_CLOUD`: Cognito user with JWT; profile/history/uploads; protected lookup, admin-only actions as scoped.
- `GUEST_CLOUD`: after authorization gate only, restricted **GET product only**; no uploaded image, Bedrock, STT, profile or history. Rate-limit by global budget plus provisional per-install/session token and traffic-level signals; assume distributed adversaries can bypass per-device identifiers.
- Admin endpoints: separate scopes and Cognito group, short-lived tokens and backend ownership checks. The UI is never an authorization boundary.

### 7.2. Routes and contract

| HTTP | Route | Mode | Output or limit |
|---|---|---|---|
| `GET` | `/v1/health` | public | Minimal version/time/status, no secrets or internal topology |
| `GET` | `/v1/products/{gtin}` | authenticated read; guest if enabled | Versioned resolved record; 200/202/404/429/503; max response size |
| `POST` | `/v1/questions` | authenticated | Intent first; Bedrock only optional; 10 AI calls/user/day if enabled, global token cap |
| `GET` | `/v1/config/public` | public static minimal | App minimum version, feature status, not internal budgets |
| `GET/PUT` | `/v1/me/preferences` | owner | Only opted-in preferences; validate whitelist |
| `GET/POST/DELETE` | `/v1/me/history` | owner | Opt-in, page ≤20, TTL & deletion proof |
| `POST` | `/v1/contributions` | owner | create job, max 3 images, presigned policy, request quota |
| `GET` | `/v1/jobs/{id}` | owner/admin | bounded polling and owner checks |
| `DELETE` | `/v1/contributions/{id}` | owner/admin | delete request idempotency + job status |
| `POST` | `/v1/speech/jobs` | authenticated, feature gated | ≤15s clips, explicit consent, token/seconds quota |
| `GET` | `/v1/admin/reviews` | admin | bounded GSI pagination, no Scan |
| `POST` | `/v1/admin/reviews/{id}/decision` | admin | approve/reject, expected_revision, idempotency |
| `GET` | `/v1/admin/usage` | admin | delayed spend snapshot + app counters, not live bill promise |
| `POST` | `/v1/admin/features/safe-mode` | admin + extra operator confirmation | change allowlisted flags, audit, never arbitrary IAM actions |
| `DELETE` | `/v1/me/account` | owner, recent auth | trackable erase jobs and policy-specific retention |

Do not mix public and authenticated routes behind one permissive authorization policy. API Gateway HTTP API route throttling **is best-effort**, not a contractual hard rate limit; enforce application-level atomic, global and per-user caps for chargeable operations.

### 7.3. Error map

| HTTP | Code | Required client action |
|---:|---|---|
| 400 | `INVALID_GTIN` | Explain invalid barcode; suggest rescan/input |
| 401 | `UNAUTHENTICATED` | Retain local mode; offer login only for cloud feature |
| 403 | `FORBIDDEN` | No privileged information; request not retried |
| 404 | `PRODUCT_NOT_FOUND` | Only confirmed product miss; offer OCR; may negative cache |
| 202 | `LOOKUP_PENDING` | Bounded retry-after/backoff, max client attempts |
| 409 | `VERSION_CONFLICT` / `EVIDENCE_CONFLICT` | Reload exact revision / display warning |
| 413 | `PAYLOAD_TOO_LARGE` | Compress locally; do not submit until user approves |
| 429 | `RATE_LIMITED` / `QUOTA_EXCEEDED` | Honor `Retry-After`; use local data |
| 503 | `UPSTREAM_UNAVAILABLE` / `CLOUD_DISABLED` | Stale/UNKNOWN, never assume product absent |
| 500 | `INTERNAL_ERROR` | Non-leaking message + trace request ID; no runaway retries |

### 7.4. Open Food Facts adapter (not an uncontrolled search proxy)

- Preferred source: OFF **API v3 product lookup**; confirm live endpoint/schema and selected fields against OFF API docs before deployment. v3 compatibility can change; use typed adapter and pinned contract fixture.
- Product read official limit **15 req/min/IP**; search **10 req/min/IP**. Pilot initial conservative global upstream cap **≤10 product reads/min for entire deployment**, plus per-day successful/attempt cap, backoff for 429/503. AWS egress addresses may vary; never rotate IP to circumvent limits.
- Provide descriptive, stable `User-Agent` and a real project contact email under control of operators; never invent an email address.
- Fetch only required fields; do not call OFF on every product detail expansion, replay or question. Store HTTP status + fetched time + source metadata but not irrelevant personal logs.
- Cache misses behind a DynamoDB short-lease lock and `negative` caching for genuine unknown. Use the OFF export for large-scale audits, not 300 rapid live lookups violating provider policies.
- OFF response schema may distinguish HTTP `404` from `200` product-not-found; contract test both and record actual observed semantics.

### 7.5. Quota: atomic reservation and reconciliation

```python
# Design pseudocode: NOT a ready-to-deploy AWS SDK snippet.
def reserve(scope, service, estimated_units, cap, request_id):
    # Controls record PK=QUOTA#period#scope, SK=service
    # Idempotency token prevents a retried request from paying twice.
    # UpdateItem condition: used + reserved + estimated_units <= cap.
    # If denied, fail closed without calling expensive provider.
    reservation = atomic_conditional_reservation(...)
    return reservation

def finalize(reservation, actual_units, success):
    # Charge only documented real service units; cancel unused estimate.
    # Ensure finalization is idempotent and recover stale reservations.
    update_counter_and_release(...)
```

**Separate meters:** OFF calls per minute+day, guest cache-miss budget, Bedrock input/output tokens, speech seconds, Textract pages, Rekognition images, Translate chars, Athena bytes scanned, upload bytes, admin operations and build-minutes. The kill switch prevents **new** chargeable app work but cannot interrupt all in-flight AWS usage or retroactive bills.

### 7.6. Feature flag registry (safe defaults)

```yaml
flags:
  LOCAL_SCAN: true
  LOCAL_OCR: true
  LOCAL_TTS: true
  OFF_CLOUD_LOOKUP: true       # only through authenticated/core policy initially
  GUEST_CLOUD_LOOKUP: false   # manual enable after abuse/scale gate
  ENABLE_CONTRIBUTIONS: false
  ENABLE_GENAI: false
  ENABLE_CLOUD_STT: false
  ENABLE_TEXTRACT: false
  ENABLE_REKOGNITION: false
  ENABLE_TRANSLATE: false
  ENABLE_ATHENA_EXPORT: false
  ENABLE_ADMIN_PORTAL: false
  ENABLE_XRAY: false
  ENABLE_AWS_CICD: false
caps:
  guest_lookup_day: 100         # trial starting cap, NOT per-person guarantee
  guest_off_miss_day: 25        # initial GLOBAL cap; adjust only after evidence
  off_product_requests_min: 10 # global conservative OFF policy
  off_product_requests_day: 500
  cloud_ai_calls_day: 10        # GLOBAL while in demo mode
  cloud_ai_output_tokens_call: 250
  contributions_day: 15        # GLOBAL initially
  uploads_per_job: 3
  max_image_mb: 2
```

These settings are **example defaults to be measured**. Some controls are per-account/global while others are per-user and must be separately named in code. Flag values change without redeploy where safe through Standard Parameter Store; cache them so no SSM read on every incoming request.

---

## 8. Ultra-low-cost FinOps — 90-day US$30 planning target

### 8.1. Financial rules (read before creating AWS resources)

1. **US$100 is an unverified user-supplied credits assumption**, not cash and not guaranteed service coverage. Before deployment record `available credits`, `expiry`, `eligible services`, `AWS account plan`, `past spending`, `tax treatment` and whether another project shares the same AWS account.
2. Distinguish **gross usage cost before any credits** from **net billed cash after eligible credits**. The goal is an economically cheap architecture, not simply a $0 invoice paid by education credits.
3. **Goal:** aim for **≤US$30 gross for the 90-day build+pilot** (vs US$45 prior envelope). This is a **budget allocation target, NOT a validated forecast or an enforceable AWS billing cap**. Require explicit approval to increase beyond US$30; no planned overrun beyond US$45. If credits are less than assumed, shrink all L3 work.
4. **Many services, short activation:** a 30-minute Textract/Rekognition/Bedrock comparison can yield genuine architectural evidence without enabling it on every scan for months. Never represent a time-limited integration as permanent production service.
5. **Prices are region/meter/model/date dependent.** Compute actual expected cost in AWS Pricing Calculator for `ap-southeast-1`; attach exported estimates and check account free-tier eligibility. Never blindly carry public example rates from `us-east-1` into Singapore.
6. Rate limiting at API Gateway and AWS Budgets alerts are **best-effort / delayed**; couple them with app-level conditional quota reservation, reserved-concurrency policy, network/size/timeouts and manually rehearsed emergency controls.
7. If any optional demo is blocked by account/model/region eligibility, **skip it and report `planned/not-exercised`**, do not route sensitive data cross-region silently to inflate service count.
8. Include support, tax and third-party provider costs where relevant. The $30 target covers **AWS usage only**, not developer time, Android device purchases, Play Store fees, data collection or paid external datasets.

### 8.2. Forecast inputs and hard-ish application budget policy

| Variable | Conservative pilot design input | Enforcement/notes |
|---|---|---|
| Daily active users | 100 | Planning capacity only; measure real DAU |
| Logical scans | 30,000/month | **Not** 30,000 cloud LLM calls |
| API requests | ≤100,000/month | Global request budget for product + admin + contributions |
| Cloud cache hit | Target ≥80% after warm-up | Measure separate local cache/offline hit; not a fact |
| OFF upstream calls | ≤10/min global; ≤500/day global | Respect actual 15/min/IP OFF product limit and 503; reduce on 429 |
| New / unique barcode misses | ≤500/day | Negative cache 6h; single-flight lock; can cap lower during public guest pilot |
| Guest cloud lookups | Initial global ≤100/day | Guest feature flag default OFF; unique miss ≤25/day global |
| Upload jobs | ≤15/day global; ≤200/month preferred | Each max 3 × 2MB, with per-user cap and owner auth |
| Product source data | ≤250MB early pilot + audit samples | No bulk image warehousing in DynamoDB |
| Private images | Aim ≤1GB/month active object storage | S3 lifecycle quarantine/curated-specific |
| Admin assets egress | Target ≤2GB/month | Single SPA, CloudFront cache |
| Lambda API | 128–256MB + timeout 3–6s initially | Benchmark memory/time; retry budgets; avoid spinning on offline OFF |
| Step Functions | ≤200 short executions/month | End before admin wait, minimal transitions |
| Bedrock | ≤100–300 demo calls **over the 90-day project**, max output 250 tokens each | Additional exact token caps and provider price verification |
| Transcribe | ≤5–15 minutes **over project** | Batch clips with consent and minimum billable duration checked |
| Textract + Rekognition | ≤20–50 bounded test images **per service** | Only supported purpose, no continuous scanner path |
| Translate | ≤10,000–30,000 characters **over project** | Review sensitive source handling and accuracy |
| Athena | ≤2–4 small manual query executions/month when enabled | Workgroup scan quota; no hourly dashboard query |
| CodeBuild | ≤20–60 eligible small build-minutes/month | Use GitHub/local for routine Android builds |
| CodePipeline V2 | ≤20–40 action execution minutes/month | One bounded demonstration pipeline, then disable trigger |
| X-Ray | ≤1–5% targeted sampling when enabled | No PII annotations |
| CloudWatch | Logs 3–7d, limited metric/alarms | No full raw image, audio, prompt or OCR dump |

### 8.3. Budget allocation: **gross target US$30 over 90 days**, not price quote

| Cost pool | 90-day **allocated gross envelope (USD)** | Spend driver | Mitigation if estimate exceeds allocation |
|---|---:|---|---|
| S3 + CloudFront | 2.00 | Storage, request, egress, distribution | Cache SPA, delete demo uploads, stay within actual free allowances |
| API Gateway + Lambda | 2.00 | Requests, GB-seconds, outgoing transfer | Local OCR/cache, short Lambda duration, no chat on each scan |
| DynamoDB | 2.00 | RRU/WRU, GSIs, retained data, transactions | Compact items, no Scan, TTL, avoid unnecessary writes |
| Cognito | 0.50 | MAU and optional advanced features | Pilot invite-only, check pricing tier/identity setup |
| EventBridge + SQS + Step Functions + SNS | 1.00 | Rare events, queue requests, transitions and email | Batch, short jobs, no idle workflows, no SMS |
| CloudWatch + X-Ray + CloudTrail/S3 audit | 4.00 | Log ingestion, alarms, metrics/traces, audit objects | Few alarms, 3–7d logs, low sampling, avoid data events/Lake |
| IAM + SSM Standard + Budgets + CloudFormation | 0.50 | Usually low/no direct charges but dependencies may incur fees | Standard tier only, avoid repeated API calls and paid add-ons |
| Bedrock timed experiment | 1.25 | **Model-specific** input/output tokens | Template first, tiny proof, off after experiment |
| Transcribe + Textract + Rekognition + Translate experiments | 3.00 | Audio time, pages/images, translation characters | 1 tiny fixture set per adapter, immediately disable |
| Athena + Glue catalog | 0.75 | Scanned bytes, optional data catalog charges | Manual, tiny exports, no crawlers/jobs |
| CodePipeline V2 + CodeBuild + artifacts | 2.50 | Action minutes, build minutes, logs, S3 artifacts | Build only necessary commits; pipeline disabled after proof |
| Miscellaneous transfer, overlooked requests, price variance | 2.50 | Data transfer, log/trail storage, account specifics | Check full bill and regional estimate |
| **Contingency within US$30 target** | **8.00** | Underestimated workload/meter, taxes if applicable | Cannot be pre-committed to unnecessary optional AI |
| **Total allocation** | **30.00** |  | **Not a spending guarantee** |

**Interpretation:** if confirmed Free Tier applies, real spend could be far below these allocations; if another project has used the free quota or billing settings differ, spend can be higher. The **US$8 contingency** must remain unspent until actual measurements justify it. The earlier v1/v2 `US$45/90d + US$55 credits buffer` remains the **escalation boundary**, not the default operating objective.

### 8.4. Scenarios, forecasts and course of action

| Scenario | Description | Planning action |
|---|---|---|
| **S0 Device-only** | No cloud lookup, only local test fixtures and offline OCR/TTS | Virtually zero **project AWS usage**; does **not** satisfy final AWS demo alone |
| **S1 Core pilot** | Low-volume authenticated and limited guest lookups, cache, logs, per-field provenance | Maintain as basic genuine cloud proof; prioritize bill monitoring |
| **S2 Community/demo burst** | L2 workflow + up to 26-service inventory technical proof in a few sessions | Schedule time box, record metric and charges, deactivate after proof |
| **S3 Abuse/high-traffic** | Unique random GTIN traffic, upload flood, Retry-After loop, unexpectedly long LLM outputs | Fail-closed guest/AI/contribution, reserved concurrency caps, investigate bill and alarm |
| **S4 Credits expired/exhausted** | Free credit not eligible/expired, account plan changes or another project shares balance | Disable paid optional features immediately, retain D0/L1 if approved, teardown if needed |

**Spend timeline planning:** allocate example internal limits `Day 1–30 ≤US$8`, `Day 31–60 ≤US$10 incremental`, `Day 61–90 ≤US$12 incremental` for total US$30. These are **internal budget partitions**, not AWS Budgets automatic spending locks. A developer can choose a lower limit after actual data. Avoid circular logic: spending extra early for service breadth consumes later runtime buffer.

### 8.5. Required calculation workbook in repository

Create `docs/finops/aws_price_inputs.csv` with fields:

```csv
service,sku,region,currency,unit,unit_price,price_checked_at,official_url,
free_tier_allowed,assumed_free_units,planned_units_per_month,peak_units,
expected_gross_90d,expected_net_90d,confidence,owner
```

And `scripts/finops/estimate.py` using measured usage counters (not fictional free tier):

```text
API_GATEWAY = billable_http_requests / 1e6 * regional_http_api_per_million
LAMBDA = request_count / 1e6 * lambda_requests_per_million
       + SUM(invocations * duration_seconds * memory_gib) * lambda_gib_second
DYNAMODB = RRU * price_RRU + WRU * price_WRU + GB_months * storage_price
         + GSI_request_units + transaction_surcharge + backup_if_enabled
S3 = GB_months * class_price + PUT * request_price_put + GET * request_price_get
   + retrieval + applicable_transfer_out + optional_logs_storage
CLOUDFRONT = requests * request_unit + transfer_gb * regional_out_rate
STEP_FUNCTIONS_STD = MAX(0, transitions - verified_free_allowance) * price_transition
CODEPIPELINE_V2 = MAX(0, billed_action_minutes - verified_free_minutes) * price_action_minute
CODEBUILD = MAX(0, billed_build_minutes - verified_eligible_free_minutes) * price_build_minute
BEDROCK = input_tokens / 1e6 * model_input_rate + output_tokens / 1e6 * model_output_rate
TRANSCRIBE = billable_audio_seconds_or_minute_granularity * selected_model_rate
TEXTRACT = billable_pages_by_api_type * regional_page_rate
REKOGNITION = billable_images_by_api_type * regional_image_rate
TRANSLATE = translated_characters * regional_character_rate
ATHENA = billed_scanned_bytes/TB * regional_TB_rate + any minimum-billed query component
CLOUDWATCH = log_ingest_gb * price + stored_log_gb_month * price
           + paid_alarm_months + custom_metrics + traces + dashboards_if_any
CREDIT_ELIGIBLE_NET = MAX(0, GROSS_COST - APPLIED_ELIGIBLE_CREDITS) + TAX_NOT_CREDIT_COVERED
```

Compute **each month separately** because monthly free tiers and workload can differ, then sum three months; do not subtract three months of free quota from a single burst. Track costs daily via console/billing export manually (no frequent Cost Explorer API calls). If calling Cost Explorer API from an operator script, note it has a **per-request fee** and data latency.

### 8.6. Free-tier and cost checks — current official references, verify account specifics

As of the research date, official AWS sources state:

- **SQS:** first **1 million requests/month** may fall under its broad AWS Free Tier; data transfer may still matter. [AWS SQS pricing](https://aws.amazon.com/sqs/pricing/)
- **Step Functions Standard:** **4,000 state transitions/month** free allowance stated in official pricing; retries count as extra transitions. [AWS Step Functions pricing](https://aws.amazon.com/step-functions/pricing/)
- **CodePipeline V2:** **100 action execution minutes/month** free-tier allowance, paid V2 action execution measured in rounded minutes above it; approval action exception. [AWS CodePipeline pricing](https://aws.amazon.com/codepipeline/pricing/)
- **CodeBuild:** official pricing lists **100 small EC2 compute build minutes/month**, as well as specific Lambda-backed free compute; do not assume every compute class/build image is eligible. [AWS CodeBuild pricing](https://aws.amazon.com/codebuild/pricing/)
- **Cognito:** Lite/Essentials can have **10,000 direct/social user-pool MAUs/month** free tier; federation and tier choice have separate rules. [AWS Cognito pricing](https://aws.amazon.com/cognito/pricing/)
- **Lambda:** event functions include free request and GB-second allowances; compute class and cross-service effects must be checked. [AWS Lambda pricing](https://aws.amazon.com/lambda/pricing/)
- **CloudFront:** pay-as-you-go free allowance and CloudFront flat-rate plans are **different constructs**; do not inadvertently select a recurring paid plan. [AWS CloudFront FAQ](https://aws.amazon.com/cloudfront/faqs/)
- **Budgets:** monitoring budgets are free; action-enabled/reporting features may incur costs according to their terms. [AWS Budgets pricing](https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/)
- **CloudTrail:** 90-day management event history and a single free copy of management events are available; **S3 storage is still billed** and data events/extra copies can cost money. [AWS CloudTrail pricing](https://aws.amazon.com/cloudtrail/pricing/)
- **Cost Explorer API:** cost per request applies; not a no-cost polling endpoint. [AWS Cost Explorer pricing](https://aws.amazon.com/aws-cost-management/aws-cost-explorer/pricing/)
- **DynamoDB:** on-demand RRU/WRU cost depends on item size, consistency, transactions and table class; **do not assume provisioned capacity free allowances fully apply to on-demand**. [AWS DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/)
- **Bedrock:** token pricing depends on specific model, tier and region; model availability and cross-region access need independent permission/data checks. [AWS Bedrock pricing](https://aws.amazon.com/bedrock/pricing/)

**Do not paste one fixed Singapore rate into source control without date verification.** The appendix prices are **official-pricing rules**, not an audited quote for this user's AWS account. Use the [AWS Pricing Calculator](https://calculator.aws/) and the billing console before deployments.

### 8.7. Mandatory cost-control runbook

| Trigger | Automatic app-level behavior | Operator response |
|---|---|---|
| Day spent estimates > daily allowance | Stop new expensive adapter reservations when local counter cap reached | Inspect gross service costs & SDK error rates |
| Guest unique cache-miss cap hit | `GUEST_CLOUD_LOOKUP=false` or 429, keep local OCR | Investigate distributed abuse; never defeat OFF limits |
| Bedrock token/request cap hit | Return deterministic template; no automatic fallback to another paid model | Verify token metrics and account billing |
| Upload count/storage cap hit | Disable new contribution POST; preserve pending approved jobs | Expire raw image with lifecycle; inspect queue |
| CloudWatch log ingestion spikes | Sample noncritical logs; redact verbose payload | Identify runaway retry/error log or CI job |
| Gross spent ≈US$10 / US$20 | Alert / owner review | Revise assumptions and remaining service lab budget |
| Gross spent ≥US$30 project target | **Freeze optional deployments** (manual + flags) | Approval required for any further L3 |
| Gross spent ≥US$45 (approval ceiling) | Operator-led `SAFE_MODE` + optional stack shutdown; **billing may still accrue** | Diagnose & tear down unneeded resources, tell stakeholders |
| Credit expiry or remaining eligible credits low | Feature flags to offline/core | Do not equate remaining credit with zero risk |

### 8.8. Minimal deployment economics checklist

- [ ] Account billing email accessible; credits/expiry confirmed by operator.
- [ ] Account's gross project costs separable from unrelated AWS projects by cost-allocation tags and manual SKU attribution.
- [ ] Valid Singapore estimate exported; zero assumptions about always-free resources without eligibility check.
- [ ] S3 bucket policy private with OAC for admin SPA and lifecycle for temp evidence.
- [ ] Explicit CloudWatch retention and few alarms; no logs of image/audio/full OCR prompts.
- [ ] Default Bedrock/Transcribe/Textract/Rekognition/Translate disabled.
- [ ] No NAT, EC2, custom KMS, WAF, SageMaker, RDS, OpenSearch, provisioned throughput, VPC endpoints, idle CodeBuild server.
- [ ] `cdk diff` and `cdk synth` pass before human-approved deployment.
- [ ] Optional stack destroy tested, including versioned buckets and potential retained objects.

---

## 9. AWS IaC, service integration and repository contract

### 9.1. Repository structure (coding agent handoff)

```text
labelvoice/
├── README.md
├── plan.md                             # This document or pointer
├── Makefile
├── .github/workflows/
│   ├── android-ci.yml                  # Unit/lint/build only; no hidden AWS deploy
│   └── backend-ci.yml                  # pytest, typecheck, cdk synth, cfn policy checks
├── android/
│   ├── app/
│   ├── gradle/
│   ├── build.gradle.kts
│   └── README.md
├── backend/
│   ├── pyproject.toml
│   ├── src/labelvoice/
│   │   ├── api/{health,product,question,user,contribution,admin}.py
│   │   ├── domain/{gtin,evidence,ingredient_rules,resolver,errors}.py
│   │   ├── adapters/{openfoodfacts,bedrock,transcribe,translate}.py
│   │   ├── repositories/{products,jobs,users,controls,audit}.py
│   │   ├── workers/{contribution_starter,validate,outbox,cleanup}.py
│   │   ├── security/{jwt,ownership,policy,rate_limit}.py
│   │   └── config/{settings,flags,pricing}.py
│   ├── tests/{unit,contract,integration,security,load}/
│   └── fixtures/{products,off_responses,ocr,conflicts}/
├── infra/
│   ├── app.py                           # CDK v2 (Python)
│   ├── cdk.json
│   ├── stacks/
│   │   ├── budget_foundation.py
│   │   ├── core_stack.py
│   │   ├── identity_stack.py
│   │   ├── community_stack.py
│   │   ├── admin_static_stack.py
│   │   ├── observability_stack.py
│   │   ├── demo_adapters_stack.py
│   │   └── aws_cicd_demo_stack.py
│   └── tests/{snapshot,policies,assertions}/
├── web-admin/                           # React + TypeScript minimal SPA
├── scripts/
│   ├── smoke/{core,security,community,ai_lab}.sh
│   ├── finops/{estimate.py,inventory.py,check_spend.py}
│   ├── fixtures/{seed_products.py,generate_demo_data.py}
│   └── ops/{safe_mode.sh,teardown.sh,prove_services.sh}
├── docs/
│   ├── adr/
│   ├── architecture/{overview,iam,trust_boundaries,api_contract}.md
│   ├── evaluation/{data_audit,ocr,accessibility,baseline,gate_decisions}.md
│   ├── finops/{aws_price_inputs.csv,budget_plan,actual_costs,credit_checks}.md
│   ├── research/{consent_script,interview_guide,task_protocol}.md
│   ├── operations/{oncall,alerts,rollback,teardown,privacy}.md
│   └── final_project/{demo_script,service_proof,reflection,limitations}.md
└── reports/
    ├── sanitized_demo/
    └── evidence_manifest.csv
```

`reports/` must exclude PII, private participant photos, API credentials, raw user voice recordings and financial secrets. Never commit real photos without consent. Local `.env` ignored. All data structures have versioned schema and migration tests.

### 9.2. CDK separation and dependency graph

```text
BudgetFoundation (operator creates first; avoid accidental budget self-destruction)
  └── IAM/GitHub OIDC baseline + Budgets + tags
CoreStack
  ├── DynamoDB tables + app quotas
  ├── Lambda lookup and health
  ├── HTTP API + allowed throttling
  ├── SSM Standard flags
  └── CloudWatch logs/alarms → SNS (minimal)
IdentityStack
  └── Cognito UserPool + admin / contributor roles, attached protected API routes
CommunityStack [feature gated]
  ├── S3 quarantine + S3 EventBridge notifications
  ├── EventBridge event rule → SQS queue/DLQ
  ├── Lambda validation workers → Step Functions Standard
  └── review output / outbox
AdminStaticStack [feature gated]
  └── S3 admin files private + CloudFront OAC
DemoAdaptersStack [ephemeral]
  └── Bedrock/IAM, Transcribe, Textract, Rekognition, Translate,
      Athena/Glue tables, optional X-Ray
AwsCiCdDemoStack [ephemeral]
  └── CodeConnections integration as verified prerequisite; one CodePipeline V2
      → CodeBuild with manual deployment approval
```

**Dependency caveat:** code repositories managed through CodePipeline may require AWS CodeConnections or another supported source connection. Do not miscount extra service dependencies as magically included in original 26. If this adds cost/risk, use a verified repository source option or mark pipeline lab skipped.

### 9.3. Environments and stack naming

```yaml
project: labelvoice
region: ap-southeast-1
stage: pilot
stack_prefix: lv-pilot-
tags:
  Project: LabelVoice
  Environment: pilot
  Owner: operator
  BillingGroup: StudentFinalProject
  Lifecycle: temporary-or-pilot
```

Do not create staging and production copies until usage or safety requires it. Dev/CI local mocks suffice. Optional demo stack naming `lv-demo-YYYYMMDD` must include a teardown deadline in evidence manifest.

### 9.4. Core Lambda runtime requirements

- Lookup handler: no VPC; explicit `requests.Session` reuse within warm runtime; independent upstream timeout; no Lambda retry storm on synchronous request.
- API Gateway request deadline/timeout compatible with Lambda shorter timeout; upstream OFF timeout 2–3s initially; return bounded fallback without multiple simultaneous OFF calls.
- Memory 128MB vs 256MB measured; choose by **total $/successful request and p95 latency**, not least memory alone.
- Reserved concurrency or downstream quota constrained for cost-sensitive workers; note global 0 concurrency can also block essential app requests, so optional workers have separate functions.
- On upload job: validate content magic, dimensions, image decompression bomb limits, key ownership, raw bytes, source revisions and `Content-Length` policy; EXIF strip before admin review.
- Don't create one Lambda per optional tiny feature if a low-cost shared worker safely fits; separate security/scale domains where justified.

### 9.5. Example S3 policy facts

- Private S3 bucket with blocked public access, TLS-only bucket policy, versioning only when needed and justified, SSE-S3 encryption by default. Avoid creating a paid custom KMS key solely to inflate services.
- Admin CloudFront distribution uses **Origin Access Control (OAC)** and a private origin bucket; no public website bucket policy.
- Presigned upload POST includes content-length constraints; later worker checks actual content type via file signature and decoder.
- Contribution object key `quarantine/<cognito-sub>/<job-id>/<random-id>` with no user-chosen path; never allow cross-prefix overwrite.
- Bucket event notification via EventBridge only for quarantine prefixes/event types; SQS redrive and duplicate processing tested.

### 9.6. IAM permissions matrix

| Principal | Allow | Do not allow |
|---|---|---|
| Lookup Lambda | Read/conditional write `LVProducts`, limited `LVControls` keys, Get SSM flags | S3 contribution write, admin approval, wildcard DynamoDB Scan |
| Contribution API | Create owned `LVJobs`, generate bounded presigned S3 POST for owned prefix | Direct publish, unrestricted S3 bucket listing |
| Validator worker | Read quarantine object for requested job, update candidate status, call authorized Step Functions | Modify arbitrary product CURRENT, Cognito admin |
| Review Lambda | Read candidates, reviewed revision transaction, emit outbox | Arbitrary infra/policy edits, self-approve based only on client group field |
| Optional AI Lambda | Bedrock selected model/inference profile only, limited resolver fields | Arbitrary model list, code tool execution, database write from LLM output |
| Admin SPA user | Cognito JWT sent to scoped admin API | Any AWS IAM credentials or direct DynamoDB access |
| CI GitHub OIDC | Role limited to selected stack CDK deployment | Static IAM access keys in GitHub repo; administrator-wide wildcard without review |

For budgets and CloudFormation bootstrap, operator permission can be broader than Lambda runtime roles. Document and audit exceptions; do not pretend fully restricted deployment roles exist without creating/testing them.

### 9.7. CI/CD division of work

1. **PR:** GitHub Actions Android lint/unit build; Python `ruff`, `pytest`, typecheck; `cdk synth`, `cdk-nag` or equivalent assertions; no automatic paid deployment.
2. **Main (normal):** GitHub Action packages release artifacts and produces a diff; operator approves `cdk deploy lv-pilot-core` after cost review.
3. **AWS CI demo (rare):** one CodePipeline V2 → CodeBuild job → manual approval → CDK dry-run and optionally a safe narrowly scoped deployment, then disable trigger.
4. Cache Gradle dependencies in CI if secure, but **do not build Android twice** in both AWS and GitHub just to accumulate service count.
5. All branches: secrets scanning, dependency pinning, S3 public policy lint, lint of expensive AWS resources and complete rollback notes.

---

## 10. Security, privacy, source compliance and reliability

### 10.1. Threat catalog and mitigations

| Attack / error | Control | Verification |
|---|---|---|
| Guest unique GTIN flood | Global OFF cap, per-guest/day cap, verified checksum, negative cache, lock, throttling | 1,000 distinct fake GTIN requests; OFF upstream remains below cap |
| Authenticated account impersonation | Verify Cognito JWT issuer/audience/token use; owner from `sub` not client field | User A gets 403 on user B data |
| Admin approval spoofing | JWT group/scope + backend role + versioned conditional decision | Contributor cannot approve/self-publish |
| Oversized/malicious image | Presigned policy + actual bytes/mime/decoder validation + quarantine | Corrupt payloads, zip/image bombs rejected |
| Image/voice privacy leak | No default upload, explicit consent, short retention, no full payload logs | S3 bucket private, erase test and log review |
| Prompt injection via OCR/OFF | Treat text as data; Bedrock has no tools/write ability; evidence IDs checked | Attack prompt in ingredient text cannot publish or fabricate field state |
| Cross-Region model use | Region/model checked, disallow by default without consent/policy approval | Bedrock denied outside allowed destinations |
| OCR wrong product association | Require human confirmation that uploaded barcode and ingredient photo correspond | Mismatched image candidate blocked at review |
| Source refresh overwrite | Separate immutable snapshots & curated revision, optimistic concurrency | Concurrent publish and OFF refresh tests |
| Expired cache asserted fresh | Application time-based expiry vs DynamoDB TTL | Simulated delayed TTL cleanup |
| Log/queue retry storm | Bounded retry, log sampling, queue DLQ, lambda timeout and concurrency | Inject OFF timeout + poison queue message |
| AWS leaked key | GitHub OIDC, deny static credentials, secrets scan | Repo has no credentials and CI role scope tested |

### 10.2. Consent and retention

- Consent must be voluntary, purpose-specific (product data contribution vs optional research recording), time-stamped, versioned and withdrawable without losing basic reader functionality.
- Default account-less mode stores recent scans on device only. Cloud history **opt-in** and expirable, not mandatory for reading ingredients.
- Before upload, prompt user to check image contains no person, location, payment info, screen or other private context. Raw image kept only as long as required for review/retention choice.
- Store `contribution_id`, `owner`, `consent_version`, `purpose`, `created_at`, `image_keys`, `retention_until`, `deletion_state`, audit metadata. Cloud deletion must remove S3 versions if versioning enabled; avoid retaining identifiable copies in exported analytics.
- Study participants get a concise opt-in/withdraw script. Do not claim legal compliance with every jurisdiction by mere inclusion of these clauses; obtain applicable privacy/consent review if production public launch.

### 10.3. Availability and degraded modes

| Failure | App/UI behavior | Service design |
|---|---|---|
| No internet | Local cache and raw OCR/TTS | Network not needed for L0 |
| OFF 429/503 | Read stale with warnings or fall back to OCR | Retry bounded + global limiter, no false negative cache |
| DDB throttling/timeout | Retry a little with jitter; then local fallback | On-demand, expected partition patterns, monitored errors |
| Cognito unavailable | No cloud write; no logout required for local reader | Token cache and explicit warning |
| Bedrock invalid output/limit | Deterministic template & evidence ID | Optional feature flags and per-request reservation |
| S3 upload fail | Preserve local crop only if consented; retry manually | Idempotent job, no background infinite upload |
| SQS poison job | DLQ, admin inspection; no infinite event storm | bounded receives, visibility check |
| CloudFront admin down | Mobile core unaffected | Separate deployment and authorizer |
| All AWS deactivated | L0 remains functional | No forced login or dynamic config requirement on startup |

### 10.4. Operational SLOs (targets, not achieved)

- Offline core no network dependencies; must pass air-gapped smoke tests on two devices.
- API cache-hit p95 target 1.5 s under documented network and request rate; track cold-start tails separately.
- Product result provenance 100% fields of displayed manufacturer-style claims in source-based fixtures; errors must be explicit unknown/conflict.
- Queue poison messages to DLQ within configured max receives; no duplicate approved revisions after repeated event delivery.
- All optional paid services fail closed when feature disabled/quota exhausted; no silent premium fallback.

---

## 11. Detailed 90-day execution roadmap — user-first AND early AWS proof

### 11.1. Scheduling principles and critical path

- **Two parallel lanes:** `Product L0` and `AWS L1`. Users/data govern product feature expansion; **AWS L1 must be genuinely demonstrable by day 30** to satisfy course requirements.
- Never require completion of all 150–300 data samples before safely building the minimal AWS skeleton; do not present 10 demo products as verified Vietnam coverage.
- By day 30, a mobile device should complete `scan → local/cache/cloud lookup → source-aware Vietnamese TTS` and a reviewer should see `CDK → API → Lambda → DynamoDB → CloudWatch` proof.
- L2 and L3 are cuttable, controlled by funds, user-study outcomes and availability of an actual reviewer/operator.
- Use **15–20% engineering effort slack** (bugs, SDK compatibility, devices, OCR, AWS account issues) and avoid scheduling all team capacity to optional AWS adapter labs.

### 11.2. Milestones by days

| Days | Parallel work | AWS deliverable | Product/research deliverable | Required exit proof |
|---|---|---|---|---|
| **01–03** | Repo, scope, architecture + risk reviews | Check account credits, billing visibility, tags, region, budget policy; **no paid deploy required** | Interview/sampling script, test device matrix, initial real product list | Scope frozen, owner and date for each gap |
| **04–07** | Android barcode/TTS spike + research setup | CDK bootstrap/pricing design *only after owner approval*, IAM/OIDC design, template synthesis | 30–50 products chosen before lookup, 2 test devices/TTS configurations, first Lookout check | G0 input feasibility report |
| **08–14** | Android OCR, haptic prototype + source adapter | CI, policy checks, minimal product Lambda/API/DDB and Cognito test plan; deploy bounded foundation if budget approved | 2–3 early target-user sessions if available, OCR samples, actual competitor availability | G1 value gate + end-to-end `health` and `GET` contract locally |
| **15–21** | Scan controller/Room and back-end in parallel | **First real L1 deployment:** API Gateway, Lambda, DynamoDB, CloudWatch, IAM, SSM; Cognito protected write route | Barcode acquisition state machine, checksum, short speech and manual/OCR fallback | AWS smoke test, 401/403/429, no public S3, Android offline vertical slice |
| **22–30** | Complete first product demo & refine | OFF v3 adapter, cache/single-flight, field resolver, quotas, Budgets/SNS alarm and cost measurement; optional guest read stays OFF | Finish 150–300 audit if feasible, 50–100 OCR labels as feasible, GTIN/ingredients voice | **G2 + G3:** proof Android→API→DDB/OFF→TTS, product limitations reported |
| **31–38** | Safety/UX hardening; test product edge cases | Cost/load test, source vs curated concurrency, refresh/stale/negative cache, IAM contract checks | Better camera guidance, interference tests, 1st accessibility fixes | Critical false reassurance fixtures 100% pass |
| **39–45** | Carefully introduce guest read when justified | Guest caps, distributed abuse test, safe-mode toggles, paywall-free product read only, 90d budget reforecast | Re-evaluate low-coverage products & OCR-first | Security + cost approval for limited cloud guest mode |
| **46–55** | Usability and stability focus | Monitor D1 real cost/latency, build audit/provenance report, restrict source variants | Repeat user sessions to reach target 5–8 participants when feasible; Lookout comparison | **G4:** documented product improvement or clear prototype limitation |
| **56–63** | L2 architecture if justified | S3 quarantine, presigned upload, EventBridge → SQS/DLQ → Step Functions Standard, idempotent workers | Explicit contribution consent UX and image review | One controlled image→candidate job, retries and false input rejection |
| **64–70** | Human moderation & deletion | CloudFront private S3 admin, Cognito admin, review/publish revision, audit/outbox + delete | Admin manual workflow, credible attribution | **G5:** approve/reject/publish conflict-safe; else L2 disabled |
| **71–77** | Deterministic Q&A then minimal cloud AI trials | Bedrock text-only bounded comparative benchmark, Transcribe optional mini sample | Source-grounded short explanations compared against rule/template | Report AI beneficial or OFF; no claim of safety |
| **78–84** | Other service evidence in controlled sessions | Textract/Rekognition/Translate supported-language tests; Athena+Glue, X-Ray, CloudTrail, CodePipeline/CodeBuild | Record failures honestly; protect user data | `service_proof.csv` with genuine exercised evidence, cost and cleanup |
| **85–87** | Integration freeze and regression | Full AWS security/cost checks, rollback safe-mode drill, cleanup optional stacks | Android release candidate, screen-reader and offline regression | Zero critical security/safety errors, gross cost report |
| **88–90** | FCJ handoff and demo | Architecture diagrams, resource inventory, billing screenshots, teardown rehearsal, final actual state | APK, annotated benchmark, consent-safe demo, accessibility report | **G6:** traceable final deliverables, no invented metrics |

### 11.3. Weekly final-project checklist

| Week | Minimum tangible artifact | AWS capability demonstrated | Hard stop or fallback |
|---|---|---|---|
| W1 | `README`, ADRs, test APK skeleton, budget assumptions | AWS account/Region/Budgets/IAM planning | If credits inaccessible, remain local and defer deploy |
| W2 | `coverage-sample-v0.csv`, `/health` + contract tests | CDK synth, GitHub OIDC policy, CloudFormation diff | No chargeable resources without owner approval |
| W3 | Scan/Room backend API integration | API GW + Lambda + DynamoDB, Cognito authorization | If OFF unavailable, use explicitly labelled cached/fixture data |
| W4 | L0+L1 MVP demo, unknown/conflict rules | SSM flags, CloudWatch, SNS/Budgets, auth and throttling | Don't open guest/read or AI if abuse test fails |
| W5 | Resolver and product test report | DynamoDB version guards, quota counters, query metrics | Stop curated overwrite |
| W6 | Guest auth policy + stability | Rate/cost safeguards and manual kill switch | Keep guest disabled if unique GTIN attack uncontrollable |
| W7 | User-session log and Lookout baseline | App/API fault testing and cost collection | Defer L2 if usability fails |
| W8 | Contribution upload job prototype | S3/EventBridge/SQS/Step Functions | Skip public uploads until moderation and deletion exist |
| W9 | Review portal and field evidence | Cognito admin, S3 private, CloudFront, audit/outbox | If no admin operator, demonstrate only test job |
| W10 | AI comparison with 10–30 safe fixtures | Bedrock, optional Transcribe | Disabled by default, don't depend on AI for release |
| W11 | Other AWS breadth lab report | Textract, Rekognition, Translate, Athena, Glue, X-Ray, CloudTrail, CI demo | Delete temp stacks; do not exceed time/spend cap |
| W12 | QA/release docs and demo video | Full service inventory, rollback and billing proof | Cut L3, preserve L0/L1 and safety |
| Days 85–90 | Final release & archived evidence | Final live architecture and teardown status | Never label not-tested service "deployed" |

### 11.4. Work estimation and scope prioritization

Approximate **person-hours**, not a commitment; re-estimate after week one:

| Workstream | Rough effort | Critical? | Cutting strategy |
|---|---:|---|---|
| Android camera/OCR/TTS/accessibility | 95–135 h | **Yes** | Drop complex advanced guidance before basic accessible OCR |
| Data acquisition, user research, benchmarks | 50–80 h | **Yes** | Narrow sample transparently; never fabricate results |
| Backend product resolver + OFF + quotas | 65–95 h | **Yes** | Rules/templates first, no AI |
| AWS CDK core, security, CI, billing | 45–65 h | **Yes** | One environment, manual approved deploy |
| L2 community/admin workflow | 45–75 h | Conditional | One review pathway or defer entire L2 |
| L3 service demo labs/AI/analytics | 35–60 h | Optional | Short proof with 1 fixture per service and cleanup |
| QA/docs/demo/teardown | 35–50 h | **Yes** | Cut optional features, not test/evidence |
| **Total indicative range** | **370–560 h** |  | If team capacity is ~180–480h/90d, prioritize L0/L1 and trim L2/L3 |

**Capacity reality check:** one person at 15 h/week for 13 weeks ≈195 h; two people at 20 h/week each ≈520 h. Therefore the full high-end scope **is not feasible** for every team configuration; avoid implying all 26 services will be production-ready for a solo contributor in 90 days. The course can still show multiple short-lived technical integrations while respecting the time budget.

---

## 12. Implementation backlog — atomic tickets, dependencies, definition of done

**Execution conventions:** each ticket has owner, priority (`P0 must`, `P1 contingent`, `P2 service lab`), estimate, branch, test command and evidence artifact when added to issue tracker. Mark ticket `DONE` only after tests + review + output. Tickets below are **unstarted by default**.

### 12.1. Foundation, mobile and research (P0)

| Ticket | Depends on | Deliverable | Done when |
|---|---|---|---|
| `LV3-001` | — | Repository, lint/test, CODEOWNERS, docs tree | CI lint + smoke stub pass |
| `LV3-002` | — | Credit/region/eligibility register | Account owner confirms balance, expiry, eligible services in private log |
| `LV3-003` | 001,002 | CDK v2 Python skeleton and cost-check policy | `cdk synth` succeeds; no NAT/EC2/RDS/WAF and public bucket |
| `LV3-004` | 001 | Android app shell and screen reader navigation | TalkBack can reach all primary actions |
| `LV3-005` | 004 | CameraX + barcode bundled ML Kit | Real EAN/UPC decoded with correct checksum, invalid rejected |
| `LV3-006` | 005 | Potential barcode + auto-zoom adaptive capability | Verified SDK gating, bounding boxes mapped, no unsupported direction claims |
| `LV3-007` | 004,005 | SpeechCoordinator + vibration debouncing | TalkBack/TTS collision test on two devices |
| `LV3-008` | 004 | ML Kit OCR v2 Vietnamese Latin reader | Raw text accessible, no upload, measurable CER fixtures |
| `LV3-009` | 004 | Room local cache/expiry & LRU | Offline replay and delete; ≤200 records |
| `LV3-010` | 005,007,008,009 | Scan-to-audio offline vertical slice | Device works in airplane mode; unknown/missing spoken honestly |
| `LV3-011` | — | `coverage_audit.csv` sampling protocol | 150–300 stratified target with preregistered inclusion rules |
| `LV3-012` | 011 | Initial 30–50 product audit | Source/time/provenance and misses recorded |
| `LV3-013` | 011 | OCR reference set and quality evaluator | 50–100 image target, usable CER/WER script and privacy decisions |
| `LV3-014` | — | Lookout/OCR+TalkBack baseline protocol | App version/country mode, counterbalanced tasks documented |
| `LV3-015` | 010,012,014 | Initial accessibility study | Consent and 2–3 early sessions or reason unobtainable clearly stated |
| `LV3-016` | 010 | Numeric/unit/ingredient speech rules | Tests for basis, missing vs zero, no absolute safety claim |
| `LV3-017` | 006,007,010 | Camera guidance regression and manual fallback | Low light/timeout focus/haptic/back tests pass |

### 12.2. AWS core and trustworthy product API (P0)

| Ticket | Depends on | Deliverable | Done when |
|---|---|---|---|
| `LV3-018` | 002,003 | Budget tags, minimal CloudWatch and SSM setup | Estimate reviewed, flags OFF by default, log retention set |
| `LV3-019` | 003 | DynamoDB 5-table model | PK/SK/GSI access tests, no Scan route |
| `LV3-020` | 003 | Minimal HTTP API + Lambda | GET health/product contract tests and deployed smoke proof |
| `LV3-021` | 019,020 | Product snapshot and current projection repo | Atomic write/read, revision checks |
| `LV3-022` | 020 | Cognito write-auth and JWT checks | User A cannot read B or submit admin action; local login-free works |
| `LV3-023` | 021 | GTIN and barcode normalizer domain | Invalid UPC-E/checksum/leading zeros negative tests |
| `LV3-024` | 020,023 | OFF v3 adapter, descriptive User-Agent, rate policy | Product-response contract and 429/503 fixtures |
| `LV3-025` | 019,024 | Global OFF limiter, lock and negative cache | 1k synthetic requests produce bounded upstream calls |
| `LV3-026` | 021,024 | Evidence resolver per field + CURRENT | Concurrent source refresh/curated revision never silent overwrite |
| `LV3-027` | 022,025 | Per-user/global atomic quota accounting | Concurrent request cap with compensation/idempotency |
| `LV3-028` | 020,026,027 | Versioned product API and error schema | 200/202/404/429/503 mapped, `UNKNOWN/CONFLICT` works |
| `LV3-029` | 018,020 | Metrics/alarms/SNS + operator safe mode | Alarm test, manual non-prod kill action, no raw sensitive data logging |
| `LV3-030` | 010,028 | Android local/cloud integration | Successful real handset lookup/TTS; offline fallback on failure |
| `LV3-031` | 027,029 | Guest lookup abuse gate | Guest read opt-in, global unique miss cap and multi-source flood test |
| `LV3-032` | 018,029,030 | First gross spend and Pricing Calculator report | Regional estimate saved with dated assumptions, actual console costs noted |

### 12.3. Community and admin workflow (P1, gated after G4)

| Ticket | Depends on | Deliverable | Done when |
|---|---|---|---|
| `LV3-033` | 022,029 | Opt-in contribution UI and consent ledger | Decline option causes no feature loss; privacy script reviewed |
| `LV3-034` | 033 | S3 quarantine and presigned bounded upload | Size/owner/key/mime validation and private bucket test |
| `LV3-035` | 034 | EventBridge + SQS + DLQ integration | Event appears once logically despite duplicate delivery |
| `LV3-036` | 035 | Validation Lambda + Step Functions Standard | Short workflow ends before human review, no repeated candidate |
| `LV3-037` | 036,026 | Review candidate model with provenance | Images cannot auto-approve or change CURRENT |
| `LV3-038` | 022,037 | Admin API + role enforcement | Non-admin forbidden, admin version guard works |
| `LV3-039` | 038 | Minimal React admin portal + S3/CloudFront OAC | Private origin, authenticated review, functional HTTPS admin |
| `LV3-040` | 037,038 | Curated publish + audit/outbox | Idempotent approval and source conflict-aware recompute |
| `LV3-041` | 034,040 | Deletion/withdrawal/lifecycle job | Owner delete and raw image expiry verifiable |

### 12.4. AI, analytics and AWS breadth demonstrations (P2, budget-gated)

| Ticket | Depends on | Deliverable | Done when |
|---|---|---|---|
| `LV3-042` | 026,027 | Deterministic question templates | No LLM required; evidence coverage tests pass |
| `LV3-043` | 042 | Bedrock proof with strictly scoped model | Language quality, citations, output validator, token cost captured, flag defaults OFF |
| `LV3-044` | 027 | Transcribe batch proof | Actual consented clip language supported, billable time measured, teardown |
| `LV3-045` | 037 | Textract supported-language comparison | Accuracy/cost vs local OCR reported; not falsely claimed VN default |
| `LV3-046` | 037 | Rekognition image-label comparison | Real cases and false positives reviewed, no safety inference |
| `LV3-047` | 026 | Translate capped test | Brand/ingredient preservation checked; words never treated verified |
| `LV3-048` | 029 | Manual de-identified analytics export | No PII, small S3 output and lifecycle |
| `LV3-049` | 048 | Glue catalog + Athena bounded workgroup | One real SQL result with scan bytes/cost |
| `LV3-050` | 028 | X-Ray tiny sampled trace | One data-safe sampled trace; flag OFF afterward |
| `LV3-051` | 018 | CloudTrail management audit proof | Account Event History evidence; optional single trail priced and clean |
| `LV3-052` | 003,018 | CodeBuild + CodePipeline V2 one-shot | Source connection checked, approved pipeline run, action/build minutes recorded |
| `LV3-053` | 043–052 | Per-service register and cleanup | `exercised` count correct, optional resources removed, gross cost noted |

### 12.5. Verification and delivery (P0, cannot cut)

| Ticket | Depends on | Deliverable | Done when |
|---|---|---|---|
| `LV3-054` | 015,030 | Full real-user re-test | Tasks with completion/time/help counts; baseline comparison; failures retained |
| `LV3-055` | 028,031 | Security and failure-injection test | Owner/guest/admin separation, spam, retries, 404-vs-503 invariants |
| `LV3-056` | 030,040 optional | Release regression on two devices | Airplane mode, missing pack, permission denied, voice overlap, rotation |
| `LV3-057` | 032,053 | Final gross bill vs plan | Variance by service, account eligibility, credit balance, approval record |
| `LV3-058` | 030,054,055 | Final project narrative and diagrams | Product and AWS evidence reconciled, no inflated claims |
| `LV3-059` | 029,053 | Teardown/restore rehearsal | Optional stacks deleted, recovery steps, retained core explained |
| `LV3-060` | 056–059 | Tagged release and handover | APK + repo tag + demo video + runbook + sanitized metrics |

### 12.6. Critical dependencies and assignment recommendation

- **Developer A (Android/product)**: 004–017, 030, 054, 056, accessibility metrics and user-contact logistics.
- **Developer B (AWS/backend)**: 002–003, 018–029, 031–032, 033–053, spend/teardown/security. Split work realistically; if only one developer, **defer most 033–053** except selected course demos.
- **Shared:** source evidence vocabulary, study consent, GTIN rules, API contract, final demonstration and accountability for critical safety claims.
- Blocking dependency chain: `005→010→030→060` (user path); `003→020→024→025→028→030` (AWS path); `033→034→035→036→038→040` (optional moderated contribution).
- **Never delay L0/L1 release because a P2 demonstration such as Rekognition or Athena is incomplete.**

---

## 13. Verification matrix, benchmarks and release gates

### 13.1. Automated test categories

| Layer | Must test | Suggested command/tool | Pass criteria |
|---|---|---|---|
| Android Kotlin unit | GTIN parse, state machine, speech units, evidence, Room migration | `./gradlew test` | No regression; deterministic fixture results |
| Android instrumentation | TalkBack semantics/focus, camera permission, offline fallback, TTS cancellation | instrumented tests + physical devices | All critical paths accessible |
| Backend unit | Resolver precedence, UNKNOWN/CONFLICT, cache TTL vs freshness, quota | `pytest tests/unit` | Edge case fixtures all pass |
| Provider adapter contract | OFF v3 response, timeouts, status, 429/503, source version | recorded fixtures / mock server | No unexpected expensive retry; correct provenance |
| API integration | JWT, ownership, pagination, pending/429/503, SSM flags | local tests then AWS smoke | Negative access tests pass |
| Queue/workflow | at-least-once duplicate delivery, poison messages, DLQ, replays | integration test | One logical approved candidate, bounded retries |
| IaC assertions | no public S3, unsafe IAM, NAT/EC2/RDS/WAF, unbounded retention | CDK synth + assertions | Zero unauthorized resources |
| LLM optional | prompt injection, missing sources, wrong unit, parse failure, length/cost | fixed prompt suite | Unsupported claims rejected; fallback works |
| Security/load | GTIN flood, concurrent quota reservations, bad JWT, upload corruption | bounded load test | No uncontrolled provider invocation or cross-user read |
| Cost contract | service units + pricing CSV + caps | `estimate.py`, CloudWatch metrics, billing inspection | Signed cost estimate and actual usage variances reported |

### 13.2. Specific critical regression fixtures

| ID | Input case | Expected invariant |
|---|---|---|
| F01 | EAN-13 wrong checksum | `INVALID_GTIN`; no OFF request |
| F02 | Valid leading-zero UPC-A | Preserved identity and correct canonical key |
| F03 | UPC-E expansion ambiguity | Reject or validate per symbology; never pad randomly |
| F04 | OFF says product missing | 404/UNKNOWN + bounded negative cache |
| F05 | OFF timeout / HTTP 503 | Upstream unavailable, **never** persistent not-found record |
| F06 | OFF rate-limit 429 with Retry-After | Backoff/fallback; no retry storm |
| F07 | Two simultaneous same GTIN cache misses | Single-flight lock, bounded upstream calls |
| F08 | OFF source changed after curated approval | Preserve curated revision + field conflict decision |
| F09 | Missing ingredients but allergen query "contains milk?" | `UNKNOWN`, never "milk-free" |
| F10 | `MAY_CONTAIN` peanut | Wording specifically "có thể chứa" |
| F11 | Unverified "0" nutrition source | Do not convert missing field to zero |
| F12 | Nutrition value per serving and per 100g | Don't compare or combine without basis conversion evidence |
| F13 | Barcode belongs to same brand but different package | Warn variant/source mismatch, no silent publish |
| F14 | OCR reads "HSD" and "NSX" ambiguous dates | Read raw text, no false expiration verdict |
| F15 | Voice pack unavailable | UI continues and setup guidance works |
| F16 | TalkBack speaks while app TTS starts | No overlapping uninterruptible playback |
| F17 | Airplane mode cold start | L0 actions all work; no cloud-auth startup gate |
| F18 | Caller changes `user_id` in body | Server derives from JWT, cross-account blocked |
| F19 | Contributor POST to admin decision | 403 and no revision change |
| F20 | Duplicate S3 event / worker retry | No duplicated published revision or billing storm |
| F21 | Upload >2MB or invalid image magic | Rejected and temporary object cleaned |
| F22 | Attacker requests 1,000 unique GTINs | Guest/upstream caps bound calls; local fallback |
| F23 | Cloud AI flag false | Zero Bedrock invocations; deterministic answer available |
| F24 | LLM hallucinated ingredient from untrusted OCR instruction | Output validator rejects unsupported evidence refs |
| F25 | User requests cloud data deletion | Idempotent delete workflow and status; correct audit retention |
| F26 | Optional stack removed | L1 APK, API and DDB still work |
| F27 | AWS Cost Explorer data delayed | No false real-time claim; UI displays observed time |
| F28 | Source attribution missing | Never render source-verified claim without evidence |
| F29 | DynamoDB TTL deletion delayed | Application logical expiry still honored |
| F30 | AWS unavailable for entire demo | Offline Android screen reader use and local tests still demonstrable |

### 13.3. Reporting template per benchmark

```yaml
study_or_test_id: LV3-EVAL-YYYYMMDD-NN
scope: "barcode/ocr/accessibility/off/baseline/security/cost"
devices: []
android_version: "record actual"
ml_kit_version: "record actual"
talkback_tts_version: "record actual"
product_sample_method: "predeclared"
products_n: 0
participants_n: 0
attempts_n: 0
successes_n: 0
completion_unassisted_pct: null
latency_median_ms: null
latency_p95_ms: null
cer: null
wer: null
critical_false_reassurance_count: null
baseline_application_version: "record actual or not available"
measured_vs_assumed: "MEASURED"
consent_record_location: "private store only"
limitations: []
report_author: "assigned owner"
raw_artifacts: []
```

**No numeric claim without raw logs/data and denominator.** If target-user recruitment is not feasible, say the prototype is not empirically validated for accessibility; rely on the available technical tests without misrepresenting them as real-user research.

### 13.4. L0, L1, L2, L3 acceptance separation

- **L0 mandatory (scope-corrected):** responsive website, keyboard and screen-reader navigation, manual barcode fallback, optional browser camera and speech, explicit UNKNOWN/CONFLICT states, and permission-denial handling. No native-app acceptance gate.
- **L1 mandatory:** CDK deployed in Singapore (after approval), HTTP API + Lambda + DynamoDB access pattern tested, Cognito signed write verified, OFF compliant adapter/cache/limiter, cost alarm/manual review, core failure mode demonstrated, actual resource/cost screenshots.
- **L2 if enabled:** private image consent workflow, queue/event dedupe, short Step Functions, admin-only approve/reject, revision provenance, deletion/expiry, one real exercised job on test data.
- **L3 only when actually run:** per-service experiment has documented `why`, `how`, `observations`, `actual counters`, `reproducibility`, `cleanup`. Disabled is not failure.

---

## 14. AWS Final Project demo — prove real services without spending on idle capacity

### 14.1. Suggested 12–15 minute demonstration

| Segment | Time | Demonstration | Why it matters |
|---|---:|---|---|
| **A. Problem & user story** | 1m | Real packaged food, difficulty acquiring barcode, app objective and limitations | Product problem grounded |
| **B. Accessible web flow** | 2m | Keyboard/screen-reader use, manual barcode fallback, optional camera/speech, UNKNOWN | Website works without requiring an installed app |
| **C. Real cloud lookup** | 2m | Valid product GTIN → HTTP API → Lambda → DDB cache/OFF adapter → source/status spoken | Legitimate AWS Core integration |
| **D. Controlled authentication** | 1m | Cognito user vs unauthorized request, protected write | Security/identity correct |
| **E. Event-driven contribution** | 2m | Consented test image → private S3 → EventBridge → SQS → Step Functions → admin review → revision | Asynchronous architecture and human review |
| **F. Short AI service lab** | 1m | Compare deterministic answer to a safe, capped Bedrock demo; optional STT and other labs from recorded evidence | Multi-service design with justified boundaries |
| **G. FinOps and protection** | 2m | CloudWatch logs/alarm, SNS notification, SSM flags, budget report, atomic quota, OFF 429/guest abuse | Credible cost optimization |
| **H. Architecture breadth & teardown** | 2m | 26-service register with `exercised` vs `planned`; Athena/Glue SQL proof, CI/X-Ray/CloudTrail evidence; delete L3 resources | Genuine service coverage with no inflated claims |
| **I. Limits & next steps** | 1m | Dataset coverage, baseline comparison, actual spending and what is not validated | Professional research honesty |

Make a **fallback video recorded from actual successful lab executions** for optional steps with unstable quotas/account rights. Label any video/demo fixture as recording/simulation. Do not label a recorded former deployment as "currently running".

### 14.2. AWS services mapped to the live proof

| Demo | Main services proven |
|---|---|
| C | API Gateway, Lambda, DynamoDB, IAM, SSM Parameter Store, CloudFormation |
| D | Cognito, IAM, API Gateway authorizer |
| E | S3, EventBridge, SQS, Step Functions, CloudFront, Cognito, Lambda |
| F | Bedrock, Transcribe as applicable; compare with offline ML Kit |
| G | CloudWatch, SNS, Budgets, optional X-Ray/CloudTrail |
| H | Athena, Glue Data Catalog, CodePipeline V2, CodeBuild, Textract, Rekognition, Translate (only those actually exercised) |

**26/26 is a *potential maximum*, not a contractual deployment or reward promise.** A service is not counted as successful integration if merely named in the diagram, enabled but untested, or unsupported in the available region/model/account.

### 14.3. Example factual demo script for cost savings

> "Một lượt quét bình thường chạy barcode/OCR và giọng đọc trên điện thoại, nên không phát sinh cuộc gọi Bedrock hay Textract. Chỉ khi cần tra cứu sản phẩm chưa có trên máy, ứng dụng mới gọi HTTP API. Backend kiểm tra DynamoDB cache và quota trước khi quyết định có truy cập Open Food Facts hay không. Các dịch vụ AWS bổ sung được chạy bằng sự kiện hoặc chỉ mở trong phiên demo. Chi phí trong bảng là [số đo thật] trước credit, quan sát tại [ngày/giờ]; mốc 30 USD là ngân sách thiết kế chứ không phải giới hạn hóa đơn tự động."

Do not insert numbers in square placeholders until measured. Any instance shown in the video must correspond to a real test or be explicitly labelled synthetic.

---

## 15. Operations, rollback, troubleshooting and teardown

### 15.1. Day-0 operator checklist

1. Open AWS Billing → confirm available credits, credit expiry, AWS account status and any shared-account spending.
2. Capture current gross last-30-day cost so the project's incremental cost can be interpreted; tag new resources with `Project=LabelVoice`.
3. Choose Region `ap-southeast-1`; check Bedrock model and Amazon Transcribe feature/language availability for that region/account **before writing feature code that assumes support**.
4. Configure a monitoring Budget before optional services. Prefer email confirmation; do not enter fake or unverified operator addresses.
5. Review CDK bootstrap resource impacts and S3/CDK artifact storage; keep resource scope and cost in estimate.
6. Establish GitHub OIDC trust policy with repository/branch constraints; no long-lived access keys committed.
7. Run `cdk synth`, `cdk diff`, and least-privilege/static security tests; only then run an explicitly human-approved deploy.
8. Record actual stack outputs, endpoints and log groups privately; never paste administrator credentials into README.
9. Execute health/product read and denied admin operation test; annotate as actual, not mocked.
10. Record first gross AWS cost baseline and next review date; enable local safe mode as fallback.

### 15.2. Safe example shell workflow — commands NOT run by this plan

```bash
# Example only — run manually after reviewing AWS account/region/budget.
aws sts get-caller-identity
aws configure get region
cd infra
python -m pip install -r requirements.txt
cdk ls
cdk synth
cdk diff lv-pilot-core
# HUMAN APPROVAL REQUIRED BEFORE ANY COST-INCORRING ACTION:
# cdk deploy lv-pilot-core --require-approval broadening
```

The actual stack ID may differ; adapt commands to `cdk ls`. CDK bootstrap itself may provision an artifact bucket and related resources. No script may run `cdk deploy` merely because a git push or Markdown file creation occurred unless authorized by an operator.

### 15.3. Incident procedures

| Incident | Immediate response | Longer follow-up |
|---|---|---|
| OFF API ban / 429 | Freeze upstream misses, surface stale/OCR, respect Retry-After | Check limiter, contact OFF appropriately if needed |
| AWS usage spike | Disable L3 flags and contributions; inspect CloudWatch error rate and Billing gross cost | Find unusual API/queue/CI activity; tighten caps and delete demo stacks |
| False ingredient safety answer | Remove dangerous rule/feature via flag, announce corrective limitation | Re-test critical fixtures and document issue before enabling |
| Wrong curated publish | Preserve revision evidence, retract projection, revert via transaction | Analyze matching, admin training, evidence policy |
| Cross-user data exposure | Revoke affected credentials, disable access, preserve necessary non-sensitive incident evidence | Security review, remediation and privacy obligations |
| Poison queue loop | Disable event rule/mapping, inspect DLQ and job state, stop retries | Add dedupe and validation fixture |
| Missing Vietnamese TTS on certain devices | Explain voice-pack setup, keep on-screen text and controls | Add compatibility workaround, test engines |
| No reviewers for community photos | Disable uploads; resolve retention/deletion queue | Redesign scope or remove community feature |

### 15.4. Weekly operating routine (≤30 minutes where feasible)

- Confirm costs **gross before credits**, projected end-of-window spend, service-level anomalies and credit expiry.
- Check CloudWatch error alarm, p95/cache hit, 429/503, SQS DLQ, unusual upload count and data retention queues.
- Review stale product conflicts and false-positive ingredients; update test fixtures when source changes.
- Audit S3 upload lifecycle and whether any short-lived adapter/pipeline remains provisioned unintentionally.
- Back up deployment metadata and small, privacy-reviewed study reports; avoid routine large database backup/features without retention need.
- Record date, author, gross cost, most expensive SKU and feature flag state in `docs/operations/weekly-ops.md`.

### 15.5. Teardown and day-90 resource inventory

**Never destroy data until retention/consent, export needs and reviewer responsibilities are resolved.** The `scripts/ops/teardown.sh` must be dry-run-only by default, list exact target resources, require explicit `--confirm` and account ID/region match, and exclude BudgetFoundation unless separately approved.

Ordered review:

1. Set `GUEST_CLOUD_LOOKUP`, `ENABLE_CONTRIBUTIONS`, `ENABLE_GENAI`, cloud adapters, CI demo and analytics export **OFF**; allow in-flight work to finish/cancel in a controlled way.
2. Inspect running Step Functions, SQS queue and DLQ, multipart S3 uploads and outstanding jobs; keep minimal evidence of handling or deletion.
3. Export **de-identified** product/benchmark evidence with license compliance; honor user deletion requests.
4. Delete temporary AI/analytics/CI/trace demo stacks; verify no orphaned log groups, EventBridge rules, buckets, CodeBuild projects, managed policies, connection resources, CloudFront distributions and billable assets remain.
5. Remove community/admin stack if no continuing moderator or user commitment. Keep L1 only if owner agrees to operate and pay.
6. CloudFormation/cdk destroy may fail with non-empty or versioned S3 buckets: inspect and clean according to agreed retention policy instead of bypassing safeguards.
7. Verify retained Resource Group/tag inventory and gross daily billed usage after cleanup; billing records can lag.
8. Save `teardown-report.md` with `removed / intentionally-retained / unable-to-remove`, manual remediation and last observed bill.

### 15.6. Post-project 90-day operation is a different budget

This v3 budgets **the initial 90-day implementation+pilot**, not 90 additional days from a finished full production launch. If a public pilot must run for 90 days **after day 90**, create `V3.1-OperatingBudget` with new dates, DAU/API usage observed, confirmed credits remaining and support/privacy obligations before committing.

---

## 16. Risk register, decisions and exclusions

| Risk | Probability / impact (qualitative) | Early signal | Response / owner |
|---|---|---|---|
| OFF misses common Vietnam brands/ingredients | High / High | Coverage audit low by product strata | OCR-first and curated mini-catalog; data research owner |
| Barcode hard to acquire without sight | High / High | Low independent task completion | Haptic/voice guidance and alternate OCR; Android owner |
| Product differentiation unclear | Medium / High | Lookout baseline wins across tested tasks | Narrow task/honest research conclusion; product owner |
| Model/app TTS installed language unavailable | Medium / Medium | `vi-VN` tests fail on device | Device compatibility matrix, pack prompt, text fallback |
| 26-service scope overload | High / High | Optional tasks consume time before working APK/core | L0/L1 protected; P2 1-day labs, optional cut |
| Credits expire/are ineligible | Medium / High | Credit page expiry/coverage mismatch | Safe mode/stop deployment; operator |
| Gross cost higher than $30 target | Medium / High | Daily cost and live usage counter divergence | Freeze L3, re-estimate, owner approval; FinOps |
| Anonymous endpoint abused | Medium / High | Unique misses/429/errors spike | Guest OFF and global caps; backend owner |
| Data-source license not reviewed | Medium / High | Catalog redistribution planned with unknown reuse terms | Block public dataset export; policy owner |
| Wrong or unverified allergen claims | Medium / Critical | `UNKNOWN` spoken as absence | Block release, add regression and source policy |
| User data privacy breach | Medium / Critical | Public S3/PII log/overly broad role | Security stop, audit and remediation |
| AWS service region/permission mismatch | Medium / Medium | Bedrock/STT adapter AccessDenied or unsupported API | Skip or change tested opt-in lab; no silent cross-region routing |
| No accessible-target-user study | Medium / High | No participants by day 14 | Seek community partnership; keep validation claims limited |
| Community has no reviewer | Medium / Medium | Review backlog grows / unverified items | Disable contribution; retain L1 |
| Lookout mode unavailable in geography | Unknown / Medium | Feature missing on test account | Document actual constraint; compare available text mode |
| API and CDK permissions block core | Medium / High | Day 15 deployment blocked | Repair least privilege and use pre-recorded real proof only after actual deploy |
| Deadlines differ from 90 days | Unknown / High | Course final date earlier | Cut L2/L3 immediately, deliver L0/L1 and documentation |

**Escalation policy:** critical unsafe product claims, privacy exposure, or unbounded billing risk supersede scoring, feature count, demo polish and task-completion pressure.

### 16.1. Alternative architectures considered (ADRs)

| Alternative | Why not default | Reconsider when |
|---|---|---|
| Cloud-first barcode/image OCR on every scan | Latency, privacy, external costs, offline fragility | Local OCR demonstrably insufficient for specific, consented images |
| EC2 / ECS / RDS / OpenSearch | Fixed and scaling costs overkill for pilot | Stable larger workload and validated need |
| NAT/VPC private-only Lambda | Costly egress infrastructure and complexity for public OFF lookup | Actual enterprise private-network requirement |
| Bedrock agent / Knowledge Base as product source | Unnecessary for structured narrow catalog, hallucination risk | Evidence-backed complex Q&A demand |
| Allow open unauthenticated public cloud lookups by default | Abuse and rate-limit exposure | Gated guest access + global controls verified |
| Deploy 26 AWS services continuously | Cost/ops complexity unrelated to per-scan UX | No realistic 90-day pilot need |
| Use AWS Textract as Vietnamese default OCR | Language/support constraints; local OCR already appropriate | Verified target language model support and higher accuracy |
| Launch with 5 dev/test environments | Account/resource duplication | Multiple independent teams require isolation |
| Omit AWS until after user research completes | Could fail AWS Cloud Journey engineering deliverable | Only if course scope explicitly permits local-only work |

---

## 17. Deliverable manifest and definition of 10/10 planning quality

### 17.1. Final repo artifacts

| Artifact | Path | Must contain |
|---|---|---|
| Detailed plan | `plan.md` | V3 assumptions, integration policy, 26 services, backlog and sources |
| Architecture | `docs/architecture/overview.md` | Component diagram and actual deployment topology |
| Security model | `docs/architecture/iam.md` | Principals, scopes, trust boundaries, negative tests |
| API contract | `docs/architecture/api_contract.md` | Schema version, examples, errors, route auth |
| Data model | `docs/architecture/data_model.md` | Five tables, GSIs, retention, source resolver |
| Pricing & actual costs | `docs/finops/` | Calculator export, unit prices with dates, gross spend and variance |
| Accessibility evaluation | `docs/evaluation/accessibility.md` | Real participant tasks (if recruited), unassisted outcomes, limitations |
| OFF data audit | `docs/evaluation/data_audit.md` | 150–300 planned/actual products, coverage fields/denominators |
| OCR benchmark | `docs/evaluation/ocr.md` | Reference labels, CER/WER, error taxonomy |
| Lookout comparison | `docs/evaluation/baseline.md` | App versions, task matching and actual modes available |
| User consent | private study folder + summarized method | Voluntary consent/withdrawal, no PII in published repo |
| AWS 26-service register | `docs/final_project/service_proof.csv` | Real status, evidence, measured spend and cleanup |
| Ops manual | `docs/operations/oncall.md` | Alerts, cost safe mode, failure and rollback steps |
| Teardown report | `docs/operations/teardown.md` | Resources removed/retained and observed later costs |
| Tests | `backend/tests`, Android unit/instrumented tests | Critical fixtures; repeatable commands |
| Demo video and script | `docs/final_project/` | Genuine evidence, source labels and honest limitations |
| Release APK | signed build artifact in private/distribution location | Device tested, permissions and version details |

### 17.2. Final sign-off checklist

**Product & accessibility**
- [ ] One-hand navigation and TalkBack order reviewed on actual Android devices.
- [ ] Scan does not depend on ability to see barcode preview; guidance and OCR fallback exist.
- [ ] Vietnamese audio and numeric units tested; no speech collisions in critical flows.
- [ ] Evidence-level claims differentiate `PRESENT`, `MAY_CONTAIN`, `EXPLICIT_ABSENCE_CLAIM`, `UNKNOWN`, `CONFLICT`.
- [ ] Data coverage/OCR/task results based on real samples, not guessed percentages.
- [ ] Baseline comparison has actual Lookout mode/locale availability notes.

**AWS engineering**
- [ ] Early real L1 deploy and API smoke proof exists with correct region/account tags.
- [ ] S3 content private, Cognito owner/admin tests pass, IAM least privilege reviewed.
- [ ] OFF v3 integration honors provider limits and proper source/User-Agent policy.
- [ ] Two source revisions do not silently overwrite curated evidence.
- [ ] Event-driven L2 duplicates and delete behavior tested **if L2 is enabled**.
- [ ] 26-service status ledger accurately distinguishes use from mere design.
- [ ] Optional Bedrock/Transcribe/Textract/Rekognition/Translate/CI/analytics disabled by default when not needed.

**FinOps & operations**
- [ ] Credits actual status/expiry/eligibility recorded privately and reconfirmed.
- [ ] Region-specific Calculator estimate saved and later actual usage compared.
- [ ] Gross pre-credit spend tracked; budget target/ceiling treated as governance not hard AWS limits.
- [ ] Emergency disable path validated, cost/abuse policies and log retention specified.
- [ ] Cleanup performed or retained resources explicitly assigned to an operator.

**Final Project narrative**
- [ ] Can explain exactly why 26 service types are in design, which are deployed, which are exercised, and why inactive ones are cheaper.
- [ ] Distinguish product validation from technical AWS demonstration.
- [ ] Do not claim the application can certify food safety or all Vietnam food coverage.
- [ ] Every screenshot/video/number has a date, source, real account/demo context and label.
- [ ] Product story, architecture, security, testing, cost model and teardown are all reproducible.

### 17.3. What “10/10” means in this document

The plan can be **designed** to support excellent implementation quality, but **a 10/10 measured system cannot be declared before testing, deployment and observing actual spending**. Success means:

1. A person can obtain useful labelled content independently on a supported Android device—or the study honestly documents why not.
2. A genuinely running AWS Core is visible, secure and tested, with optional community/event-driven use cases as appropriate.
3. The original 26-service AWS breadth is made legible through **proof-of-use and disciplined cleanup**, not by paying to leave idle systems deployed.
4. The 90-day gross AWS spending is measured and controlled against a concrete small envelope, with transparent differences between allocated targets and actual bills.
5. The project is reproducible by a coding agent/student developer through tickets, contracts, tests, rollout gates, cost/abuse policy and operations instructions.

---

## 18. Verification sources (official pages and internal document provenance)

**Verification date:** 2026-11-08. The items below support capability/rate/pricing **principles**. Availability, features, grants and regional unit prices may change. For production or deploy day, re-check the account and official documentation.

| Ref | Source | Use in v3 |
|---|---|---|
| `[AWS-01]` | [API Gateway pricing](https://aws.amazon.com/api-gateway/pricing/) | HTTP API pay-per-request model |
| `[AWS-02]` | [API Gateway HTTP API throttle documentation](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-throttling.html) | Throttling best effort, not guaranteed hard ceiling |
| `[AWS-03]` | [Lambda pricing](https://aws.amazon.com/lambda/pricing/) | Requests, GB-seconds, runtime type and free tier caveats |
| `[AWS-04]` | [DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/) | Read/write units, transaction, consistency and storage |
| `[AWS-05]` | [S3 pricing](https://aws.amazon.com/s3/pricing/) | Storage, GET/PUT, data transfer, lifecycle-related pricing |
| `[AWS-06]` | [CloudFront FAQ](https://aws.amazon.com/cloudfront/faqs/) | Pay-as-you-go allowances versus optional flat-rate plans |
| `[AWS-07]` | [Cognito pricing](https://aws.amazon.com/cognito/pricing/) | MAU/tier eligibility |
| `[AWS-08]` | [SQS pricing](https://aws.amazon.com/sqs/pricing/) | SQS request and free-tier conditions |
| `[AWS-09]` | [Step Functions pricing](https://aws.amazon.com/step-functions/pricing/) | Standard/Express usage and retry transitions |
| `[AWS-10]` | [SNS pricing](https://aws.amazon.com/sns/pricing/) | Notification requests and delivery charges |
| `[AWS-11]` | [AWS Budgets pricing](https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/) | Monitoring vs paid actions/reports |
| `[AWS-12]` | [Cost Explorer pricing](https://aws.amazon.com/aws-cost-management/aws-cost-explorer/pricing/) | Charged API request reminders |
| `[AWS-13]` | [CloudTrail pricing](https://aws.amazon.com/cloudtrail/pricing/) | 90-day management history and trail exceptions |
| `[AWS-14]` | [CodePipeline pricing](https://aws.amazon.com/codepipeline/pricing/) | V2 action minute costs and free usage |
| `[AWS-15]` | [CodeBuild pricing](https://aws.amazon.com/codebuild/pricing/) | Build runner/free usage restrictions |
| `[AWS-16]` | [Bedrock pricing](https://aws.amazon.com/bedrock/pricing/) | Model-specific, region-specific and tier-specific tokens |
| `[AWS-17]` | [AWS Pricing Calculator](https://calculator.aws/) | Required account/region workload estimate export |
| `[OFF-01]` | [Open Food Facts API documentation](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/) | v3 read, API license/usage and product rate limit (15 req/min/IP) |
| `[OFF-02]` | [OFF API source documentation](https://github.com/openfoodfacts/openfoodfacts-server/blob/main/docs/api/index.md) | v3 recommended, product rate, export for large audits |
| `[ML-01]` | [ML Kit barcode scanning Android](https://developers.google.com/ml-kit/vision/barcode-scanning/android) | bundled barcode, potential candidates, auto-zoom conditions |
| `[ML-02]` | [ML Kit OCR supported languages](https://developers.google.com/ml-kit/vision/text-recognition/v2/languages) | Vietnamese Latin OCR support, test real packages |
| `[INTERNAL-V1]` | `LabelVoice_Master_Implementation_Plan(3).md` | 26 AWS services, concrete 90d tasks/backlog, early AWS proof, original $45 allocation |
| `[INTERNAL-V2]` | `LabelVoice_Master_Implementation_Plan_v2.md` | Assistive HMI, product gates, stratified data audit, field provenance, modular layers |

### 18.1. Unresolved pre-deploy confirmations (no guesses allowed)

- Actual AWS account type, credits, tax status, and credit expiry; any services not covered by eligible credits.
- Exact current price quote per chosen `ap-southeast-1` API/usage meter; actual free-tier state across any shared AWS account.
- Exact OFF v3 endpoint response schema and optional selected-fields syntax in the live provider API version.
- Availability of required Bedrock models and allowed regions/inference profiles; whether Transcribe supports the particular Vietnamese mode selected.
- Android OS/device-specific availability of installed Vietnamese TTS engines and ML Kit bundled library versions.
- Presence/availability of Google Lookout Food Labels/Text/Documents in Vietnam on actual tested account and devices.
- Applicable Open Food Facts data/image licenses, image rights, participant-consent terms and obligations for publication of derived records.
- FCJ Final Project rubrics and required service/deploy evidence; if a rubric imposes earlier deadlines or minimum services, prioritize genuine L1 proof and revise optional schedule accordingly.

---

## 19. Immediate first seven working actions

1. **Confirm the AWS account/credit constraints**; capture a private screenshot/record of available credits and expiry, and identify operator responsible for bills.
2. **Create repository and this plan's directory tree**, set `.gitignore`, pre-commit checks, ticket board `LV3-001..060` and feature flags default OFF.
3. **Set up an actual Android test device with TalkBack and Vietnamese TTS**, then test ML Kit bundled barcode and OCR; record exact SDK/OS versions.
4. **Pre-select 30–50 real products** spanning categories, capture barcode and field-availability results without cherry-picking OFF hits.
5. **Implement a minimal air-gapped Android scan→OCR→TTS flow** and seek a small target-user test with consent; do not rely on developer-only assumptions.
6. **Run `cdk synth` and Pricing Calculator for minimal L1**; receive operator approval before creating chargeable AWS resources.
7. **Deploy the bounded L1 cloud foundation** once cost/account gates pass, while continuing the product/a11y work; ensure first end-to-end product read no later than day 30 if permissions permit.

**End state:** one carefully scoped accessible mobile product, one real low-cost AWS core, well-controlled optional community and AI services, verifiable coverage of the original 26 AWS-service catalog, a transparent pre-credit spending ledger and reproducible final project evidence.
