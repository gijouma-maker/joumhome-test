/* Joum-Server: macht die App am Handy installierbar ("App installieren").
   Speichert nichts zwischen – alle Daten kommen immer frisch vom eigenen Server. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<body style="background:#000;color:#fff;font-family:system-ui;padding:32px;text-align:center">' +
    '<h2>Server gerade nicht erreichbar</h2><p>Ist der Laptop an und mit dem Internet verbunden?</p>' +
    '<button onclick="location.reload()" style="padding:12px 20px;border-radius:10px;border:0">Neu laden</button></body>',
    { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
