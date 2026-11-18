(() => {
  "use strict";

  const imageInput = document.querySelector("#label-image");
  const photoButton = document.querySelector("#quick-label-photo");
  const photoListen = document.querySelector("#listen-photo-result");
  const ocrStatus = document.querySelector("#ocr-status");
  const resultStatus = document.querySelector("#result-status");
  const productCard = document.querySelector("#product-card");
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
  let watchTerms = [];
  let ocrWorker = null;
  let ocrBusy = false;
  let imageJob = 0;
  let compareBusy = false;
  let photoTranscript = "";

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
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    for (const [x, y, w, h] of regions) {
      const sourceWidth = image.naturalWidth * w;
      const sourceHeight = image.naturalHeight * h;
      const scale = Math.min(2, 1600 / Math.max(sourceWidth, sourceHeight));
      const width = Math.max(1, Math.round(sourceWidth * scale));
      const height = Math.max(1, Math.round(sourceHeight * scale));
      for (const sideways of [false, true]) {
        canvas.width = sideways ? height : width;
        canvas.height = sideways ? width : height;
        if (sideways) {
          context.translate(height, 0);
          context.rotate(Math.PI / 2);
        }
        context.drawImage(image, image.naturalWidth * x, image.naturalHeight * y,
          sourceWidth, sourceHeight, 0, 0, width, height);
        try {
          const bitmap = new z.BinaryBitmap(new z.HybridBinarizer(new z.HTMLCanvasElementLuminanceSource(canvas)));
          const code = reader.decode(bitmap, hints).getText();
          if (validGtin(code)) return code;
        } catch { /* Try the other orientation or region. */ }
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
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
      });
      row.append(remove);
      watchList.append(row);
    }
    watchEmpty.hidden = watchTerms.length > 0;
    clearWatchList.disabled = watchTerms.length === 0;
    renderWatchResults();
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
      watchResultsStatus.textContent = "Chưa tìm thấy cụm từ trùng trong văn bản thành phần, dị ứng hoặc dinh dưỡng hiện có.";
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
    const hasLotte = refs.some((ref) => String(ref).startsWith("curated:https://www.lottemart.vn/"));
    if (hasVinamilk) names.push("Vinamilk");
    if (hasLotte) names.push("LOTTE Mart");
    if (refs.some((ref) => String(ref).startsWith("review:"))
      || (refs.some((ref) => String(ref).startsWith("curated:")) && !hasVinamilk && !hasLotte)) names.push("bản ghi đã rà soát");
    if (refs.some((ref) => String(ref).startsWith("ocr:"))) names.push("văn bản OCR trên thiết bị");
    if (refs.some((ref) => String(ref).startsWith("transcription:"))) names.push("v\u0103n b\u1ea3n nh\u1eadp tr\u00ean thi\u1ebft b\u1ecb");
    if (!names.length) names.push("bản ghi thử nghiệm");
    return [...new Set(names)].join(" · ");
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

  async function readPhotoText(image, job) {
    const worker = await getWorker();
    if (job !== imageJob) {
      if (ocrWorker === worker) ocrWorker = null;
      await worker.terminate();
      return "";
    }
    await worker.setParameters({ tessedit_pageseg_mode: "6" });
    const canvas = document.createElement("canvas");
    const scale = Math.min(2.5, 2000 / image.naturalWidth, 3000 / image.naturalHeight);
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const score = ({ data }) => {
      const lettersAndDigits = (data.text || "").match(/[\p{L}\p{N}]/gu)?.length || 0;
      return lettersAndDigits >= 8 ? Number(data.confidence) || 0 : 0;
    };
    let answer = await worker.recognize(canvas);
    if (job !== imageJob) return "";
    if (score(answer) < 75) {
      ocrStatus.textContent = "Đang đọc lại ảnh…";
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < pixels.data.length; i += 4) {
        const luminance = pixels.data[i] * 0.299 + pixels.data[i + 1] * 0.587 + pixels.data[i + 2] * 0.114;
        const gray = (luminance - 128) * 1.15 + 128;
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = gray;
      }
      context.putImageData(pixels, 0, 0);
      await worker.setParameters({ tessedit_pageseg_mode: "11" });
      const retry = await worker.recognize(canvas);
      if (job !== imageJob) return "";
      if (score(retry) > score(answer)) answer = retry;
    }
    return score(answer) >= 70 ? answer.data.text.trim() : "";
  }

  async function recognize(file) {
    if (!file || ocrBusy) return;
    photoTranscript = "";
    photoListen.hidden = true;
    ocrStatus.hidden = false;
    if (file.type && !file.type.startsWith("image/")) {
      ocrStatus.textContent = "Hãy chọn một tệp ảnh.";
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      ocrStatus.textContent = "Hãy chọn ảnh nhỏ hơn 12 MB.";
      return;
    }

    const job = ++imageJob;
    const imageUrl = URL.createObjectURL(file);
    ocrBusy = true;
    photoButton.disabled = true;
    ocrStatus.textContent = "Đang đọc ảnh…";
    try {
      const image = new Image();
      image.src = imageUrl;
      await image.decode();
      if (job !== imageJob) return;
      const code = await decodePhotoBarcode(image);
      if (job !== imageJob) return;
      let lookup = null;
      if (code) {
        document.querySelector("#gtin-input").value = code;
        lookup = window.LabelVoiceRuntime.lookupProduct(code, { revealResult: true }).catch(() => null);
      }
      const text = await readPhotoText(image, job).catch(() => "");
      if (job !== imageJob) return;
      if (text && (!code || text.replace(/\D/g, "") !== code || /\p{L}/u.test(text))) {
        photoTranscript = text;
        photoListen.hidden = false;
        ocrStatus.hidden = true;
        return;
      }

      const product = await lookup;
      if (job !== imageJob) return;
      const state = window.LabelVoiceState;
      const currentProduct = product && state?.product === product;
      const reading = currentProduct
        ? window.LabelVoiceRuntime.ingredientReading(product.fields.ingredients_text)
        : null;
      const speech = currentProduct && state.beforeEating ? [state.beforeEating] : [];
      if (reading) {
        const note = reading.conflict ? " Các nguồn ghi khác nhau. Hãy đối chiếu nhãn." : "";
        speech.push(`Thành phần theo ${reading.source}. ${reading.text}${note}`);
      }
      if (speech.length) window.LabelVoiceSpeech?.speak(speech.join(" "));
      if (code) ocrStatus.hidden = true;
      else ocrStatus.textContent = "Chưa đọc rõ ảnh. Hãy thử chụp gần hơn.";
    } catch {
      if (job === imageJob) ocrStatus.textContent = "Không mở được ảnh. Hãy thử chọn ảnh khác.";
    } finally {
      URL.revokeObjectURL(imageUrl);
      if (job === imageJob) {
        ocrBusy = false;
        photoButton.disabled = false;
      }
    }
  }

  photoButton.addEventListener("click", () => imageInput.click());
  photoListen.addEventListener("click", () => {
    if (photoTranscript) {
      window.LabelVoiceSpeech?.speak("Chữ nhận dạng từ ảnh. " + photoTranscript, undefined, { deviceOnly: true });
    }
  });
  imageInput.addEventListener("change", () => {
    const file = imageInput.files?.[0];
    imageInput.value = "";
    recognize(file);
  });
  window.addEventListener("pagehide", () => {
    imageJob += 1;
    if (ocrWorker) ocrWorker.terminate().catch(() => {});
    ocrWorker = null;
    ocrBusy = false;
    photoButton.disabled = false;
    ocrStatus.hidden = true;
    photoTranscript = "";
    photoListen.hidden = true;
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
    for (const disclosure of productCard.querySelectorAll("details")) disclosure.open = true;
    for (const card of productCard.querySelectorAll(".evidence-item")) {
      if (card.querySelector(".feature-speak")) continue;
      const key = card.dataset.field || "";
      const buttonLabel = {
        ingredients_text: "Nghe thành phần",
        nutrition: "Nghe dinh dưỡng",
        quantity: "Nghe dung tích",
        allergens: "Nghe dị nguyên",
        may_contain_allergens: "Nghe cảnh báo",
        before_eating: "Nghe lưu ý",
        serving_suggestion: "Nghe gợi ý món ăn",
      }[key] || "Nghe mục này";
      const button = make("button", "feature-speak", buttonLabel);
      button.type = "button";
      button.dataset.field = key;
      const speaker = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      speaker.setAttribute("viewBox", "0 0 24 24");
      speaker.setAttribute("aria-hidden", "true");
      speaker.classList.add("feature-speak-icon");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M4 9v6h4l5 4V5L8 9H4Zm12-.5a5 5 0 0 1 0 7m2.5-9.5a8.5 8.5 0 0 1 0 12");
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", "currentColor");
      path.setAttribute("stroke-width", "1.8");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      speaker.append(path);
      button.prepend(speaker);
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
