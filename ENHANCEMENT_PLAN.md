# Accessible reading and separated AWS handlers

Audience: older Vietnamese adults reading food packaging on a phone.

## Acceptance criteria

- Two prominent starting actions: scan barcode, photograph label. Manual barcode entry remains available without an extra step.
- Large text and slow reading on first visit; explicit saved preferences override defaults.
- A valid barcode in a photo starts one lookup automatically. Uncertain OCR is never automatically spoken as fact.
- Listening to photo text requires neither a barcode nor a confirmation checkbox. Source merging is an optional advanced action.
- Lookup-in-progress responses are retried automatically within a bounded window; cancellation and newer requests cannot show stale results.
- Keyboard access, visible focus, 320/390/768/1024/1440px layouts, touch controls and reduced motion are checked in a real browser.
- Production has separate web, product and speech Lambda functions, separate roles/log groups/concurrency limits, explicit API routes and matching handler allowlists. Trial is a fourth, independent function.
- All browser assets, including OCR workers, WebAssembly and compressed Vietnamese language data, load through the AWS HTTP API without binary corruption or oversized Lambda responses.
- Speech has input limits, shared persistent quotas, a short upstream timeout, optional server-side Google credentials and device-voice fallback. No credentials or speech text are logged or returned in errors.
- Backend behavior, synthesized CloudFormation routing/permissions and browser user journeys pass automated checks.
- Architecture diagram, service inventory and setup instructions match the resulting implementation.

No live AWS deployment or paid Google calls are needed to validate the implementation locally. Real deployment, real speakers/cameras and usability sessions with older adults must be reported separately from automated evidence; zero defects cannot be guaranteed.
