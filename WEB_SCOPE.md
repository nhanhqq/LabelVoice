# LabelVoice web scope

This document is the active product scope. It supersedes mobile-app requirements in
the older master plan.

## Product

LabelVoice is a Vietnamese, responsive website for reading and understanding
packaged-food label information. There is no native app, installable PWA, app-store
release, or Android build in scope.

The website provides:

- Manual barcode entry as the primary path, with checksum validation and leading
  zero preservation.
- Optional browser camera scanning only after an explicit user action. Camera frames
  stay in the browser; typing remains available when the browser lacks
  `BarcodeDetector` or permission is denied.
- Product fields with visible source/evidence state, including `UNKNOWN` and
  `CONFLICT`; missing fields are never presented as proof of absence.
- Optional browser speech, a keyboard path, semantic headings, live status updates,
  visible focus, and reduced-motion styling.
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
5. Speech can be started by the user and stopped/replaced on a later request.
6. At narrow and wide widths the page remains readable without horizontal scroll.
7. Local smoke and unit checks pass; the short AWS smoke deployment is deleted and
   account resources are checked after teardown.

Production readiness also requires real, licensed product data, a deployed domain,
browser/device accessibility review, provider contact details, and a dated cost
review. These items are not asserted complete by the local prototype.
