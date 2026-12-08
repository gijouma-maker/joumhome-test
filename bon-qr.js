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
  window.bonQr = lesen; window.bonQrParse = parse;
})();
