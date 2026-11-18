(() => {
  "use strict";

  const audio = document.querySelector("#speech-audio");
  const stopButton = document.querySelector("#stop-speech");
  const status = document.querySelector("#speech-status");
  const controls = document.querySelector("#speech-controls");
  const pauseButton = document.querySelector("#pause-speech");
  const repeatButton = document.querySelector("#repeat-speech");
  const speed = document.querySelector("#speech-speed");
  let lastText = "";
  let lastDeviceOnly = false;
  let paused = false;
  let generation = 0;
  let cloudSpeechEnabled = false;
  const speedValues = ["0.8", "1", "1.15"];
  try {
    const saved = localStorage.getItem("labelvoice.speech-speed");
    if (speedValues.includes(saved)) speed.value = saved;
  } catch { /* Defaults work without storage. */ }
  function playbackRate() { return Number(speed.value) || 1; }
  function finished() {
    pauseButton.hidden = true;
    stopButton.hidden = true;
    paused = false;
    pauseButton.textContent = "Tạm dừng";
  }
  function started() {
    controls.hidden = false;
    pauseButton.hidden = false;
    stopButton.hidden = false;
    pauseButton.textContent = "Tạm dừng";
    paused = false;
  }
  let request = null;
  let utterance = null;
  let audioUrl = null;

  function setStatus(message) {
    if (status) status.textContent = message;
  }

  function clearAudio() {
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    audio.hidden = true;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl = null;
  }

  function stop() {
    generation += 1;
    if (request) request.abort();
    request = null;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    utterance = null;
    clearAudio();
    finished();
  }

  async function vietnameseVoice() {
    if (!("speechSynthesis" in window)) return null;
    let voices = window.speechSynthesis.getVoices();
    if (!voices.length) {
      await Promise.race([
        new Promise((resolve) => window.speechSynthesis.addEventListener("voiceschanged", resolve, { once: true })),
        new Promise((resolve) => window.setTimeout(resolve, 500)),
      ]);
      voices = window.speechSynthesis.getVoices();
    }
    const vietnamese = voices.filter((voice) => voice.lang.toLowerCase().startsWith("vi"));
    return vietnamese.find((voice) => voice.name.toLowerCase().includes("google")) || vietnamese[0] || null;
  }

  async function speakOnDevice(text, onStatus, reason, currentGeneration) {
    const voice = await vietnameseVoice();
    if (generation !== currentGeneration) return;
    if (!voice) {
      finished();
      onStatus("Thiết bị chưa có giọng tiếng Việt. Bạn có thể bật chữ lớn hoặc nhờ người thân hỗ trợ cài giọng đọc.");
      return;
    }
    utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "vi-VN";
    utterance.voice = voice;
    utterance.rate = playbackRate();
    utterance.onstart = () => {
      if (generation !== currentGeneration) return;
      started();
      onStatus("Đang đọc. Bạn có thể tạm dừng hoặc nghe lại.");
    };
    utterance.onend = () => {
      if (generation !== currentGeneration) return;
      finished();
      onStatus("Đã đọc xong.");
    };
    utterance.onerror = () => {
      if (generation !== currentGeneration) return;
      finished();
      onStatus("Thiết bị không phát được giọng tiếng Việt.");
    };
    window.speechSynthesis.speak(utterance);
  }

  async function speak(text, onStatus = setStatus, { deviceOnly = false } = {}) {
    const value = String(text || "").trim();
    if (!value) {
      onStatus("Mục này chưa có văn bản để đọc.");
      return;
    }
    stop();
    const currentGeneration = generation;
    lastText = value;
    lastDeviceOnly = deviceOnly;
    repeatButton.disabled = false;
    controls.hidden = false;
    stopButton.hidden = false;
    if (!cloudSpeechEnabled || deviceOnly) {
      await speakOnDevice(value, onStatus, "", currentGeneration);
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(()=>controller.abort("speech-timeout"),12000);
    request = controller;
    onStatus("Đang tạo giọng đọc…");
    try {
      const response = await fetch("/v1/speech", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "audio/mpeg, application/json" },
        body: JSON.stringify({ text: value }),
        cache: "no-store",
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (response.ok) {
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        audioUrl = URL.createObjectURL(blob);
        audio.src = audioUrl;
        audio.hidden = false;
        audio.playbackRate = playbackRate();
        audio.onplaying = () => { if(generation!==currentGeneration)return; started(); onStatus("Đang đọc. Bạn có thể tạm dừng hoặc nghe lại."); };
        audio.onpause = () => {
          if(generation!==currentGeneration || !audioUrl || audio.ended)return;
          paused=true;pauseButton.textContent="Đọc tiếp";onStatus("Đã tạm dừng.");
        };
        audio.onended = () => {
          if(generation!==currentGeneration)return;
          finished();
          onStatus("Đã đọc xong.");
        };
        audio.onerror = () => {
          if(generation!==currentGeneration)return;
          audio.onerror=null;
          clearAudio();
          speakOnDevice(value,onStatus,"",currentGeneration);
        };
        if (stopButton) stopButton.hidden = false;
        try {
          await audio.play();
        } catch {
          if(generation!==currentGeneration)return;
          onStatus("Đã tạo giọng Google. Nhấn nút Phát trên thanh âm thanh để nghe.");
        }
        return;
      }
      const errorBody = await response.json().catch(() => ({}));
      if (response.status === 413 || errorBody.code === "SPEECH_TEXT_TOO_LONG") {
        finished();
        onStatus(errorBody.message || "Đoạn cần đọc quá dài. Hãy đọc riêng từng mục.");
        return;
      }
      await speakOnDevice(value, onStatus, "", currentGeneration);
    } catch (error) {
      if (generation!==currentGeneration) return;
      if (controller.signal.aborted && controller.signal.reason !== "speech-timeout") return;
      await speakOnDevice(value, onStatus, "", currentGeneration);
    } finally {
      window.clearTimeout(timeout);
      if (request === controller) request = null;
    }
  }

  pauseButton.addEventListener("click", async () => {
    paused = !paused;
    if (audioUrl) {
      if (paused) audio.pause(); else {
        try { await audio.play(); }
        catch { paused=true;pauseButton.textContent="Đọc tiếp";setStatus("Nhấn Phát trên thanh âm thanh để tiếp tục.");return; }
      }
    } else if ("speechSynthesis" in window) {
      if (paused) window.speechSynthesis.pause(); else window.speechSynthesis.resume();
    }
    pauseButton.textContent = paused ? "Đọc tiếp" : "Tạm dừng";
    setStatus(paused ? "Đã tạm dừng." : "Đang đọc tiếp.");
  });
  repeatButton.addEventListener("click", () => { if (lastText) speak(lastText, undefined, { deviceOnly: lastDeviceOnly }); });
  speed.addEventListener("change", () => {
    try { localStorage.setItem("labelvoice.speech-speed", speed.value); } catch { /* Session preference remains usable. */ }
    if (audioUrl) audio.playbackRate = playbackRate();
    else if (utterance) { stop(); setStatus("Đã đổi tốc độ. Nhấn Nghe lại để đọc từ đầu."); }
  });

  if (stopButton) {
    stopButton.addEventListener("click", () => {
      stop();
      setStatus("Đã dừng đọc.");
    });
  }
  window.addEventListener("pagehide", stop);
  window.LabelVoiceSpeech = {
    speak,
    stop,
    configure: ({ cloudEnabled } = {}) => { cloudSpeechEnabled = cloudEnabled === true; },
  };
})();
