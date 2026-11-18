# Phone and product validation plan

Current status: **not run on a physical phone**. No Android Debug Bridge command,
attached Android device, active local web server, or remote phone-control tool was
available in the workstation check on 18 November 2026. A desktop browser resized to
390 px does not count as phone evidence.

## Make the PWA reachable by a phone

The local server intentionally listens only on `127.0.0.1`, which a phone cannot
reach through the PC's loopback address. Service workers, camera access and PWA
installation also require a secure origin. To use the prepared AWS trial, configure
an authenticated `AWS_PROFILE` and region as described in the README, then run
`scripts/aws_trial.sh phone` from an interactive terminal. After its smoke checks,
it prints an HTTPS URL; open it on the phone and test the site while that terminal
remains open. Press Enter or Ctrl+C there when finished; an automatic 30-minute
timeout also starts deletion of the temporary stack and staging bucket. This
creates billable AWS resources while running; use synthetic test data only. Do not
expose the loopback-only development server directly to the LAN. Install from the
phone browser after the manifest and service worker have loaded.

## Devices and environment to record

Use at least one lower-cost Android phone and one iPhone if iOS support is claimed.
For each, record the exact model, OS, browser/version, available storage, network
type, screen reader/font scaling, and whether the PWA is installed. Include a fresh
install (cold OCR download) and a repeat run (cached OCR assets). Do not upload the
participant's personal label photos to the repository.

## Existing OCR bounds in code

The browser rejects image files larger than 12 MiB. Before recognition, it scales
the OCR canvas to at most 2000 pixels wide and 3000 pixels high, and creates one
Tesseract worker. A result below 75 confidence triggers one grayscale retry on the
same canvas. In the current checkout, the Tesseract core JavaScript file is
4,750,805 bytes and the compressed Vietnamese model is 422,453 bytes. These are
repository file sizes, not measured network transfer sizes, decoded-image memory,
peak OCR memory, or a phone-performance result. Image decoding and Tesseract's
internal buffers still need measurement on physical devices.

## Local desktop observation of the supplied label photo

On 18 November 2026, I opened the supplied La Vie bottle photo in the local app
using Microsoft Edge 157.0.4341.60 on Windows. The JPEG is 2560 × 1180 pixels and
412,551 bytes. In text-reading mode, whole-image OCR took about 8.1 seconds and
returned confidence 42%. Selecting the ingredient/information panel for a second,
warm-worker pass took about 5.1 seconds and returned confidence 54%. Both results
remained below the app's 70% usable-text threshold; the recognized text stayed in
the review draft and was not automatically read aloud or added to product data.

After the on-demand library-loading change, I repeated the same photo in a fresh headless Edge session on the desktop. OCR completed in about 7.1 seconds with confidence 42%, and the transcript remained a review draft. This confirms the local OCR flow still initializes after the loader change. It is a separate run from the earlier 8.1-second observation; both ran on desktop and neither is phone evidence.\n\nThis is evidence that the current app correctly avoids presenting this difficult
curved, reflective, slightly blurred photo as reliable text. It is also evidence
that crop-and-retry alone did not make this sample usable. It is a single desktop
observation, not a phone CPU/memory/battery measurement, a benchmark across cameras,
or evidence that Tesseract works acceptably on mobile. Keep the photo out of source
control; repeat the same task on named low-end Android and iPhone devices and record
both accuracy and latency before claiming phone readiness.

Exploratory local-only variants of page segmentation and grayscale/threshold
preprocessing did not improve the decision: the best non-empty output was still
below threshold at 64%, and one empty result reported 95% confidence. This supports
keeping both the confidence and minimum-recognized-text checks; confidence alone is
not proof that the transcript is usable. No experimental photo or OCR output is
stored in this repository.

## Observed tasks

1. Install/open LabelVoice from the home screen and enable large text.
2. Scan a known barcode, then find a product whose barcode has no source record.
3. Photograph a clear ingredient panel and listen to the recognized text.
4. Photograph a curved, reflective or low-light label; correct or reject uncertain
   OCR and explain why the app does not claim uncertain text as fact.
5. Pause, continue, repeat and stop speech; adjust system font size and voice speed.
6. Repeat OCR offline after the model has been cached; verify that lookup clearly
   explains its network requirement and that private photos are not retained.
7. Deny camera permission, leave the app during OCR/speech, and recover.

Record per task: completion without help, completion with help, time, wrong actions,
OCR output against the package, time to first OCR result, peak memory if the OS can
report it, device heat/battery change, speech intelligibility and participant trust.
Use screen recordings only with informed consent and avoid recording unrelated
personal data.

## Low-user-demand hypothesis

Test this concise value proposition against the participant's current method:

> “Scan a familiar packaged food and hear a short, source-labelled Vietnamese
> summary. Reopen products your household buys again. If data is missing or sources
> disagree, LabelVoice says so.”

The proposed difference from a general-purpose assistant is the repeat GTIN lookup,
visible field provenance/conflicts, a consistent short summary and optional
household history. These are hypotheses; OCR and speech alone do not distinguish
the product from a general assistant.

Ask participants to bring or choose five familiar products, including at least one
unknown barcode. Compare LabelVoice with the method they already use (including
ChatGPT if they choose it). Observe whether they can identify the source, recognize
missing/conflicting data, complete the task with less help, and want to use the
reader again during a later shopping trip. Track task completion, time, assistance,
correction rate, repeat intent and actual return use. A small discovery study can
find usability failures; it cannot establish broad demand or product-market fit.

### Facilitator script

Read this before showing LabelVoice:

> Hôm nay chúng ta đang thử sản phẩm, không phải thử khả năng của cô/chú. Xin hãy
> làm theo cách cô/chú thường làm. Nếu có chỗ khó hiểu, cứ nói thành tiếng; tôi sẽ
> ghi lại và chưa hướng dẫn ngay. Thông tin trên nhãn và kết quả OCR có thể sai hoặc
> thiếu, nên không dùng thử nghiệm này để quyết định một món ăn có an toàn cho sức
> khỏe hay dị ứng hay không. Cô/chú có thể dừng bất cứ lúc nào.

Ask about current behavior before describing the product:

- Lần gần nhất cô/chú khó đọc thành phần trên bao bì là khi nào? Cô/chú đã làm gì?
- Cô/chú thường nhờ ai hoặc dùng công cụ nào để hiểu nhãn? Có thể kể lần gần nhất?
- Điều gì làm cô/chú tin hoặc không tin thông tin đó?
- Cô/chú có quay lại tra cùng một sản phẩm không? Trong hoàn cảnh nào?

For a fair comparison, let each participant choose their usual method. If they want
to compare with ChatGPT, let them use their own prompt and the same product/task; do
not require an account or imply that either tool is preferred. Alternate which method
they try first across sessions. Include one known product, one missing/conflicting
record, one readable label, and one difficult-to-read label. Ask them to explain what
they believe the source and uncertainty indicators mean, without teaching those
indicators first.

After the tasks, ask:

- Cách nào cô/chú sẽ chọn lần tới khi cần đọc nhãn? Vì sao?
- Có thông tin nào khiến cô/chú đổi ý hoặc cần hỏi người khác không?
- Điều gì cần thay đổi để cô/chú tự dùng được mà không cần trợ giúp?
- Cô/chú có muốn dùng lại vào lần mua sắm tới không? Nếu đồng ý, có thể hỏi lại sau
  1–2 tuần xem họ có thực sự quay lại hay không.

Record observed actions and exact points of confusion before asking for opinions.
Do not treat a polite “yes, I would use it” as repeat usage. Keep notes anonymous;
ask separate permission before recording audio/video or following up.

## Exit criteria

Do not mark phone verification complete until the cold and warm OCR results,
permission-denial recovery, offline behavior and audio controls have been observed
on named physical devices. Do not call the product differentiated or validated until
the study evidence supports those claims.
