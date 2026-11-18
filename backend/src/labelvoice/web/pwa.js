(() => {
  "use strict";
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;

  navigator.serviceWorker.register("/sw.js", {scope: "/", updateViaCache: "none"}).catch(() => {});

  let installPrompt = null;
  const installButton = document.querySelector("#install-app");
  const installHint = document.querySelector("#install-hint");
  const installHelp = document.querySelector("#install-help");
  const mobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (mobileDevice && !window.matchMedia("(display-mode: standalone)").matches) {
    installHelp.hidden = false;
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    installButton.hidden = false;
    installHelp.hidden = true;
  });

  installButton.addEventListener("click", async () => {
    if (!installPrompt) return;
    installButton.disabled = true;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    installButton.hidden = true;
    installButton.disabled = false;
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    installButton.hidden = true;
    if (installHint) installHint.hidden = true;
    installHelp.hidden = true;
  });
})();
