(() => {
  "use strict";

  const audio = document.querySelector("#speech-audio");
  const stopButton = document.querySelector("#stop-speech");
  const status = document.querySelector("#result-status");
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
    if (request) request.abort();
    request = null;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    utterance = null;
    clearAudio();
    if (stopButton) stopButton.hidden = true;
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

  async function speakOnDevice(text, onStatus, reason) {
    const voice = await vietnameseVoice();
    if (!voice) {
      onStatus("Chưa dùng được giọng Google Cloud và thiết bị chưa có giọng tiếng Việt. Cần cấu hình Cloud Text-to-Speech để đọc.");
      return;
    }
    utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "vi-VN";
    utterance.voice = voice;
    utterance.onstart = () => {
      if (stopButton) stopButton.hidden = false;
      onStatus(reason || "Đang đọc bằng giọng tiếng Việt trên thiết bị.");
    };
    utterance.onend = () => {
      if (stopButton) stopButton.hidden = true;
      onStatus("Đã đọc xong.");
    };
    utterance.onerror = () => {
      if (stopButton) stopButton.hidden = true;
      onStatus("Thiết bị không phát được giọng tiếng Việt.");
    };
    window.speechSynthesis.speak(utterance);
  }

  async function speak(text, onStatus = setStatus) {
    const value = String(text || "").trim();
    if (!value) {
      onStatus("Mục này chưa có văn bản để đọc.");
      return;
    }
    stop();
    const controller = new AbortController();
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
        audio.onplaying = () => onStatus("Đang đọc bằng giọng Google Cloud.");
        audio.onended = () => {
          if (stopButton) stopButton.hidden = true;
          onStatus("Đã đọc xong.");
        };
        audio.onerror = () => {
          if (stopButton) stopButton.hidden = true;
          onStatus("Không phát được âm thanh. Hãy thử đọc lại.");
        };
        if (stopButton) stopButton.hidden = false;
        try {
          await audio.play();
        } catch {
          onStatus("Đã tạo giọng Google. Nhấn nút Phát trên thanh âm thanh để nghe.");
        }
        return;
      }
      const errorBody = await response.json().catch(() => ({}));
      if (response.status === 413 || errorBody.code === "SPEECH_TEXT_TOO_LONG") {
        onStatus(errorBody.message || "Đoạn cần đọc quá dài. Hãy đọc riêng từng mục.");
        return;
      }
      await speakOnDevice(value, onStatus, "Google Cloud chưa sẵn sàng; đang dùng giọng tiếng Việt trên thiết bị.");
    } catch (error) {
      if (controller.signal.aborted || error.name === "AbortError") return;
      await speakOnDevice(value, onStatus, "Không kết nối được Google Cloud; đang dùng giọng tiếng Việt trên thiết bị.");
    } finally {
      if (request === controller) request = null;
    }
  }

  if (stopButton) {
    stopButton.addEventListener("click", () => {
      stop();
      setStatus("Đã dừng đọc.");
    });
  }
  window.addEventListener("pagehide", stop);
  window.LabelVoiceSpeech = { speak, stop };
})();
