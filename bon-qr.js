/* Kassenbon-QR-Code (KassenSichV / DSFinV-K) lesen.
   Fast jeder deutsche Kassenbon trägt einen QR-Code der TSE. Er enthält KEINE Artikel, aber exakt:
   Gesamtbetrag, Brutto je Steuersatz (19 %, 7 %, 10,7 %, 5,5 %, 0 %), Zahlart, Datum/Uhrzeit, Kassen-Seriennummer.
   Aufbau: V0;Kasse;Kassenbeleg-V1;Beleg^b19_b7_b107_b55_b0^betrag:Zahlart_…;TransNr;Zähler;Start;Ende;Algo;Format;Signatur;PublicKey
   window.bonQr(blob) → Promise<{gesamt,mwst,saetze,datum,zeit,zahlung,kasse,roh}|null> */
(function () {
  var SAETZE = [19, 7, 10.7, 5.5, 0];
  function r2(x) { return Math.round((+x || 0) * 100) / 100; }
  function parse(txt) {
    if (!txt || typeof txt !== "string") return null;
    var f = txt.split(";"); if (f.length < 8) return null;
    var pd = f.find(function (x) { return /^Beleg\^/.test(x); }) || f[3] || ""; if (!/^Beleg\^/.test(pd)) return null;
    var teile = pd.split("^"), betr = (teile[1] || "").split("_").map(Number), zahl = (teile[2] || "").split("_");
    var saetze = {}, gesamt = 0, mwst = 0;
    betr.forEach(function (b, i) { if (!isFinite(b) || !b) return; var s = SAETZE[i]; saetze[s] = r2((saetze[s] || 0) + b); gesamt += b; mwst += s ? b * s / (100 + s) : 0; });
    var zahlung = zahl.map(function (z) { var p = z.split(":"); return { betrag: r2(+p[0]), art: p[1] || "", waehrung: p[2] || "EUR" }; }).filter(function (z) { return isFinite(z.betrag) && z.betrag; });
    if (!gesamt && zahlung.length) gesamt = zahlung.reduce(function (s, z) { return s + z.betrag; }, 0);
    var zeit = null; for (var i = 4; i < f.length; i++) { if (/^\d{4}-\d{2}-\d{2}T/.test(f[i])) { zeit = f[i]; break; } }
    var datum = null; if (zeit) { try { var d = new Date(zeit); datum = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(d); } catch (e) { datum = zeit.slice(0, 10); } }
    return { gesamt: r2(gesamt), mwst: r2(mwst), saetze: saetze, datum: datum, zeit: zeit, zahlung: zahlung, kasse: f[1] || "", roh: txt };
  }
  function ladeJsQR() {
    if (window.jsQR) return Promise.resolve(window.jsQR);
    return new Promise(function (ok) { var s = document.createElement("script"); var basis = (document.currentScript && document.currentScript.src) || ""; s.src = "jsqr.js"; s.onload = function () { ok(window.jsQR || null); }; s.onerror = function () { ok(null); }; document.head.appendChild(s); });
  }
  async function bild(blob) { try { return await createImageBitmap(blob); } catch (e) { return await new Promise(function (ok) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = URL.createObjectURL(blob); }); } }
  async function lesen(blob) {
    try {
      var img = await bild(blob); if (!img) return null;
      var W = img.width, H = img.height;
      if (window.BarcodeDetector) {
        try { var bd = new BarcodeDetector({ formats: ["qr_code"] }); var res = await bd.detect(img); for (var k = 0; k < res.length; k++) { var p = parse(res[k].rawValue); if (p) return p; } } catch (e) {}
      }
      var jsQR = await ladeJsQR(); if (!jsQR) return null;
      // mehrere Größen und Ausschnitte probieren: QR-Codes auf Bons sind klein und sitzen meist unten
      var versuche = [[0, 0, W, H, 1600], [0, H * 0.45, W, H * 0.55, 1400], [0, H * 0.65, W, H * 0.35, 1200], [0, 0, W, H, 2400]];
      for (var v = 0; v < versuche.length; v++) {
        var x = versuche[v], sc = Math.min(1, x[4] / Math.max(x[2], x[3])), cw = Math.round(x[2] * sc), ch = Math.round(x[3] * sc);
        var c = document.createElement("canvas"); c.width = cw; c.height = ch; var g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, x[0], x[1], x[2], x[3], 0, 0, cw, ch);
        var d = g.getImageData(0, 0, cw, ch), q = jsQR(d.data, cw, ch, { inversionAttempts: "attemptBoth" });
        if (q && q.data) { var pp = parse(q.data); if (pp) return pp; }
      }
    } catch (e) {}
    return null;
  }

  /* Foto für die KI aufbereiten: Graustufen + Kontrast strecken (hilft bei blassem Thermopapier, Schatten, schlechtem Licht).
     Das Original bleibt als Beleg gespeichert – nur die KI bekommt die aufbereitete Fassung. */
  async function aufbereiten(blob) {
    try {
      var img = await bild(blob); if (!img) return blob;
      var sc = Math.min(1, 2000 / Math.max(img.width, img.height)), w = Math.round(img.width * sc), h = Math.round(img.height * sc);
      var c = document.createElement("canvas"); c.width = w; c.height = h; var g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(img, 0, 0, w, h); var d = g.getImageData(0, 0, w, h), p = d.data, hist = new Uint32Array(256), n = w * h;
      for (var i = 0; i < p.length; i += 4) { var y = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000 | 0; p[i] = y; hist[y]++; }
      var lo = 0, hi = 255, acc = 0; while (lo < 255 && (acc += hist[lo]) < n * 0.01) lo++; acc = 0; while (hi > 0 && (acc += hist[hi]) < n * 0.05) hi--;
      if (hi - lo < 30) return blob;
      var f = 255 / (hi - lo);
      for (var j = 0; j < p.length; j += 4) { var v = (p[j] - lo) * f; v = v < 0 ? 0 : v > 255 ? 255 : v; v = 255 * Math.pow(v / 255, 1.15); p[j] = p[j + 1] = p[j + 2] = v; }
      g.putImageData(d, 0, 0);
      return await new Promise(function (ok) { c.toBlob(function (b) { ok(b || blob); }, "image/jpeg", 0.9); });
    } catch (e) { return blob; }
  }
  window.bonAufbereiten = aufbereiten;
  /* Kontrolle: passen die gelesenen Positionen zur Summe? → Abweichung in € (null = nicht prüfbar) */
  window.bonSummeDiff = function (positionen, gesamt, feld) {
    if (!Array.isArray(positionen) || !positionen.length || gesamt == null || !isFinite(+gesamt)) return null;
    var s = 0; positionen.forEach(function (x) { var b = x && x[feld || "betrag"]; b = typeof b === "string" ? +b.replace(",", ".") : +b; if (isFinite(b)) s += b; });
    return { summe: r2(s), diff: r2(Math.abs(s - +gesamt)) };
  };

  /* Prüf-Modus: Ergebnis der eigenen KI mit Claude vergleichen → Liste der Unterschiede */
  window.bonVergleich = function (a, b, o) {
    o = o || {}; var bf = o.betrag || "betrag", pf = o.pos || "betrag", u = [];
    if (!a || !b) return u;
    var w = function (x) { return String(x || "").toLowerCase().replace(/[^a-z0-9äöüß]+/g, " ").trim().split(" ")[0] || ""; };
    var z = function (x) { x = typeof x === "string" ? +x.replace(",", ".") : +x; return isFinite(x) ? x : null; };
    var eu = function (x) { return x == null ? "–" : x.toFixed(2).replace(".", ",") + " €"; };
    if (w(a.haendler) !== w(b.haendler)) u.push({ feld: "Händler", lokal: a.haendler || "–", claude: b.haendler || "–" });
    if (String(a.datum || "").slice(0, 10) !== String(b.datum || "").slice(0, 10)) u.push({ feld: "Datum", lokal: a.datum || "–", claude: b.datum || "–" });
    var ba = z(a[bf]), bb = z(b[bf]); if (ba != null && bb != null && Math.abs(ba - bb) > 0.01) u.push({ feld: "Summe", lokal: eu(ba), claude: eu(bb) });
    var pa = Array.isArray(a.positionen) ? a.positionen : [], pb = Array.isArray(b.positionen) ? b.positionen : [];
    var sum = function (l, nur) { var s = 0; l.forEach(function (x) { if (nur && !x.privat) return; var v = z(x && x[pf]); if (v != null) s += v; }); return r2(s); };
    if (pa.length !== pb.length) u.push({ feld: "Anzahl Artikel", lokal: String(pa.length), claude: String(pb.length) });
    else if (Math.abs(sum(pa) - sum(pb)) > 0.05) u.push({ feld: "Artikel-Summe", lokal: eu(sum(pa)), claude: eu(sum(pb)) });
    if (Math.abs(sum(pa, 1) - sum(pb, 1)) > 0.05) u.push({ feld: "Privat aussortiert", lokal: eu(sum(pa, 1)), claude: eu(sum(pb, 1)) });
    return u;
  };
  window.bonVergleichHtml = function (u) {
    var e = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    if (!u.length) return "<b>✓ Claude hat geprüft:</b> stimmt mit der eigenen KI überein.";
    return "<b>⚠ Claude sieht " + u.length + " Unterschied" + (u.length > 1 ? "e" : "") + ":</b>" + u.map(function (x) { return "<div>" + e(x.feld) + ": Lenovo <b>" + e(x.lokal) + "</b> · Claude <b>" + e(x.claude) + "</b></div>"; }).join("");
  };
  window.bonQr = lesen; window.bonQrParse = parse;
})();
