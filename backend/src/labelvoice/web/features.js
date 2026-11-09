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
  const ocrConfirm = document.querySelector("#ocr-confirm");
  const applyOcr = document.querySelector("#apply-ocr");
  const clearOcr = document.querySelector("#clear-ocr");
  const result = document.querySelector("#result-section");
  const resultStatus = document.querySelector("#result-status");
  const productCard = document.querySelector("#product-card");
  const speakButton = document.querySelector("#speak-result");
  const stopSpeechButton = document.querySelector("#stop-speech");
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

  const HISTORY_KEY = "labelvoice.recent-lookups.v1";
  const MAX_HISTORY = 8;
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
  let ocrWorker = null;
  let imageUrl = null;
  let speech = null;
  let compareBusy = false;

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

  function sourceName(refs) {
    if (!Array.isArray(refs) || refs.length === 0) return "Nguồn chưa được cung cấp.";
    const names = [];
    if (refs.some((ref) => String(ref).startsWith("off:"))) names.push("Open Food Facts");
    if (refs.some((ref) => String(ref).startsWith("curated:") || String(ref).startsWith("review:"))) names.push("bản ghi đã rà soát");
    if (refs.some((ref) => String(ref).startsWith("ocr:"))) names.push("văn bản OCR trên thiết bị");
    if (refs.some((ref) => String(ref).startsWith("transcription:"))) names.push("v\u0103n b\u1ea3n nh\u1eadp tr\u00ean thi\u1ebft b\u1ecb");
    if (!names.length) names.push("bản ghi thử nghiệm");
    return [...new Set(names)].join(" · ");
  }

  function renderEvidenceCard(key, field, gtin) {
    const card = make("article", "evidence-item");
    card.append(make("h3", "", labels[key] || key));
    const state = field && states[field.evidence_state] ? field.evidence_state : "UNKNOWN";
    card.append(make("span", "evidence-state " + state.toLowerCase(), states[state]));
    if (state === "CONFLICT" && Array.isArray(field.alternatives)) {
      const list = make("ul", "conflict-list");
      for (const alternative of field.alternatives) {
        list.append(make("li", "", sourceName([alternative.source_ref]) + ": " + (fieldValue({ value: alternative.value }) || "Không có giá trị cụ thể")));
      }
      card.append(list);
    } else {
      const value = fieldValue(field);
      card.append(make("p", "evidence-value" + (value ? "" : " muted"), value || "Chưa có thông tin trong dữ liệu hiện tại."));
    }
    const source = make("p", "evidence-source", "Nguồn: " + sourceName(field && field.source_refs));
    if (field && field.observed_at) source.append(document.createTextNode(" · Ghi nhận " + dateLabel(field.observed_at)));
    if (Array.isArray(field?.source_refs) && field.source_refs.some((ref) => String(ref).startsWith("off:"))) {
      const link = document.createElement("a");
      link.href = "https://world.openfoodfacts.org/product/" + encodeURIComponent(gtin);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Xem bản ghi nguồn";
      source.append(document.createTextNode(" · "), link);
    }
    card.append(source);
    for (const warning of field?.warnings || []) if (warnings[warning]) card.append(make("p", "evidence-warning", warnings[warning]));
    return card;
  }

  function renderLocalProduct(product, code) {
    const card = productCard;
    card.replaceChildren();
    const title = product.fields?.name?.value;
    card.append(make("p", "product-name", fieldValue({ value: title }) || "Bản xem nhãn trên thiết bị"));
    const meta = make("div", "product-meta");
    meta.append(make("span", "tag", "Mã " + code));
    meta.append(make("span", "tag", product.data_mode === "local_review_overlay" ? "B\u1ea3n xem c\u00f3 ghi ch\u00fa \u00b7 ch\u1ec9 tr\u00ean thi\u1ebft b\u1ecb" : "B\u1ea3n xem nh\u00e3n \u00b7 ch\u1ec9 tr\u00ean thi\u1ebft b\u1ecb"));
    card.append(meta);
    card.append(make("p", "identity-note", "Đối chiếu với bao bì thực tế. Nội dung OCR là bản chép hỗ trợ, không phải xác nhận của nhà sản xuất."));
    const list = make("div", "evidence-list");
    for (const key of fields) list.append(renderEvidenceCard(key, product.fields[key] || { evidence_state: "UNKNOWN", source_refs: [], warnings: [] }, code));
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
    document.querySelector("#speak-result").disabled = !("speechSynthesis" in window);
    resultStatus.textContent = "Đã thêm nội dung OCR vào bản xem trên thiết bị. Nguồn hiện có được giữ lại; khác biệt được đánh dấu xung đột.";
    localProducts.set(code, product);
    card.dataset.mode = product.data_mode;
    result.scrollIntoView({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }

  function speechFor(product) {
    return ["name", "ingredients_text", "allergens", "may_contain_allergens", "nutrition"].map((key) => {
      const field = product.fields?.[key] || {};
      const state = states[field.evidence_state] || states.UNKNOWN;
      return (labels[key] || key) + ". " + state + ". " + (fieldValue(field) || "Chưa có thông tin.");
    }).join(". ") + ". Hãy kiểm tra bao bì thực tế.";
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
    applyOcr.disabled = ocrBusy || !ocrConfirm.checked || !ocrText.value.trim();
  }

  async function getWorker() {
    if (ocrWorker) return ocrWorker;
    if (!window.Tesseract?.createWorker) throw new Error("Không tải được thư viện OCR cục bộ.");
    const base = location.origin;
    ocrWorker = await window.Tesseract.createWorker("vie", 1, {
      workerPath: base + "/vendor/tesseract/worker.min.js",
      langPath: base + "/vendor/tessdata",
      corePath: base + "/vendor/core/tesseract-core.wasm.js",
      workerBlobURL: false,
      gzip: true,
      logger: (message) => {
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

  async function recognize(file) {
    if (!file) return;
    workspace.hidden = false;
    imageButton.setAttribute("aria-expanded", "true");
    manualTextButton.setAttribute("aria-expanded", "true");
    ocrText.value = "";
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
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = URL.createObjectURL(file);
    preview.src = imageUrl;
    ocrBusy = true;
    workspace.setAttribute("aria-busy", "true");
    imageButton.disabled = true;
    clearOcr.disabled = true;
    updateApply();
    ocrStatus.textContent = "Ảnh vẫn ở trên thiết bị này. Đang chuẩn bị bộ đọc tiếng Việt…";
    try {
      const worker = await getWorker();
      const answer = await worker.recognize(file);
      ocrText.value = (answer?.data?.text || "").trim();
      ocrConfirm.checked = false;
      updateApply();
      ocrStatus.textContent = ocrText.value
        ? "Đã nhận dạng trên thiết bị. Hãy sửa và đối chiếu từng chữ với ảnh trước khi thêm."
        : "Chưa nhận dạng được chữ rõ. Chụp lại ảnh sáng, thẳng hơn hoặc nhập văn bản từ nhãn.";
      if (ocrText.value) ocrText.focus();
    } catch {
      ocrStatus.textContent = "Không thể khởi chạy OCR cục bộ. Hãy tải lại trang hoặc nhập nội dung từ nhãn bằng tay.";
    } finally {
      ocrBusy = false;
      workspace.removeAttribute("aria-busy");
      imageButton.disabled = false;
      clearOcr.disabled = false;
      updateApply();
    }
  }

  async function clearImage() {
    if (ocrWorker) {
      await ocrWorker.terminate();
      ocrWorker = null;
    }
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = null;
    preview.removeAttribute("src");
    imageInput.value = "";
    ocrText.value = "";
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
    workspace.hidden = false;
    ocrStatus.textContent = "Nh?p ho?c d?n n?i dung t? nh?n, r?i ??i chi?u tr?c ti?p v?i bao b? tr??c khi th?m.";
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
      item.append(make("p", "compare-product-name", entry.product ? (fieldValue(entry.product.fields?.name) || "Tên sản phẩm chưa có") : "Chưa có bản ghi nguồn"));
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
    const response = await nativeFetch("/v1/products/" + encodeURIComponent(code), { headers: { Accept: "application/json" }, cache: "no-store" });
    let body = null;
    try { body = await response.json(); } catch { body = null; }
    if (response.ok && body) return { product: body, message: "" };
    if (response.status === 404) return { product: null, message: "Nguồn hiện tại chưa có hồ sơ cho mã này." };
    if (response.status === 429) return { product: null, message: "Nguồn đang giới hạn lượt tra cứu." };
    if (response.status === 503) return { product: null, message: "Nguồn dữ liệu tạm thời không sẵn sàng." };
    return { product: null, message: "Không thể tải dữ liệu cho mã này." };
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

  readingButton.addEventListener("click", () => {
    const active = readingButton.getAttribute("aria-pressed") !== "true";
    readingButton.setAttribute("aria-pressed", String(active));
    readingButton.textContent = active ? "Tắt chữ lớn" : "Chế độ chữ lớn";
    document.body.classList.toggle("reading-mode", active);
    if (active) resultStatus.textContent = "Đã bật chữ lớn. Nút nghe riêng xuất hiện trong từng mục.";
  });

  function speak(text) {
    if (!("speechSynthesis" in window) || !text) return;
    const voice = speechSynthesis.getVoices().find((item) => item.lang.toLowerCase().startsWith("vi"));
    if (!voice) {
      resultStatus.textContent = "Trình duyệt chưa cung cấp giọng tiếng Việt. Hãy cài giọng vi-VN trên thiết bị.";
      return;
    }
    speechSynthesis.cancel();
    speech = new SpeechSynthesisUtterance(text);
    speech.lang = "vi-VN";
    speech.voice = voice;
    speech.onstart = () => { stopSpeechButton.hidden = false; };
    speech.onend = () => { stopSpeechButton.hidden = true; };
    speech.onerror = () => { stopSpeechButton.hidden = true; };
    speechSynthesis.speak(speech);
  }

  function addReadButtons() {
    if (!("speechSynthesis" in window)) return;
    for (const card of productCard.querySelectorAll(".evidence-item")) {
      if (card.querySelector(".feature-speak")) continue;
      const button = make("button", "feature-speak", "Nghe mục này");
      button.type = "button";
      button.addEventListener("click", () => {
        const readable = card.cloneNode(true);
        readable.querySelectorAll("button").forEach((item) => item.remove());
        speak(readable.innerText);
      });
      card.append(button);
    }
  }

  const productObserver = new MutationObserver(addReadButtons);
  productObserver.observe(productCard, { childList: true, subtree: true });
  addReadButtons();

  stopSpeechButton.addEventListener("click", () => {
    window.speechSynthesis?.cancel();
    stopSpeechButton.hidden = true;
  });

  window.addEventListener("pagehide", () => window.speechSynthesis?.cancel());
})();
