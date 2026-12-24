// Cക Learn service worker: only makes the app installable.
// It caches nothing: lessons, videos and notes always come from the server (no offline copies, no downloads).
self.addEventListener("install", (e) => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return; // videos, API calls and files go straight to the network
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title>' +
    '<body style="font-family:Arial,sans-serif;background:#071533;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center">' +
    '<div><h2>You are offline</h2><p>Cക Learn needs the internet. Please connect and try again.</p></div></body>',
    { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
