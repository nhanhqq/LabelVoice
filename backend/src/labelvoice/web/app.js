(() => {
  "use strict";

  const localLibraries = {
    zxing: { src: "/vendor/zxing/zxing.min.js", global: "ZXing" },
    tesseract: { src: "/vendor/tesseract/tesseract.min.js", global: "Tesseract" },
  };
  const libraryLoads = new Map();
  window.LabelVoiceRuntime = window.LabelVoiceRuntime || {};
  window.LabelVoiceRuntime.loadLibrary = (name) => {
    const library = localLibraries[name];
    if (!library) return Promise.reject(new Error("unknown-local-library"));
    if (window[library.global]) return Promise.resolve(window[library.global]);
    if (libraryLoads.has(name)) return libraryLoads.get(name);

    const script = document.createElement("script");
    script.src = library.src;
    script.async = true;
    script.dataset.labelvoiceLibrary = name;
    const promise = new Promise((resolve, reject) => {
      script.addEventListener("load", () => {
        const loaded = window[library.global];
        if (loaded) resolve(loaded);
        else reject(new Error("local-library-global-missing"));
      }, { once: true });
      script.addEventListener("error", () => {
        script.remove();
        libraryLoads.delete(name);
        reject(new Error("local-library-load-failed"));
      }, { once: true });
    });
    libraryLoads.set(name, promise);
    document.head.append(script);
    return promise;
  };

  const form = document.querySelector("#lookup-form");
  const submitButton = document.querySelector('#lookup-form button[type="submit"]');
  const submitLabel = submitButton.querySelector('.button-label');
  const input = document.querySelector("#gtin-input");
  const error = document.querySelector("#lookup-error");
  const resultSection = document.querySelector("#result-section");
  const resultStatus = document.querySelector("#result-status");
  const productCard = document.querySelector("#product-card");
  const pairingBackButton = document.querySelector("#pairing-back");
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
  let pairingOrigin = "";

  const labels = {
    name: "Tên sản phẩm",
    ingredients_text: "Thành phần",
    allergens: "Có chứa",
    may_contain_allergens: "Có thể chứa",
    nutrition: "Dinh dưỡng",
    brands: "Thương hiệu",
    quantity: "Dung tích",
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
    carbohydrates: ["Chất bột đường", "g"],
    sugars: ["Đường tổng số", "g"],
    "added-sugars": ["Đường bổ sung", "g"],
    fiber: ["Chất xơ", "g"],
    proteins: ["Chất đạm", "g"],
    salt: ["Muối", "g"],
    sodium: ["Natri", "mg"],
    calcium: ["Canxi", "mg"],
    phosphorus: ["Phốt pho", "mg"],
    selenium: ["Selen", "µg"],
    "vitamin-a": ["Vitamin A", "µg"],
    "vitamin-d": ["Vitamin D3", "µg"],
  };
  const gramUnitConversions = {
    sodium: [1000, "mg"],
    calcium: [1000, "mg"],
    phosphorus: [1000, "mg"],
    selenium: [1000000, "µg"],
    "vitamin-a": [1000000, "µg"],
    "vitamin-d": [1000000, "µg"],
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

  function nutritionValue(value, nutrientKeys = Object.keys(nutrientLabels)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return displayValue(value);
    const rows = [];
    for (const key of nutrientKeys) {
      const [label, defaultUnit] = nutrientLabels[key] || [];
      if (!label) continue;
      let per100g = value[`${key}_100g`];
      let per100ml = value[`${key}_100ml`];
      let perServing = value[`${key}_serving`];
      if (per100g === undefined && per100ml === undefined && perServing === undefined) continue;
      const declaredUnit = value[`${key}_unit`];
      let unit = (typeof declaredUnit === "string" ? declaredUnit : "")
        .trim()
        .replace(/\s*\/\s*(?:100\s*(?:g|ml)|serving)$/i, "") || defaultUnit;
      const conversion = gramUnitConversions[key];
      if (conversion && unit.toLowerCase() === "g") {
        per100g = per100g === undefined ? undefined : Number(per100g) * conversion[0];
        per100ml = per100ml === undefined ? undefined : Number(per100ml) * conversion[0];
        perServing = perServing === undefined ? undefined : Number(perServing) * conversion[0];
        unit = conversion[1];
      }
      const formatAmount = (amount) => typeof amount === "number" && Number.isFinite(amount)
        ? new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(amount)
        : String(amount);
      if (per100g !== undefined) rows.push(`${label}: ${formatAmount(per100g)} ${unit} / 100 g`);
      if (per100ml !== undefined) rows.push(`${label}: ${formatAmount(per100ml)} ${unit} / 100 ml`);
      if (perServing !== undefined) rows.push(`${label}: ${formatAmount(perServing)} ${unit} / khẩu phần`);
    }
    if (rows.length) return rows.join("\n");
    return nutrientKeys.length === Object.keys(nutrientLabels).length ? displayValue(value) : "";
  }

  function sourceDescription(refs) {
    if (!Array.isArray(refs) || refs.length === 0) return "Nguồn chưa được cung cấp.";
    const hasOff = refs.some((ref) => typeof ref === "string" && ref.startsWith("off:"));
    const hasVinamilk = refs.some((ref) => typeof ref === "string" && ref.startsWith("curated:https://www.vinamilk.com.vn/"));
    const hasLaVie = refs.some((ref) => typeof ref === "string" && ref.startsWith("curated:https://www.laviewater.com/"));
    const hasLotte = refs.some((ref) => typeof ref === "string" && ref.startsWith("curated:https://www.lottemart.vn/"));
    const hasLym = refs.some((ref) => typeof ref === "string" && ref.startsWith("curated:https://lym.vn/"));
    const hasReview = refs.some((ref) => typeof ref === "string" && ref.startsWith("review:"))
      || (refs.some((ref) => typeof ref === "string" && ref.startsWith("curated:")) && !hasVinamilk && !hasLaVie && !hasLotte && !hasLym);
    const hasOcr = refs.some((ref) => typeof ref === "string" && ref.startsWith("ocr:"));
    const names = [];
    if (hasOff) names.push("Open Food Facts");
    if (hasVinamilk) names.push("Vinamilk");
    if (hasLaVie) names.push("hồ sơ nhãn La Vie");
    if (hasLotte) names.push("LOTTE Mart");
    if (hasLym) names.push("LYM");
    if (hasReview) names.push("bản ghi đã rà soát");
    if (hasOcr) names.push("văn bản OCR trên thiết bị");
    if (!names.length) names.push("bản ghi thử nghiệm");
    return names.join(" · ");
  }

  function productNameField(fields) {
    const nameField = fields?.name || {};
    const brandField = fields?.brands || {};
    const name = displayValue(nameField.value);
    const brand = displayValue(brandField.value);
    if (nameField.evidence_state === "CONFLICT" && Array.isArray(nameField.alternatives)) {
      const reviewedName = nameField.alternatives.find((alternative) =>
        typeof alternative.source_ref === "string"
        && alternative.source_ref.startsWith("curated:https://www.vinamilk.com.vn/")
        && typeof alternative.value === "string"
      )?.value;
      if (reviewedName) return { ...nameField, value: brand ? `${brand} · ${reviewedName}` : reviewedName };
    }
    if (!name || !brand || nameField.evidence_state !== "PRESENT" || brandField.evidence_state !== "PRESENT") {
      return nameField;
    }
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

  const coreNutrientKeys = ["energy-kcal", "proteins", "fat", "carbohydrates", "sugars", "salt"];

  function preferredAlternative(field) {
    const alternatives = Array.isArray(field?.alternatives) ? field.alternatives : [];
    return alternatives.find((alternative) =>
      typeof alternative.source_ref === "string"
      && alternative.source_ref.startsWith("curated:https://www.vinamilk.com.vn/")
      && displayValue(alternative.value)
    ) || null;
  }

  function fieldMainValue(field) {
    return field?.evidence_state === "CONFLICT"
      ? preferredAlternative(field)?.value || ""
      : field?.value;
  }

  function hasVisibleEvidence(field) {
    if (!field || field.evidence_state === "UNKNOWN") return false;
    if (displayValue(fieldMainValue(field)).trim()) return true;
    return field.evidence_state === "CONFLICT"
      && (field.alternatives || []).some((alternative) => displayValue(alternative.value).trim());
  }

  function ingredientSummary(field) {
    const selected = preferredAlternative(field);
    const raw = displayValue(selected?.value || field?.value);
    if (!selected) return raw || (field?.evidence_state === "CONFLICT" ? "Các nguồn ghi thành phần khác nhau." : "");
    if (!/sữa/i.test(raw) || !/natri\s+selenit/i.test(raw) || !/vitamin\s*\(\s*A\s*,?\s*D3/i.test(raw)) return raw;
    const percent = (raw.match(/\((\d+(?:[,.]\d+)?)\s*%\)/)?.[1] || raw.match(/(\d+(?:[,.]\d+)?)\s*%/)?.[1])?.replace(".", ",");
    if (!percent) return raw;
    return `Sữa tươi chiếm ${percent}%. Có chất ổn định, vitamin A và D3, cùng selen.`;
  }

  function ingredientReading(field) {
    const selected = preferredAlternative(field);
    if (!selected && field?.evidence_state !== "PRESENT") return null;
    const text = ingredientSummary(field).trim();
    if (!text) return null;
    return {
      text,
      source: sourceDescription(selected?.source_ref ? [selected.source_ref] : field.source_refs),
      conflict: field.evidence_state === "CONFLICT",
    };
  }

  function addExternalLink(parent, href, text) {
    if (!href) return;
    const link = document.createElement("a");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = text;
    parent.append(link);
    return link;
  }

  const allergyLabelGuide = "https://www.fda.gov/consumers/consumer-updates/have-food-allergies-read-label";
  const soyAllergyGuide = "https://acaai.org/allergies/allergic-conditions/food/soy/";
  const olderAdultGuide = "https://www.nia.nih.gov/health/publication/whats-your-plate/shopping-food-thats-good-you";
  const uncertainIngredientText = /không\s+(?:có|chứa)|có\s+thể\s+(?:có|chứa)|dấu\s+vết|may\s+contain|traces?\s+of|(?:^|\s)without\s|(?:^|\s)no\s|[- ]free\b/iu;
  const soyOilPattern = /dầu\s+(?:đậu\s+nành|đỗ\s+tương)|(?:soybean|soy|soya)\s+oil/giu;
  const ingredientAllergens = [
    ["fish", "cá", "cá (?:trích|ngừ|hồi|thu|mòi|tuyết|basa|rô phi)|cá|fish|herring|tuna|salmon|mackerel|sardines?"],
    ["milk", "sữa", "sữa bò|sữa tươi|sữa bột|sữa|milk|whey|casein"],
    ["soy", "đậu nành", "đậu nành|đỗ tương|soybeans?|soya|soy"],
    ["egg", "trứng", "trứng gà|trứng vịt|trứng|eggs?"],
    ["peanut", "đậu phộng", "đậu phộng|đậu lạc|peanuts?"],
    ["wheat", "lúa mì", "bột mì|lúa mì|wheat"],
    ["crustacean", "giáp xác (tôm, cua)", "tôm|cua|shrimp|prawns?|crab|lobster"],
    ["nuts", "hạt cây", "hạt điều|hạnh nhân|óc chó|hạt dẻ cười|hazelnuts?|almonds?|cashews?|walnuts?|pistachios?"],
    ["sesame", "mè (vừng)", "hạt mè|hạt vừng|sesame"],
  ].map(([key, label, terms]) => ({ key, label, pattern: new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${terms})(?=$|[^\\p{L}\\p{N}])`, "iu") }));

  const intoleranceCues = [
    { key: "lactose", label: "lactose", pattern: /(?:lactose|đường sữa)/iu, negated: /(?:lactose[ -]?free|free from lactose|không\s+(?:chứa\s+)?lactose)/iu },
    { key: "caffeine", label: "caffeine", pattern: /(?:caffeine|caffein)/iu, negated: /(?:caffeine[ -]?free|free from caffeine|decaffeinated|khử\s+caffein|không\s+(?:chứa\s+)?caffein)/iu },
    { key: "sulfites", label: "sulfite", pattern: /(?:sulphites?|sulfites?|sulphur dioxide|sulfur dioxide|sulfurous acid|lưu huỳnh điôxít|lưu huỳnh dioxit|sulfua dioxit|E\s*22[0-8])/iu, negated: /(?:(?:sulphite|sulfite)[ -]?free|free from (?:sulphites?|sulfites?)|không\s+(?:chứa\s+)?(?:sulphites?|sulfites?))/iu },
  ];

  function intoleranceGuidance(field) {
    const selected = preferredAlternative(field);
    const raw = selected?.value ?? (field?.evidence_state === "PRESENT" ? field.value : "");
    if (typeof raw !== "string" || !raw.trim()
      || field?.warnings?.includes("OCR_UNVERIFIED")
      || field?.warnings?.includes("PACKAGE_VARIANT_MISMATCH")
      || uncertainIngredientText.test(raw)) return null;
    const text = raw.normalize("NFC");
    const groups = intoleranceCues.filter(({ pattern, negated }) => pattern.test(text) && !negated.test(text));
    if (!groups.length) return null;
    return {
      groups,
      refs: selected?.source_ref ? [selected.source_ref] : field.source_refs,
    };
  }

  function renderIntoleranceGuidance(guidance) {
    const card = make("article", "evidence-item intolerance-guidance");
    const names = guidance.groups.map(({ label }) => label).join(", ");
    const messages = [
      `Nhãn có ghi ${names}. Nếu bạn từng khó chịu với chất này, hãy kiểm tra lượng dùng và hỏi nhân viên y tế khi cần.`,
      "Đây là lưu ý về không dung nạp, không phải kết luận dị ứng hay chẩn đoán.",
    ];
    card.dataset.field = "before_eating";
    card.dataset.speechText = messages.join(" ");
    card.append(make("h3", "", "Lưu ý về kích ứng và không dung nạp"));
    const list = make("ul", "allergy-guidance-list");
    for (const message of messages) list.append(make("li", "", message));
    card.append(list);
    if (guidance.refs?.length) {
      card.append(make("p", "evidence-source", `Đối chiếu theo thành phần trên nhãn. Nguồn: ${sourceDescription(guidance.refs)}`));
    }
    const source = make("p", "evidence-source");
    addExternalLink(source, "https://www.nhs.uk/conditions/food-intolerance/", "NHS về không dung nạp thực phẩm");
    card.append(source);
    return card;
  }

  function ingredientCues(field) {
    const selected = preferredAlternative(field);
    const value = selected?.value ?? (field?.evidence_state === "PRESENT" ? field.value : "");
    const raw = typeof value === "string" ? value.normalize("NFC") : "";
    const text = field?.warnings?.includes("OCR_UNVERIFIED") || field?.warnings?.includes("PACKAGE_VARIANT_MISMATCH")
      || uncertainIngredientText.test(raw) ? "" : raw;
    const withoutSoyOil = text.replace(soyOilPattern, " ");
    // Plant milks are not evidence of a dairy ingredient.
    const foodText = withoutSoyOil
      .replace(/sữa(?:\s+(?:tươi|chua))?\s+(đậu\s+nành|đỗ\s+tương|yến\s+mạch|hạnh\s+nhân|dừa|hạt)|(?:soy|soya|oat|almond|coconut|rice|plant[- ]based)\s+milk/giu,
        (match, plant) => plant || match.replace(/\s+milk$/iu, ""))
      .replace(/cá chay|(?:vegan|plant[- ]based)\s+fish|(?:hương(?:\s+liệu)?|flavou?r(?:ing)?)\s+[^,;\n]*/giu, " ");
    return {
      groups: ingredientAllergens.filter(({ pattern }) => pattern.test(foodText)),
      soyOil: withoutSoyOil !== text,
      refs: selected?.source_ref ? [selected.source_ref] : field?.source_refs,
    };
  }

  function allergyGuidance(fields, cues) {
    const listText = (field, state) => {
      if (field?.evidence_state !== state) return "";
      let text = displayValue(field.value).trim().replace(/\n+/g, ", ");
      if (state === "MAY_CONTAIN") {
        text = text.replace(/^(?:có thể chứa|may contain(?: traces of)?|traces? of)\s*:?\s*/iu, "");
      }
      return uncertainIngredientText.test(text) || /^(?:en:)?(?:none|0)$/i.test(text) ? "" : text;
    };
    const declared = listText(fields.allergens, "PRESENT");
    const traces = listText(fields.may_contain_allergens, "MAY_CONTAIN");
    const inferred = cues.groups.filter(({ pattern }) => !pattern.test(declared));
    const messages = [];
    const refs = [];
    if (declared) {
      messages.push(`Dị nguyên được nguồn ghi có: ${declared}.`);
      refs.push(...(fields.allergens.source_refs || []));
    }
    if (inferred.length) {
      messages.push(`Từ danh sách thành phần: có ${inferred.map(({ label }) => label).join(", ")}.`);
      refs.push(...(cues.refs || []));
    }
    if (declared || inferred.length) {
      messages.push("Nếu dị ứng với thành phần được nêu, hãy tránh dùng.");
    }
    if (cues.soyOil) {
      messages.push("Có dầu đậu nành. Nếu dị ứng đậu nành, hãy hỏi bác sĩ dị ứng về loại dầu này trước khi ăn.");
      refs.push(...(cues.refs || []));
    }
    if (traces) {
      messages.push(`Nguồn cảnh báo có thể chứa: ${traces}. Nếu dị ứng với chất đó, hãy tránh dùng.`);
      refs.push(...(fields.may_contain_allergens.source_refs || []));
    }
    if ([fields.allergens, fields.may_contain_allergens].some((field) => field?.evidence_state === "CONFLICT")) {
      messages.push("Các nguồn ghi khác nhau về dị nguyên.");
    }
    if (!messages.length) return null;
    messages.push("Hãy đối chiếu nhãn trên bao bì trước khi ăn.");
    return { messages, refs, soyOil: cues.soyOil };
  }

  function renderAllergyGuidance(guidance) {
    const card = make("article", "evidence-item allergy-guidance");
    card.dataset.field = "before_eating";
    card.dataset.speechText = guidance.messages.join(" ");
    card.append(make("h3", "", "Lưu ý trước khi ăn"));
    const list = make("ul", "allergy-guidance-list");
    for (const message of guidance.messages) list.append(make("li", "", message));
    card.append(list);
    if (guidance.refs.length) {
      card.append(make("p", "evidence-source", `Nguồn dữ liệu: ${sourceDescription(guidance.refs)}`));
    }
    const details = make("details", "source-details");
    details.append(make("summary", "", "Cách kiểm tra dị ứng trên nhãn"));
    const links = make("p", "source-detail-links");
    addExternalLink(links, allergyLabelGuide, "FDA về nhãn dị ứng");
    if (guidance.soyOil) addExternalLink(links, soyAllergyGuide, "ACAAI về dị ứng đậu nành");
    details.append(links);
    card.append(details);
    return card;
  }

  function servingSuggestion(fields) {
    const serving = fields.serving_suggestion;
    const retailer = Array.isArray(serving?.source_refs) && serving.source_refs.find((ref) =>
      typeof ref === "string" && ref.startsWith("curated:https://www.lottemart.vn/")
    );
    if (serving?.evidence_state === "PRESENT" && typeof serving.value === "string" && retailer) {
      return { text: serving.value, url: retailer.slice("curated:".length), source: "LOTTE Mart" };
    }
    if (fields.food_group?.evidence_state !== "PRESENT") return null;
    const suggestions = {
      canned_fish: {
        text: "Thử cá hộp với bánh mì nướng hoặc trộn vào mì, ăn cùng rau.",
        url: "https://www.uclh.nhs.uk/patients-and-visitors/patient-information-pages/eating-well-less",
        source: "NHS: Gợi ý cho nhóm cá hộp",
      },
      canned_legumes: {
        text: "Thử đậu hộp với cơm và rau, hoặc dùng cùng khoai tây nướng.",
        url: "https://www.uclh.nhs.uk/patients-and-visitors/patient-information-pages/eating-well-less",
        source: "NHS: Gợi ý cho nhóm đậu hộp",
      },
      milk: {
        text: "Có thể nấu cháo yến mạch với sữa rồi thêm vài lát chuối.",
        url: "https://www.nhs.uk/healthier-families/recipes/banana-and-raspberry-porridge/",
        source: "NHS: Cháo yến mạch với sữa và chuối",
      },
    };
    return Object.hasOwn(suggestions, fields.food_group.value) ? suggestions[fields.food_group.value] : null;
  }

  function recipeGroup(fields) {
    const group = fields.food_group;
    if (group?.evidence_state !== "PRESENT") return "";
    if (["milk", "canned_legumes"].includes(group.value)) return group.value;
    if (group.value !== "canned_fish") return "";
    const ingredients = ingredientReading(fields.ingredients_text);
    return /^\s*(?:cá trích|herring)\s*(?:\d|[,.(]|$)/i.test(ingredients?.text || "") ? "herring" : "canned_fish";
  }

  async function showSpoonacularRecipes(card, body, group, signal) {
    if (!group || (await healthRequest)?.recipes_enabled !== true || signal.aborted) return;
    try {
      const response = await fetch(`/v1/recipes/${group}`, { cache: "no-store", signal });
      if (!response.ok) return;
      const data = await response.json();
      if (signal.aborted || !card.isConnected || data.source !== "spoonacular" || !Array.isArray(data.recipes)) return;
      const recipes = data.recipes.slice(0, 2).filter((recipe) =>
        typeof recipe?.title === "string" && recipe.title.trim() && /^https:\/\/spoonacular\.com\/recipes\/recipe-\d+$/.test(recipe.url)
      );
      if (!recipes.length) return;
      const list = make("ul", "recipe-links");
      for (const { title, url } of recipes) {
        const item = make("li");
        addExternalLink(item, url, title).lang = "en";
        list.append(item);
      }
      body.replaceChildren(make("p", "recipe-source", "Công thức tiếng Anh từ Spoonacular"), list);
      card.dataset.speechText = `Công thức từ Spoonacular. ${recipes.map(({ title }) => title).join(". ")}`;
    } catch { /* Keep the reviewed suggestion if the recipe service is unavailable. */ }
  }

  function renderServingSuggestion(suggestion, product, group, gtin, signal) {
    const card = make("article", "evidence-item serving-suggestion");
    card.dataset.field = "serving_suggestion";
    const body = make("div");
    const source = make("p", "evidence-source");
    addExternalLink(source, suggestion.url, suggestion.source);
    body.append(make("p", "evidence-value", suggestion.text), source);
    card.append(make("h3", "", "Ăn cùng món gì?"), body);
    if (product && checkDigitIsValid(product.gtin || "") && /^https:\/\/(?:www\.lottemart\.vn|lym\.vn)\//.test(product.url)) {
      const pairing = make("section", "meal-product");
      const actions = make("div", "meal-product-actions");
      const viewLabel = make("button", "button button-secondary", "Xem thông tin nhãn");
      viewLabel.type = "button";
      viewLabel.addEventListener("click", () => lookup(product.gtin, { revealResult: true, returnGtin: gtin }));
      actions.append(viewLabel);
      addExternalLink(actions, product.url, `Xem tại ${product.retailer}`).className = "button button-secondary";
      pairing.append(make("h4", "", "Sản phẩm mua kèm"),
        make("p", "evidence-value meal-product-name", `${product.name} · ${product.quantity}`),
        make("p", "evidence-value", product.use), actions);
      card.append(pairing);
    }
    void showSpoonacularRecipes(card, body, group, signal);
    return card;
  }

  function nutritionGuidance(product, cues) {
    if (product.local_only || product.data_mode === "synthetic_fixture") return null;
    const group = product.fields?.food_group;
    if (group?.evidence_state === "PRESENT" && group.value === "plain_water") {
      return {
        text: "Uống nước đều trong ngày giúp bù nước. Nếu bác sĩ đã dặn giới hạn lượng nước, hãy theo mức được dặn.",
        url: "https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/water-drinks-nutrition/",
        source: "NHS",
      };
    }

    const cannedFish = group?.evidence_state === "PRESENT" && group.value === "canned_fish";
    if (cannedFish || cues.groups.some(({ key }) => key === "fish")) {
      return {
        text: cannedFish
          ? "Cá là nguồn chất đạm giúp duy trì cơ bắp. Nếu cần hạn chế muối, hãy kiểm tra lượng muối hoặc natri trên hộp."
          : "Cá là nguồn chất đạm giúp duy trì cơ bắp khi lớn tuổi.",
        url: olderAdultGuide,
        source: "Viện Lão hóa Quốc gia Hoa Kỳ",
        saltGuide: cannedFish,
      };
    }

    const nutrition = product.fields?.nutrition;
    if (nutrition?.evidence_state !== "PRESENT" || !nutrition.value) return null;
    const containsProtein = ["proteins_100g", "proteins_100ml", "proteins_serving"].some((key) => {
      const amount = nutrition.value[key];
      return (typeof amount === "number" || typeof amount === "string") && Number.isFinite(Number(amount)) && Number(amount) > 0;
    });
    if (!containsProtein) return null;
    return {
      text: "Bảng dinh dưỡng có ghi chất đạm. Chất đạm giúp duy trì cơ bắp khi lớn tuổi.",
      url: olderAdultGuide,
      source: "Viện Lão hóa Quốc gia Hoa Kỳ",
      recovery: true,
    };
  }

  function renderNutritionGuidance(guidance) {
    const card = make("article", "evidence-item nutrition-guidance");
    card.append(make("h3", "", "Gợi ý cho người lớn tuổi"));
    card.append(make("p", "evidence-value", guidance.text));
    const details = make("details", "source-details");
    details.append(make("summary", "", guidance.recovery ? "Ăn uống sau mổ và nguồn tham khảo" : "Nguồn hướng dẫn"));
    addExternalLink(details, guidance.url, guidance.source);
    if (guidance.saltGuide) {
      addExternalLink(details, "https://www.nhs.uk/live-well/eat-well/how-to-eat-a-balanced-diet/eight-tips-for-healthy-eating/", "NHS về cá hộp và muối");
    }
    if (guidance.recovery) {
      details.append(make("p", "", "Đủ chất đạm hỗ trợ lành vết thương. Sau mổ, hãy theo chế độ ăn bác sĩ dặn cho ca mổ của bạn."));
      addExternalLink(details, "https://www.leedsth.nhs.uk/patients/resources/post-operative-wound-care/", "NHS: Chăm sóc sau mổ");
    }
    card.append(details);
    return card;
  }

  function appendIngredientDifference(item, field, gtin) {
    const manufacturer = preferredAlternative(field);
    const off = (field?.alternatives || []).find((alternative) =>
      alternative.source_kind === "OFF" && displayValue(alternative.value)
    );
    if (!manufacturer || !off) return;

    const manufacturerText = displayValue(manufacturer.value);
    const offText = displayValue(off.value);
    const manufacturerPercent = (manufacturerText.match(/\((\d+(?:[,.]\d+)?)\s*%\)/)?.[1] || manufacturerText.match(/(\d+(?:[,.]\d+)?)\s*%/)?.[1])?.replace(".", ",");
    const offPercent = (offText.match(/\((\d+(?:[,.]\d+)?)\s*%\)/)?.[1] || offText.match(/(\d+(?:[,.]\d+)?)\s*%/)?.[1])?.replace(".", ",");
    const details = document.createElement("details");
    details.className = "source-details ingredient-source-details";
    details.append(make("summary", "", "Vì sao hai nguồn ghi khác nhau?"));
    const comparison = make("ul", "plain-difference-list");
    if (manufacturerPercent && offPercent && manufacturerPercent !== offPercent) {
      comparison.append(make("li", "", `Vinamilk ghi ${manufacturerPercent}% sữa tươi; Open Food Facts ghi ${offPercent}%.`));
    }
    if (/natri\s+ascorbate/i.test(offText) && !/natri\s+ascorbate/i.test(manufacturerText)) {
      comparison.append(make("li", "", "Open Food Facts còn ghi natri ascorbate; trang Vinamilk không liệt kê chất này."));
    }
    const additivePatterns = [/(?:\bE\s*)?471\b/i, /(?:\bE\s*)?460\s*\(i\)/i, /(?:\bE\s*)?407\b/i, /(?:\bE\s*)?466\b/i];
    if (additivePatterns.every((pattern) => pattern.test(manufacturerText) && pattern.test(offText))) {
      comparison.append(make("li", "", "Các mã chất ổn định được hai nguồn ghi giống nhau."));
    }
    details.append(comparison);
    const links = make("p", "source-detail-links");
    addExternalLink(links, manufacturer.source_ref?.replace(/^curated:/, ""), "Trang Vinamilk");
    links.append(document.createTextNode(" · "));
    addExternalLink(links, `https://world.openfoodfacts.org/product/${encodeURIComponent(gtin)}`, "Bản ghi Open Food Facts");
    details.append(links);
    item.append(details);
  }

  function appendAdditiveGuide(item, ingredientText) {
    const details = document.createElement("details");
    details.className = "additive-notes";
    details.append(make("summary", "", "Mã phụ gia nghĩa là gì?"));
    details.append(make("p", "", "E460(i) đọc là “E460 nhóm một”, tên là cellulose vi tinh thể. E460(ii) là “nhóm hai”, một loại cellulose khác gọi là cellulose dạng bột. Trong thành phần này ghi nhóm một."));
    const additiveDefinitions = [
      { code: "471", pattern: /(?:\bE\s*)?471\b/i, name: "mono- và diglyceride của axit béo" },
      { code: "407", pattern: /(?:\bE\s*)?407\b/i, name: "carrageenan" },
      { code: "466", pattern: /(?:\bE\s*)?466\b/i, name: "natri carboxymethyl cellulose" },
    ].filter((entry) => entry.pattern.test(ingredientText));
    if (additiveDefinitions.length) {
      const list = make("ul", "additive-list");
      for (const entry of additiveDefinitions) list.append(make("li", "", `E${entry.code}: ${entry.name}.`));
      details.append(list);
    }
    const listen = make("button", "details-speak", "Nghe giải thích nhóm một và hai");
    listen.type = "button";
    listen.addEventListener("click", () => window.LabelVoiceSpeech?.speak(
      "Chữ i trong E bốn trăm sáu mươi ngoặc i là ký hiệu nhóm một. Đọc là E bốn trăm sáu mươi nhóm một. Tên chất là cellulose vi tinh thể. E bốn trăm sáu mươi ngoặc hai là nhóm hai, một loại cellulose khác gọi là cellulose dạng bột. Trên thành phần này ghi nhóm một."
    ));
    details.append(listen);
    addExternalLink(details, "https://food.ec.europa.eu/document/download/349b582b-8b21-43b5-b80b-f5f5160b7c32_en?filename=fs_food-improvement-agents_reeval_call_20230829_e460-465-e468-469_data.pdf", "Xem tên gọi trong tài liệu của Ủy ban Châu Âu");
    item.append(details);
  }

  function renderField(key, field, gtin) {
    if (!hasVisibleEvidence(field)) return null;
    const item = make("article", "evidence-item");
    item.dataset.field = key;
    const quantityText = key === "quantity" ? displayValue(fieldMainValue(field)).toLocaleLowerCase("vi-VN") : "";
    const label = key === "quantity"
      ? (/\d[\d.,]*\s*(?:ml|cl|l)\b/i.test(quantityText) ? "Dung tích" : /\d[\d.,]*\s*(?:mg|g|kg)\b/i.test(quantityText) ? "Khối lượng" : "Quy cách")
      : labels[key] || key.replaceAll("_", " ");
    item.append(make("h3", "", label));

    const selected = preferredAlternative(field);
    const state = typeof field?.evidence_state === "string" ? field.evidence_state : "UNKNOWN";
    const stateText = selected ? "Theo Vinamilk" : stateLabels[state] || "Thông tin từ nguồn";
    item.append(make("span", `evidence-state ${selected ? "present" : state.toLowerCase()}`, stateText));

    let value = key === "ingredients_text"
      ? ingredientSummary(field)
      : key === "nutrition"
        ? nutritionValue(field?.value, coreNutrientKeys) || "Có số liệu dinh dưỡng khác."
        : displayValue(fieldMainValue(field));
    if (state === "CONFLICT" && !selected) value = "Thông tin giữa các nguồn chưa thống nhất.";
    item.append(make("p", "evidence-value", value));
    item.dataset.speechText = value;
    const ingredientText = [field?.value, ...(field?.alternatives || []).map((alternative) => alternative.value)]
      .map(displayValue).join(" ");

    if (key === "ingredients_text") {
      if (/(?:\bE\s*)?460\s*\(i\)/i.test(ingredientText)) {
        item.append(make("p", "ingredient-code-hint", "E460(i) đọc là “E460 nhóm một”."));
      }
      if (selected && gtin === "8934673576390") appendIngredientDifference(item, field, gtin);
      if (/(?:\bE\s*)?460\s*\(i\)/i.test(ingredientText)) appendAdditiveGuide(item, ingredientText);
      const speechParts = [];
      if (selected) speechParts.push("Theo Vinamilk");
      speechParts.push(value);
      if (state === "CONFLICT") speechParts.push("Cơ sở dữ liệu cộng đồng ghi khác; hãy đối chiếu nhãn trên hộp");
      item.dataset.speechText = speechParts.join(". ");
    }

    if (key === "nutrition") {
      const extraKeys = Object.keys(nutrientLabels).filter((nutrient) => !coreNutrientKeys.includes(nutrient));
      const extraValue = nutritionValue(field?.value, extraKeys);
      if (extraValue) {
        const details = document.createElement("details");
        details.className = "nutrition-details";
        details.append(make("summary", "", "Xem thêm vitamin, khoáng chất và các chỉ số khác"));
        details.append(make("p", "evidence-value", extraValue));
        item.append(details);
      }
    }

    const sourceRefs = selected?.source_ref ? [selected.source_ref] : field?.source_refs;
    const source = make("p", "evidence-source", `Nguồn: ${sourceDescription(sourceRefs)}`);
    const labelRef = Array.isArray(sourceRefs) && sourceRefs.find((ref) =>
      typeof ref === "string" && (ref.startsWith("curated:https://www.laviewater.com/")
        || ref.startsWith("curated:https://www.lottemart.vn/") || ref.startsWith("curated:https://lym.vn/"))
    );
    if (labelRef) {
      source.append(document.createTextNode(" · "));
      const linkLabel = labelRef.startsWith("curated:https://www.laviewater.com/") ? "Xem hồ sơ nhãn" : "Xem trang sản phẩm";
      addExternalLink(source, labelRef.slice("curated:".length), linkLabel);
    }
    item.append(source);
    const warnings = Array.isArray(field?.warnings) ? field.warnings
      .filter((warning) => warning !== "CONFLICTING_EVIDENCE" && warning !== "NO_EVIDENCE")
      .map((warning) => warningLabels[warning]).filter(Boolean) : [];
    for (const warning of warnings) item.append(make("p", "evidence-warning", warning));
    return item;
  }

  function renderProduct(product, gtin, signal) {
    currentGtin = gtin;
    const fields = product?.fields || {};
    const cues = ingredientCues(fields.ingredients_text);
    const allergy = allergyGuidance(fields, cues);
    const intolerance = intoleranceGuidance(fields.ingredients_text);
    const beforeEating = allergy ? allergy.messages.join(" ") : "";
    window.LabelVoiceState = { product, gtin, localOnly: Boolean(product.local_only), speechText: "", beforeEating };
    productCard.replaceChildren();
    currentSpeech = "";
    const nameField = productNameField(fields);
    const name = displayValue(nameField.value) || "Tên sản phẩm chưa có trong dữ liệu";
    productCard.append(make("p", "product-name", name));

    const meta = make("div", "product-meta");
    meta.append(make("span", "tag", `Mã vạch ${gtin}`));
    productCard.dataset.mode = product.data_mode || "unknown";
    productCard.append(meta);

    const list = make("div", "evidence-list");
    if (allergy) list.append(renderAllergyGuidance(allergy));
    if (intolerance) list.append(renderIntoleranceGuidance(intolerance));
    const preferred = ["ingredients_text", "nutrition", "quantity"];
    for (const key of preferred) {
      const fieldCard = renderField(key, fields[key], gtin);
      if (fieldCard) list.append(fieldCard);
    }
    const guidance = nutritionGuidance(product, cues);
    if (guidance) list.append(renderNutritionGuidance(guidance));
    const suggestion = product.local_only || product.data_mode === "synthetic_fixture" ? null : servingSuggestion(fields);
    if (suggestion) list.append(renderServingSuggestion(suggestion, product.meal_product, recipeGroup(fields), gtin, signal));
    productCard.append(list);
    const checkLabel = "Nếu bạn bị dị ứng, hãy kiểm tra nhãn trên bao bì trước khi dùng.";
    if (!allergy) productCard.append(make("p", "safety-reminder", checkLabel));

    const speechParts = [name.replace(/\s*·\s*/g, ", ")];
    if (beforeEating) speechParts.push(beforeEating);
    if (intolerance) speechParts.push(intolerance.groups.length === 1
      ? `Lưu ý không dung nạp: ${intolerance.groups[0].label}.`
      : `Lưu ý không dung nạp: ${intolerance.groups.map(({ label }) => label).join(", ")}.`);
    const ingredients = fields.ingredients_text;
    if (hasVisibleEvidence(ingredients)) {
      const summary = ingredientSummary(ingredients);
      speechParts.push(`Thành phần chính: ${summary}`);
      if (ingredients.evidence_state === "CONFLICT") {
        speechParts.push(gtin === "8934673576390"
          ? "Vinamilk và cơ sở dữ liệu cộng đồng ghi khác nhau về tỷ lệ sữa; nguồn cộng đồng còn liệt kê natri ascorbate. Hãy đối chiếu nhãn trên hộp."
          : "Thông tin thành phần giữa các nguồn khác nhau. Hãy đối chiếu nhãn trên hộp.");
      }
    }
    if (hasVisibleEvidence(fields.quantity)) {
      const quantity = displayValue(fieldMainValue(fields.quantity));
      const label = /\d[\d.,]*\s*(?:mg|g|kg)\b/i.test(quantity) ? "Khối lượng" : "Dung tích";
      speechParts.push(`${label}: ${quantity}.`);
    }
    if (hasVisibleEvidence(fields.nutrition)) {
      const nutrition = nutritionValue(fields.nutrition.value, coreNutrientKeys)
        .replace(/ \/ 100 g/g, " trên 100 gam")
        .replace(/\n/g, "; ");
      if (nutrition) speechParts.push(`Dinh dưỡng: ${nutrition}.`);
    }
    if (guidance) speechParts.push(guidance.text);
    if (suggestion) speechParts.push(suggestion.text);
    if (!allergy) speechParts.push(checkLabel);
    currentSpeech = speechParts.join(". ");
    if (window.LabelVoiceState?.gtin === gtin) window.LabelVoiceState.speechText = currentSpeech;
    speakButton.disabled = false;
  }

  async function lookup(rawValue, { revealResult = false, returnGtin = "" } = {}) {
    const gtin = rawValue.trim();
    clearError();
    if (!checkDigitIsValid(gtin)) {
      showError("Mã vạch cần có 8, 12, 13 hoặc 14 chữ số và số kiểm tra hợp lệ.");
      return;
    }
    if (requestController) requestController.abort();
    window.LabelVoiceSpeech?.stop();
    const controller = new AbortController();
    requestController = controller;
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    currentGtin = gtin;
    pairingOrigin = returnGtin;
    pairingBackButton.hidden = !pairingOrigin;
    window.LabelVoiceState = { product: null, gtin, localOnly: false, speechText: "" };
    const shouldRevealResult = resultSection.hidden;
    resultSection.hidden = false;
    if (shouldRevealResult || revealResult) {
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.requestAnimationFrame(() => resultSection.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" }));
    }
    resultStatus.textContent = "Đang tìm trong nguồn dữ liệu…";
    document.querySelector("#lookup-recovery").hidden = true;
    productCard.replaceChildren();
    speakButton.disabled = true;
    submitButton.disabled = true;
    submitButton.setAttribute("aria-busy", "true");
    submitLabel.textContent = "Đang tra cứu…";
    try {
      let response;
      let body;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        response = await fetch(`/v1/products/${encodeURIComponent(gtin)}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
        });
        body = await response.json();
        if (response.status !== 202 || attempt === 2) break;
        if (requestController !== controller || controller.signal.aborted) return;
        resultStatus.textContent = "Đang tìm sản phẩm. Bạn không cần bấm lại.";
        const seconds = Number(response.headers.get("Retry-After")) || 2;
        await new Promise((resolve, reject) => {
          const abort = () => { window.clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); };
          const timer = window.setTimeout(() => {
            controller.signal.removeEventListener("abort", abort);
            resolve();
          }, Math.max(1, Math.min(2, seconds)) * 1000);
          controller.signal.addEventListener("abort", abort, { once: true });
          if (controller.signal.aborted) abort();
        });
      }
      if (requestController !== controller || controller.signal.aborted) return;
      if (response.status === 202) {
        resultStatus.textContent = "Đang có lượt tra cứu mã này. Hãy đợi một chút rồi thử lại.";
      } else if (response.ok && body?.fields && typeof body.fields === "object") {
        renderProduct(body, gtin, controller.signal);
        resultStatus.textContent = "Đã tìm thấy sản phẩm. Bấm Nghe tóm tắt hoặc Nghe thành phần.";
        setConnection(true, "Đã kết nối API");
        return body;
      } else if (response.status === 404) {
        resultStatus.textContent = `Đã nhận mã ${gtin}. Nguồn tra cứu chưa có sản phẩm cho mã này.`;
      } else if (response.status === 429) {
        resultStatus.textContent = "Đã chạm giới hạn tra cứu. Hãy đợi rồi thử lại hoặc kiểm tra nhãn trực tiếp.";
      } else if (response.status === 503) {
        resultStatus.textContent = "Nguồn dữ liệu tạm thời không sẵn sàng. Không thể xác nhận thông tin lúc này.";
      } else {
        resultStatus.textContent = "Không thể hoàn tất tra cứu. Hãy thử lại sau.";
      }
      setConnection(true, "Đã kết nối API");
    } catch (cause) {
      if (requestController !== controller) return;
      if (cause.name === "AbortError") {
        resultStatus.textContent = "Yêu cầu đã hết thời gian hoặc được thay thế. Hãy thử lại.";
      } else {
        resultStatus.textContent = "Không kết nối được nguồn dữ liệu. Kiểm tra kết nối rồi thử lại.";
        setConnection(false, "API chưa kết nối");
      }
    } finally {
      window.clearTimeout(timeout);
      if (requestController !== controller) return;
      submitButton.disabled = false;
      submitButton.removeAttribute("aria-busy");
      submitLabel.textContent = "Tra cứu mã";
      document.querySelector("#lookup-recovery").hidden = Boolean(window.LabelVoiceState?.product);
    }
  }

  window.LabelVoiceRuntime.lookupProduct = lookup;
  window.LabelVoiceRuntime.ingredientReading = ingredientReading;

  let cameraRun = 0;
  function stopCamera(message = "Đã dừng camera.") {
    cameraRun += 1;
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

  async function scanFrame(detector, run) {
    if (run !== cameraRun || !cameraStream) return;
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      cameraTimer = window.setTimeout(() => scanFrame(detector, run), 250);
      return;
    }
    try {
      const results = await detector.detect(video);
      if (run !== cameraRun) return;
      const candidate = results.find((item) => checkDigitIsValid(item.rawValue || ""));
      if (candidate) {
        const code = candidate.rawValue;
        stopCamera("Mã đọc được. Đang tra cứu…");
        input.value = code;
        await lookup(code);
        return;
      }
      cameraTimer = window.setTimeout(() => scanFrame(detector, run), 350);
    } catch {
      if (run !== cameraRun) return;
      stopCamera("Camera không đọc được hình ảnh. Hãy nhập mã bằng tay.");
    }
  }

  async function startCamera() {
    clearError();
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      cameraRegion.hidden = false;
      cameraStatus.textContent = "Camera chưa dùng được ở trang này. Bạn có thể chọn ảnh nhãn hoặc nhập dãy số dưới mã vạch.";
      return;
    }
    stopCamera("");
    const run = cameraRun;
    cameraRegion.hidden = false;
    startCameraButton.hidden = true;
    stopCameraButton.hidden = false;
    cameraStatus.textContent = "Đang mở camera. Bạn có thể bấm Dừng camera nếu không muốn tiếp tục.";
    try {
      let detector;
      if ("BarcodeDetector" in window) {
        try {
        const supported = await BarcodeDetector.getSupportedFormats();
        const formats = ["ean_8", "ean_13", "upc_a"].filter((format) => supported.includes(format));
        if (formats.length) detector = new BarcodeDetector({ formats });
        } catch { /* Use the bundled reader if native detection is unavailable. */ }
      }
      if (!detector) {
        cameraStatus.textContent = "Đang chuẩn bị bộ quét mã trên thiết bị…";
        try { await window.LabelVoiceRuntime.loadLibrary("zxing"); }
        catch { throw new Error("scanner-library-unavailable"); }
      }
      if (!detector && window.ZXing) {
        const z = window.ZXing;
        const reader = new z.MultiFormatReader();
        const hints = new Map([[z.DecodeHintType.POSSIBLE_FORMATS,[z.BarcodeFormat.EAN_13,z.BarcodeFormat.EAN_8,z.BarcodeFormat.UPC_A]]]);
        detector = { detect(frame) {
          const canvas = document.createElement("canvas");
          canvas.width=frame.videoWidth;canvas.height=frame.videoHeight;
          canvas.getContext("2d").drawImage(frame,0,0);
          try { return [{rawValue:reader.decode(new z.BinaryBitmap(new z.HybridBinarizer(new z.HTMLCanvasElementLuminanceSource(canvas))),hints).getText()}]; }
          catch { return []; }
        }};
      }
      if (!detector) throw new Error("Chưa tải được bộ quét mã.");
      if (run !== cameraRun) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (run !== cameraRun) { stream.getTracks().forEach((track)=>track.stop()); return; }
      cameraStream = stream;
      video.srcObject = cameraStream;
      await video.play();
      if (run !== cameraRun) return;
      cameraRegion.hidden = false;
      cameraStatus.textContent = "Đưa mã vạch vào giữa khung hình. Bạn có thể dừng camera bất kỳ lúc nào.";
      startCameraButton.hidden = true;
      stopCameraButton.hidden = false;
      scanFrame(detector, run);
    } catch (cause) {
      if (run !== cameraRun) return;
      stopCamera("");
      cameraRegion.hidden = false;
      cameraStatus.textContent = cause?.message === "scanner-library-unavailable"
        ? "Chưa tải được bộ quét mã. Hãy thử lại hoặc nhập mã bằng tay."
        : "Không mở được camera hoặc chưa được cấp quyền. Cho phép camera trong trình duyệt hoặc nhập mã bằng tay.";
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
  document.querySelector("#retry-lookup").addEventListener("click", () => lookup(currentGtin || input.value, { returnGtin: pairingOrigin }));
  pairingBackButton.addEventListener("click", () => lookup(pairingOrigin, { revealResult: true }));
  document.querySelector("#lookup-read-photo").addEventListener("click", () => document.querySelector("#quick-label-photo").click());
  input.addEventListener("input", clearError);
  startCameraButton.addEventListener("click", startCamera);
  stopCameraButton.addEventListener("click", () => stopCamera());
  speakButton.addEventListener("click", () => {
    const speechText = window.LabelVoiceState?.gtin === currentGtin ? (window.LabelVoiceState.speechText || currentSpeech) : currentSpeech;
    if (speechText) window.LabelVoiceSpeech?.speak(speechText);
  });
  window.addEventListener("pagehide", () => {
    stopCamera("");
    window.LabelVoiceSpeech?.stop();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && cameraStream) stopCamera("Camera đã dừng khi chuyển khỏi trang.");
  });

  const healthRequest = fetch("/v1/health", { headers: { Accept: "application/json" }, cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error("API unavailable");
      return response.json();
    })
    .then((health) => {
      const cloudEnabled = health.speech_cloud_enabled === true;
      window.LabelVoiceSpeech?.configure({ cloudEnabled });
      document.querySelector("#speech-privacy-note-results").hidden = !cloudEnabled;
      setConnection(true, "Máy chủ phản hồi");
      return health;
    })
    .catch(() => {
      setConnection(false, "Chưa kết nối máy chủ");
      return null;
    });
})();
