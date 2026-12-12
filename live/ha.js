/* JoumLive ↔ Home Assistant: echte Geräte schalten.
   Der Server (Lenovo) spricht mit Home Assistant – das Zugangs-Token liegt nur in der .env (HA_URL, HA_TOKEN), nie in der App.
   – Karte „Home Assistant“ unter „Mehr“: Status, echte Geräte mit Schaltern
   – „Lampen verknüpfen“: jede Lampe im Hausbild mit einem echten Licht/Steckdose verbinden
   – Verknüpfte Lampen: Antippen, Sprache, Szenen → schaltet das echte Gerät; Änderungen in Home Assistant erscheinen hier (alle 5 Sek.) */
(function () {
  const MAP_KEY = "ha-map-v1";
  let MAP = {}; try { MAP = JSON.parse(localStorage.getItem(MAP_KEY) || "{}") || {}; } catch (e) {}
  const saveMap = () => { try { localStorage.setItem(MAP_KEY, JSON.stringify(MAP)); } catch (e) {} };
  let STAT = null, GER = [], gesendet = {}, letzteHa = 0, offen = false;
  const E = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const api = async (pfad, daten) => { const r = await fetch("/api/ha/" + pfad, daten ? { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-wn": "1" }, body: JSON.stringify(daten) } : { credentials: "same-origin" }); if (r.status === 401 || r.status === 403 || r.status === 404) return null; return r.json(); };
  const lampen = () => (window.__jl && Array.isArray(window.__jl.L)) ? window.__jl.L : [];
  const schaltbar = g => ["light", "switch", "input_boolean", "fan", "climate", "cover", "lock", "media_player", "scene", "script"].includes(g.art);
  const istAn = g => ["on", "open", "unlocked", "playing", "heat", "cool", "auto", "heat_cool"].includes(g.zustand);
  const DE = { on: "an", off: "aus", unavailable: "nicht erreichbar", unknown: "unbekannt", open: "offen", closed: "zu", locked: "abgeschlossen", unlocked: "offen", playing: "spielt", paused: "Pause", idle: "bereit", heat: "heizt", cool: "kühlt", docked: "in der Station", cleaning: "saugt" };
  const ICON = { light: "💡", switch: "🔌", climate: "🌡", sensor: "📟", binary_sensor: "🚪", camera: "📷", media_player: "📺", cover: "🪟", fan: "🌀", lock: "🔒", vacuum: "🧹", input_boolean: "⏻", scene: "🎬", script: "▶" };

  const css = document.createElement("style");
  css.textContent = `.ha-k{margin:12px 0;padding:14px;border-radius:18px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1)}
.ha-k h3{margin:0;font-size:16px}.ha-k .ha-s{font-size:13px;opacity:.75;margin-top:4px}
.ha-row{display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid rgba(255,255,255,.07)}
.ha-row .n{flex:1;min-width:0}.ha-row .n small{display:block;opacity:.65;font-size:12px}
.ha-b{all:unset;cursor:pointer;padding:9px 14px;border-radius:999px;background:rgba(255,255,255,.12);font-size:13px;font-weight:600}
.ha-b.pri{background:#fff;color:#111}
.ha-sw{all:unset;cursor:pointer;width:46px;height:28px;border-radius:14px;background:rgba(255,255,255,.18);position:relative;flex:none}
.ha-sw::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:left .15s}
.ha-sw.an{background:#f5c542}.ha-sw.an::after{left:21px}
.ha-m{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center}
.ha-m>div{width:100%;max-width:560px;max-height:85vh;overflow:auto;background:#141414;color:#fff;border-radius:22px 22px 0 0;padding:16px 16px calc(20px + env(safe-area-inset-bottom))}
.ha-m select{background:#222;color:#fff;border:1px solid #333;border-radius:10px;padding:8px;max-width:55%}
.ha-x{all:unset;cursor:pointer;width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,.1);display:flex;align-items:center;justify-content:center}`;
  document.head.appendChild(css);

  function karte() {
    const v = document.getElementById("v-mehr"); if (!v) return;
    let k = document.getElementById("haKarte");
    if (!k) { k = document.createElement("div"); k.id = "haKarte"; k.className = "ha-k"; const vor = v.querySelector(".vt"); v.insertBefore(k, vor || v.firstChild); }
    if (!STAT) { k.innerHTML = `<h3>🏠 Home Assistant</h3><div class="ha-s">Wird geprüft …</div>`; return; }
    if (!STAT.verbunden) {
      k.innerHTML = `<h3>🏠 Home Assistant</h3><div class="ha-s">Noch nicht verbunden${STAT.fehler ? " – " + E(STAT.fehler) : ""}.</div>
        <div class="ha-s" style="margin-top:8px">So geht's: In Home Assistant (${E(STAT.url || "http://homeassistant.local")}) unten links Profil → Sicherheit → „Langlebiges Zugangs-Token“ erstellen. Auf dem Lenovo in <b>C:\\Joum\\jh\\server\\.env</b> zwei Zeilen eintragen:<br><code>HA_TOKEN=…</code><br>Dann JoumLive neu starten. Das Token nie in einen Chat schicken.</div>
        <div style="margin-top:10px"><button class="ha-b" data-ha="neu">Nochmal prüfen</button></div>`;
      return;
    }
    const verk = Object.keys(MAP).filter(id => lampen().some(l => l.id === id)).length;
    const liste = GER.filter(g => g.art !== "sensor" || g.temp != null || /temperatur|feucht|strom|leistung|energie/i.test(g.name + g.einheit)).slice(0, offen ? 200 : 8);
    k.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3>🏠 Home Assistant</h3><span class="ha-s" style="margin:0">● verbunden${STAT.version ? " · " + E(STAT.version) : ""}</span></div>
      <div class="ha-s">${GER.length} echte Geräte · ${verk} Lampe${verk === 1 ? "" : "n"} im Hausbild verknüpft</div>
      <div style="display:flex;gap:8px;margin:10px 0 4px;flex-wrap:wrap"><button class="ha-b pri" data-ha="verkn">Lampen verknüpfen</button><button class="ha-b" data-ha="neu">Aktualisieren</button></div>
      ${GER.filter(g => g.art === "camera").map(g => `<div style="margin:10px 0"><div class="ha-s" style="margin-bottom:4px">📷 ${E(g.name)}</div><img src="/api/ha/bild?id=${encodeURIComponent(g.id)}&t=${Date.now()}" alt="${E(g.name)}" style="width:100%;border-radius:12px;background:#111;min-height:60px" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'ha-s',textContent:'Kein Bild – Kamera schläft oder ist nicht erreichbar.'}))"></div>`).join("")}
      ${liste.filter(g => g.art !== "camera").map(g => `<div class="ha-row"><span style="font-size:20px">${ICON[g.art] || "•"}</span><div class="n">${E(g.name)}<small>${g.art === "climate" ? `${g.temp != null ? E(g.temp) + " °C" : ""}${g.soll != null ? " · Soll " + E(g.soll) + " °C" : ""}` : g.art === "sensor" ? E(g.zustand) + " " + E(g.einheit) : E(DE[g.zustand] || g.zustand)}${g.hell != null && istAn(g) ? " · " + g.hell + " %" : ""}</small></div>
        ${g.art === "climate" ? `<button class="ha-b" data-ha="temp" data-id="${E(g.id)}" data-d="-0.5">−</button><button class="ha-b" data-ha="temp" data-id="${E(g.id)}" data-d="0.5">+</button>` : schaltbar(g) ? `<button class="ha-sw${istAn(g) ? " an" : ""}" data-ha="sw" data-id="${E(g.id)}" aria-label="${E(g.name)} schalten"></button>` : ""}</div>`).join("")}
      ${GER.length > 8 ? `<div style="margin-top:8px"><button class="ha-b" data-ha="mehr">${offen ? "Weniger zeigen" : "Alle " + GER.length + " zeigen"}</button></div>` : ""}`;
  }

  function verknuepfen() {
    const lichter = GER.filter(g => ["light", "switch", "input_boolean", "fan"].includes(g.art));
    const m = document.createElement("div"); m.className = "ha-m";
    m.innerHTML = `<div><div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">Lampen verknüpfen</h3><button class="ha-x" data-ha="zu" aria-label="Schließen">✕</button></div>
      <p class="ha-s">Wähle für jede Lampe im Hausbild das echte Licht oder die Steckdose aus Home Assistant.</p>
      ${lampen().map(l => `<div class="ha-row"><div class="n">${E(l.n)}<small>${E(l.r || "")}</small></div><select data-lampe="${E(l.id)}"><option value="">– nicht verknüpft –</option>${lichter.map(g => `<option value="${E(g.id)}"${MAP[l.id] === g.id ? " selected" : ""}>${E(g.name)}</option>`).join("")}</select></div>`).join("") || '<p class="ha-s">Keine Lampen im Hausbild.</p>'}
      ${lichter.length ? "" : '<p class="ha-s">In Home Assistant sind noch keine Lichter/Steckdosen. Erst dort Geräte hinzufügen (z. B. Smart Life/Tuya).</p>'}
      <div style="margin-top:12px;text-align:right"><button class="ha-b pri" data-ha="zu">Fertig</button></div></div>`;
    m.addEventListener("change", e => { const s = e.target.closest("[data-lampe]"); if (!s) return; if (s.value) MAP[s.dataset.lampe] = s.value; else delete MAP[s.dataset.lampe]; saveMap(); gesendet = {}; uebernehmen(); });
    m.addEventListener("click", e => { if (e.target === m || e.target.closest('[data-ha="zu"]')) { m.remove(); karte(); } });
    document.body.appendChild(m);
  }

  // Home Assistant → Hausbild
  function uebernehmen() {
    let geaendert = false;
    lampen().forEach(l => { const id = MAP[l.id]; if (!id) return; const g = GER.find(x => x.id === id); if (!g || g.zustand === "unavailable") return;
      const an = istAn(g), hell = g.hell != null ? g.hell : l.bri;
      if (l.on !== an || (an && hell != null && Math.abs((l.bri || 0) - hell) > 2)) { l.on = an; if (an && hell != null) l.bri = hell; geaendert = true; }
      gesendet[l.id] = l.on + "|" + (l.on ? Math.round(l.bri || 0) : 0); });
    if (geaendert) { letzteHa = Date.now(); try { window.__jl && window.__jl.all(); } catch (e) {} }
  }
  async function laden() {
    try { const s = await api("status"); if (!s) { STAT = { verbunden: false, fehler: "geht nur in JoumLive auf deinem Lenovo" }; karte(); return; } STAT = s; if (s.verbunden) { const g = await api("geraete"); if (g && g.geraete) { GER = g.geraete; uebernehmen(); } else if (g && !g.verbunden) STAT = g; } } catch (e) { STAT = { verbunden: false, fehler: "Server nicht erreichbar" }; }
    if (!document.querySelector(".ha-m")) karte();
  }
  // Hausbild → Home Assistant (fängt Antippen, Sprache, Szenen, Zeitpläne gleichermaßen ab)
  setInterval(() => {
    if (!STAT || !STAT.verbunden) return;
    lampen().forEach(l => { const id = MAP[l.id]; if (!id) return; const z = l.on + "|" + (l.on ? Math.round(l.bri || 0) : 0);
      if (gesendet[l.id] === undefined) { gesendet[l.id] = z; return; }
      if (gesendet[l.id] !== z) { gesendet[l.id] = z; api("schalten", { id, an: !!l.on, hell: l.on ? l.bri : null }).then(r => { if (r && r.fehler) console.warn("HA:", r.fehler); }); } });
  }, 700);

  document.addEventListener("click", async e => {
    const b = e.target.closest("#haKarte [data-ha]"); if (!b) return; const k = b.dataset.ha;
    if (k === "neu") { STAT = null; karte(); laden(); }
    else if (k === "verkn") verknuepfen();
    else if (k === "mehr") { offen = !offen; karte(); }
    else if (k === "sw") { const g = GER.find(x => x.id === b.dataset.id); if (!g) return; const an = !istAn(g); b.classList.toggle("an", an); g.zustand = an ? "on" : "off"; const r = await api("schalten", { id: g.id, an }); if (r && r.fehler) alert(r.fehler); setTimeout(laden, 800); }
    else if (k === "temp") { const g = GER.find(x => x.id === b.dataset.id); if (!g) return; const soll = Math.round(((+g.soll || 21) + (+b.dataset.d)) * 2) / 2; g.soll = soll; karte(); await api("schalten", { id: g.id, soll }); setTimeout(laden, 800); }
  });

  function start() { karte(); laden(); setInterval(() => { if (document.visibilityState === "visible" && Date.now() - letzteHa > 1500) laden(); }, 5000); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(start, 800)); else setTimeout(start, 800);
})();
