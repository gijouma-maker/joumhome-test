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

  /* Foto für die KI aufbereiten (Stand 10.12.2026). Das Original bleibt als Beleg gespeichert (GoBD) – nur die KI bekommt diese Fassung.
     Schritte, wie sie bei Beleg-OCR üblich sind:
     1. Zuschneiden: nur das helle Papier, Tisch/Hintergrund weg.
     2. Licht ausgleichen: Schatten, Knicke und ungleiches Licht herausrechnen (Bild ÷ geschätzter Papier-Hintergrund).
     3. Kontrast strecken + blasse Thermoschrift abdunkeln (Gamma).
     4. Leicht nachschärfen.
     Bewusst KEIN hartes Schwarz-Weiß: DeepSeek-OCR und Qwen3-VL lesen Graustufen besser, harte Schwellen zerstören blasse Ziffern.
     opt.fein = größere Auflösung für schwer lesbare Bons (2. Durchgang). */
  function grauVon(img, maxSeite) {
    var sc = Math.min(1, maxSeite / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * sc)), h = Math.max(1, Math.round(img.height * sc));
    var c = document.createElement("canvas"); c.width = w; c.height = h; var g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h); var p = g.getImageData(0, 0, w, h).data, G = new Float32Array(w * h), S = new Uint8Array(w * h);
    for (var i = 0, k = 0; i < p.length; i += 4, k++) { var r = p[i], gg = p[i + 1], b = p[i + 2]; G[k] = (r * 299 + gg * 587 + b * 114) / 1000; S[k] = Math.max(r, gg, b) - Math.min(r, gg, b); }
    return { w: w, h: h, G: G, S: S };
  }
  /* Papier-Hintergrund je Block schätzen (helles Perzentil), dann glätten */
  function hintergrund(B, bs) {
    var bw = Math.ceil(B.w / bs), bh = Math.ceil(B.h / bs), H = new Float32Array(bw * bh), sat = new Float32Array(bw * bh), hist = new Uint32Array(256);
    for (var by = 0; by < bh; by++) for (var bx = 0; bx < bw; bx++) {
      hist.fill(0); var n = 0, ss = 0;
      for (var y = by * bs; y < Math.min(B.h, (by + 1) * bs); y++) for (var x = bx * bs; x < Math.min(B.w, (bx + 1) * bs); x++) { var k = y * B.w + x; hist[B.G[k] | 0]++; ss += B.S[k]; n++; }
      var ziel = n * 0.1, acc = 0, v = 255; while (v > 0 && (acc += hist[v]) < ziel) v--; // 90. Perzentil = Papier, nicht Schrift
      H[by * bw + bx] = v; sat[by * bw + bx] = ss / Math.max(1, n);
    }
    for (var r = 0; r < 2; r++) { var T = H.slice(); for (var y2 = 0; y2 < bh; y2++) for (var x2 = 0; x2 < bw; x2++) { var s = 0, m = 0; for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var yy = y2 + dy, xx = x2 + dx; if (yy < 0 || xx < 0 || yy >= bh || xx >= bw) continue; s += T[yy * bw + xx]; m++; } H[y2 * bw + x2] = s / m; } }
    return { bw: bw, bh: bh, H: H, sat: sat, roh: null };
  }
  /* Papierfläche finden: helle, wenig bunte Blöcke → größter zusammenhängender Streifen in Zeilen und Spalten */
  function papierRahmen(B, bs) {
    var bw = Math.ceil(B.w / bs), bh = Math.ceil(B.h / bs), hell = new Uint8Array(bw * bh), werte = [];
    var mit = new Float32Array(bw * bh), sat = new Float32Array(bw * bh);
    for (var by = 0; by < bh; by++) for (var bx = 0; bx < bw; bx++) { var s = 0, q = 0, n = 0; for (var y = by * bs; y < Math.min(B.h, (by + 1) * bs); y += 2) for (var x = bx * bs; x < Math.min(B.w, (bx + 1) * bs); x += 2) { var k = y * B.w + x; s += B.G[k]; q += B.S[k]; n++; } mit[by * bw + bx] = s / n; sat[by * bw + bx] = q / n; werte.push(s / n); }
    werte.sort(function (a, b) { return a - b; }); var schw = (werte[Math.floor(werte.length * 0.25)] + werte[Math.floor(werte.length * 0.95)]) / 2;
    for (var i = 0; i < hell.length; i++) hell[i] = mit[i] > schw && sat[i] < 45 ? 1 : 0;
    function lauf(anz, len, get) { var best = [0, -1], a = -1; for (var i = 0; i <= anz; i++) { var ok = i < anz && get(i) / len > 0.12; if (ok && a < 0) a = i; if ((!ok || i === anz) && a >= 0) { var e = ok ? i : i - 1; if (e - a > best[1] - best[0]) best = [a, e]; a = -1; } } return best; }
    var zr = lauf(bh, bw, function (y) { var c = 0; for (var x = 0; x < bw; x++) c += hell[y * bw + x]; return c; });
    var sr = lauf(bw, bh, function (x) { var c = 0; for (var y = zr[0]; y <= zr[1]; y++) c += hell[y * bw + x]; return c; });
    if (zr[1] < 0 || sr[1] < 0) return null;
    var x0 = Math.max(0, (sr[0] - 1) * bs), y0 = Math.max(0, (zr[0] - 1) * bs), x1 = Math.min(B.w, (sr[1] + 2) * bs), y1 = Math.min(B.h, (zr[1] + 2) * bs);
    var anteil = (x1 - x0) * (y1 - y0) / (B.w * B.h);
    return anteil > 0.12 && anteil < 0.92 ? { x: x0 / B.w, y: y0 / B.h, w: (x1 - x0) / B.w, h: (y1 - y0) / B.h } : null;
  }
  async function aufbereiten(blob, opt) {
    opt = opt || {};
    try {
      var img = await bild(blob); if (!img) return blob;
      // 1. Zuschneiden (auf kleiner Vorschau gesucht)
      var V = grauVon(img, 600), rahmen = null; try { rahmen = papierRahmen(V, 20); } catch (e) {}
      var sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (rahmen) { sx = Math.round(rahmen.x * img.width); sy = Math.round(rahmen.y * img.height); sw = Math.round(rahmen.w * img.width); sh = Math.round(rahmen.h * img.height); }
      var maxS = opt.fein ? 2200 : 1600, sc = Math.min(opt.fein ? 1.6 : 1.2, maxS / Math.max(sw, sh)); // Größe begrenzt: jedes Bildteil kostet auf dem Laptop Rechenzeit (1600 px ≈ halb so viel wie 2000 px)
      var w = Math.round(sw * sc), h = Math.round(sh * sc);
      var c = document.createElement("canvas"); c.width = w; c.height = h; var g = c.getContext("2d", { willReadFrequently: true });
      g.imageSmoothingQuality = "high"; g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
      var d = g.getImageData(0, 0, w, h), p = d.data, n = w * h, G = new Float32Array(n), S = new Uint8Array(n);
      for (var i = 0, k = 0; i < p.length; i += 4, k++) { G[k] = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000; }
      // 2. Licht ausgleichen
      var bs = Math.max(16, Math.round(Math.max(w, h) / 40)), HG = hintergrund({ w: w, h: h, G: G, S: S }, bs);
      var bw = HG.bw, bh = HG.bh, Hb = HG.H, hist = new Uint32Array(256);
      for (var y = 0; y < h; y++) {
        var fy = Math.min(bh - 1, Math.max(0, (y + 0.5) / bs - 0.5)), y0 = Math.floor(fy), y1 = Math.min(bh - 1, y0 + 1), ty = fy - y0;
        for (var x = 0; x < w; x++) {
          var fx = Math.min(bw - 1, Math.max(0, (x + 0.5) / bs - 0.5)), x0 = Math.floor(fx), x1 = Math.min(bw - 1, x0 + 1), tx = fx - x0;
          var bg = (Hb[y0 * bw + x0] * (1 - tx) + Hb[y0 * bw + x1] * tx) * (1 - ty) + (Hb[y1 * bw + x0] * (1 - tx) + Hb[y1 * bw + x1] * tx) * ty;
          var kk = y * w + x, v = G[kk] / Math.max(40, bg) * 255; v = v > 255 ? 255 : v; G[kk] = v; hist[v | 0]++;
        }
      }
      // 3. Kontrast: dunkelstes 0,5 % → schwarz, Papier → weiß, blasse Schrift abdunkeln
      var lo = 0, acc = 0; while (lo < 200 && (acc += hist[lo]) < n * 0.005) lo++;
      var hi = 255; acc = 0; while (hi > lo + 40 && (acc += hist[hi]) < n * 0.25) hi--; hi = Math.max(hi, 200);
      var f = 255 / Math.max(30, hi - lo), gam = opt.fein ? 1.6 : 1.4;
      for (var m = 0; m < n; m++) { var t = (G[m] - lo) * f; t = t < 0 ? 0 : t > 255 ? 255 : t; G[m] = 255 * Math.pow(t / 255, gam); }
      // 4. leicht nachschärfen (Unschärfe-Maske 3×3)
      var st = opt.fein ? 0.8 : 0.5;
      for (var yy = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++) {
        var q = yy * w + xx, o = G[q], s2 = 0, c2 = 0;
        if (yy > 0) { s2 += G[q - w]; c2++; } if (yy < h - 1) { s2 += G[q + w]; c2++; } if (xx > 0) { s2 += G[q - 1]; c2++; } if (xx < w - 1) { s2 += G[q + 1]; c2++; }
        var z = o + st * (o - s2 / c2); z = z < 0 ? 0 : z > 255 ? 255 : z; var j4 = q * 4; p[j4] = p[j4 + 1] = p[j4 + 2] = z; p[j4 + 3] = 255;
      }
      g.putImageData(d, 0, 0);
      return await new Promise(function (ok) { c.toBlob(function (b) { ok(b || blob); }, "image/jpeg", 0.9); });
    } catch (e) { return blob; }
  }
  /* Wie gut lesbar ist das Foto? 0–100 (Schärfe + Kontrast + Größe). Für die Reihenfolge: leichte zuerst, schwere ans Ende. */
  async function qualitaet(blob) {
    try {
      var img = await bild(blob); if (!img) return { score: 50 };
      var B = grauVon(img, 700), w = B.w, h = B.h, G = B.G, lap = 0, lm = 0, nn = 0, hist = new Uint32Array(256);
      for (var y = 1; y < h - 1; y += 2) for (var x = 1; x < w - 1; x += 2) { var k = y * w + x, L = 4 * G[k] - G[k - 1] - G[k + 1] - G[k - w] - G[k + w]; lap += L * L; lm += L; nn++; hist[G[k] | 0]++; }
      var schaerfe = lap / nn - (lm / nn) * (lm / nn);
      var lo = 0, a = 0; while (lo < 255 && (a += hist[lo]) < nn * 0.02) lo++; var hi = 255; a = 0; while (hi > 0 && (a += hist[hi]) < nn * 0.1) hi--;
      var kontrast = hi - lo, px = img.width * img.height;
      var s = Math.min(45, Math.sqrt(schaerfe) * 1.2) + Math.min(35, kontrast / 4) + (px >= 1.5e6 ? 20 : px >= 6e5 ? 12 : 5);
      var grund = schaerfe < 60 ? "unscharf" : kontrast < 70 ? "wenig Kontrast" : px < 6e5 ? "kleines Foto" : "";
      return { score: Math.round(Math.max(0, Math.min(100, s))), schaerfe: Math.round(schaerfe), kontrast: kontrast, grund: grund };
    } catch (e) { return { score: 50 }; }
  }
  window.bonQualitaet = qualitaet;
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
