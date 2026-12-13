/* Joum-Server: macht die App am Handy installierbar ("App installieren").
   Speichert nichts zwischen – alle Daten kommen immer frisch vom eigenen Server. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
/* „Teilen“ aus anderen Apps (PDF-Rechnung, Foto, Screenshot → JoumHome/WN): Android schickt die Dateien per POST an …/teilen.
   Wir legen sie kurz im Cache „joum-teilen“ ab (nur bis die App sie abholt) und öffnen die App mit ?geteilt=1. */
const TEILEN = "joum-teilen";
async function teilenEmpfangen(req) {
  const u = new URL(req.url), basis = u.pathname.replace(/teilen\/?$/, "");
  try {
    const fd = await req.formData(), c = await caches.open(TEILEN);
    for (const k of await c.keys()) await c.delete(k);
    let n = 0;
    for (const [, v] of fd.entries()) {
      if (!(v instanceof File) || !v.size || n >= 20) continue;
      await c.put(new Request("/__geteilt/" + n), new Response(v, { headers: { "Content-Type": v.type || "application/octet-stream", "X-Name": encodeURIComponent(v.name || "datei") } }));
      n++;
    }
    const txt = [fd.get("title"), fd.get("text"), fd.get("url")].filter(Boolean).join(" ").slice(0, 2000);
    if (txt) await c.put(new Request("/__geteilt/text"), new Response(txt));
    return Response.redirect(basis + "?geteilt=" + n, 303);
  } catch (e) { return Response.redirect(basis + "?geteilt=0", 303); }
}
self.addEventListener("fetch", e => {
  if (e.request.method === "POST" && /\/teilen\/?$/.test(new URL(e.request.url).pathname)) return e.respondWith(teilenEmpfangen(e.request));
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<body style="background:#000;color:#fff;font-family:system-ui;padding:32px;text-align:center">' +
    '<h2>Server gerade nicht erreichbar</h2><p>Ist der Laptop an und mit dem Internet verbunden?</p>' +
    '<button onclick="location.reload()" style="padding:12px 20px;border-radius:10px;border:0">Neu laden</button></body>',
    { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
