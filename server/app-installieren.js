/* Joum-Server: Hinweis oben wie bei Amazon & Co.
   - Im Browser und App noch nicht installiert → „Als App installieren?“ (Android: echter Installieren-Knopf, iPhone: kurze Anleitung)
   - App schon installiert, aber im Browser geöffnet → „Öffne die App über das Symbol“
   - In der installierten App → nichts anzeigen
   „Später“ blendet den Hinweis 3 Tage aus. Gilt für alle Apps auf dem eigenen Server (JoumHome, WN, JoumLive). */
(function () {
  if (window.__joumInstall) return; window.__joumInstall = 1;
  try { if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function () {}); } catch (e) {}

  var K = "joum_app_installiert", ZU = "joum_app_hinweis_zu";
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  var eigen = false; try { eigen = matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches || navigator.standalone === true; } catch (e) {}
  if (eigen) { ls(K, "1"); return; }

  var ua = navigator.userAgent || "", ios = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var handy = ios || /android/i.test(ua);
  var name = "App", icon = "";
  var gesperrt = Date.now() - (+ls(ZU) || 0) < 3 * 86400000;
  var frage = null, box = null, gezeigt = "";

  var ml = document.querySelector('link[rel="manifest"]');
  var info = ml ? fetch(ml.href).then(function (r) { return r.json(); }).then(function (m) {
    name = m.short_name && m.short_name.length > 2 ? m.short_name : (m.name || name);
    var i = (m.icons || []).filter(function (x) { return /192/.test(x.sizes || ""); })[0] || (m.icons || [])[0];
    if (i) icon = new URL(i.src, ml.href).href;
  }).catch(function () {}) : Promise.resolve();

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function weg(merken) { if (box) { box.remove(); box = null; } document.documentElement.style.removeProperty("--joum-hinweis"); if (merken) ls(ZU, String(Date.now())); }
  function zeige(art) {
    if (gezeigt === art || (gesperrt && art !== "fertig")) return;
    info.then(function () {
      if (!document.body) return setTimeout(function () { zeige(art); }, 300);
      weg(false); gezeigt = art;
      var text = {
        install: "<b>" + esc(name) + " als App installieren?</b><small>Eigenes Symbol, schneller, ohne Browser.</small>",
        ios: "<b>" + esc(name) + " als App?</b><small>Unten auf Teilen <span style='font-size:15px'>⎋</span> tippen → „Zum Home-Bildschirm“.</small>",
        anleitung: "<b>" + esc(name) + " als App?</b><small>Menü <b>⋮</b> → „App installieren“ oder „Zum Startbildschirm“.</small>",
        offen: "<b>Du hast die " + esc(name) + "-App schon.</b><small>Öffne sie über das Symbol auf deinem Startbildschirm.</small>",
        fertig: "<b>Installiert!</b><small>Nicht auf dem Startbildschirm? In der App-Übersicht das " + esc(name) + "-Symbol lange drücken → „Zum Startbildschirm“.</small>"
      }[art];
      box = document.createElement("div"); box.id = "joumInstall"; box.setAttribute("role", "dialog");
      box.style.cssText = "position:fixed;left:8px;right:8px;top:calc(8px + env(safe-area-inset-top));z-index:2147483000;display:flex;align-items:center;gap:10px;padding:10px 10px 10px 12px;background:#111827;color:#F9FAFB;border:1px solid #374151;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.45);font:14px/1.3 Inter,system-ui,sans-serif;max-width:560px;margin:0 auto";
      box.innerHTML = (icon ? "<img src='" + esc(icon) + "' alt='' style='width:40px;height:40px;border-radius:10px;flex:none'>" : "") +
        "<div style='flex:1;min-width:0;display:flex;flex-direction:column;gap:2px'>" + text.replace("<small>", "<small style='color:#9CA3AF;font-size:12.5px'>") + "</div>" +
        (art === "install" ? "<button id='joumJa' style='all:unset;box-sizing:border-box;flex:none;width:auto;margin:0;border:0;border-radius:10px;padding:9px 12px;background:#FBBF24;color:#111;font:700 13.5px Inter,system-ui,sans-serif;cursor:pointer'>Installieren</button>" : "") +
        "<button id='joumNein' aria-label='Später' style='all:unset;box-sizing:border-box;flex:none;width:auto;margin:0;border:0;background:transparent;color:#9CA3AF;font-size:20px;line-height:1;padding:6px 6px;cursor:pointer'>×</button>";
      document.body.appendChild(box);
      var ja = document.getElementById("joumJa");
      if (ja) ja.onclick = function () {
        if (!frage) return zeige(ios ? "ios" : "anleitung");
        frage.prompt(); frage.userChoice.then(function (c) { frage = null; if (c && c.outcome === "accepted") { ls(K, "1"); zeige("fertig"); } else weg(true); }).catch(function () { weg(false); });
      };
      document.getElementById("joumNein").onclick = function () { weg(art !== "fertig"); };
      if (art === "fertig") setTimeout(function () { weg(false); }, 12000);
    });
  }

  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); frage = e; ls(K, null); zeige("install"); });
  window.addEventListener("appinstalled", function () { ls(K, "1"); zeige("fertig"); });
  // Kommt keine Installier-Frage vom Browser: App ist schon da, oder Browser kann nur per Menü/Teilen installieren
  setTimeout(function () {
    if (frage || !handy) return;
    if (ls(K)) zeige("offen"); else zeige(ios ? "ios" : "anleitung");
  }, 3500);
  window.joumInstallHinweis = function () { gesperrt = false; ls(ZU, null); gezeigt = ""; if (frage) zeige("install"); else zeige(ls(K) ? "offen" : (ios ? "ios" : "anleitung")); };
})();
