/* Server-Modus (WN Entrümpelung, JoumHome …)
   Wird nur vom eigenen Server ausgeliefert (wn-server.js / server-modus.js). Verbindet die App mit
   der Server-Datenbank, dem Foto-Speicher, der KI des Servers und dem Mikrofon. Auf GitHub Pages fehlt die Datei → nichts passiert. */
try { var jiS = document.createElement("script"); jiS.src = "/app-installieren.js"; jiS.defer = true; (document.head || document.documentElement).appendChild(jiS); } catch (e) {} // App installierbar machen + Hinweis „Als App installieren?“
(function () {
  if (window.claude && window.claude.use) return;
  window.__wnServer = true; // App läuft auf dem eigenen Server (z. B. für „Umzug importieren“)
  var H = { "Content-Type": "application/json", "x-wn": "1" };
  function zurAnmeldung() { var w = location.pathname + location.search; location.href = "/anmelden" + (location.search ? "?weiter=" + encodeURIComponent(w) : ""); }
  async function api(pfad, opt) {
    opt = opt || {};
    var r = await fetch("/api/" + pfad, Object.assign({ credentials: "same-origin" }, opt, { headers: Object.assign({}, opt.body && !(opt.body instanceof Blob) ? H : { "x-wn": "1" }, opt.headers || {}) }));
    if (r.status === 401) { zurAnmeldung(); throw new Error("Bitte anmelden"); }
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) { var e = new Error(j.fehler || ("Fehler " + r.status)); e.code = j.code || (r.status === 403 ? "forbidden" : r.status === 429 ? "rate_limited" : "fehler"); throw e; }
    return j;
  }
  function cl(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  var n = 0; function nid() { return Date.now().toString(36) + (++n).toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ---------- Datenbank mit Live-Abgleich ---------- */
  var cols = {}, docs = {}, colSubs = {}, docSubs = {};
  function feuerCol(c) { (colSubs[c] || []).forEach(function (s) { s.f(); }); }
  function feuerDoc(c, id) { (docSubs[c + "/" + id] || []).forEach(function (s) { s.f(); }); }
  function setzeLokal(c, id, data) {
    if (cols[c]) { if (data == null) delete cols[c][id]; else cols[c][id] = data; }
    if ((c + "/" + id) in docs) docs[c + "/" + id] = data == null ? null : data;
    feuerCol(c); feuerDoc(c, id);
  }
  async function ladeCol(c) { try { cols[c] = await api("col/" + encodeURIComponent(c)); feuerCol(c); } catch (e) { (colSubs[c] || []).forEach(function (s) { s.err && s.err(e); }); } }
  async function ladeDoc(c, id) { try { var d = await api("doc/" + encodeURIComponent(c) + "/" + encodeURIComponent(id)); docs[c + "/" + id] = d.exists ? d.data : null; feuerDoc(c, id); } catch (e) { (docSubs[c + "/" + id] || []).forEach(function (s) { s.err && s.err(e); }); } }
  function schreib(meth, c, id, data) {
    return api("doc/" + encodeURIComponent(c) + "/" + encodeURIComponent(id), { method: meth, body: data === undefined ? undefined : JSON.stringify({ data: data }) })
      .catch(function (e) { ladeCol(c); ladeDoc(c, id); throw e; });
  }
  function aktuell(c, id) { var k = c + "/" + id; if (k in docs && docs[k]) return docs[k]; return cols[c] ? cols[c][id] : undefined; }
  function ref(c, id) {
    return {
      id: id,
      toString: function () { return c + "/" + id; },
      set: async function (d, opt) { if (opt && opt.merge) return this.update(d); setzeLokal(c, id, cl(d) || {}); await schreib("PUT", c, id, cl(d) || {}); },
      update: async function (d) { var neu = cl(aktuell(c, id) || {}); Object.keys(d || {}).forEach(function (k) { var v = cl(d[k]); if (k.indexOf(".") < 0) { neu[k] = v; return; } var ks = k.split("."), o = neu; for (var i = 0; i < ks.length - 1; i++) { if (!o[ks[i]] || typeof o[ks[i]] !== "object") o[ks[i]] = {}; o = o[ks[i]]; } o[ks[ks.length - 1]] = v; }); setzeLokal(c, id, neu); await schreib("PATCH", c, id, cl(d)); },
      delete: async function () { setzeLokal(c, id, null); await schreib("DELETE", c, id); },
      get: async function () { await ladeDoc(c, id); var v = docs[c + "/" + id]; return { exists: !!v, id: id, data: function () { return cl(v || {}); } }; },
      onSnapshot: function (cb, err) {
        var k = c + "/" + id, s = { f: function () { var v = k in docs ? docs[k] : (cols[c] || {})[id]; cb({ exists: !!v, id: id, data: function () { return cl(v || {}); } }); }, err: err };
        (docSubs[k] = docSubs[k] || []).push(s);
        if (k in docs) setTimeout(s.f, 0); else ladeDoc(c, id);
        return function () { docSubs[k] = docSubs[k].filter(function (x) { return x !== s; }); };
      }
    };
  }
  var db = {
    collection: function (c) {
      return {
        doc: function (id) { return ref(c, id || nid()); },
        get: async function () { await ladeCol(c); var o = cols[c] || {}, ids = Object.keys(o); return { docs: ids.map(function (id) { return { id: id, exists: true, data: function () { return cl(o[id]); } }; }), size: ids.length, empty: !ids.length }; },
        onSnapshot: function (cb, err) {
          var s = { f: function () { var o = cols[c] || {}; var ids = Object.keys(o); cb({ docs: ids.map(function (id) { return { id: id, exists: true, data: function () { return cl(o[id]); } }; }), size: ids.length, empty: !ids.length, metadata: { fromCache: false } }); }, err: err };
          (colSubs[c] = colSubs[c] || []).push(s);
          if (cols[c]) setTimeout(s.f, 0); else ladeCol(c);
          return function () { colSubs[c] = colSubs[c].filter(function (x) { return x !== s; }); };
        }
      };
    },
    doc: function (p) { var i = p.indexOf("/"); return ref(p.slice(0, i), p.slice(i + 1)); }
  };
  var es, warOffen = false;
  function verbinde() {
    es = new EventSource("/api/live");
    es.onmessage = function (e) { try { var m = JSON.parse(e.data); setzeLokal(m.col, m.id, m.data); } catch (x) {} };
    es.onopen = function () { if (warOffen) { Object.keys(cols).forEach(ladeCol); Object.keys(docs).forEach(function (k) { var a = k.split("/"); ladeDoc(a[0], a[1]); }); } warOffen = true; };
  }

  /* ---------- „Teilen“ aus anderen Apps abholen (sw.js legt die Dateien in den Cache „joum-teilen“) ---------- */
  window.joumGeteilt = async function () {
    var q = new URLSearchParams(location.search).get("geteilt"); if (q == null) return null;
    try { var u = new URL(location.href); u.searchParams.delete("geteilt"); history.replaceState(history.state, "", u.pathname + u.search + u.hash); } catch (e) {}
    var out = { files: [], text: "", fehlt: q === "x", anzahl: q, diag: [] };
    try { var c = await caches.open("joum-teilen"), ks = await c.keys();
      for (var i = 0; i < ks.length; i++) { var r = await c.match(ks[i]); if (!r) continue;
        if (/\/text$/.test(ks[i].url)) out.text = await r.text();
        else { var b = await r.blob(), nm = decodeURIComponent(r.headers.get("X-Name") || "datei"), ty = b.type || r.headers.get("Content-Type") || "";
          /* Manche Apps (Bank, Downloads) schicken PDFs ohne richtigen Typ oder ohne Endung → am Dateianfang erkennen (14.12.) */
          try { var kopf = new Uint8Array(await b.slice(0, 12).arrayBuffer()), hx = Array.prototype.map.call(kopf, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
            if (hx.indexOf("25504446") === 0) { ty = "application/pdf"; if (!/\.pdf$/i.test(nm)) nm += ".pdf"; }
            else if (hx.indexOf("ffd8ff") === 0) { ty = "image/jpeg"; if (!/\.jpe?g$/i.test(nm)) nm += ".jpg"; }
            else if (hx.indexOf("89504e47") === 0) { ty = "image/png"; if (!/\.png$/i.test(nm)) nm += ".png"; }
            else if (hx.slice(16, 24) === "57454250") { ty = "image/webp"; } } catch (e) {}
          out.diag.push(nm + " · " + (ty || "?") + " · " + Math.round(b.size / 1024) + " KB");
          out.files.push(new File([b], nm, { type: ty })); }
        await c.delete(ks[i]); } } catch (e) {}
    return out;
  };

  /* Text eines Fotos lesen – Joum-OCR auf dem Lenovo (lokal, 1–3 Sek.), zum automatischen Sortieren (13.12.) */
  window.joumOcrText = async function (blob, opt) { try { var j = await api("ocr-text" + (opt && opt.roh ? "?roh=1" : ""), { method: "POST", body: blob, headers: { "Content-Type": blob.type || "image/jpeg" } }); return j.text == null ? null : String(j.text); } catch (e) { return null; } };

  /* ---------- Dateien ---------- */
  window.__wnBlob = function (id) { return id ? "/api/datei/" + encodeURIComponent(id) : ""; };
  window.__jhAsset = function (id) { if (!id) return ""; if (/^(blob:|data:|https?:|\/)/.test(id)) return id; return "/api/datei/" + encodeURIComponent(id); };
  async function hochladen(b, wunschId) { return await api("datei" + (wunschId ? "?id=" + encodeURIComponent(wunschId) : ""), { method: "POST", body: b, headers: { "Content-Type": (b && b.type) || "application/octet-stream" } }); }
  var assets = { upload: function (b) { return hochladen(b); }, write: function (b) { return hochladen(b); },
    delete: async function (id) { try { await api("datei/" + encodeURIComponent(id), { method: "DELETE" }); } catch (e) {} return true; } };
  /* Downloads über den Server (echte Adresse) – Blob-Downloads schlagen in der installierten App am Android-Handy oft fehl (13.12.) */
  window.joumDlUrl = async function (blob, name, inline) { var j = await api("download?name=" + encodeURIComponent(name || "datei"), { method: "POST", body: blob, headers: { "Content-Type": blob.type || "application/octet-stream" } }); return j.url + (inline ? "?inline=1" : ""); };
  function blobDl(d, name) { var a = document.createElement("a"); a.href = URL.createObjectURL(d); a.download = name || "download"; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 60000); }
  var downloads = { save: async function (o) { var d = o.data instanceof Blob ? o.data : new Blob([o.data]); var name = o.filename || "download";
    try { var u = await window.joumDlUrl(d, name); var a = document.createElement("a"); a.href = u; a.rel = "noopener"; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 2000); }
    catch (e) { blobDl(d, name); } } };

  /* ---------- KI ---------- */
  function b64(blob) { return new Promise(function (ok, no) { var fr = new FileReader(); fr.onload = function () { var s = String(fr.result); ok({ media_type: (s.match(/^data:([^;]+)/) || [])[1] || blob.type || "image/jpeg", data: s.split(",")[1] || "" }); }; fr.onerror = no; fr.readAsDataURL(blob); }); }
  async function bildDaten(x) {
    if (!x) return null;
    if (x instanceof Blob) return b64(x);
    if (typeof x === "string") { if (x.indexOf("data:") === 0) return { media_type: x.slice(5, x.indexOf(";")), data: x.split(",")[1] }; var r = await fetch(x, { credentials: "same-origin" }); return b64(await r.blob()); }
    if (x.data && typeof x.data === "string") return { media_type: x.mediaType || x.media_type || "image/jpeg", data: x.data };
    if (x.blob instanceof Blob) return b64(x.blob);
    return null;
  }
  async function frage(prompt, opts, alsJson) {
    var bilder = [];
    for (var i of ((opts && opts.images) || [])) { var d = await bildDaten(i); if (d) bilder.push(d); }
    var nachr = Array.isArray(prompt) ? prompt : null;
    var koerper = JSON.stringify({ prompt: nachr ? "" : String(prompt), nachrichten: nachr, bilder: bilder, json: !!alsJson, pruefen: !!(bilder.length && alsJson && window.__wnPruefen && window.__wnPruefen()), schnell: !!(opts && opts.schnell) });
    if (!bilder.length) return api("ki", { method: "POST", body: koerper });
    // Fotos/Verträge: als Hintergrund-Auftrag – kein Abbruch bei langer KI-Arbeit, kurzem Funkloch oder App im Hintergrund
    var auftrag = null;
    try { auftrag = await api("ki-job", { method: "POST", body: koerper }); } catch (e) { if (e.code === "fehler" && /Unbekannte Adresse/.test(e.message)) return api("ki", { method: "POST", body: koerper }); throw e; }
    var bis = Date.now() + 20 * 60000, fehler = 0;
    while (Date.now() < bis) {
      await new Promise(function (r) { setTimeout(r, 4000); });
      var j; try { j = await api("ki-job/" + auftrag.id); fehler = 0; } catch (e) { if (e.code === "weg") throw e; if (++fehler > 60) throw e; continue; }
      if (j.status === "fertig") return j.r || {};
      if (j.status === "fehler") { var er = new Error(j.fehler || "KI-Fehler"); er.code = j.code || "fehler"; throw er; }
    }
    var zu = new Error("Die KI hat zu lange gebraucht."); zu.code = "fehler"; throw zu;
  }
  function leseJson(t) { t = String(t || "").replace(/```(?:json)?/g, "").trim(); try { return JSON.parse(t); } catch (e) {} var a = t.search(/[\[{]/), b = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]")); if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1)); throw new Error("KI-Antwort unlesbar"); }
  var sample = async function (prompt, opts) { var r = await frage(prompt, opts, false); if (opts && typeof opts.onText === "function") { try { opts.onText({ text: r.text }); } catch (e) {} } return { text: r.text }; };
  sample.json = async function (prompt, opts) { var r = await frage(prompt, opts, true); window.__wnVergleich = null;
    if (r.vergleich) { try { window.__wnVergleich = { claude: leseJson(r.vergleich), zeit: Date.now() }; } catch (e) {} } else if (r.vergleichFehler) window.__wnVergleich = { fehler: r.vergleichFehler, zeit: Date.now() };
    return leseJson(r.text); };
  /* Prüf-Modus (nur Master/Claude-Freigabe mit Schlüssel): jeder Beleg wird zusätzlich von Claude gelesen und verglichen */
  window.__wnPruefen = function () { try { return localStorage.getItem("joum_pruefen") === "1" && !!(window.__wnIch && window.__wnIch.claude && window.__wnIch.claudeSchluessel); } catch (e) { return false; } };
  sample.limits = async function () { return { images: { maxCount: window.__wnKiLangsam ? 4 : 8 } }; };

  /* ---------- Mikrofon (Spracherkennung des Browsers) ---------- */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition, dictation = null;
  if (SR) {
    var LANG = { de: "de-DE", en: "en-GB", tr: "tr-TR", ar: "ar-SA", ru: "ru-RU", es: "es-ES", fr: "fr-FR", nl: "nl-NL" };
    var cbP = [], cbF = [], cbS = [], rec = null;
    dictation = {
      onPartial: function (f) { cbP.push(f); }, onFinal: function (f) { cbF.push(f); }, onState: function (f) { cbS.push(f); },
      active: function () { return !!rec; }, // als Funktion – so erwartet es JoumHome (st.dict.active())
      stop: async function () { if (rec) rec.stop(); },
      start: function (opts) {
        return new Promise(function (ok, no) {
          var fehler = null; rec = new SR();
          var l = (opts && opts.language) || "de"; if (!opts || !opts.language) { try { l = localStorage.getItem("wn_ui_lang") || document.documentElement.lang || "de"; } catch (e) {} }
          rec.lang = LANG[l] || "de-DE"; rec.interimResults = true; rec.continuous = true;
          var prevFin = "";
          rec.onresult = function (e) {
            var zw = "";
            for (var i = e.resultIndex; i < e.results.length; i++) { var t = e.results[i][0].transcript; if (e.results[i].isFinal) { t = t.trim(); if (!t) continue;
              /* Android liefert den Satz oft immer wieder wachsend („wie“, „wie ist“ …) – nur das Neue anhängen (13.12.2026) */
              var tl = t.toLowerCase(), pl = prevFin.toLowerCase(), neu = t;
              if (pl && tl.indexOf(pl) === 0) { neu = t.slice(prevFin.length).trim(); prevFin = t; }
              else if (pl && pl.indexOf(tl) === 0) neu = "";
              else prevFin = t;
              if (neu) cbF.forEach(function (f) { f({ text: neu + " " }); }); } else zw += t; }
            if (zw) cbP.forEach(function (f) { f({ text: zw.trim() }); });
          };
          rec.onerror = function (e) { fehler = Object.assign(new Error(e.error), { code: e.error === "not-allowed" || e.error === "service-not-allowed" ? "not_granted" : (e.error === "no-speech" || e.error === "aborted") ? "stopped" : "unavailable" }); };
          rec.onend = function () { rec = null; cbS.forEach(function (f) { f({ state: "idle" }); }); fehler ? no(fehler) : ok(); };
          try { rec.start(); cbS.forEach(function (f) { f({ state: "listening" }); }); } catch (e) { no(e); }
        });
      }
    };
  }

  /* ---------- Anmeldung ---------- */
  var ich = null;
  var bereit = (async function () {
    try { ich = await api("ich"); } catch (e) { return; }
    window.__wnIch = ich; // angemeldete Person (Begrüßung mit eigenem Namen)
    try { window.JH_STAND = ich.stand || ""; } catch (e) {}
    if (ich.updateHinweis) { try { if (localStorage.getItem("wn_upd_hinweis") !== ich.updateHinweis) { localStorage.setItem("wn_upd_hinweis", ich.updateHinweis); setTimeout(function () { var b = document.createElement("div"); b.textContent = "ℹ " + ich.updateHinweis + "  ✕"; b.style.cssText = "position:fixed;left:12px;right:12px;bottom:96px;z-index:2147483001;background:#141414;color:#F5F5F5;border:1px solid #E0A53E;border-radius:14px;padding:12px 14px;font:500 13px Inter,system-ui,sans-serif;cursor:pointer"; b.onclick = function () { b.remove(); }; document.body.appendChild(b); setTimeout(function () { b.remove(); }, 20000); }, 1500); } } catch (e) {} }
    // Updates automatisch übernehmen: hat der Server eine neue Version, lädt die App von selbst neu (nicht mitten im Tippen)
    (function () {
      var stand = ich.stand; if (!stand) return;
      function tippt() { var a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== "button") || !!document.querySelector("#bd.open, .sheet.open, dialog[open], [data-jh-halt]") || !!(window.__jhExtern && Date.now() - window.__jhExtern < 10 * 60000) || !!document.getElementById("deSt") || !!document.getElementById("drSt") || !!document.getElementById("fpSt"); }
      async function pruef(sofort) {
        try { var j = await api("ich"); if (!j || !j.stand || j.stand === stand) return;
          var vh = function (x) { return String(x).split("-")[0]; }; if (vh(j.stand) !== "x" && vh(j.stand) === vh(stand)) { stand = j.stand; return; } // nur Neustart, kein neuer Code → nicht neu laden
          if (!sofort && tippt()) return; // später nochmal
          var h = document.createElement("div"); h.textContent = "Neue Version – wird geladen …";
          h.style.cssText = "position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147483001;background:#111827;color:#F9FAFB;border:1px solid #374151;border-radius:999px;padding:8px 14px;font:600 13px Inter,system-ui,sans-serif";
          document.body.appendChild(h); setTimeout(function () { location.reload(); }, 900);
        } catch (e) {}
      }
      /* Zurück aus einer anderen App (Galerie, Dateien, Kamera, WhatsApp …): NICHT sofort neu laden – sonst sind gerade gewählte
         Fotos/PDFs weg und es wirkt wie ein Absturz (13.12.). Erst prüfen, wenn 45 Sek. lang nichts angetippt wurde. */
      var zuletzt = Date.now(); ["pointerdown", "keydown", "touchstart"].forEach(function (ev) { document.addEventListener(ev, function () { zuletzt = Date.now(); }, true); });
      try { var oc = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type === "file") window.__jhExtern = Date.now(); return oc.apply(this, arguments); }; } catch (e) {}
      try { if (navigator.share) { var os = navigator.share.bind(navigator); navigator.share = function (d) { window.__jhExtern = Date.now(); return os(d); }; } } catch (e) {}
      document.addEventListener("change", function (e) { if (e.target && e.target.type === "file") window.__jhExtern = Date.now(); }, true);
      var warte = null;
      document.addEventListener("visibilitychange", function () { if (document.visibilityState !== "visible") return; zuletzt = Date.now(); clearTimeout(warte);
        warte = setTimeout(function ruhig() { if (Date.now() - zuletzt < 45000) { warte = setTimeout(ruhig, 15000); return; } pruef(false); }, 45000); });
      setInterval(function () { if (document.visibilityState === "visible" && Date.now() - zuletzt > 45000) pruef(false); }, 3 * 60000);
    })();
    if (ich && ich.pwNeu && location.pathname.indexOf("/zugaenge") !== 0) { location.href = "/zugaenge?neu=1"; return; } // Start-Passwort → erst eigenes wählen
    if (ich && ich.rolle === "master") { // Master ohne gewählten Vermieter: direkt ins eigene Vermieter-Profil (Startprofil), sonst Übersicht
      if (ich.mandanten) { try { var r = await fetch("/api/mandant-wahl", { method: "POST", credentials: "same-origin", headers: { "x-wn": "1", "content-type": "application/json" }, body: JSON.stringify({ id: ich.stamm != null ? ich.stamm : "", stamm: ich.stamm != null }) }); if (r.ok) { location.reload(); return; } } catch (e) {} }
      location.href = "/zugaenge"; return; }
    window.__wnKiLangsam = ich.kiArt === "lokal"; // eigene KI ohne Grafikkarte: Zusatzschritte sparen
    verbinde();
  })();
  var user = {
    isOwner: async function () { await bereit; return !!ich && ich.rolle === "owner"; },
    canEdit: async function () { await bereit; return !!ich && (ich.rolle === "owner" || ich.rolle === "admin"); },
    id: async function () { await bereit; return ich && ich.id; },
    profiles: async function (ids) { return api("profile", { method: "POST", body: JSON.stringify({ ids: ids }) }); },
    search: async function (q) { return api("suche", { method: "POST", body: JSON.stringify({ q: q || "" }) }); }
  };
  var caps = { db: db, user: user, assets: assets, downloads: downloads, sample: sample, dictation: dictation };
  window.claude = { use: async function (name) { await bereit; if (name === "sample" && ich && !ich.ki) return null; return Object.prototype.hasOwnProperty.call(caps, name) ? caps[name] : null; } };
  window.__wnServer = true;

  /* ---------- Umzug: ZIP aus der Claude-Version von JoumHome einlesen ---------- */
  function ladeZip() { return window.JSZip ? Promise.resolve() : new Promise(function (ok, no) { var s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"; s.onload = ok; s.onerror = function () { no(new Error("ZIP-Werkzeug konnte nicht geladen werden")); }; document.head.appendChild(s); }); }
  function kontoEigen() {
    var e = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    var rolle = ich.master ? "Master · sieht gerade: " + (ich.mandantName || "–") : (ich.rolleName || "");
    var k = "display:inline-block;padding:10px 14px;border-radius:999px;border:1px solid rgba(148,163,184,.35);background:rgba(148,163,184,.12);color:inherit;font:600 14px Inter,system-ui,sans-serif;text-decoration:none;cursor:pointer";
    return "<div class='wnKonto' style='display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:16px;border:1px solid rgba(148,163,184,.25);background:rgba(148,163,184,.08);margin:0 0 14px;text-align:left'>" +
      "<div style='font:700 15px Inter,system-ui,sans-serif'>Mein Zugang</div>" +
      "<div><b>" + e(ich.name) + "</b> <span style='opacity:.65'>· " + e(ich.login || "") + "</span><div style='opacity:.7;font-size:13px'>" + e(rolle) + "</div></div>" +
      "<div style='display:flex;flex-wrap:wrap;gap:8px'>" +
      (ich.master ? "<a href='/zugaenge' style='" + k + "'>Vermieter wechseln</a>" : "") +
      "<a href='/zugaenge' style='" + k + "'>" + (ich.rolle === "owner" ? "Zugänge verwalten" : "Passwort ändern") + "</a>" +
      ((ich.rolle === "owner" || ich.master) ? "<button type='button' onclick='JH.wunsch()' style='" + k + "'>💡 Wunsch oder Problem</button>" : "") +
      "<button type='button' onclick='JH.abmelden()' style='" + k + "'>Abmelden</button></div>" + (ich.claude ? "<div style='font-size:13px;opacity:.75'>✓ Claude ist für dich freigeschaltet</div>" : "") +
      (!ich.ki && !ich.ohneKi && ich.rolle === "owner" ? "<div style='color:#FBBF24;font-size:13px'>KI aus – siehe ANLEITUNG.md</div>" : "") + stimmeHtml() + "</div>";
  }
  // Stimme der Ansage wählen (gilt in jeder Sprache; JoumHome hat dafür seinen eigenen Dialog)
  var STILE = [["rounded", "Warm & tief"], ["airy", "Hell & freundlich"], ["glassy", "Klar & ruhig"], ["buttery", "Weich & natürlich"]];
  var PROBE = { de: "Guten Tag. So klingt diese Stimme.", en: "Hello. This is how this voice sounds.", tr: "Merhaba. Bu ses böyle duyuluyor.", ar: "مرحباً. هكذا يبدو هذا الصوت.", ru: "Здравствуйте. Так звучит этот голос.", pl: "Dzień dobry. Tak brzmi ten głos.", fr: "Bonjour. Voici cette voix.", es: "Hola. Así suena esta voz.", it: "Buongiorno. Così suona questa voce.", uk: "Добрий день. Так звучить цей голос.", fa: "سلام. این صدا اینطور است.", ku: "Silav. Ev deng wiha ye." };
  function sprache() { var l = ""; try { l = localStorage.getItem("wn_ui_lang") || ""; } catch (e) {} return (l || document.documentElement.lang || navigator.language || "de").slice(0, 2).toLowerCase(); }
  function stimmeHtml() {
    if (!window.__webTts) return "";
    var cur = "buttery"; try { cur = localStorage.getItem("joum_stimme") || "buttery"; } catch (e) {}
    var k = "padding:9px 12px;border-radius:12px;border:1px solid rgba(148,163,184,.35);background:rgba(148,163,184,.12);color:inherit;font:600 14px Inter,system-ui,sans-serif";
    return "<div style='display:flex;flex-wrap:wrap;gap:8px;align-items:center'><span style='font-size:13px;opacity:.75'>Stimme der Ansage</span>" +
      "<select style='" + k + "' onchange='JH.stimme(this.value)'>" + STILE.map(function (x) { return "<option value='" + x[0] + "'" + (x[0] === cur ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + "</select>" +
      "<button type='button' style='" + k + ";cursor:pointer' onclick='JH.stimme()'>▶ Anhören</button></div>";
  }
  function stimme(stil) {
    try { if (stil) localStorage.setItem("joum_stimme", stil); stil = stil || localStorage.getItem("joum_stimme") || "buttery"; } catch (e) {}
    var l = sprache(); if (window.__webTts) window.__webTts.speak(PROBE[l] || PROBE.de, { language: l, voice: stil }).catch(function () {});
  }
  // Platzhalter <div data-wn-konto></div> in einer App automatisch füllen
  function kontoFuellen() { if (!ich) return; document.querySelectorAll("[data-wn-konto]:not([data-gefuellt])").forEach(function (el) { el.setAttribute("data-gefuellt", "1"); el.innerHTML = kontoEigen(); }); }
  // kleines Fenster unter dem Männchen (für Apps ohne eigenes Profil)
  function kontoPanel(anker) {
    var alt = document.getElementById("wnKontoPanel"); if (alt) { alt.remove(); return; }
    var p = document.createElement("div"); p.id = "wnKontoPanel";
    var r = anker && anker.getBoundingClientRect ? anker.getBoundingClientRect() : { bottom: 56, right: innerWidth - 8 };
    var bw = Math.min(340, innerWidth - 16), links = Math.max(8, Math.min(innerWidth - bw - 8, Math.round(r.right - bw)));
    p.style.cssText = "position:fixed;z-index:2147482000;top:" + Math.round(r.bottom + 8) + "px;left:" + links + "px;width:" + bw + "px;background:#0F172A;color:#F1F5F9;border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.5);padding:6px";
    p.innerHTML = kontoEigen().replace("margin:0 0 14px", "margin:0");
    document.body.appendChild(p);
    setTimeout(function () { document.addEventListener("click", function zu(ev) { if (!p.contains(ev.target) && ev.target !== anker) { p.remove(); document.removeEventListener("click", zu, true); } }, true); }, 0);
  }
  /* Warum geht die KI nicht? Klartext statt fehlendem Knopf */
  async function kiCheck(still) {
    var t;
    try { var o = await api("kistatus");
      if (o.art === "aus") t = "Die KI ist auf dem Server ausgeschaltet (WN_KI=aus in der .env auf dem Lenovo).";
      else if (o.art === "anthropic" && !o.schluessel) t = "Claude ist eingestellt, aber kein Schlüssel in der .env auf dem Lenovo.";
      else if (o.ollama === false) t = "Die eigene KI auf dem Lenovo antwortet nicht. Ist der Lenovo an und läuft Ollama? (Ollama-Symbol unten rechts in der Taskleiste – sonst Lenovo neu starten.)";
      else if (o.ollama && o.modell && o.modelle.indexOf(o.modell) < 0 && !o.modelle.some(function (m) { return m.indexOf(o.modell.split(":")[0]) === 0; })) t = "Das KI-Modell " + o.modell + " fehlt auf dem Lenovo. Dort in PowerShell: ollama pull " + o.modell;
      else t = "Die KI ist bereit" + (o.claude ? " (mit Claude)" : " (eigene KI auf dem Lenovo)") + ".";
    } catch (e) { t = "Der Server ist gerade nicht erreichbar – ist der Lenovo an und mit dem Internet verbunden?"; }
    if (!still) { try { alert(t); } catch (e) {} }
    return t;
  }
  /* Wunsch oder Problem melden – mit Auswahl, Text und Diktat */
  function wunsch(art) {
    var bg = document.createElement("div");
    bg.style.cssText = "position:fixed;inset:0;z-index:2147483600;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center";
    bg.innerHTML = "<div style='all:initial;font:15px/1.45 system-ui,sans-serif;background:#161616;color:#eee;width:100%;max-width:560px;border-radius:22px 22px 0 0;padding:20px 18px calc(18px + env(safe-area-inset-bottom));box-sizing:border-box'>" +
      "<div style='font-weight:700;font-size:18px;margin-bottom:10px'>💡 Wunsch oder Problem</div>" +
      "<div style='display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px'><button data-a='idee' style='all:unset;cursor:pointer;padding:9px 14px;border-radius:999px;border:1px solid #444'>Ich möchte gern …</button><button data-a='problem' style='all:unset;cursor:pointer;padding:9px 14px;border-radius:999px;border:1px solid #444'>Etwas geht nicht</button></div>" +
      "<textarea id='wuT' rows='5' placeholder='Beschreibe kurz, was du möchtest oder was nicht geht …' style='all:unset;display:block;width:100%;box-sizing:border-box;min-height:110px;padding:12px;border-radius:12px;background:#0d0d0d;border:1px solid #333;white-space:pre-wrap'></textarea>" +
      "<div id='wuI' style='font-size:13px;color:#aaa;margin-top:8px'></div>" +
      "<div style='display:flex;gap:8px;justify-content:flex-end;align-items:center;margin-top:12px'><button data-a='mic' aria-label='Sprechen' style='all:unset;cursor:pointer;padding:10px 12px;border-radius:999px;border:1px solid #444;margin-right:auto'>🎤</button><button data-a='zu' style='all:unset;cursor:pointer;padding:10px 14px;border-radius:999px;border:1px solid #444'>Abbrechen</button><button data-a='los' style='all:unset;cursor:pointer;padding:10px 16px;border-radius:999px;background:#e0b040;color:#111;font-weight:700'>Senden</button></div></div>";
    document.body.appendChild(bg);
    var typ = art || "idee", ta = bg.querySelector("#wuT"), info = bg.querySelector("#wuI");
    function mark() { bg.querySelectorAll("[data-a=idee],[data-a=problem]").forEach(function (b) { var on = b.getAttribute("data-a") === typ; b.style.background = on ? "#e0b040" : "transparent"; b.style.color = on ? "#111" : "#eee"; }); info.textContent = typ === "problem" ? "Ich prüfe gleich mit, ob die KI und der Server erreichbar sind, und hänge das an." : "Landet in der Ideen-Liste beim Master – dort entscheidest du: einbauen oder nicht."; }
    mark(); setTimeout(function () { ta.focus(); }, 50);
    bg.addEventListener("click", async function (e) {
      var b = e.target.closest ? e.target.closest("[data-a]") : null; if (e.target === bg) return bg.remove(); if (!b) return;
      var a = b.getAttribute("data-a");
      if (a === "idee" || a === "problem") { typ = a; mark(); }
      if (a === "zu") bg.remove();
      if (a === "mic") { var SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) { info.textContent = "Sprechen geht in diesem Browser nicht – bitte tippen."; return; } var r = new SR(); r.lang = "de-DE"; r.interimResults = false; info.textContent = "Ich höre zu …"; r.onresult = function (ev) { ta.value = (ta.value ? ta.value + " " : "") + ev.results[0][0].transcript; info.textContent = ""; }; r.onerror = function () { info.textContent = "Nicht verstanden – bitte nochmal."; }; r.start(); }
      if (a === "los") { var t = ta.value.trim(); if (!t) { info.textContent = "Bitte kurz beschreiben."; return; } b.textContent = "…";
        if (typ === "problem") { var k = await kiCheck(true); t = "[Problem] " + t + "\n(App: " + location.host + location.pathname + " · KI-Check: " + k + ")"; }
        try { await api("ideen", { method: "POST", body: JSON.stringify({ text: t }) }); bg.remove(); try { alert(typ === "problem" ? "Danke! Das Problem ist gemeldet." : "Danke! Dein Wunsch ist beim Master angekommen."); } catch (x) {} }
        catch (x) { info.textContent = x.message || "Ging nicht"; b.textContent = "Senden"; } }
    });
  }
  /* Zugangsdaten per WhatsApp schicken (Link zur App + Benutzername + Start-Passwort) */
  function waNummer(t) { var d = String(t || "").replace(/[^0-9+]/g, ""); if (!d) return ""; if (d.indexOf("+") === 0) d = d.slice(1); else if (d.indexOf("00") === 0) d = d.slice(2); else if (d.indexOf("0") === 0) d = "49" + d.slice(1); return d; }
  function waText(o) {
    var app = (document.title || "die App").split(/[·|–-]/)[0].trim(), vn = String(o.name || "").split(" ")[0];
    return "Hallo " + (vn || "") + ",\n\nhier ist dein Zugang zu " + app + ":\n👉 " + location.origin + "/\n\nBenutzername: " + o.login + "\nPasswort: " + o.pass +
      "\n\nBeim ersten Anmelden wählst du ein eigenes Passwort.\nTipp: Link im Browser öffnen und im Menü „App installieren“ bzw. „Zum Startbildschirm“ tippen – dann hast du die App auf dem Handy.";
  }
  function whatsapp(o) { var n = waNummer(o.telefon); try { window.__jhExtern = Date.now(); } catch (e) {} window.open("https://wa.me/" + n + "?text=" + encodeURIComponent(waText(o)), "_blank"); }
  /* Fenster: Zugang ist angelegt → Daten zeigen + per WhatsApp schicken */
  function zugangZeigen(o) {
    var bg = document.createElement("div"), e = function (x) { return String(x == null ? "" : x).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    bg.setAttribute("data-jh-halt", "1"); bg.style.cssText = "position:fixed;inset:0;z-index:2147483600;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center";
    bg.innerHTML = "<div style='all:initial;font:15px/1.45 system-ui,sans-serif;background:#161616;color:#eee;width:100%;max-width:560px;border-radius:22px 22px 0 0;padding:20px 18px calc(18px + env(safe-area-inset-bottom));box-sizing:border-box'>" +
      "<div style='font-weight:700;font-size:18px;margin-bottom:6px'>" + (o.schon ? "Hat schon einen Zugang" : o.neuesPw ? "✓ Neues Passwort" : "✓ Zugang angelegt") + "</div>" +
      "<div style='color:#aaa;margin-bottom:12px'>" + e(o.name) + "</div>" +
      "<div style='background:#0d0d0d;border:1px solid #333;border-radius:12px;padding:12px;font-family:ui-monospace,monospace'>Benutzername: <b>" + e(o.login) + "</b>" + (o.pass ? "<br>Passwort: <b>" + e(o.pass) + "</b>" : "<br><span style='color:#aaa'>Das alte Passwort ist nicht mehr sichtbar.</span>") + "</div>" +
      "<div style='font-size:13px;color:#aaa;margin-top:8px'>" + (o.pass ? "Beim ersten Anmelden muss ein eigenes Passwort gewählt werden." : "") + (o.telefon ? "" : " Keine Handynummer hinterlegt – WhatsApp fragt nach dem Kontakt.") + "</div>" +
      "<div style='display:flex;gap:8px;justify-content:flex-end;margin-top:14px'><button data-a='zu' style='all:unset;cursor:pointer;padding:10px 14px;border-radius:999px;border:1px solid #444'>Schließen</button>" +
      (o.pass ? "<button data-a='wa' style='all:unset;cursor:pointer;padding:10px 16px;border-radius:999px;background:#25D366;color:#062;font-weight:700'>Per WhatsApp schicken</button>" : (o.col && o.id ? "<button data-a='neu' style='all:unset;cursor:pointer;padding:10px 16px;border-radius:999px;background:#25D366;color:#062;font-weight:700'>Neues Passwort + WhatsApp</button>" : "")) + "</div></div>";
    document.body.appendChild(bg);
    bg.addEventListener("click", function (ev) { var b = ev.target.closest ? ev.target.closest("[data-a]") : null; if (ev.target === bg || (b && b.getAttribute("data-a") === "zu")) bg.remove(); if (b && b.getAttribute("data-a") === "wa") whatsapp(o); if (b && b.getAttribute("data-a") === "neu") { bg.remove(); zugangAuto(o.col, o.id, false, true, o.telefon).catch(function (x) { alert(x.message || "Ging nicht"); }); } });
  }
  /* Mieter/Handwerker bekommt automatisch einen Zugang (z. B. nach Vertrags-Unterschrift) */
  async function zugangAuto(col, id, still, neu, telefon) {
    var o = await api("zugang-auto", { method: "POST", body: JSON.stringify({ col: col, id: id, neu: !!neu, telefon: telefon || "" }) });
    o.col = col; o.id = id; if (!still) zugangZeigen(o); return o;
  }
  async function idee(text) {
    if (!text) { wunsch("idee"); return true; }
    try { await api("ideen", { method: "POST", body: JSON.stringify({ text: String(text) }) }); try { alert("Danke! Deine Idee ist beim Master angekommen."); } catch (e) {} return true; }
    catch (e) { alert(e.message || "Ging nicht"); return false; }
  }
  window.JH = {
    kontoPanel: kontoPanel, stimme: stimme, idee: idee, wunsch: wunsch, kiCheck: kiCheck, whatsapp: whatsapp, zugangZeigen: zugangZeigen, zugangAuto: zugangAuto,
    ideeStill: function (t) { return api("ideen", { method: "POST", body: JSON.stringify({ text: String(t || "") }) }).then(function () { return true; }); },
    server: true,
    abmelden: async function () { try { await api("logout", { method: "POST" }); } catch (x) {} zurAnmeldung(); },
    // Konto-Karte für „Mein Profil“ (statt der Leiste ganz oben). eigen=true: mit eigenem Aussehen (für Apps ohne JoumHome-Stile)
    kontoHtml: function (eigen) {
      if (!ich) return "";
      if (eigen) return kontoEigen();
      var e = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
      var rolle = ich.master ? "Master · sieht gerade: " + (ich.mandantName || "–") : (ich.rolleName || "");
      var knopf = function (href, t) { return "<a class='btn' href='" + href + "' style='align-self:flex-start;text-decoration:none'>" + t + "</a>"; };
      return "<section class='card' style='display:flex;flex-direction:column;gap:10px'><h3>Mein Zugang</h3>" +
        "<div><b>" + e(ich.name) + "</b> <span class='small'>· " + e(ich.login || "") + "</span><div class='small'>" + e(rolle) + "</div></div>" +
        "<div class='row' style='flex-wrap:wrap;gap:8px'>" +
        (ich.master ? knopf("/zugaenge", "Vermieter wechseln") : "") +
        (ich.rolle === "owner" ? knopf("/zugaenge", "Zugänge verwalten") : knopf("/zugaenge", "Passwort ändern")) +
        ((ich.rolle === "owner" || ich.master) ? "<button class='btn' onclick='JH.wunsch()'>💡 Wunsch oder Problem</button>" : "") +
        "<button class='btn ghost' data-act='jhLogout'>Abmelden</button></div>" + (ich.claude ? "<div class='small'>✓ Claude ist für dich freigeschaltet</div>" : "") +
        (!ich.ki && !ich.ohneKi && ich.rolle === "owner" ? "<div class='small' style='color:#FBBF24'>KI aus – siehe ANLEITUNG.md</div>" : "") + "</section>";
    },
    importieren: async function (datei) {
      if (!datei) throw new Error("Bitte die Umzug-Datei (ZIP) auswählen.");
      if (!ich || ich.rolle !== "owner") throw new Error("Nur der Inhaber kann Daten übernehmen.");
      await ladeZip();
      var zip = await window.JSZip.loadAsync(datei), dj = zip.file("daten.json");
      if (!dj) throw new Error("Das ist keine Umzug-Datei (daten.json fehlt).");
      var d = JSON.parse(await dj.async("string")), daten = {}, n = 0;
      Object.keys(d.daten || {}).forEach(function (c) { daten[c] = {}; (d.daten[c] || []).forEach(function (x) { if (x && x.id) { var y = Object.assign({}, x); delete y.id; daten[c][x.id] = y; n++; } }); });
      daten.config = daten.config || {}; Object.keys(d.config || {}).forEach(function (k) { if (d.config[k] && typeof d.config[k] === "object") { daten.config[k] = d.config[k]; n++; } });
      var dateien = 0, fs = zip.file(/^dateien\//);
      for (var i = 0; i < fs.length; i++) {
        var id = decodeURIComponent(fs[i].name.slice(8)); if (!/^[A-Za-z0-9_\-]{1,120}$/.test(id)) continue;
        var typ = (d.dateien && d.dateien[id] && (d.dateien[id].typ || d.dateien[id].type)) || "application/octet-stream";
        try { await hochladen(new Blob([await fs[i].async("arraybuffer")], { type: typ }), id); dateien++; } catch (e) { console.warn("Datei", id, e); }
      }
      await api("import", { method: "POST", body: JSON.stringify({ format: "wn-export", daten: daten }) });
      setTimeout(function () { location.reload(); }, 2500);
      return { eintraege: n, dateien: dateien };
    }
  };

  document.addEventListener("DOMContentLoaded", async function () {
    await bereit; if (!ich) return;
    kontoFuellen(); try { new MutationObserver(kontoFuellen).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
    if (document.querySelector('meta[name="wn-konto"]')) return; // App zeigt Zugang & Abmelden beim Männchen oben rechts
    var b = document.createElement("div"); b.className = "no-ui"; b.id = "wnSrvBar";
    b.style.cssText = "background:#0B1220;color:#9FB0C8;font:500 12px Inter,system-ui,sans-serif;padding:5px 12px;display:flex;gap:12px;justify-content:center;align-items:center;flex-wrap:wrap;border-bottom:1px solid #1E293B";
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    b.innerHTML = "<span>👤 " + esc(ich.name) + "</span>" + "<span>" + esc(ich.master ? "Master · sieht: " + (ich.mandantName || "") : ich.rolleName || "") + "</span>" + (ich.master ? "<a href='/zugaenge' style='color:#FBBF24'>Vermieter wechseln</a>" : "") + (ich.rolle === "owner" ? "<a href='/zugaenge' style='color:#93C5FD'>Zugänge verwalten</a>" : "<a href='/zugaenge' style='color:#93C5FD'>Passwort ändern</a>") +
      "<a href='#' id='wnAbm' style='color:#93C5FD'>Abmelden</a>" + (!ich.ki && !ich.ohneKi && ich.rolle === "owner" ? "<span style='color:#FBBF24'>KI aus – siehe ANLEITUNG.md</span>" : "");
    document.body.insertBefore(b, document.body.firstChild);
    document.getElementById("wnAbm").onclick = async function (e) { e.preventDefault(); try { await api("logout", { method: "POST" }); } catch (x) {} zurAnmeldung(); };
  });
})();
