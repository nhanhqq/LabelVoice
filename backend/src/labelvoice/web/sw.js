"use strict";

const CACHE = "labelvoice-shell-v17";
const SHELL = [
  "/",
  "/styles.css?v=20261118-mobile-pwa-v17",
  "/app.js?v=20261118-mobile-pwa-v17",
  "/features.js?v=20261118-mobile-pwa-v17",
  "/speech.js?v=20261118-mobile-pwa-v17",
  "/pwa.js?v=20261118-mobile-pwa-v17",
  "/manifest.webmanifest",
  "/icons/labelvoice.svg",
  "/icons/labelvoice-192.png",
  "/icons/labelvoice-512.png",
  "/icons/labelvoice-maskable-512.png",
];

const OFFLINE_ASSETS = new Set([
  "/", "/index.html", "/styles.css", "/app.js", "/features.js", "/speech.js", "/pwa.js",
  "/manifest.webmanifest", "/icons/labelvoice.svg", "/icons/labelvoice-192.png",
  "/icons/labelvoice-512.png", "/icons/labelvoice-maskable-512.png",
  "/vendor/zxing/zxing.min.js", "/vendor/tesseract/tesseract.min.js",
  "/vendor/tesseract/worker.min.js", "/vendor/core/tesseract-core.wasm.js",
  "/vendor/tessdata/vie.traineddata.gz",
]);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(async path => {
      try {
        const response = await fetch(path, {cache: "reload"});
        if (response.ok && response.type === "basic") await cache.put(path, response);
      } catch { /* A failed optional icon must not prevent installation. */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("labelvoice-") && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !OFFLINE_ASSETS.has(url.pathname)) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, {cache: "no-cache"});
        if (response.ok) (await caches.open(CACHE)).put("/", response.clone());
        return response;
      } catch {
        return (await (await caches.open(CACHE)).match("/")) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        try { await cache.put(request, response.clone()); }
        catch { /* Keep the live response usable if device storage is full. */ }
      }
      return response;
    } catch {
      return Response.error();
    }
  })());
});
