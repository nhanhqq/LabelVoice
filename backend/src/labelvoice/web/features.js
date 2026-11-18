(() => {
  "use strict";

  const imageInput = document.querySelector("#label-image");
  const imageButton = document.querySelector("#choose-label-image");
  const manualTextButton = document.querySelector("#enter-manual-text");
  const preview = document.querySelector("#label-preview");
  const workspace = document.querySelector("#ocr-workspace");
  const ocrStatus = document.querySelector("#ocr-status");
  const ocrField = document.querySelector("#ocr-field");
  const ocrText = document.querySelector("#ocr-text");
  const draftRegion = document.querySelector("#ocr-draft-region");
  const draftText = document.querySelector("#ocr-draft-text");
  document.querySelector("#use-ocr-draft").addEventListener("click", () => {
    ocrText.value = draftText.textContent || "";
    ocrConfirm.checked = false;
    draftRegion.hidden = true;
    updateApply();renderOcrWatchPreview();ocrText.focus();
    ocrStatus.textContent = "Bản chép đã ở trong ô. Hãy sửa những chữ sai theo nhãn trước khi dùng.";
  });
  const listenLabelText = document.querySelector("#listen-label-text");
  document.querySelector("#quick-label-photo").addEventListener("click", () => imageButton.click());
  listenLabelText.addEventListener("click", () => {
    if (ocrText.value.trim()) window.LabelVoiceSpeech?.speak("Văn bản từ nhãn, cần đối chiếu lại. " + ocrText.value.trim());
  });
  const ocrConfirm = document.querySelector("#ocr-confirm");
  const applyOcr = document.querySelector("#apply-ocr");
  const clearOcr = document.querySelector("#clear-ocr");
  const result = document.querySelector("#result-section");
  const resultStatus = document.querySelector("#result-status");
  const productCard = document.querySelector("#product-card");
  const speakButton = document.querySelector("#speak-result");
  const readingButton = document.querySelector("#reading-toggle");
  const historyOptIn = document.querySelector("#history-opt-in");
  const historyRegion = document.querySelector("#history-region");
  const historyList = document.querySelector("#history-list");
  const historyEmpty = document.querySelector("#history-empty");
  const compareOpen = document.querySelector("#open-compare");
  const compareClose = document.querySelector("#close-compare");
  const compareRegion = document.querySelector("#compare-form-region");
  const compareForm = document.querySelector("#compare-form");
  const compareA = document.querySelector("#compare-gtin-a");
  const compareB = document.querySelector("#compare-gtin-b");
  const compareError = document.querySelector("#compare-error");
  const compareStatus = document.querySelector("#compare-status");
  const compareResults = document.querySelector("#compare-results");
  const watchForm = document.querySelector("#watch-form");
  const watchInput = document.querySelector("#watch-input");
  const watchError = document.querySelector("#watch-error");
  const watchSaveOptIn = document.querySelector("#watch-save-opt-in");
  const watchList = document.querySelector("#watch-list");
  const watchEmpty = document.querySelector("#watch-empty");
  const watchStorageStatus = document.querySelector("#watch-storage-status");
  const clearWatchList = document.querySelector("#clear-watch-list");
  const watchResults = document.querySelector("#watch-results");
  const watchResultsStatus = document.querySelector("#watch-results-status");
  const watchResultsContent = document.querySelector("#watch-results-content");
  const ocrWatchPreview = document.querySelector("#ocr-watch-preview");
  const exportSummaryButton = document.querySelector("#export-summary");

  const HISTORY_KEY = "labelvoice.recent-lookups.v1";
  const WATCH_KEY = "labelvoice.watch-terms.v1";
  const MAX_HISTORY = 8;
  const MAX_WATCH_TERMS = 20;
  const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
  const fields = ["name", "brands", "quantity", "ingredients_text", "allergens", "may_contain_allergens", "nutrition", "packaging", "countries"];
  const labels = {
    name: "Tên sản phẩm",
    brands: "Thương hiệu",
    quantity: "Khối lượng / dung tích",
    ingredients_text: "Thành phần",
    allergens: "Chất gây dị ứng được ghi nhận",
    may_contain_allergens: "Có thể chứa",
    nutrition: "Dinh dưỡng",
    packaging: "Loại bao bì",
    countries: "Thị trường ghi trên nguồn",
  };
  const states = {
    PRESENT: "Có thông tin từ nguồn",
    MAY_CONTAIN: "Nguồn ghi có thể chứa",
    EXPLICIT_ABSENCE_CLAIM: "Nguồn có tuyên bố không có",
    UNKNOWN: "Chưa có dữ liệu xác nhận",
    CONFLICT: "Các nguồn không thống nhất",
  };
  const warnings = {
    OCR_UNVERIFIED: "V\u0103n b\u1ea3n nh\u1eadn d\u1ea1ng t\u1eeb \u1ea3nh tr\u00ean thi\u1ebft b\u1ecb; ch\u01b0a \u0111\u01b0\u1ee3c nh\u00e0 s\u1ea3n xu\u1ea5t x\u00e1c minh.",
    USER_TRANSCRIPTION_UNVERIFIED: "V\u0103n b\u1ea3n \u0111\u01b0\u1ee3c nh\u1eadp tr\u00ean thi\u1ebft b\u1ecb; ch\u01b0a \u0111\u01b0\u1ee3c nh\u00e0 s\u1ea3n xu\u1ea5t x\u00e1c minh.",
    PACKAGE_VARIANT_MISMATCH: "Nguồn có thể mô tả phiên bản bao bì khác.",
    CONFLICTING_EVIDENCE: "Các nguồn cung cấp thông tin khác nhau.",
    NO_EVIDENCE: "Chưa có bằng chứng cho trường này.",
  };
  const localProducts = new Map();
  let watchTerms = [];
  let ocrWorker = null;
  let imageUrl = null;
  let ocrBusy = false;
  let imageJob = 0;
  let compareBusy = false;
  let photoBarcode = "";
  const photoBarcodeResult = document.querySelector("#photo-barcode-result");
  const photoBarcodeMessage = document.querySelector("#photo-barcode-message");
  const photoMode = document.querySelector("#photo-reading-mode");
  const rereadPhoto = document.querySelector("#reread-label-photo");
  const cropFrame = document.querySelector(".photo-crop-frame");
  const cropButton = document.querySelector("#select-photo-region");
  const cropBox = document.querySelector("#photo-crop-box");
  const resetCrop = document.querySelector("#reset-photo-region");
  let cropRegion = null;
  let cropStart = null;
  function stopSelectingCrop() {
    cropFrame.classList.remove("selecting");
    cropButton.setAttribute("aria-pressed", "false");
    cropStart = null;
  }
  cropButton.addEventListener("click", () => {
    if (!imageUrl || ocrBusy) return;
    const active = cropButton.getAttribute("aria-pressed") !== "true";
    cropFrame.classList.toggle("selecting", active);
    cropButton.setAttribute("aria-pressed", String(active));
    if (active) cropFrame.scrollIntoView({block:"center",behavior:"instant"});
    ocrStatus.textContent = active ? "Kéo khung trên ảnh quanh riêng đoạn chữ cần đọc." : "Đã tắt chọn vùng.";
  });
  function cropPoint(event) {
    const bounds = preview.getBoundingClientRect();
    return { x:Math.max(0,Math.min(1,(event.clientX-bounds.left)/bounds.width)), y:Math.max(0,Math.min(1,(event.clientY-bounds.top)/bounds.height)) };
  }
  cropFrame.addEventListener("pointerdown", (event) => {
    if (!cropFrame.classList.contains("selecting")) return;
    event.preventDefault();
    cropStart = cropPoint(event);
    cropFrame.setPointerCapture(event.pointerId);
  });
  cropFrame.addEventListener("pointermove", (event) => {
    if (!cropStart) return;
    const point = cropPoint(event);
    cropRegion = { x:Math.min(point.x,cropStart.x), y:Math.min(point.y,cropStart.y), w:Math.abs(point.x-cropStart.x), h:Math.abs(point.y-cropStart.y) };
    cropBox.hidden = false;
    Object.assign(cropBox.style,{left:cropRegion.x*100+"%",top:cropRegion.y*100+"%",width:cropRegion.w*100+"%",height:cropRegion.h*100+"%"});
  });
  cropFrame.addEventListener("pointerup", () => {
    if (!cropStart) return;
    stopSelectingCrop();
    if (!cropRegion || cropRegion.w<0.03 || cropRegion.h<0.03) { cropRegion=null;cropBox.hidden=true; return; }
    photoMode.value = "text";
    resetCrop.hidden = false;
    recognize(imageInput.files?.[0], true);
  });
  cropFrame.addEventListener("pointercancel", stopSelectingCrop);
  resetCrop.addEventListener("click", () => { cropRegion=null;cropBox.hidden=true;resetCrop.hidden=true;stopSelectingCrop(); });
  document.querySelector("#lookup-photo-barcode").addEventListener("click", () => {
    if (!validGtin(photoBarcode)) return;
    document.querySelector("#gtin-input").value = photoBarcode;
    document.querySelector("#lookup-form").requestSubmit();
  });
  rereadPhoto.addEventListener("click", () => recognize(imageInput.files?.[0], true));
  const readPhotoText = document.querySelector("#read-photo-text");
  readPhotoText.addEventListener("click", () => {
    photoMode.value = "text";
    recognize(imageInput.files?.[0], true);
  });

  async function decodePhotoBarcode(image) {
    let z = window.ZXing;
    if (!z) {
      try { z = await window.LabelVoiceRuntime.loadLibrary("zxing"); }
      catch { return ""; }
    }
    const hints = new Map();
    hints.set(z.DecodeHintType.POSSIBLE_FORMATS, [z.BarcodeFormat.EAN_13, z.BarcodeFormat.EAN_8, z.BarcodeFormat.UPC_A]);
    hints.set(z.DecodeHintType.TRY_HARDER, true);
    const reader = new z.MultiFormatReader();
    const regions = [[0,0,1,1], [0.15,0.15,0.7,0.7]];
    for (const y of [0,0.25,0.5]) for (const x of [0,0.25,0.5]) regions.push([x,y,0.5,0.5]);
    for (const [x,y,w,h] of regions) {
      const canvas = document.createElement("canvas");
      const scale = Math.min(2, 1600 / (image.naturalWidth * w));
      canvas.width = Math.round(image.naturalWidth*w*scale);
      canvas.height = Math.round(image.naturalHeight*h*scale);
      canvas.getContext("2d").drawImage(image,image.naturalWidth*x,image.naturalHeight*y,image.naturalWidth*w,image.naturalHeight*h,0,0,canvas.width,canvas.height);
      try {
        const bitmap = new z.BinaryBitmap(new z.HybridBinarizer(new z.HTMLCanvasElementLuminanceSource(canvas)));
        const code = reader.decode(bitmap,hints).getText();
        if (validGtin(code)) return code;
      } catch { /* Try another image region; QR links are deliberately excluded. */ }
      await new Promise((resolve) => setTimeout(resolve,0));
    }
    return "";
  }

  function make(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value !== undefined) element.textContent = value;
    return element;
  }

  function validGtin(code) {
    if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) return false;
    const digits = code.slice(0, -1);
    const sum = [...digits].reverse().reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 3 : 1), 0);
    return (10 - sum % 10) % 10 === Number(code.at(-1));
  }

  function dateLabel(value) {
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? "" : new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" }).format(date);
  }

  function readHistory() {
    try {
      const value = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      if (!Array.isArray(value)) return [];
      return value.filter((entry) => entry && validGtin(entry.gtin) && typeof entry.timestamp === "string").slice(0, MAX_HISTORY);
    } catch {
      return [];
    }
  }

  function productNameField(productFields) {
    const nameField = productFields?.name || {};
    const brandField = productFields?.brands || {};
    const name = fieldValue(nameField);
    const brand = fieldValue(brandField);
    if (nameField.evidence_state === "CONFLICT" && Array.isArray(nameField.alternatives)) {
      const reviewedName = nameField.alternatives.find((alternative) =>
        typeof alternative.source_ref === "string"
        && alternative.source_ref.startsWith("curated:https://www.vinamilk.com.vn/")
        && typeof alternative.value === "string"
      )?.value;
      if (reviewedName) return { ...nameField, value: brand ? `${brand} · ${reviewedName}` : reviewedName };
    }
    if (!name || !brand || nameField.evidence_state !== "PRESENT" || brandField.evidence_state !== "PRESENT") return nameField;
    const normalizedName = name.toLocaleLowerCase("vi-VN");
    const normalizedBrand = brand.toLocaleLowerCase("vi-VN");
    if (normalizedName.startsWith(normalizedBrand)) return nameField;
    const nameRefs = Array.isArray(nameField.source_refs) ? nameField.source_refs : [];
    const brandRefs = Array.isArray(brandField.source_refs) ? brandField.source_refs : [];
    return {
      ...nameField,
      value: `${brand} · ${name}`,
      source_refs: [...new Set([...nameRefs, ...brandRefs])],
    };
  }

  function saveHistory(code) {
    if (!historyOptIn.checked || !validGtin(code)) return;
    try {
      const entries = readHistory().filter((entry) => entry.gtin !== code);
      entries.unshift({ gtin: code, timestamp: new Date().toISOString() });
      localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, MAX_HISTORY)));
      renderHistory();
    } catch {
      resultStatus.textContent = "Trình duyệt không cho phép lưu lịch sử. Kết quả tra cứu vẫn dùng được.";
    }
  }

  function renderHistory() {
    historyRegion.hidden = !historyOptIn.checked;
    historyList.replaceChildren();
    if (!historyOptIn.checked) return;
    const entries = readHistory();
    historyEmpty.hidden = entries.length > 0;
    for (const entry of entries) {
      const row = make("li", "history-entry");
      const button = make("button", "history-code", entry.gtin);
      button.type = "button";
      button.setAttribute("aria-label", "Tra cứu lại mã " + entry.gtin);
      button.addEventListener("click", () => {
        const input = document.querySelector("#gtin-input");
        input.value = entry.gtin;
        document.querySelector("#lookup-form").requestSubmit();
      });
      row.append(button, make("span", "history-time", dateLabel(entry.timestamp) || entry.timestamp));
      historyList.append(row);
    }
  }

  const nativeFetch = window.fetch.bind(window);
  window.fetch = function(resource, options) {
    const url = typeof resource === "string" ? resource : (resource && resource.url) || "";
    const match = url.match(/\/v1\/products\/(\d+)(?:[/?#]|$)/);
    if (match) {
      try { saveHistory(decodeURIComponent(match[1])); } catch { saveHistory(match[1]); }
    }
    return nativeFetch(resource, options);
  };

  historyOptIn.addEventListener("change", renderHistory);
  initializeWatchList();
  exportSummaryButton.addEventListener("click", exportProductSummary);
  document.querySelector("#clear-history").addEventListener("click", () => {
    try {
      localStorage.removeItem(HISTORY_KEY);
      renderHistory();
    } catch {
      historyEmpty.hidden = false;
      historyEmpty.textContent = "Trình duyệt không cho phép xóa dữ liệu lưu trên thiết bị.";
    }
  });

  function fieldValue(field) {
    const value = field && field.value;
    if (typeof value === "string") return value;
    if (typeof value === "number") return String(value);
    if (Array.isArray(value)) return value.map(fieldValue).filter(Boolean).join("\n");
    if (value && typeof value === "object") {
      return Object.entries(value).slice(0, 18).map(([key, item]) => {
        const label = key.replaceAll("_", " ");
        if (item && typeof item === "object") {
          const amount = item.value ?? item.amount;
          return amount === undefined ? label + ": " + JSON.stringify(item) : label + ": " + amount + (item.unit ? " " + item.unit : "");
        }
        return label + ": " + String(item);
      }).join("\n");
    }
    return "";
  }

  function cleanWatchTerm(value) {
    if (typeof value !== "string") return "";
    return value.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  }

  function comparableText(value) {
    return cleanWatchTerm(value).toLocaleLowerCase("vi-VN");
  }

  function readWatchList() {
    try {
      const saved = JSON.parse(localStorage.getItem(WATCH_KEY) || "null");
      if (!saved || saved.enabled !== true || !Array.isArray(saved.terms)) return { enabled: false, terms: [] };
      const terms = [];
      for (const raw of saved.terms) {
        const term = cleanWatchTerm(raw);
        if (Array.from(term).length < 2 || terms.some((item) => comparableText(item) === comparableText(term))) continue;
        terms.push(term);
        if (terms.length >= MAX_WATCH_TERMS) break;
      }
      return { enabled: true, terms };
    } catch {
      return { enabled: false, terms: [] };
    }
  }

  function persistWatchList() {
    if (!watchSaveOptIn.checked) {
      watchStorageStatus.textContent = "Danh sách chỉ tồn tại trong phiên này cho đến khi bạn bật lưu.";
      return false;
    }
    try {
      localStorage.setItem(WATCH_KEY, JSON.stringify({ enabled: true, terms: watchTerms }));
      watchStorageStatus.textContent = "Danh sách được lưu trong bộ nhớ trình duyệt trên thiết bị này. Dùng nút Xóa danh sách để xóa.";
      return true;
    } catch {
      watchSaveOptIn.checked = false;
      watchStorageStatus.textContent = "Không thể lưu danh sách trên trình duyệt này; các cụm từ vẫn dùng được trong phiên hiện tại.";
      return null;
    }
  }

  function updateWatchStoragePreference() {
    if (watchSaveOptIn.checked) {
      persistWatchList();
      return;
    }
    try {
      localStorage.removeItem(WATCH_KEY);
      watchStorageStatus.textContent = "Đã tắt lưu và xóa danh sách khỏi bộ nhớ trình duyệt.";
    } catch {
      watchStorageStatus.textContent = "Đã tắt lưu cho phiên này, nhưng trình duyệt không cho xóa dữ liệu cũ. Hãy xóa dữ liệu trang web trong cài đặt trình duyệt.";
    }
  }

  function matchingTerms(text) {
    const haystack = comparableText(text);
    if (!haystack) return [];
    return watchTerms.filter((term) => haystack.includes(comparableText(term)));
  }

  function renderWatchList() {
    watchList.replaceChildren();
    for (const term of watchTerms) {
      const row = make("li", "watch-term");
      row.append(make("span", "", term));
      const remove = make("button", "", "Xóa");
      remove.type = "button";
      remove.setAttribute("aria-label", "Xóa cụm từ cần chú ý: " + term);
      remove.addEventListener("click", () => {
        watchTerms = watchTerms.filter((item) => item !== term);
        const saved = persistWatchList();
        if (saved !== null) watchStorageStatus.textContent = "Đã xóa cụm từ “" + term + "”. " + (saved ? "Danh sách còn lại được lưu trên thiết bị." : "Danh sách còn lại chỉ giữ trong phiên này.");
        renderWatchList();
        renderWatchResults();
        renderOcrWatchPreview();
      });
      row.append(remove);
      watchList.append(row);
    }
    watchEmpty.hidden = watchTerms.length > 0;
    clearWatchList.disabled = watchTerms.length === 0;
    renderWatchResults();
    renderOcrWatchPreview();
  }

  const watchFieldKeys = ["ingredients_text", "allergens", "may_contain_allergens", "nutrition"];

  function watchEvidence(product) {
    const evidence = [];
    for (const key of watchFieldKeys) {
      const field = product?.fields?.[key];
      if (!field) continue;
      const value = fieldValue(field);
      if (value) evidence.push({ key, value, state: field.evidence_state || "UNKNOWN", source: sourceName(field.source_refs), warnings: Array.isArray(field.warnings) ? field.warnings : [] });
      for (const alternative of Array.isArray(field.alternatives) ? field.alternatives : []) {
        const alternativeValue = fieldValue({ value: alternative.value });
        if (alternativeValue) evidence.push({
          key,
          value: alternativeValue,
          state: alternative.evidence_state || alternative.state || field.evidence_state || "CONFLICT",
          source: sourceName(alternative.source_ref ? [alternative.source_ref] : field.source_refs),
          warnings: Array.isArray(alternative.warnings) ? alternative.warnings : (Array.isArray(field.warnings) ? field.warnings : []),
        });
      }
    }
    return evidence;
  }

  function collectWatchMatches(product) {
    const matches = [];
    for (const evidence of watchEvidence(product)) {
      for (const term of matchingTerms(evidence.value)) {
        matches.push({ ...evidence, term });
      }
    }
    return matches;
  }

  function renderWatchResults() {
    const state = window.LabelVoiceState;
    exportSummaryButton.disabled = !state?.product || !state?.gtin;
    watchResults.hidden = watchTerms.length === 0 || !state?.product;
    watchResultsStatus.textContent = "";
    watchResultsContent.replaceChildren();
    if (watchResults.hidden) return;

    const evidence = watchEvidence(state.product);
    const matches = collectWatchMatches(state.product);
    if (!evidence.length) {
      watchResultsStatus.textContent = "Chưa có văn bản thành phần hoặc dị ứng để dò. Không thể xác định các cụm từ này có hay không trên sản phẩm.";
      return;
    }
    if (!matches.length) {
      watchResultsStatus.textContent = "Chưa tìm thấy cụm từ trùng trong văn bản thành phần, dị ứng hoặc dinh dưỡng hiện có. Bạn có thể dùng OCR để dò nội dung trên bao bì.";
      return;
    }

    watchResultsStatus.textContent = "Tìm thấy " + matches.length + " vị trí có cụm từ trùng trong dữ liệu hiện có.";
    const list = make("ul", "watch-results-list");
    for (const match of matches) {
      const item = make("li", "");
      item.append(document.createTextNode("“" + match.term + "” · " + (labels[match.key] || match.key) + " · " + (states[match.state] || states.UNKNOWN)));
      const caution = match.warnings.map((warning) => warnings[warning]).filter(Boolean).join(" ");
      item.append(make("span", "watch-result-detail", "Nguồn: " + match.source + (caution ? " · Lưu ý: " + caution : "") + " · " + match.value.slice(0, 260)));
      list.append(item);
    }
    watchResultsContent.append(list);
  }

  function renderOcrWatchPreview() {
    const text = ocrText.value.trim();
    if (!watchTerms.length || !text) {
      ocrWatchPreview.hidden = true;
      ocrWatchPreview.textContent = "";
      return;
    }
    const matches = matchingTerms(text);
    ocrWatchPreview.hidden = false;
    const textType = imageUrl ? "đoạn OCR" : "đoạn văn bản bạn nhập";
    ocrWatchPreview.textContent = matches.length
      ? "Cụm từ trùng trong " + textType + ": " + matches.join(", ") + ". Văn bản chưa được xác minh; hãy đối chiếu với bao bì."
      : "Chưa tìm thấy cụm từ trùng trong " + textType + ". Điều đó không xác nhận chúng vắng mặt trên bao bì.";
  }

  function initializeWatchList() {
    const saved = readWatchList();
    watchSaveOptIn.checked = saved.enabled;
    watchTerms = saved.terms;
    if (saved.enabled) watchStorageStatus.textContent = "Đã nạp danh sách được lưu trong trình duyệt trên thiết bị này.";
    renderWatchList();

    watchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const term = cleanWatchTerm(watchInput.value);
      const duplicate = watchTerms.some((item) => comparableText(item) === comparableText(term));
      if (Array.from(term).length < 2) {
        watchError.textContent = "Hãy nhập ít nhất hai ký tự để dò.";
        watchError.hidden = false;
        watchInput.setAttribute("aria-invalid", "true");
        watchInput.focus();
        return;
      }
      if (duplicate) {
        watchError.textContent = "Cụm từ này đã có trong danh sách.";
        watchError.hidden = false;
        watchInput.setAttribute("aria-invalid", "true");
        watchInput.focus();
        return;
      }
      if (watchTerms.length >= MAX_WATCH_TERMS) {
        watchError.textContent = "Danh sách đã đạt giới hạn 20 cụm từ. Hãy xóa một cụm từ trước.";
        watchError.hidden = false;
        watchInput.setAttribute("aria-invalid", "true");
        watchInput.focus();
        return;
      }
      watchTerms.push(term);
      watchInput.value = "";
      watchError.hidden = true;
      watchInput.removeAttribute("aria-invalid");
      const saved = persistWatchList();
      if (saved !== null) watchStorageStatus.textContent = "Đã thêm cụm từ “" + term + "”. " + (saved ? "Danh sách được lưu trên thiết bị." : "Danh sách chỉ giữ trong phiên này.");
      renderWatchList();
      watchInput.focus();
    });

    watchInput.addEventListener("input", () => {
      watchError.hidden = true;
      watchInput.removeAttribute("aria-invalid");
    });
    watchSaveOptIn.addEventListener("change", updateWatchStoragePreference);
    clearWatchList.addEventListener("click", () => {
      watchTerms = [];
      watchSaveOptIn.checked = false;
      try {
        localStorage.removeItem(WATCH_KEY);
        watchStorageStatus.textContent = "Đã xóa danh sách khỏi phiên này và bộ nhớ trình duyệt.";
      } catch {
        watchStorageStatus.textContent = "Đã xóa danh sách khỏi phiên này. Trình duyệt không cho xóa mục đã lưu; hãy xóa dữ liệu trang web trong cài đặt trình duyệt.";
      }
      watchError.hidden = true;
      renderWatchList();
    });

    const observer = new MutationObserver(renderWatchResults);
    observer.observe(productCard, { childList: true, subtree: true });
    ocrText.addEventListener("input", renderOcrWatchPreview);
  }

  function exportProductSummary() {
    const state = window.LabelVoiceState;
    if (!state?.product || !state?.gtin) return;
    const product = state.product;
    const fieldSourceRefs = Object.values(product.fields || {}).flatMap((field) => Array.isArray(field?.source_refs) ? field.source_refs : []);
    const hasFixtureSource = fieldSourceRefs.some((ref) => String(ref).startsWith("fixture:"));
    const hasOffSource = fieldSourceRefs.some((ref) => String(ref).startsWith("off:"));
    const hasVinamilkSource = fieldSourceRefs.some((ref) => String(ref).startsWith("curated:https://www.vinamilk.com.vn/"));
    const hasReviewedSource = fieldSourceRefs.some((ref) => String(ref).startsWith("curated:") || String(ref).startsWith("review:"));
    let sourceOverview = product.data_mode === "synthetic_fixture" ? "Dữ liệu minh họa, chỉ dùng thử nghiệm" : "Bản xem trên thiết bị";
    if (product.local_only && hasFixtureSource) sourceOverview = "Bản xem trên thiết bị · có dữ liệu minh họa, chỉ dùng thử nghiệm";
    else if (product.local_only && hasOffSource) sourceOverview = "Bản xem trên thiết bị · có dữ liệu nền từ Open Food Facts";
    else if (product.local_only && hasReviewedSource) sourceOverview = "Bản xem trên thiết bị · có bản ghi đã rà soát";
    else if (product.data_mode === "open_food_facts" && hasVinamilkSource) sourceOverview = "Open Food Facts và Vinamilk";
    else if (product.data_mode === "open_food_facts") sourceOverview = "Open Food Facts";
    const lines = [
      "LABELVOICE — BẢN TÓM TẮT THÔNG TIN NHÃN",
      "Mã sản phẩm: " + state.gtin,
      "Tên sản phẩm: " + (fieldValue(productNameField(product.fields)) || "Chưa có thông tin"),
      "Nguồn dữ liệu: " + sourceOverview,
    ];
    if (product.freshness?.source_fetched_at && !hasFixtureSource) lines.push("Thời điểm lấy dữ liệu: " + dateLabel(product.freshness.source_fetched_at));
    if (product.freshness?.stale && !hasFixtureSource && (hasOffSource || hasReviewedSource)) lines.push("Lưu ý nguồn: dữ liệu có thể đã cũ.");
    lines.push("", "CÁC TRƯỜNG THÔNG TIN");
    for (const card of productCard.querySelectorAll("article.evidence-item")) {
      const key = card.dataset.field;
      const field = product.fields?.[key];
      if (!field || field.evidence_state === "UNKNOWN") continue;
      const label = labels[key] || key;
      const stateName = states[field.evidence_state] || states.UNKNOWN;
      lines.push("", label + " — " + stateName, "Nguồn: " + sourceName(field.source_refs));
      if (Array.isArray(field.source_refs) && field.source_refs.length) lines.push("Tham chiếu nguồn: " + field.source_refs.join(", "));
      if (field.observed_at) lines.push("Thời điểm ghi nhận: " + dateLabel(field.observed_at));
      const value = card.querySelector(":scope > .evidence-value")?.textContent || fieldValue(field);
      if (value) lines.push(value);
      const extraNutrition = card.querySelector(".nutrition-details .evidence-value")?.textContent;
      if (extraNutrition) lines.push(extraNutrition);
      for (const alternative of Array.isArray(field.alternatives) ? field.alternatives : []) {
        const sourceRef = alternative.source_ref ? " · " + alternative.source_ref : "";
        lines.push("Giá trị khác: " + (fieldValue({ value: alternative.value }) || "Chưa có giá trị") + " (" + sourceName(alternative.source_ref ? [alternative.source_ref] : field.source_refs) + sourceRef + ")");
      }
      for (const warning of Array.isArray(field.warnings) ? field.warnings : []) if (warnings[warning]) lines.push("Lưu ý: " + warnings[warning]);
      if (!value && !field.alternatives?.length) lines.push("Chưa có thông tin trong dữ liệu hiện tại.");
    }
    if (watchTerms.length) {
      const matches = collectWatchMatches(product);
      lines.push("", "CỤM TỪ BẠN ĐÃ THÊM");
      lines.push("Danh sách: " + watchTerms.join(", "));
      lines.push(matches.length
        ? "Có cụm từ trùng trong dữ liệu hiển thị: " + matches.map((match) => match.term + " — " + (labels[match.key] || match.key)).join("; ")
        : "Chưa thấy cụm từ trùng trong các trường văn bản hiện có.");
    }
    lines.push("", "LƯU Ý: Bản tóm tắt phản ánh dữ liệu và nguồn được hiển thị tại thời điểm tải. Thông tin thiếu, OCR hoặc cụm từ không trùng không chứng minh chất đó có hay không trên bao bì. Hãy kiểm tra nhãn thực tế; đây không phải xác nhận an toàn hay phù hợp.");

    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "labelvoice-" + state.gtin + "-" + new Date().toISOString().slice(0, 10) + ".txt";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    resultStatus.textContent = "Đã tải bản tóm tắt văn bản về thiết bị này.";
  }

  function sourceName(refs) {
    if (!Array.isArray(refs) || refs.length === 0) return "Nguồn chưa được cung cấp.";
    const names = [];
    if (refs.some((ref) => String(ref).startsWith("off:"))) names.push("Open Food Facts");
    const hasVinamilk = refs.some((ref) => String(ref).startsWith("curated:https://www.vinamilk.com.vn/"));
    if (hasVinamilk) names.push("Vinamilk");
    if (refs.some((ref) => String(ref).startsWith("review:"))
      || (refs.some((ref) => String(ref).startsWith("curated:")) && !hasVinamilk)) names.push("bản ghi đã rà soát");
    if (refs.some((ref) => String(ref).startsWith("ocr:"))) names.push("văn bản OCR trên thiết bị");
    if (refs.some((ref) => String(ref).startsWith("transcription:"))) names.push("v\u0103n b\u1ea3n nh\u1eadp tr\u00ean thi\u1ebft b\u1ecb");
    if (!names.length) names.push("bản ghi thử nghiệm");
    return [...new Set(names)].join(" · ");
  }

  function renderEvidenceCard(key, field, gtin) {
    const card = make("article", "evidence-item");
    card.dataset.field = key;
    card.append(make("h3", "", labels[key] || key));
    const state = field && states[field.evidence_state] ? field.evidence_state : "UNKNOWN";
    if (state === "CONFLICT" && Array.isArray(field.alternatives)) {
      const selected = field.alternatives.find((entry) => String(entry.source_ref).startsWith("curated:https://www.vinamilk.com.vn/"));
      const mainValue = selected?.value ?? field.alternatives.find((entry) => entry.value)?.value;
      card.append(make("span", "evidence-state " + (selected ? "present" : "conflict"), selected ? "Theo Vinamilk" : "Thông tin khác nhau"));
      const rawValue = fieldValue({ value: mainValue });
      const percent = (rawValue.match(/\((\d+(?:[,.]\d+)?)\s*%\)/)?.[1] || rawValue.match(/(\d+(?:[,.]\d+)?)\s*%/)?.[1])?.replace(".", ",");
      const readableValue = key === "ingredients_text" && selected && /sữa/i.test(rawValue) && /natri\s+selenit/i.test(rawValue) && percent
        ? `Sữa tươi chiếm ${percent}%. Có chất ổn định, vitamin A, D3 và selen.`
        : rawValue;
      card.append(make("p", "evidence-value", readableValue || "Các nguồn ghi thông tin khác nhau."));
      card.dataset.speechText = key === "ingredients_text" && selected && /sữa/i.test(readableValue)
        ? readableValue.replace(/\((\d+(?:[,.]\d+)?)\s*%\)/, "$1 phần trăm")
        : readableValue;
      const details = document.createElement("details");
      details.className = "source-details";
      details.append(make("summary", "", "Xem thông tin từ từng nguồn"));
      const list = make("ul", "plain-difference-list");
      for (const alternative of field.alternatives) {
        list.append(make("li", "", sourceName([alternative.source_ref]) + ": " + (fieldValue({ value: alternative.value }) || "Không có giá trị cụ thể")));
      }
      details.append(list);
      card.append(details);
    } else {
      card.append(make("span", "evidence-state " + state.toLowerCase(), states[state]));
      const value = fieldValue(field);
      card.append(make("p", "evidence-value" + (value ? "" : " muted"), value || "Chưa có thông tin trong dữ liệu hiện tại."));
      card.dataset.speechText = value;
    }
    const source = make("p", "evidence-source", "Nguồn: " + sourceName(field && field.source_refs));
    if (Array.isArray(field?.source_refs) && field.source_refs.some((ref) => String(ref).startsWith("off:"))) {
      const link = document.createElement("a");
      link.href = "https://world.openfoodfacts.org/product/" + encodeURIComponent(gtin);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Xem bản ghi nguồn";
      source.append(document.createTextNode(" · "), link);
    }
    const manufacturerRef = field?.source_refs?.find((ref) =>
      String(ref).startsWith("curated:https://www.vinamilk.com.vn/")
    );
    if (manufacturerRef) {
      const link = document.createElement("a");
      link.href = String(manufacturerRef).slice("curated:".length);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Xem trang Vinamilk";
      source.append(document.createTextNode(" · "), link);
    }
    card.append(source);
    for (const warning of field?.warnings || []) {
      if (warning !== "CONFLICTING_EVIDENCE" && warning !== "NO_EVIDENCE" && warnings[warning]) {
        card.append(make("p", "evidence-warning", warnings[warning]));
      }
    }
    return card;
  }

  function renderLocalProduct(product, code) {
    const card = productCard;
    card.replaceChildren();
    const title = productNameField(product.fields);
    card.append(make("p", "product-name", fieldValue(title) || "Bản xem nhãn trên thiết bị"));
    const meta = make("div", "product-meta");
    meta.append(make("span", "tag", "Mã " + code));
    meta.append(make("span", "tag", product.data_mode === "local_review_overlay" ? "B\u1ea3n xem c\u00f3 ghi ch\u00fa \u00b7 ch\u1ec9 tr\u00ean thi\u1ebft b\u1ecb" : "B\u1ea3n xem nh\u00e3n \u00b7 ch\u1ec9 tr\u00ean thi\u1ebft b\u1ecb"));
    card.append(meta);
    card.append(make("p", "identity-note", "Đối chiếu với bao bì thực tế. OCR hoặc văn bản nhập là bản chép hỗ trợ, không phải xác nhận của nhà sản xuất."));
    const list = make("div", "evidence-list");
    for (const key of ["ingredients_text", "allergens", "may_contain_allergens", "nutrition", "quantity"]) {
      const field = product.fields[key];
      if (!field || field.evidence_state === "UNKNOWN") continue;
      const hasValue = fieldValue(field) || (field.alternatives || []).some((entry) => fieldValue({value:entry.value}));
      if (!hasValue) continue;
      list.append(renderEvidenceCard(key, field, code));
    }
    card.append(list);
    const details = document.createElement("details");
    details.className = "source-details";
    details.append(make("summary", "", "Thông tin nguồn và thời điểm"));
    const info = make("div", "source-info");
    info.append(make("p", "", "Mã nhận dạng: " + code));
    info.append(make("p", "local-only-note", "Bản xem chỉ nằm trong bộ nhớ của tab này. Ảnh và văn bản không được gửi lên máy chủ."));
    info.append(make("p", "", product.source_license || "Nội dung chỉ dùng trong bản xem trên thiết bị."));
    details.append(info);
    card.append(details);
    card.append(make("p", "safety-reminder", "Hãy kiểm tra nhãn trên bao bì thực tế. Thông tin thiếu, OCR chưa xác minh hoặc xung đột không thể dùng để kết luận sản phẩm an toàn hay phù hợp với bạn."));
    window.LabelVoiceState = { product, gtin: code, localOnly: true, speechText: speechFor(product) };
    document.querySelector("#result-section").hidden = false;
    document.querySelector("#speak-result").disabled = false;
    const hasConflicts = Object.values(product.fields || {}).some((field) => field?.evidence_state === "CONFLICT");
    resultStatus.textContent = "Đã cập nhật bản xem trên thiết bị. Văn bản mới vẫn chưa được xác minh."
      + (hasConflicts ? " Các trường có dữ liệu khác nhau được giữ ở trạng thái xung đột." : " Dữ liệu nguồn hiện có được giữ nguyên.");
    localProducts.set(code, product);
    card.dataset.mode = product.data_mode;
    result.scrollIntoView({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }

  function speechFor(product) {
    const title = fieldValue(productNameField(product.fields));
    const parts = title ? [title] : [];
    for (const key of ["ingredients_text", "quantity", "allergens", "may_contain_allergens", "nutrition"]) {
      const field = product.fields?.[key];
      if (!field || field.evidence_state === "UNKNOWN") continue;
      const alternative = field.evidence_state === "CONFLICT"
        ? field.alternatives?.find((entry) => String(entry.source_ref).startsWith("curated:https://www.vinamilk.com.vn/"))
          || field.alternatives?.find((entry) => entry.value)
        : null;
      const value = fieldValue({ value: alternative?.value ?? field.value });
      if (!value) continue;
      if (key === "nutrition" && field.value && typeof field.value === "object") {
        const nutrients = [
          ["energy-kcal", "Năng lượng", "kcal"],
          ["proteins", "chất đạm", "g"],
          ["fat", "chất béo", "g"],
          ["carbohydrates", "chất bột đường", "g"],
          ["salt", "muối", "g"],
        ];
        const rows = nutrients.map(([nutrient, label, unit]) => {
          const amount = field.value[`${nutrient}_100g`] ?? field.value[`${nutrient}_100ml`] ?? field.value[nutrient];
          return amount === undefined ? "" : `${label} ${amount} ${field.value[`${nutrient}_unit`] || unit}`;
        }).filter(Boolean);
        if (rows.length) {
          const basis = field.value["energy-kcal_100ml"] !== undefined ? "trên 100 mililít" : "trên 100 gam";
          parts.push(`Dinh dưỡng: ${rows.join("; ")} ${basis}.`);
        }
        continue;
      }
      if (key === "ingredients_text" && alternative && /sữa/i.test(value) && /natri\s+selenit/i.test(value)) {
        const percent = (value.match(/\((\d+(?:[,.]\d+)?)\s*%\)/)?.[1] || value.match(/(\d+(?:[,.]\d+)?)\s*%/)?.[1])?.replace(".", ",");
        const milkAmount = percent ? `sữa tươi chiếm ${percent}%` : "sữa tươi";
        parts.push(`Theo Vinamilk, thành phần chính là ${milkAmount}; có chất ổn định, vitamin A và D3, cùng selen.`);
        continue;
      }
      parts.push(`${labels[key] || key}: ${value}.`);
    }
    if (Object.values(product.fields || {}).some((field) => field?.evidence_state === "CONFLICT")) {
      parts.push("Một số nguồn ghi khác nhau. Hãy đối chiếu nhãn trên hộp.");
    }
    parts.push("Nếu bạn bị dị ứng, hãy kiểm tra nhãn trên hộp.");
    return parts.join(". ");
  }

  function addOcrEvidence(prior, key, value, sourceRef, timestamp, verificationWarning) {
    const refs = Array.isArray(prior?.source_refs) ? prior.source_refs.slice() : [];
    const warningsList = Array.isArray(prior?.warnings) ? prior.warnings.filter((item) => item !== "NO_EVIDENCE") : [];
    const alternatives = Array.isArray(prior?.alternatives) ? prior.alternatives.slice() : [];
    const oldValue = fieldValue(prior);
    refs.push(sourceRef);
    if (!warningsList.includes(verificationWarning)) warningsList.push(verificationWarning);
    if (prior?.evidence_state === "CONFLICT" || (oldValue && oldValue.trim() !== value.trim())) {
      if (oldValue && prior.evidence_state !== "CONFLICT") alternatives.push({ value: prior.value, state: prior.evidence_state, source_ref: refs.find((ref) => ref !== sourceRef) || "source:unknown" });
      alternatives.push({ value, state: key === "may_contain_allergens" ? "MAY_CONTAIN" : "PRESENT", source_ref: sourceRef });
      if (!warningsList.includes("CONFLICTING_EVIDENCE")) warningsList.push("CONFLICTING_EVIDENCE");
      return { value: null, evidence_state: "CONFLICT", source_refs: refs, observed_at: null, warnings: warningsList, alternatives };
    }
    return {
      value: oldValue ? prior.value : value,
      evidence_state: oldValue ? prior.evidence_state : (key === "may_contain_allergens" ? "MAY_CONTAIN" : "PRESENT"),
      source_refs: refs,
      observed_at: prior?.observed_at || timestamp,
      warnings: warningsList,
      alternatives,
    };
  }

  function makeUnknownProduct(code) {
    const data = {};
    for (const key of fields) data[key] = { value: null, evidence_state: "UNKNOWN", source_refs: [], observed_at: null, warnings: [], alternatives: [] };
    return {
      gtin: code,
      resolver_version: "local-ocr-view-1",
      data_mode: "local_ocr",
      local_only: true,
      fields: data,
      source_license: "N\u1ed9i dung OCR ho\u1eb7c v\u0103n b\u1ea3n nh\u1eadp ch\u1ec9 d\u00f9ng trong b\u1ed9 nh\u1edb c\u1ee7a tab hi\u1ec7n t\u1ea1i; kh\u00f4ng ph\u1ea3i b\u1ea3n ghi c\u1ee7a nh\u00e0 s\u1ea3n xu\u1ea5t.",
    };
  }

  function updateApply() {
    listenLabelText.disabled = ocrBusy || !ocrText.value.trim();
    applyOcr.disabled = ocrBusy || !ocrConfirm.checked || !ocrText.value.trim();
  }

  async function getWorker() {
    if (ocrWorker) return ocrWorker;
    if (!window.Tesseract) await window.LabelVoiceRuntime.loadLibrary("tesseract");
    if (!window.Tesseract?.createWorker) throw new Error("Không tải được thư viện OCR cục bộ.");
    const base = location.origin;
    ocrWorker = await window.Tesseract.createWorker("vie", 1, {
      workerPath: base + "/vendor/tesseract/worker.min.js",
      langPath: base + "/vendor/tessdata",
      corePath: base + "/vendor/core/tesseract-core.wasm.js",
      workerBlobURL: false,
      gzip: true,
      logger: (message) => {
        if (!ocrBusy) return;
        if (typeof message?.progress !== "number") return;
        const progress = Math.min(100, Math.max(0, Math.round(message.progress * 100)));
        const stages = {
          "loading tesseract core": "Đang tải bộ nhận dạng tiếng Việt trên thiết bị",
          "loading language traineddata": "Đang tải dữ liệu tiếng Việt trên thiết bị",
          "initializing tesseract": "Đang khởi tạo bộ đọc",
          "recognizing text": "Đang đọc chữ trên ảnh",
        };
        ocrStatus.textContent = (stages[message.status] || "Đang xử lý ảnh trên thiết bị") + "… " + progress + "%";
      },
    });
    return ocrWorker;
  }

  async function recognize(file, preserveCrop = false) {
    if (!file) return;
    const job = ++imageJob;
    let decoded = false;
    rereadPhoto.disabled=true;cropButton.disabled=true;readPhotoText.disabled=true;
    draftRegion.hidden=true;draftRegion.open=false;draftText.textContent="";
    if (!preserveCrop) { cropRegion=null;cropBox.hidden=true;resetCrop.hidden=true; }
    stopSelectingCrop();
    workspace.hidden = false;
    imageButton.setAttribute("aria-expanded", "true");
    manualTextButton.setAttribute("aria-expanded", "true");
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = null;
    preview.removeAttribute("src");
    preview.hidden = true;
    workspace.classList.add("manual-only");
    ocrText.value = "";
    photoBarcode = "";
    photoBarcodeResult.hidden = true;
    renderOcrWatchPreview();
    ocrConfirm.checked = false;
    updateApply();
    if (!file.type.startsWith("image/")) {
      ocrStatus.textContent = "Tệp này không phải ảnh. Hãy chọn ảnh JPG, PNG, WebP hoặc định dạng được trình duyệt hỗ trợ.";
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      ocrStatus.textContent = "Ảnh lớn hơn 12 MB. Hãy chọn ảnh nhỏ hơn để xử lý nhanh trên thiết bị.";
      imageInput.value = "";
      return;
    }
    imageUrl = URL.createObjectURL(file);
    preview.src = imageUrl;
    preview.hidden = false;
    workspace.classList.remove("manual-only");
    ocrBusy = true;
    workspace.setAttribute("aria-busy", "true");
    imageButton.disabled = true;
    manualTextButton.disabled = true;
    clearOcr.disabled = false;
    clearOcr.textContent = "Hủy đọc ảnh";
    rereadPhoto.disabled = true;
    readPhotoText.disabled = true;
    cropButton.disabled = true;
    updateApply();
    ocrStatus.textContent = "Ảnh vẫn ở trên thiết bị này. Đang chuẩn bị bộ đọc tiếng Việt…";
    try {
      const image = new Image();
      image.src = imageUrl;
      await image.decode();
      if (job !== imageJob) return;
      decoded = true;
      if (photoMode.value === "auto") {
        ocrStatus.textContent = "Đang tìm mã vạch trên ảnh…";
        const code = await decodePhotoBarcode(image);
        if (job !== imageJob) return;
        photoBarcode = code;
        if (photoBarcode) {
          photoBarcodeMessage.textContent = `Đã đọc được mã ${photoBarcode}. Đang tra cứu sản phẩm.`;
          photoBarcodeResult.hidden = false;
          ocrStatus.textContent = "Đã tìm thấy mã vạch. Đang mở thông tin sản phẩm. Bạn vẫn có thể bấm Đọc chữ trong ảnh này.";
          document.querySelector("#lookup-photo-barcode").click();
          return;
        }
      }
      const worker = await getWorker();
      if (job !== imageJob) { await worker.terminate(); if (ocrWorker === worker) ocrWorker=null; return; }
      await worker.setParameters({ tessedit_pageseg_mode: "6" });
      const region = cropRegion || {x:0,y:0,w:1,h:1};
      const canvas = document.createElement("canvas");
      const scale = Math.min(2.5, 2000/(image.naturalWidth*region.w), 3000/(image.naturalHeight*region.h));
      canvas.width = Math.max(1,Math.round(image.naturalWidth*region.w*scale));
      canvas.height = Math.max(1,Math.round(image.naturalHeight*region.h*scale));
      const context = canvas.getContext("2d");
      context.drawImage(image,image.naturalWidth*region.x,image.naturalHeight*region.y,image.naturalWidth*region.w,image.naturalHeight*region.h,0,0,canvas.width,canvas.height);
      let answer = await worker.recognize(canvas);
      if (job !== imageJob) return;
      if (Number(answer?.data?.confidence) < 75) {
      ocrStatus.textContent = "Đang thử cách đọc khác để nhận chữ tốt hơn…";
      const pixels = context.getImageData(0,0,canvas.width,canvas.height);
      for (let i=0;i<pixels.data.length;i+=4) {
        const gray = Math.max(0,Math.min(255,((pixels.data[i]*0.299+pixels.data[i+1]*0.587+pixels.data[i+2]*0.114)-128)*1.15+128));
        pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=gray;
      }
      context.putImageData(pixels,0,0);
      await worker.setParameters({ tessedit_pageseg_mode: "11" });
      const retry = await worker.recognize(canvas);
      if (job !== imageJob) return;
      if (Number(retry?.data?.confidence) > Number(answer?.data?.confidence)) answer=retry;
      }
      const rawText = (answer?.data?.text || "").trim();
      workspace.dataset.ocrConfidence = String(Number(answer?.data?.confidence) || 0);
      const reliable = Number(answer?.data?.confidence) >= 70 && rawText.replace(/[^\p{L}\p{N}]/gu, "").length >= 8;
      ocrText.value = reliable ? rawText : "";
      if (!reliable && rawText && Number(answer?.data?.confidence)>=35) {
        draftText.textContent=rawText;draftRegion.hidden=false;
      }
      renderOcrWatchPreview();
      ocrConfirm.checked = false;
      updateApply();
      ocrStatus.textContent = ocrText.value
        ? "Đã nhận được chữ. Bấm Nghe chữ trên nhãn. Nếu có chữ sai, bạn có thể sửa trong ô."
        : draftRegion.hidden
          ? "Bộ đọc chưa nhận được đoạn chữ có thể dùng. Bạn có thể chọn riêng vùng chữ rồi đọc lại, chọn ảnh khác hoặc nhập nội dung vào ô bên dưới."
          : "Bộ đọc còn chưa chắc một số chữ, đã thử hai cách nhận dạng. Bạn có thể xem bản chép tạm bên dưới để sửa, hoặc chọn riêng vùng chữ rồi đọc lại.";
      if (ocrText.value) listenLabelText.focus();
    } catch {
      if (job !== imageJob) return;
      ocrStatus.textContent = "Không thể khởi chạy OCR cục bộ. Hãy tải lại trang hoặc nhập nội dung từ nhãn bằng tay.";
    } finally {
      if (job !== imageJob) return;
      ocrBusy = false;
      workspace.removeAttribute("aria-busy");
      imageButton.disabled = false;
      manualTextButton.disabled = false;
      clearOcr.disabled = false;
      clearOcr.textContent = "Đóng và xóa ảnh";
      rereadPhoto.disabled = !decoded;
      readPhotoText.disabled = !decoded;
      cropButton.disabled = !decoded;
      updateApply();
    }
  }

  async function clearImage() {
    imageJob += 1;
    ocrBusy = false;
    const oldWorker = ocrWorker;
    ocrWorker = null;
    draftRegion.hidden=true;draftRegion.open=false;draftText.textContent="";
    cropRegion=null;cropBox.hidden=true;resetCrop.hidden=true;stopSelectingCrop();
    rereadPhoto.disabled=true;cropButton.disabled=true;readPhotoText.disabled=true;
    if (oldWorker) await oldWorker.terminate().catch(()=>{});
    imageButton.disabled=false;manualTextButton.disabled=false;
    clearOcr.disabled=false;clearOcr.textContent="Đóng và xóa ảnh";
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = null;
    preview.removeAttribute("src");
    preview.hidden = true;
    workspace.classList.remove("manual-only");
    imageInput.value = "";
    photoBarcode = "";
    photoBarcodeResult.hidden = true;
    ocrText.value = "";
    renderOcrWatchPreview();
    ocrConfirm.checked = false;
    workspace.hidden = true;
    workspace.removeAttribute("aria-busy");
    imageButton.setAttribute("aria-expanded", "false");
    manualTextButton.setAttribute("aria-expanded", "false");
    ocrStatus.textContent = "";
    updateApply();
  }

  function applyOcrEvidence() {
    const value = ocrText.value.trim();
    const mainInput = document.querySelector("#gtin-input");
    const current = window.LabelVoiceState;
    const enteredCode = mainInput.value.trim();
    const code = validGtin(enteredCode) ? enteredCode : (validGtin(current?.gtin || "") ? current.gtin : "");
    if (!value) {
      ocrStatus.textContent = "Hãy nhập hoặc sửa văn bản trước khi thêm.";
      return;
    }
    if (!validGtin(code)) {
      ocrStatus.textContent = "Hãy nhập mã vạch hợp lệ ở ô tra cứu trước để gắn văn bản với một sản phẩm trên thiết bị.";
      mainInput.focus();
      return;
    }
    const product = current?.gtin === code && current.product
      ? JSON.parse(JSON.stringify(current.product))
      : (localProducts.get(code) ? JSON.parse(JSON.stringify(localProducts.get(code))) : makeUnknownProduct(code));
    const key = ocrField.value;
    const timestamp = new Date().toISOString();
    product.fields = product.fields || {};
    const imageBased = Boolean(imageUrl);
    const sourceRef = (imageBased ? "ocr:local:" : "transcription:local:") + timestamp;
    const verificationWarning = imageBased ? "OCR_UNVERIFIED" : "USER_TRANSCRIPTION_UNVERIFIED";
    product.fields[key] = addOcrEvidence(product.fields[key] || makeUnknownProduct(code).fields[key], key, value, sourceRef, timestamp, verificationWarning);
    product.data_mode = product.data_mode === "open_food_facts" || product.data_mode === "synthetic_fixture" ? "local_review_overlay" : "local_ocr";
    product.local_only = true;
    if (product.data_mode === "local_ocr") product.source_license = "N\u1ed9i dung OCR ho\u1eb7c v\u0103n b\u1ea3n nh\u1eadp ch\u1ec9 d\u00f9ng trong b\u1ed9 nh\u1edb c\u1ee7a tab hi\u1ec7n t\u1ea1i; kh\u00f4ng ph\u1ea3i b\u1ea3n ghi c\u1ee7a nh\u00e0 s\u1ea3n xu\u1ea5t.";
    renderLocalProduct(product, code);
  }

  imageButton.addEventListener("click", () => imageInput.click());
  manualTextButton.addEventListener("click", () => {
    draftRegion.hidden=true;draftRegion.open=false;draftText.textContent="";
    photoBarcode="";photoBarcodeResult.hidden=true;
    cropRegion=null;cropBox.hidden=true;resetCrop.hidden=true;stopSelectingCrop();
    rereadPhoto.disabled=true;cropButton.disabled=true;readPhotoText.disabled=true;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = null;
    imageInput.value = "";
    preview.removeAttribute("src");
    preview.hidden = true;
    workspace.hidden = false;
    workspace.classList.add("manual-only");
    imageButton.setAttribute("aria-expanded", "true");
    manualTextButton.setAttribute("aria-expanded", "true");
    ocrConfirm.checked = false;
    updateApply();
    ocrStatus.textContent = "Nhập hoặc dán chữ trên nhãn, rồi bấm Nghe chữ trên nhãn.";
    ocrText.focus();
  });
  imageInput.addEventListener("change", () => recognize(imageInput.files?.[0]));
  ocrText.addEventListener("input", updateApply);
  ocrConfirm.addEventListener("change", updateApply);
  applyOcr.addEventListener("click", applyOcrEvidence);
  clearOcr.addEventListener("click", clearImage);
  window.addEventListener("pagehide", () => {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    if (ocrWorker) ocrWorker.terminate();
  });

  function compareCell(product, key, missingMessage, letter) {
    const cell = make("div", "compare-cell");
    cell.append(make("span", "compare-cell-label", "Sản phẩm " + letter));
    if (!product) {
      cell.append(make("p", "compare-missing", missingMessage));
      return cell;
    }
    const field = product.fields?.[key] || { evidence_state: "UNKNOWN", value: null, source_refs: [], warnings: [] };
    const state = states[field.evidence_state] ? field.evidence_state : "UNKNOWN";
    cell.append(make("span", "evidence-state " + state.toLowerCase(), states[state]));
    if (state === "CONFLICT" && Array.isArray(field.alternatives)) {
      const list = make("ul", "conflict-list");
      for (const alternative of field.alternatives) list.append(make("li", "", sourceName([alternative.source_ref]) + ": " + (fieldValue({ value: alternative.value }) || "Không có giá trị cụ thể")));
      cell.append(list);
    } else {
      const text = fieldValue(field);
      cell.append(make("p", "evidence-value" + (text ? "" : " muted"), text || "Chưa có thông tin trong dữ liệu hiện tại."));
    }
    const source = make("p", "evidence-source", "Nguồn: " + sourceName(field.source_refs));
    if (field.observed_at) source.append(document.createTextNode(" · Ghi nhận " + dateLabel(field.observed_at)));
    cell.append(source);
    for (const warning of field.warnings || []) if (warnings[warning]) cell.append(make("p", "evidence-warning", warnings[warning]));
    return cell;
  }

  function renderComparison(a, b) {
    compareResults.replaceChildren();
    const header = make("div", "compare-products");
    for (const [entry, letter] of [[a, "A"], [b, "B"]]) {
      const item = make("div", "compare-product-head");
      item.append(make("span", "compare-product-label", "Sản phẩm " + letter));
      item.append(make("p", "compare-product-name", entry.product ? (fieldValue(productNameField(entry.product.fields)) || "Tên sản phẩm chưa có") : "Chưa có bản ghi nguồn"));
      item.append(make("span", "tag", "Mã " + entry.code));
      item.append(make("p", "compare-source-label", entry.product ? (entry.product.data_mode === "local_ocr" || entry.product.local_only ? "Bản xem trên thiết bị" : (entry.product.data_mode === "open_food_facts" ? "Open Food Facts" : "Bản ghi thử nghiệm")) : entry.message));
      header.append(item);
    }
    compareResults.append(header);
    const list = make("div", "compare-list");
    for (const key of fields) {
      const row = make("section", "compare-row");
      row.append(make("h3", "compare-field-label", labels[key]));
      const cells = make("div", "compare-row-cells");
      cells.append(compareCell(a.product, key, a.message, "A"), compareCell(b.product, key, b.message, "B"));
      row.append(cells);
      list.append(row);
    }
    compareResults.append(list);
    compareResults.append(make("p", "safety-reminder", "So sánh này không xếp hạng sản phẩm. Hãy đối chiếu thông tin với bao bì thực tế."));
  }

  async function fetchForCompare(code) {
    const state = window.LabelVoiceState;
    if (state?.gtin === code && state.product) return { product: state.product, message: "" };
    if (localProducts.has(code)) return { product: localProducts.get(code), message: "" };
    const controller = new AbortController();
    const timeout = window.setTimeout(()=>controller.abort(),6000);
    try {
    const response = await nativeFetch("/v1/products/" + encodeURIComponent(code), { headers: { Accept: "application/json" }, cache: "no-store", signal:controller.signal });
    let body = null;
    try { body = await response.json(); } catch { body = null; }
    if (response.status === 202) return {product:null,message:"Nguồn đang xử lý mã này. Hãy thử lại sau một chút."};
    if (response.ok && body?.fields && typeof body.fields === "object") return { product: body, message: "" };
    if (response.status === 404) return { product: null, message: "Nguồn hiện tại chưa có hồ sơ cho mã này." };
    if (response.status === 429) return { product: null, message: "Nguồn đang giới hạn lượt tra cứu." };
    if (response.status === 503) return { product: null, message: "Nguồn dữ liệu tạm thời không sẵn sàng." };
    return { product: null, message: "Không thể tải dữ liệu cho mã này." };
    } catch {
      return {product:null,message:"Chưa kết nối được nguồn cho mã này. Bạn có thể thử lại hoặc đọc nhãn trên bao bì."};
    } finally {window.clearTimeout(timeout);}
  }

  compareOpen.addEventListener("click", () => {
    compareRegion.hidden = false;
    compareOpen.setAttribute("aria-expanded", "true");
    const state = window.LabelVoiceState;
    if (validGtin(state?.gtin || "")) {
      compareA.value = state.gtin;
      compareB.focus();
    } else compareA.focus();
    compareRegion.scrollIntoView({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  });

  compareClose.addEventListener("click", () => {
    compareRegion.hidden = true;
    compareOpen.setAttribute("aria-expanded", "false");
    compareOpen.focus();
  });

  compareForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    compareError.hidden = true;
    compareA.removeAttribute("aria-invalid");
    compareB.removeAttribute("aria-invalid");
    const a = compareA.value.trim();
    const b = compareB.value.trim();
    if (!validGtin(a) || !validGtin(b)) {
      compareError.textContent = !validGtin(a) ? "Mã sản phẩm A cần có 8, 12, 13 hoặc 14 chữ số và số kiểm tra hợp lệ." : "Mã sản phẩm B cần có 8, 12, 13 hoặc 14 chữ số và số kiểm tra hợp lệ.";
      compareError.hidden = false;
      const target = !validGtin(a) ? compareA : compareB;
      target.setAttribute("aria-invalid", "true");
      target.focus();
      return;
    }
    if (a === b) {
      compareError.textContent = "Hãy nhập hai mã khác nhau để đối chiếu.";
      compareError.hidden = false;
      compareB.setAttribute("aria-invalid", "true");
      compareB.focus();
      return;
    }
    if (compareBusy) return;
    compareBusy = true;
    saveHistory(a);
    saveHistory(b);
    compareResults.replaceChildren();
    compareStatus.textContent = "Đang tải dữ liệu của hai mã…";
    const button = compareForm.querySelector('button[type="submit"]');
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.querySelector(".button-label").textContent = "Đang tải…";
    try {
      const [productA, productB] = await Promise.all([fetchForCompare(a), fetchForCompare(b)]);
      renderComparison({ code: a, ...productA }, { code: b, ...productB });
      compareStatus.textContent = "Đã tải dữ liệu có sẵn. Mỗi trường giữ nguyên nguồn và trạng thái bằng chứng.";
    } catch {
      compareStatus.textContent = "Không thể kết nối nguồn dữ liệu. Hãy kiểm tra kết nối và thử lại.";
    } finally {
      compareBusy = false;
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.querySelector(".button-label").textContent = "Tải dữ liệu so sánh";
    }
  });

  for (const control of [compareA, compareB]) control.addEventListener("input", () => {
    control.removeAttribute("aria-invalid");
    compareError.hidden = true;
  });

  function setReadingMode(active) {
    readingButton.setAttribute("aria-pressed", String(active));
    readingButton.textContent = active ? "Tắt chữ lớn" : "Bật chữ lớn";
    document.body.classList.toggle("reading-mode", active);
  }
  try { setReadingMode(localStorage.getItem("labelvoice.large-text") !== "false"); } catch { setReadingMode(true); }
  readingButton.addEventListener("click", () => {
    const active = readingButton.getAttribute("aria-pressed") !== "true";
    setReadingMode(active);
    try { localStorage.setItem("labelvoice.large-text", String(active)); } catch { /* Still works for this visit. */ }
    if (active) resultStatus.textContent = "Đã bật chữ lớn. Bạn có thể nghe riêng từng mục.";
  });

  function addReadButtons() {
    for (const card of productCard.querySelectorAll(".evidence-item")) {
      if (card.querySelector(".feature-speak")) continue;
      const key = card.dataset.field || "";
      const buttonLabel = {
        ingredients_text: "Nghe thành phần",
        nutrition: "Nghe dinh dưỡng",
        quantity: "Nghe dung tích",
        allergens: "Nghe dị nguyên",
        may_contain_allergens: "Nghe cảnh báo",
      }[key] || "Nghe mục này";
      const button = make("button", "feature-speak", buttonLabel);
      button.type = "button";
      button.dataset.field = key;
      button.addEventListener("click", () => {
        const title = card.querySelector("h3")?.textContent || "Thông tin sản phẩm";
        const value = card.dataset.speechText
          || card.querySelector(".evidence-value")?.textContent
          || "Chưa có thông tin trong dữ liệu hiện tại.";
        window.LabelVoiceSpeech?.speak([title, value].filter(Boolean).join(". "));
      });
      card.append(button);
    }
  }

  const productObserver = new MutationObserver(addReadButtons);
  productObserver.observe(productCard, { childList: true, subtree: true });
  addReadButtons();
})();
