/* Joum-Kamera: eigene Kamera mit Helligkeit-Regler für ALLE Foto-Knöpfe (Belege, Verträge, Schäden …) in JoumHome und WN.
   Fängt jeden <input type="file" capture> ab, öffnet die Kamera im Vollbild:
   – Regler „Helligkeit“: stellt die Belichtung der Handykamera direkt (wenn das Handy es kann), sonst wird das Bild aufgehellt/abgedunkelt
   – Licht (Taschenlampe), wenn vorhanden
   – nach dem Auslösen Vorschau mit demselben Regler, dann „Verwenden“ oder „Nochmal“
   Geht die eigene Kamera nicht (keine Erlaubnis, alter Browser), öffnet sich wie bisher die normale Handykamera. */
(function () {
  if (window.__joumKamera) return; window.__joumKamera = true;
  const HELL_KEY = "joum_kamera_hell";
  const css = `
.jk{position:fixed;inset:0;z-index:2147483000;background:#000;color:#fff;display:flex;flex-direction:column;font-family:inherit;touch-action:none}
.jk video,.jk canvas.vor{flex:1;min-height:0;width:100%;object-fit:contain;background:#000}
.jk .ob{position:absolute;top:calc(10px + env(safe-area-inset-top));left:12px;right:12px;display:flex;justify-content:space-between;align-items:center;pointer-events:none}
.jk .ob>*{pointer-events:auto}
.jk .rund{all:unset;cursor:pointer;width:42px;height:42px;border-radius:50%;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font-size:19px;color:#fff}
.jk .rund.an{background:#fff;color:#111}
.jk .unten{padding:12px 18px calc(18px + env(safe-area-inset-bottom));background:linear-gradient(transparent,rgba(0,0,0,.85) 30%);display:flex;flex-direction:column;gap:14px}
.jk .hell{position:absolute;right:10px;top:calc(50% - 190px);height:300px;width:52px;display:flex;flex-direction:column;align-items:center;gap:8px;font-size:12px;padding:10px 0;border-radius:26px;background:rgba(0,0,0,.35)}
.jk .hell input{flex:1;accent-color:#fff;writing-mode:vertical-lr;direction:rtl;width:30px;margin:0;cursor:pointer}
.jk .hell b{font-variant-numeric:tabular-nums}
.jk .stufen{display:flex;gap:6px;justify-content:center;flex-wrap:wrap}
.jk .stufen button{all:unset;cursor:pointer;padding:9px 12px;border-radius:999px;font-size:13px;font-weight:600;background:rgba(255,255,255,.14)}
.jk .stufen button.an{background:#fff;color:#111}
.jk .knopfe{display:flex;align-items:center;justify-content:space-around;gap:12px}
.jk .ausl{all:unset;cursor:pointer;width:72px;height:72px;border-radius:50%;border:4px solid #fff;box-sizing:border-box;display:flex;align-items:center;justify-content:center}
.jk .ausl::after{content:"";width:56px;height:56px;border-radius:50%;background:#fff}
.jk .txt{all:unset;cursor:pointer;padding:12px 18px;border-radius:999px;background:rgba(255,255,255,.14);font-weight:600;font-size:15px;text-align:center}
.jk .txt.pri{background:#fff;color:#111}
.jk .hinweis{position:absolute;left:0;right:0;top:calc(62px + env(safe-area-inset-top));text-align:center;font-size:13px;opacity:.85;pointer-events:none}`;
  let stilDa = false;
  function stil() { if (stilDa) return; stilDa = true; const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s); }
  const sun = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const sunKlein = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/></svg>';

  /* Wert -2 … +2 (Blendenstufen). Software: Helligkeits-Faktor */
  const STUFEN = [["Dunkel", -1], ["Normal", 0], ["Hell", 1], ["Sehr hell", 2]];
  const faktor = v => Math.pow(1.6, v);
  const filt = v => v ? `brightness(${faktor(v).toFixed(3)}) contrast(${(1 + Math.abs(v) * 0.05).toFixed(3)})` : "none";

  /* Zurück-Taste (Android) / Wischen (iPhone) schließt die Kamera – 13.12. (Giyan: „Zurück geht nicht“) */
  function histAuf() { try { if (!(history.state && history.state.jk)) history.pushState(Object.assign({}, history.state || {}, { jk: 1, sheet: 0 }), ""); } catch (e) {} }
  function histZu() { return new Promise(res => { try { if (!(history.state && history.state.jk)) return res(); window.__navIgn = (window.__navIgn || 0) + 1;
      const f = () => { removeEventListener("popstate", f); clearTimeout(t); res(); }, t = setTimeout(() => { removeEventListener("popstate", f); res(); }, 500);
      addEventListener("popstate", f); history.back(); } catch (e) { res(); } }); }
  async function oeffne(input) {
    stil(); histAuf();
    let stream, warte = document.createElement("div");
    warte.className = "jk"; warte.style.alignItems = "center"; warte.style.justifyContent = "center"; warte.style.gap = "16px"; warte.style.padding = "24px"; warte.style.textAlign = "center";
    warte.innerHTML = `<div class="ob"><span></span><button class="rund" data-w="zu" aria-label="Schließen">✕</button></div><div style="font-size:15px">Kamera startet …</div>`;
    document.body.appendChild(warte);
    window.__jkClose = () => { try { stream && stream.getTracks().forEach(t => t.stop()); } catch (x) {} warte.remove(); };
    const ersatz = grund => { // eigene Kamera geht nicht → Knopf (echter Tipp nötig, sonst blockiert das Handy die normale Kamera)
      warte.innerHTML = `<div class="ob"><span></span><button class="rund" data-w="zu" aria-label="Schließen">✕</button></div><div style="font-size:15px;max-width:320px">${grund}</div><button class="txt pri" data-w="nativ" style="padding:14px 22px">📷 Handy-Kamera öffnen</button>`; };
    warte.addEventListener("click", e => { const b = e.target.closest("[data-w]"); if (!b) return; if (stream) try { stream.getTracks().forEach(t => t.stop()); } catch (x) {} warte.remove(); window.__jkClose = null; if (b.dataset.w === "nativ") nativ(input); histZu(); });
    try {
      stream = await Promise.race([
        navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } }),
        new Promise((_, no) => setTimeout(() => no(new Error("zeit")), 8000))]);
    } catch (e) {
      ersatz(e && e.name === "NotAllowedError" ? "Die App darf die Kamera nicht benutzen. Entweder in den Handy-Einstellungen erlauben – oder die normale Handy-Kamera nehmen:" : "Die Kamera startet gerade nicht. Nimm die normale Handy-Kamera:");
      return; }
    if (!document.body.contains(warte)) { try { stream.getTracks().forEach(t => t.stop()); } catch (x) {} return; } // inzwischen geschlossen (auch per Zurück)
    warte.remove();
    const track = stream.getVideoTracks()[0];
    let caps = {}; try { caps = track.getCapabilities ? track.getCapabilities() : {}; } catch (e) {}
    const ec = caps.exposureCompensation && caps.exposureCompensation.max > caps.exposureCompensation.min ? caps.exposureCompensation : null;
    const torchOk = !!caps.torch;
    let wert = 0; try { wert = Math.max(-2, Math.min(2, +localStorage.getItem(HELL_KEY) || 0)); } catch (e) {}
    let licht = false, foto = null, fotoBild = null;

    const el = document.createElement("div"); el.className = "jk"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Kamera");
    el.innerHTML = `<video playsinline autoplay muted></video><canvas class="vor" hidden></canvas>
      <div class="ob">${torchOk ? `<button class="rund" data-k="licht" aria-label="Licht">🔦</button>` : `<span></span>`}<button class="rund" data-k="zu" aria-label="Schließen">✕</button></div>
      <label class="hell"><span style="display:flex">${sun}</span><input type="range" min="-2" max="2" step="0.1" value="${wert}" aria-label="Helligkeit"><span style="display:flex">${sunKlein}</span><b></b></label>
      <div class="hinweis">Bon ganz ins Bild · Helligkeit: Regler rechts oder Stufen unten</div>
      <div class="unten">
        <div class="stufen">${STUFEN.map(([n, v]) => `<button type="button" data-stufe="${v}">${n}</button>`).join("")}</div>
        <div class="knopfe" data-modus="live"><span style="width:84px"></span><button class="ausl" data-k="ausl" aria-label="Foto aufnehmen"></button><button class="txt" data-k="nativ" style="width:84px;padding:12px 6px;font-size:12px">Handy-Kamera</button></div>
      </div>`;
    document.body.appendChild(el);
    window.__jkClose = () => schliessen();
    const vid = el.querySelector("video"), cv = el.querySelector("canvas.vor"), sl = el.querySelector("input[type=range]"), wl = el.querySelector(".hell b"), kn = el.querySelector(".knopfe"), hw = el.querySelector(".hinweis");
    vid.srcObject = stream; try { await Promise.race([vid.play(), new Promise(r => setTimeout(r, 3000))]); } catch (e) {}
    const zeigWert = () => { wl.textContent = (wert > 0 ? "+" : wert < 0 ? "−" : "") + Math.abs(wert).toFixed(1).replace(".", ","); sl.value = wert;
      el.querySelectorAll("[data-stufe]").forEach(b => b.classList.toggle("an", Math.abs(+b.dataset.stufe - wert) < 0.5)); };

    let hwT = null, hwLaeuft = false, hwNoch = null;
    function anwenden() {
      zeigWert(); try { localStorage.setItem(HELL_KEY, String(wert)); } catch (e) {}
      if (foto) { malVorschau(); return; }
      if (ec) { // echte Belichtung der Kamera
        clearTimeout(hwT); hwT = setTimeout(() => { const x = Math.max(ec.min, Math.min(ec.max, Math.round(wert / (ec.step || 0.1)) * (ec.step || 0.1)));
          if (hwLaeuft) { hwNoch = x; return; } hwLaeuft = true;
          const setz = y => Promise.race([track.applyConstraints({ advanced: [{ exposureCompensation: y }] }), new Promise(r => setTimeout(r, 1500))]).catch(() => {}).then(() => { if (hwNoch != null) { const z = hwNoch; hwNoch = null; return setz(z); } hwLaeuft = false; });
          setz(x); }, 120);
        vid.style.filter = "none";
      } else vid.style.filter = filt(wert);
    }
    function malVorschau() {
      const w = fotoBild.width, h = fotoBild.height; cv.width = w; cv.height = h; const c = cv.getContext("2d");
      c.filter = ec && foto.hw === wert ? "none" : filt(ec ? wert - foto.hw : wert); c.drawImage(fotoBild, 0, 0, w, h); c.filter = "none";
    }
    function schliessen() { try { stream.getTracks().forEach(t => t.stop()); } catch (e) {} el.remove(); document.removeEventListener("keydown", esc); window.__jkClose = null; }
    const esc = e => { if (e.key === "Escape") { schliessen(); histZu(); } }; document.addEventListener("keydown", esc);

    async function ausloesen() {
      let bild = null;
      hw.textContent = "Foto wird aufgenommen …";
      try { if (window.ImageCapture && !licht) { const b = await Promise.race([new ImageCapture(track).takePhoto(), new Promise(r => setTimeout(() => r(null), 1500))]); if (b) bild = await Promise.race([createImageBitmap(b), new Promise(r => setTimeout(() => r(null), 2000))]); } } catch (e) { bild = null; }
      if (!bild) { const c = document.createElement("canvas"); c.width = vid.videoWidth || 1280; c.height = vid.videoHeight || 720; c.getContext("2d").drawImage(vid, 0, 0, c.width, c.height); bild = c; }
      fotoBild = bild; foto = { hw: ec ? wert : 0 };
      try { stream.getTracks().forEach(t => t.stop()); } catch (e) {}
      vid.hidden = true; cv.hidden = false; malVorschau();
      hw.textContent = "Gut lesbar? Sonst Helligkeit nachstellen";
      kn.innerHTML = `<button class="txt" data-k="nochmal">Nochmal</button><button class="txt pri" data-k="ok">Verwenden</button>`;
      const lt = el.querySelector("[data-k=licht]"); if (lt) lt.remove();
    }
    function verwenden() {
      cv.toBlob(b => {
        if (!b) { schliessen(); histZu(); return; }
        const f = new File([b], `foto-${new Date().toISOString().replace(/[:.]/g, "-")}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
        try { const dt = new DataTransfer(); if (input.multiple && input.files) [...input.files].forEach(x => dt.items.add(x)); dt.items.add(f); input.files = dt.files; } catch (e) { schliessen(); nativ(input); histZu(); return; }
        schliessen();
        histZu().then(() => { input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); });
      }, "image/jpeg", 0.92);
    }
    el.addEventListener("click", async e => {
      const st0 = e.target.closest("[data-stufe]"); if (st0) { wert = +st0.dataset.stufe; anwenden(); return; }
      const b = e.target.closest("[data-k]"); if (!b) return; const k = b.dataset.k;
      if (k === "zu") { schliessen(); histZu(); }
      else if (k === "ausl") { b.disabled = true; await ausloesen(); }
      else if (k === "ok") verwenden();
      else if (k === "nochmal") { schliessen(); oeffne(input); }
      else if (k === "nativ") { schliessen(); nativ(input); histZu(); }
      else if (k === "licht") { licht = !licht; b.classList.toggle("an", licht); track.applyConstraints({ advanced: [{ torch: licht }] }).catch(() => {}); }
    });
    sl.addEventListener("input", () => { wert = Math.round(+sl.value * 10) / 10; anwenden(); });
    anwenden();
  }
  function nativ(input) { input.__joumNativ = true; try { input.click(); } finally { setTimeout(() => { input.__joumNativ = false; }, 0); } }

  // alle Kamera-Knöpfe (input type=file mit capture) abfangen – Galerie/Datei-Knöpfe ohne capture bleiben normal
  document.addEventListener("click", e => {
    const i = e.target;
    if (!(i instanceof HTMLInputElement) || i.type !== "file" || !i.hasAttribute("capture") || i.__joumNativ) return;
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) || !window.isSecureContext) return; // dann normale Handykamera
    const acc = (i.accept || "").toLowerCase(); if (acc && !/image/.test(acc)) return; // Video-Knöpfe (Rundgang) bleiben normale Kamera
    e.preventDefault(); e.stopPropagation();
    oeffne(i);
  }, true);
  window.joumKamera = oeffne;
})();
