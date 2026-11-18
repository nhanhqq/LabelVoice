# LabelVoice web scope

This document is the active product scope. It supersedes native mobile-app
requirements in the older master plan. The web client is now installable as a PWA.

## Product

LabelVoice is a Vietnamese, responsive website for reading and understanding
packaged-food label information. The supported client is an installable, responsive
PWA; native app-store releases and Android/iOS packages remain outside the current
scope.

The website provides:

- Two primary actions: scan a barcode or photograph a label. Manual barcode entry
  remains directly available with checksum validation and leading zero preservation.
- Optional browser camera scanning only after an explicit user action. Camera frames
  stay in the browser; typing remains available when the browser lacks
  `BarcodeDetector` or permission is denied.
- Product fields with visible source/evidence state, including `UNKNOWN` and
  `CONFLICT`; missing fields are never presented as proof of absence.
- Large reading text and slow playback by default, with saved preferences and
  field-by-field speech. The
  page also provides keyboard navigation, semantic headings, live status updates,
  visible focus, and reduced-motion styling.
- Side-by-side comparison of two records, preserving field-level source and evidence
  state without ranking products.
- Recent barcode history only after opt-in. The browser stores barcode and timestamp
  only; the page offers a clear action.
- Personal watch phrases can be added and matched against available ingredient,
  allergen, nutrition, and OCR text. The phrase list is session-only unless the user
  opts in to browser storage; individual terms and the complete list can be removed.
  A match is a text search, not an allergen classification or safety conclusion.
- Product results can be exported by user action as a plain-text summary containing
  displayed field values, evidence states, source names, and a clear data limitation.
- On-device Vietnamese OCR from a user-selected label photo. OCR remains unverified,
  can be corrected before display, and never replaces original evidence or goes to the API.
- Installable PWA with a mobile home-screen manifest and a service worker that caches
  only the app shell and same-origin OCR assets. Product responses, health responses,
  selected images, and speech requests remain network-only.
- When cloud speech is not configured, read selected text with the device voice
  without sending that text to the server. When enabled, disclose that selected
  speech text (including OCR text if read aloud) is sent through LabelVoice to Google;
  the source photo stays on the device.
- No account requirement for the local demonstration and no camera/audio upload.

## Data and safety

The included product is synthetic test data only. It must remain visibly labelled
as such and must not be used to imply product coverage. Real product records need a
source, retrieval/review time, applicable license, and field-level evidence. Never
claim that a food is safe, allergy-free, authentic, healthy, or suitable for a
person based on this lookup.

Open Food Facts remains disabled until a project contact address and license/source
handling have been confirmed. AWS test deployments must use synthetic data, have
bounded request controls, and be deleted after verification.

## Acceptance checks

1. A visitor can load the website and use all controls with a keyboard.
2. Valid and invalid barcode inputs produce accurate, understandable feedback.
3. A found synthetic record displays its test-only status and unknown fields.
4. Camera permission is requested only after pressing the camera button; denial
   leaves manual lookup usable, and camera tracks stop on page exit/background.
5. Speech can be started by the user and stopped/replaced; enlarged reading mode
   offers field-by-field speech.
6. Comparison keeps missing or conflicting fields explicit and does not rank products.
7. Recent history is disabled by default, stores only barcode and time after opt-in,
   and can be cleared.
8. OCR assets load from the local server; selected photos are not sent to the API,
   and OCR evidence stays marked unverified.
9. Watch phrases are searched only in available displayed text; no-match and
   unavailable-text states do not imply absence. Browser storage is opt-in and clearable.
10. Export contains field evidence state/source and a limitation statement, and is
    created locally only after the user activates the download.
11. At narrow and wide widths the page remains readable without horizontal scroll.
12. The installed PWA can reopen the cached shell and previously loaded OCR resources
    offline; lookup clearly reports that a network connection is required.
13. With cloud speech disabled, read-aloud uses the device voice without a POST to
    `/v1/speech`; with cloud speech enabled, the disclosure is visible before reading.
14. Local smoke and unit checks pass; the short AWS smoke deployment is deleted and
    account resources are checked after teardown.

Production readiness also requires real, licensed product data, a deployed domain,
browser/device accessibility review, provider contact details, and a dated cost
review. These items are not asserted complete by the local prototype.
