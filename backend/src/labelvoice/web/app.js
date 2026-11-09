(() => {
  "use strict";

  const form = document.querySelector("#lookup-form");
  const submitButton = document.querySelector('#lookup-form button[type="submit"]');
  const submitLabel = submitButton.querySelector('.button-label');
  const input = document.querySelector("#gtin-input");
  const error = document.querySelector("#lookup-error");
  const resultSection = document.querySelector("#result-section");
  const resultStatus = document.querySelector("#result-status");
  const productCard = document.querySelector("#product-card");
  const speakButton = document.querySelector("#speak-result");
  const demoButton = document.querySelector('#try-demo');
  const connection = document.querySelector("#connection-state");
  const startCameraButton = document.querySelector("#start-camera");
  const stopCameraButton = document.querySelector("#stop-camera");
  const cameraRegion = document.querySelector("#camera-region");
  const video = document.querySelector("#camera-preview");
  const cameraStatus = document.querySelector("#camera-status");
  let cameraStream = null;
  let cameraTimer = null;
  let requestController = null;
  let currentSpeech = "";
  let currentGtin = "";

  const labels = {
    name: "Tên sản phẩm",
    ingredients_text: "Thành phần",
    allergens: "Chất gây dị ứng được ghi nhận",
    may_contain_allergens: "Có thể chứa",
    nutrition: "Dinh dưỡng",
    brands: "Thương hiệu",
    quantity: "Khối lượng / dung tích",
  };
  const stateLabels = {
    PRESENT: "Có thông tin từ nguồn",
    MAY_CONTAIN: "Nguồn ghi có thể chứa",
    EXPLICIT_ABSENCE_CLAIM: "Nguồn có tuyên bố không có",
    UNKNOWN: "Chưa có dữ liệu xác nhận",
    CONFLICT: "Các nguồn không thống nhất",
  };
  const warningLabels = {
    OCR_UNVERIFIED: "Văn bản đọc từ ảnh, chưa được xác minh.",
    PACKAGE_VARIANT_MISMATCH: "Nguồn có thể mô tả phiên bản bao bì khác.",
    CONFLICTING_EVIDENCE: "Các nguồn cung cấp thông tin khác nhau.",
  };
  const nutrientLabels = {
    "energy-kcal": ["Năng lượng", "kcal"],
    "energy-kj": ["Năng lượng", "kJ"],
    fat: ["Chất béo", "g"],
    "saturated-fat": ["Chất béo bão hòa", "g"],
    carbohydrates: ["Carbohydrate", "g"],
    sugars: ["Đường", "g"],
    fiber: ["Chất xơ", "g"],
    proteins: ["Chất đạm", "g"],
    salt: ["Muối", "g"],
    sodium: ["Natri", "g"],
  };

  function setConnection(online, message) {
    connection.classList.toggle("online", online === true);
    connection.classList.toggle("offline", online === false);
    connection.lastElementChild.textContent = message;
  }

  function checkDigitIsValid(value) {
    if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(value)) return false;
    const body = value.slice(0, -1);
    const total = [...body].reverse().reduce((sum, digit, index) => sum + Number(digit) * (index % 2 === 0 ? 3 : 1), 0);
    return (10 - (total % 10)) % 10 === Number(value.at(-1));
  }

  function clearError() {
    error.hidden = true;
    error.textContent = "";
    input.removeAttribute("aria-invalid");
  }

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
    input.setAttribute("aria-invalid", "true");
    input.focus();
  }

  function make(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function displayValue(value) {
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    if (Array.isArray(value)) return value.map(displayValue).filter(Boolean).join("\n");
    if (value && typeof value === "object") {
      const pairs = Object.entries(value).slice(0, 16).map(([key, item]) => {
        const label = key.replaceAll("_", " ");
        if (item && typeof item === "object" && !Array.isArray(item)) {
          const amount = item.value ?? item.amount;
          const unit = item.unit ? ` ${item.unit}` : "";
          return amount !== undefined ? `${label}: ${amount}${unit}` : `${label}: ${displayValue(item)}`;
        }
        return `${label}: ${displayValue(item)}`;
      });
      return pairs.join("\n");
    }
    return "";
  }

  function nutritionValue(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return displayValue(value);
    const rows = [];
    for (const [key, [label, defaultUnit]] of Object.entries(nutrientLabels)) {
      const per100g = value[`${key}_100g`];
      const per100ml = value[`${key}_100ml`];
      const perServing = value[`${key}_serving`];
      if (per100g === undefined && per100ml === undefined && perServing === undefined) continue;
      const declaredUnit = value[`${key}_unit`];
      const unit = (typeof declaredUnit === "string" ? declaredUnit : "")
        .trim()
        .replace(/\s*\/\s*(?:100\s*(?:g|ml)|serving)$/i, "") || defaultUnit;
      if (per100g !== undefined) rows.push(`${label}: ${per100g} ${unit} / 100 g`);
      if (per100ml !== undefined) rows.push(`${label}: ${per100ml} ${unit} / 100 ml`);
      if (perServing !== undefined) rows.push(`${label}: ${perServing} ${unit} / khẩu phần`);
    }
    return rows.length ? rows.join("\n") : displayValue(value);
  }

  function sourceDescription(refs) {
    if (!Array.isArray(refs) || refs.length === 0) return "Nguồn chưa được cung cấp.";
    const hasOff = refs.some((ref) => typeof ref === "string" && ref.startsWith("off:"));
    const hasReview = refs.some((ref) => typeof ref === "string" && (ref.startsWith("review:") || ref.startsWith("curated:")));
    const hasOcr = refs.some((ref) => typeof ref === "string" && ref.startsWith("ocr:"));
    const names = [];
    if (hasOff) names.push("Open Food Facts");
    if (hasReview) names.push("bản ghi đã rà soát");
    if (hasOcr) names.push("văn bản OCR trên thiết bị");
    if (!names.length) names.push("bản ghi thử nghiệm");
    return names.join(" · ");
  }

  function renderField(key, field, gtin) {
    const item = make("article", "evidence-item");
    const label = labels[key] || key.replaceAll("_", " ");
    item.append(make("h3", "", label));
    const state = typeof field?.evidence_state === "string" ? field.evidence_state : "UNKNOWN";
    const stateElement = make("span", `evidence-state ${state.toLowerCase()}`, stateLabels[state] || "Trạng thái chưa rõ");
    item.append(stateElement);
    if (state === "CONFLICT" && Array.isArray(field?.alternatives) && field.alternatives.length) {
      const alternatives = make("ul", "conflict-list");
      for (const alternative of field.alternatives) {
        const sourceName = sourceDescription(alternative.source_ref ? [alternative.source_ref] : []);
        const alternativeValue = displayValue(alternative.value) || "Không có giá trị cụ thể";
        alternatives.append(make("li", "", `${sourceName}: ${alternativeValue}`));
      }
      item.append(alternatives);
    } else {
      const value = key === "nutrition" ? nutritionValue(field?.value) : displayValue(field?.value);
      const paragraph = make("p", `evidence-value${value ? "" : " muted"}`, value || "Chưa có thông tin trong dữ liệu hiện tại.");
      item.append(paragraph);
    }
    const source = make("p", "evidence-source", `Nguồn: ${sourceDescription(field?.source_refs)}`);
    const observedAt = field?.observed_at ? new Date(field.observed_at) : null;
    if (observedAt && !Number.isNaN(observedAt.valueOf())) source.append(` · Ghi nhận ${new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" }).format(observedAt)}`);
    item.append(source);
    const warnings = Array.isArray(field?.warnings) ? field.warnings.map((warning) => warningLabels[warning]).filter(Boolean) : [];
    for (const warning of warnings) item.append(make("p", "evidence-warning", warning));
    if (field?.source_refs?.some((ref) => typeof ref === "string" && ref.startsWith("off:"))) {
      const link = document.createElement("a");
      link.href = `https://world.openfoodfacts.org/product/${encodeURIComponent(gtin)}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Xem bản ghi nguồn";
      source.append(" · ", link);
    }
    return item;
  }

  function renderProduct(product, gtin) {
    currentGtin = gtin;
    window.LabelVoiceState = { product, gtin, localOnly: Boolean(product.local_only), speechText: "" };
    productCard.replaceChildren();
    currentSpeech = "";
    const fields = product && typeof product.fields === "object" ? product.fields : {};
    const nameField = fields.name || {};
    const name = displayValue(nameField.value) || "Tên sản phẩm chưa có trong dữ liệu";
    productCard.append(make("p", "product-name", name));

    const meta = make("div", "product-meta");
    meta.append(make("span", "tag", `Mã ${gtin}`));
    const mode = product.data_mode || "unknown";
    productCard.dataset.mode = mode;
    if (mode === "synthetic_fixture") meta.append(make("span", "tag synthetic", "Fixture tổng hợp · chỉ dùng thử nghiệm"));
    else if (mode === "open_food_facts") meta.append(make("span", "tag", "Nguồn Open Food Facts"));
    else meta.append(make("span", "tag", "Nguồn dữ liệu chưa phân loại"));
    if (product.freshness?.stale && mode !== "synthetic_fixture") meta.append(make("span", "tag conflict", "Dữ liệu có thể đã cũ"));
    if (product.freshness?.source_fetched_at) {
      const fetched = new Date(product.freshness.source_fetched_at);
      if (!Number.isNaN(fetched.valueOf())) {
        meta.append(make("span", "tag", `Nguồn cập nhật ${new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" }).format(fetched)}`));
      }
    }
    productCard.append(meta);

    const list = make("div", "evidence-list");
    const preferred = ["ingredients_text", "allergens", "may_contain_allergens", "nutrition", "brands", "quantity", "packaging", "countries"];
    for (const key of preferred) {
      if (fields[key]) list.append(renderField(key, fields[key], gtin));
    }
    if (fields.name) list.prepend(renderField("name", fields.name, gtin));
    else list.prepend(renderField("name", { evidence_state: "UNKNOWN", value: null, source_refs: [] }, gtin));
    productCard.append(list);
    productCard.append(make("p", "safety-reminder", "Hãy kiểm tra nhãn trên bao bì thực tế. Thông tin thiếu, cũ hoặc không thống nhất không thể dùng để kết luận sản phẩm an toàn hay phù hợp với bạn."));

    const speechParts = [name];
    for (const key of ["ingredients_text", "allergens", "may_contain_allergens", "nutrition"]) {
      const field = fields[key];
      if (!field) continue;
      const stateText = stateLabels[field.evidence_state] || stateLabels.UNKNOWN;
      const value = key === "nutrition" ? nutritionValue(field.value) : displayValue(field.value);
      speechParts.push(`${labels[key] || key}. ${stateText}. ${value || "Chưa có thông tin."}`);
    }
    speechParts.push("Hãy kiểm tra bao bì thực tế. Thông tin này không xác nhận sản phẩm an toàn hoặc phù hợp với bạn.");
    currentSpeech = speechParts.join(". ");
    if (window.LabelVoiceState?.gtin === gtin) window.LabelVoiceState.speechText = currentSpeech;
    speakButton.disabled = !("speechSynthesis" in window);
  }

  async function lookup(rawValue) {
    const gtin = rawValue.trim();
    clearError();
    if (!checkDigitIsValid(gtin)) {
      showError("Mã vạch cần có 8, 12, 13 hoặc 14 chữ số và số kiểm tra hợp lệ.");
      return;
    }
    if (requestController) requestController.abort();
    const controller = new AbortController();
    requestController = controller;
    const timeout = window.setTimeout(() => controller.abort(), 6000);
    currentGtin = gtin;
    window.LabelVoiceState = { product: null, gtin, localOnly: false, speechText: "" };
    const shouldRevealResult = resultSection.hidden;
    resultSection.hidden = false;
    if (shouldRevealResult) {
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.requestAnimationFrame(() => resultSection.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" }));
    }
    resultStatus.textContent = "Đang tìm trong nguồn dữ liệu…";
    productCard.replaceChildren();
    speakButton.disabled = true;
    submitButton.disabled = true;
    submitButton.setAttribute("aria-busy", "true");
    submitLabel.textContent = "Đang tra cứu…";
    try {
      const response = await fetch(`/v1/products/${encodeURIComponent(gtin)}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      });
      const body = await response.json();
      if (response.ok) {
        renderProduct(body, gtin);
        resultStatus.textContent = "Đã tải bản ghi. Hãy xem nguồn và trạng thái của từng trường thông tin.";
      } else if (response.status === 202) {
        resultStatus.textContent = "Đang có lượt tra cứu mã này. Hãy đợi một chút rồi thử lại.";
      } else if (response.status === 404) {
        resultStatus.textContent = body.code === "LOCAL_DEMO_NOT_FOUND"
          ? "Chưa có bản ghi trong catalogue đang chạy. Điều này không có nghĩa sản phẩm không tồn tại."
          : "Nguồn hiện tại không có bản ghi cho mã này. Hãy kiểm tra lại mã hoặc đọc trực tiếp trên bao bì.";
      } else if (response.status === 429) {
        resultStatus.textContent = "Đã chạm giới hạn tra cứu. Hãy đợi rồi thử lại hoặc kiểm tra nhãn trực tiếp.";
      } else if (response.status === 503) {
        resultStatus.textContent = "Nguồn dữ liệu tạm thời không sẵn sàng. Không thể xác nhận thông tin lúc này.";
      } else {
        resultStatus.textContent = "Không thể hoàn tất tra cứu. Hãy thử lại sau.";
      }
      setConnection(true, "Đã kết nối API");
    } catch (cause) {
      if (cause.name === "AbortError") {
        resultStatus.textContent = "Yêu cầu đã hết thời gian hoặc được thay thế. Hãy thử lại.";
      } else {
        resultStatus.textContent = "Không kết nối được nguồn dữ liệu. Kiểm tra kết nối rồi thử lại.";
        setConnection(false, "API chưa kết nối");
      }
    } finally {
      window.clearTimeout(timeout);
      submitButton.disabled = false;
      submitButton.removeAttribute("aria-busy");
      submitLabel.textContent = "Tra cứu mã";
    }
  }

  function stopCamera(message = "Đã dừng camera.") {
    if (cameraTimer !== null) window.clearTimeout(cameraTimer);
    cameraTimer = null;
    if (cameraStream) cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
    video.srcObject = null;
    cameraRegion.hidden = true;
    startCameraButton.hidden = false;
    stopCameraButton.hidden = true;
    if (message) cameraStatus.textContent = message;
  }

  async function scanFrame(detector) {
    if (!cameraStream || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      cameraTimer = window.setTimeout(() => scanFrame(detector), 250);
      return;
    }
    try {
      const results = await detector.detect(video);
      const candidate = results.find((item) => checkDigitIsValid(item.rawValue || ""));
      if (candidate) {
        const code = candidate.rawValue;
        stopCamera("Mã đọc được. Đang tra cứu…");
        input.value = code;
        await lookup(code);
        return;
      }
      cameraTimer = window.setTimeout(() => scanFrame(detector), 250);
    } catch {
      stopCamera("Camera không đọc được hình ảnh. Hãy nhập mã bằng tay.");
    }
  }

  async function startCamera() {
    clearError();
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      cameraRegion.hidden = false;
      cameraStatus.textContent = "Trình duyệt yêu cầu HTTPS hoặc localhost để dùng camera. Bạn vẫn có thể nhập mã bằng tay.";
      return;
    }
    if (!("BarcodeDetector" in window)) {
      cameraRegion.hidden = false;
      cameraStatus.textContent = "Trình duyệt này chưa hỗ trợ quét mã vạch trực tiếp. Hãy nhập mã bằng tay.";
      return;
    }
    try {
      const supported = await BarcodeDetector.getSupportedFormats();
      const formats = ["ean_8", "ean_13", "upc_a", "itf"].filter((format) => supported.includes(format));
      if (formats.length === 0) throw new Error("Không có định dạng mã phù hợp.");
      const detector = new BarcodeDetector({ formats });
      cameraStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      video.srcObject = cameraStream;
      await video.play();
      cameraRegion.hidden = false;
      cameraStatus.textContent = "Đưa mã vạch vào giữa khung hình. Bạn có thể dừng camera bất kỳ lúc nào.";
      startCameraButton.hidden = true;
      stopCameraButton.hidden = false;
      scanFrame(detector);
    } catch {
      stopCamera("");
      cameraRegion.hidden = false;
      cameraStatus.textContent = "Không mở được camera hoặc chưa được cấp quyền. Cho phép camera trong trình duyệt hoặc nhập mã bằng tay.";
    }
  }

  demoButton.addEventListener("click", () => {
    input.value = "000000000000";
    lookup(input.value);
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    lookup(input.value);
  });
  input.addEventListener("input", clearError);
  startCameraButton.addEventListener("click", startCamera);
  stopCameraButton.addEventListener("click", () => stopCamera());
  speakButton.addEventListener("click", () => {
    const speechText = window.LabelVoiceState?.gtin === currentGtin ? (window.LabelVoiceState.speechText || currentSpeech) : currentSpeech;
    if (!speechText || !("speechSynthesis" in window)) return;
    const vietnameseVoice = window.speechSynthesis.getVoices().find((voice) => voice.lang.toLowerCase().startsWith("vi"));
    if (!vietnameseVoice) {
      resultStatus.textContent = "Trình duyệt chưa cung cấp giọng tiếng Việt. Hãy cài giọng vi-VN trong thiết bị để nghe thông tin.";
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(speechText);
    utterance.lang = "vi-VN";
    utterance.voice = vietnameseVoice;
    const stopButton = document.querySelector("#stop-speech");
    utterance.onstart = () => { if (stopButton) stopButton.hidden = false; };
    utterance.onend = () => { if (stopButton) stopButton.hidden = true; };
    utterance.onerror = () => { if (stopButton) stopButton.hidden = true; };
    window.speechSynthesis.speak(utterance);
  });
  window.addEventListener("pagehide", () => {
    stopCamera("");
    window.speechSynthesis?.cancel();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && cameraStream) stopCamera("Camera đã dừng khi chuyển khỏi trang.");
  });

  fetch("/v1/health", { headers: { Accept: "application/json" }, cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error("API unavailable");
      return response.json();
    })
    .then(() => setConnection(true, "API sẵn sàng"))
    .catch(() => setConnection(false, "API chưa kết nối"));
})();
