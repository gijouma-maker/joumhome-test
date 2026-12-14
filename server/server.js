/* Eigener App-Server (WN Entrümpelung, JoumHome …)
   Läuft mit Node.js 22 (ohne Zusatzpakete). Liefert die App-Dateien aus dem Ordner über server/,
   speichert alle Daten in einer Datenbank (data/app.db), Fotos in data/dateien/,
   und beantwortet KI-Anfragen mit der eigenen KI (Ollama) oder auf Wunsch über Claude (Anthropic).
   Was die App ausmacht (Name, Rollen, Rechte), steht in server/app.json.
   Start:  node --no-warnings server.js        Einstellungen: Datei .env (siehe .env.example) */
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

/* ---------- Einstellungen ---------- */
const HIER = __dirname;
const WEB = path.resolve(HIER, process.env.WN_WEB || ".."); // Ordner der App (z. B. ../live für JoumLive)
(function ladeEnv() {
  const f = path.join(HIER, ".env");
  if (!fs.existsSync(f)) return;
  for (const z of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = z.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
})();
const CFG = {
  port: +process.env.PORT || 8080,
  host: process.env.HOST || "127.0.0.1",
  daten: path.resolve(HIER, process.env.WN_DATEN || "data"),
  kiArt: (process.env.WN_KI || (process.env.ANTHROPIC_API_KEY ? "anthropic" : "lokal")).toLowerCase(), // lokal | anthropic | aus
  ollamaUrl: process.env.WN_OLLAMA_URL || "http://127.0.0.1:11434",
  ollamaModell: process.env.WN_OLLAMA_MODELL || "qwen3-vl:4b",
  textModell: process.env.WN_TEXT_MODELL || "", // optional schnelleres Modell nur für Text (Sprachbefehle, Chat), z. B. qwen3:4b
  ocrModell: process.env.WN_OCR_MODELL || "",   // z. B. deepseek-ocr: liest Kassenbons/Belege zuerst als Text (Open Source, kostenlos)
  kiKey: process.env.ANTHROPIC_API_KEY || "",
  googleKey: process.env.GOOGLE_VISION_KEY || "",                       // optional: Google-Texterkennung NUR für Belege (EU-Endpunkt), Verträge bleiben lokal
  googleLimit: Number(process.env.GOOGLE_VISION_LIMIT_MONAT) || 450,     // JoumHome + WN zusammen unter den 1000 Gratis-Bildern pro Monat → kostet nichts
  /* DeepSeek in der EU (TextCortex Cloud, Region EU, Prepaid): NUR für Belege, NUR geschwärzter Text (nie das Foto). Verträge, Ausweise usw. bleiben lokal. */
  dsKey: process.env.DEEPSEEK_DE_KEY || "",
  dsUrl: process.env.DEEPSEEK_DE_URL || "https://api.textcortex.com/v1/chat/completions",
  dsModell: process.env.DEEPSEEK_DE_MODELL || "deepseek-v4-1-flash",
  dsLimit: Number(process.env.DEEPSEEK_DE_LIMIT_EURO_MONAT) || 3,        // € pro Monat und App – danach liest wieder nur der Lenovo
  dsPreisEin: Number(process.env.DEEPSEEK_DE_PREIS_EIN) || 0.55172,      // € je 1 Mio. Tokens (TextCortex, Stand 13.12.2026)
  dsPreisAus: Number(process.env.DEEPSEEK_DE_PREIS_AUS) || 1.65516,
  kiModell: process.env.WN_KI_MODELL || "claude-sonnet-5-5",
  kiUrl: process.env.WN_KI_URL || "https://api.anthropic.com/v1/messages",
  kiLimit: +process.env.WN_KI_LIMIT_TAG || 400,
  claudeLimit: +process.env.WN_CLAUDE_LIMIT_TAG || 30,     // Claude-Fragen pro freigeschaltetem Vermieter und Tag (Master unbegrenzt bis kiLimit)
  claudeBilder: process.env.WN_CLAUDE_BILDER === "1",      // Fotos (Belege, Verträge) auch an Claude? Standard: nein, die bleiben bei der eigenen KI
  setupCode: process.env.WN_SETUP_CODE || "",
  https: process.env.WN_HTTPS !== "0",
};
const APP = JSON.parse(fs.readFileSync(path.join(HIER, process.env.WN_APP || "app.json"), "utf8"));
/* Stand dieser Version (ändert sich bei jedem Neustart/Update) – die Apps am Handy laden dann von selbst neu */
const STAND = (() => { let h = ""; try { h = require("node:child_process").execFileSync("git", ["-C", path.resolve(HIER, ".."), "rev-parse", "--short=7", "HEAD"], { windowsHide: true, timeout: 15000, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch (e) {} if (!h) try { const g = path.resolve(HIER, "..", ".git"); let r = fs.readFileSync(path.join(g, "HEAD"), "utf8").trim(); if (r.startsWith("ref: ")) r = fs.readFileSync(path.join(g, r.slice(5)), "utf8").trim(); h = r.slice(0, 7); } catch (e) {} return (h || "x") + "-" + Date.now().toString(36); })();
let UPDATE_HINWEIS = ""; // wird dem Chef einmal in der App angezeigt
/* Automatische Updates: regelmäßig bei GitHub nachsehen. Gibt es Neues → holen und neu starten (die Startschleife startet sofort wieder).
   Abschalten mit WN_AUTO_UPDATE=0 · Abstand mit WN_UPDATE_MINUTEN (Standard 30). Daten (data/, .env) sind nicht im Repo und bleiben unberührt. */
(() => {
  const REPO = path.resolve(HIER, "..");
  if (process.env.WN_AUTO_UPDATE === "0" || !fs.existsSync(path.join(REPO, ".git"))) return;
  const { execFile } = require("node:child_process");
  const git = (dir, args) => new Promise(r => execFile("git", ["-c", "safe.directory=*", "-C", dir, ...args], { windowsHide: true, timeout: 180000 }, (e, out) => r(e ? null : String(out).trim())));
  const neuer = async dir => { if ((await git(dir, ["fetch", "--quiet"])) === null) return false; const a = await git(dir, ["rev-parse", "HEAD"]), b = await git(dir, ["rev-parse", "@{u}"]); return !!(a && b && a !== b); };
  let laeuft = false;
  /* Nach einem Absturz liegen in .git oft leere Hilfsdateien (ORIG_HEAD …) oder alte Sperren → jedes Update scheitert. Vorher aufräumen. */
  const heile = dir => { try {
    for (const n of ["ORIG_HEAD", "FETCH_HEAD", "MERGE_HEAD", "AUTO_MERGE"]) { const p = path.join(dir, ".git", n); if (fs.existsSync(p) && !/^[0-9a-f]{40}/.test(fs.readFileSync(p, "utf8"))) { fs.unlinkSync(p); console.log(new Date().toISOString(), "Update: kaputte .git/" + n + " entfernt"); } }
    for (const n of ["index.lock", "HEAD.lock", "ORIG_HEAD.lock", path.join("refs", "heads", "main.lock"), path.join("refs", "remotes", "origin", "main.lock")]) { const p = path.join(dir, ".git", n); try { if (Date.now() - fs.statSync(p).mtimeMs > 5 * 60e3) { fs.unlinkSync(p); console.log(new Date().toISOString(), "Update: alte Sperre .git/" + n + " entfernt"); } } catch (e) {} }
  } catch (e) {} };
  const pruefen = async () => {
    if (laeuft) return; laeuft = true;
    try {
      heile(REPO); if (J4D) heile(J4D);
      if (J4D && fs.existsSync(path.join(J4D, ".git")) && await neuer(J4D)) { if ((await git(J4D, ["pull", "--ff-only", "--quiet"])) === null && (await git(J4D, ["stash", "push", "-m", "Auto-Update"])) !== null) await git(J4D, ["pull", "--ff-only", "--quiet"]); console.log(new Date().toISOString(), "Joum 4D aktualisiert"); }
      if (await neuer(REPO) && (await git(REPO, ["pull", "--ff-only", "--quiet"])) === null) {
        // Update scheitert meist an lokal geänderten Programmdateien → Änderungen beiseitelegen (git stash, jederzeit zurückholbar), dann erneut holen.
        // Daten (data/) und .env sind nicht im Repo und werden nicht angefasst.
        const name = "Auto-Update " + new Date().toISOString().slice(0, 16).replace("T", " ");
        const st = await git(REPO, ["stash", "push", "-m", name]);
        if (st && !/No local changes/i.test(st) && (await git(REPO, ["pull", "--ff-only", "--quiet"])) !== null) {
          UPDATE_HINWEIS = "Beim Update wurden lokale Änderungen an Programmdateien gesichert („" + name + "“). Zurückholen: git stash pop";
          console.log(new Date().toISOString(), UPDATE_HINWEIS);
        } else if ((await git(REPO, ["reset", "--keep", "@{u}"])) !== null) { /* Verlauf passt nicht (z. B. nach Absturz) → sicher auf GitHub-Stand setzen; --keep bricht ab, statt Änderungen zu überschreiben (14.12.) */
          UPDATE_HINWEIS = "Update war hängen geblieben und wurde repariert – neue Version ist da."; console.log(new Date().toISOString(), UPDATE_HINWEIS);
        } else { UPDATE_HINWEIS = "Update konnte nicht geholt werden. Bitte am Lenovo PowerShell (Administrator) öffnen und den Update-Check ausführen (siehe Nachricht von Claude)."; console.log(new Date().toISOString(), "Update konnte nicht geholt werden (git pull). Bitte aktualisieren.cmd ausführen und Meldung prüfen."); }
      }
      // neu starten, sobald auf der Platte eine neuere Version liegt (auch wenn eine andere App im selben Ordner sie geholt hat)
      const jetzt = await git(REPO, ["rev-parse", "--short=7", "HEAD"]);
      if (jetzt && !STAND.startsWith(jetzt + "-") && !STAND.startsWith("x-")) { // nicht mitten im Lesen neu starten (Vertrag/Belege würden abbrechen) – warten, bis die KI frei ist, höchstens 2 Std.
        const ab = Date.now(), neuStart = () => { if ((kiLaeuft || warteschlange.length || KIPULL.status === "lädt" || Date.now() - (KISTAT.letzte || 0) < 90e3) && Date.now() - ab < 2 * 3600e3) return setTimeout(neuStart, 60e3); console.log(new Date().toISOString(), "Neue Version " + jetzt + " – starte neu …"); setTimeout(() => process.exit(0), 1500); };
        if (!NEUSTART_GEPLANT) { NEUSTART_GEPLANT = true; neuStart(); } }
    } catch (e) {} finally { laeuft = false; }
  };
  const min = Math.max(5, Number(process.env.WN_UPDATE_MINUTEN) || 30);
  setTimeout(pruefen, 2 * 60000); setInterval(pruefen, min * 60000);
})();
/* Aussehen der Server-Seiten (Anmelden, Zugänge) passend zur App: "stil": "joum" = Schwarz/Weiß/Gold wie JoumHome & JoumLive, sonst WN-Blau */
function stilCss() {
  if (APP.stil !== "joum") return "";
  const marc = fs.existsSync(path.join(WEB, "brand-marcellus-400.woff2")) ? "@font-face{font-family:JM;src:url(/brand-marcellus-400.woff2) format('woff2')}" : "";
  return "<style>" + marc + `
body{background:#000!important;color:#F5F5F5!important}
.k{background:#141414!important;border-color:#262626!important}
h1{font-family:JM,Marcellus,Georgia,serif!important;font-weight:400!important;letter-spacing:4px;text-transform:uppercase}
h2{color:#F5F5F5}
label,.s,.h{color:#A3A3A3!important}
input,select{background:#000!important;border-color:#2E2E2E!important;color:#F5F5F5!important}
button{background:#E8B931!important;color:#111!important;border-radius:999px!important}
button.g{background:#1F1F1F!important;color:#F5F5F5!important;border:1px solid #333!important}
a{color:#E8B931!important}.z{border-top-color:#262626!important}
img#lo{border-radius:18px}
</style>`;
}
/* Immer dieselbe Kontextgröße: Wechselt num_ctx (z. B. 4096 ↔ 16384), lädt Ollama das ganze Modell neu
   (Protokoll Lenovo 10.12.: „reloading model, reason=runner options changed“ alle paar Minuten). 62 GB RAM reichen für 16384. */
const KI_CTX = Number(CFG.numCtx) || 16384;
/* Nicht alle Kerne belegen: Der Lenovo ist Server UND Arbeitsgerät. Volle Dauerlast über Stunden → Hitze, Lüfter, Abstürze (10.12. zweimal).
   Gleicher Wert bei JEDEM Aufruf, sonst lädt Ollama das Modell neu. Ändern: .env WN_KI_THREADS=8 (schneller) oder 4 (kühler). */
const KI_THREADS = Number(process.env.WN_KI_THREADS) || 6; // 10.12.: Abstürze kamen vom Grafiktreiber (0x139), nicht von Hitze (30 °C) → wieder 6
/* KI vorwärmen: Modell gleich beim Start in den Speicher laden, damit die erste Frage nicht eine Minute dauert */
setTimeout(() => {
  if (CFG.kiArt !== "lokal" || !CFG.ollamaUrl) return;
  for (const m of [...new Set([CFG.textModell, CFG.ollamaModell].filter(Boolean))])
    fetch(CFG.ollamaUrl.replace(/\/$/, "") + "/api/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: m, keep_alive: "24h", options: { num_ctx: KI_CTX, num_thread: KI_THREADS } }) })
      .then(r => console.log("KI vorgewärmt:", m, r.status)).catch(() => {});
}, 5000);
/* Joum 4D Build läuft mit auf diesem Server unter /j4d/ (gleiche Adresse → gleiche Anmeldung, eigene KI, gemeinsame Daten).
   Wird beim Start automatisch geholt bzw. aktualisiert (öffentliches GitHub-Repo, nur Programmcode). */
const J4D = APP.j4d ? path.resolve(process.env.WN_J4D || path.join(HIER, "..", "..", "j4d")) : null;
if (J4D) {
  try {
    const { spawn } = require("node:child_process");
    const neu = !fs.existsSync(path.join(J4D, "index.html"));
    const args = neu ? ["clone", "--depth", "1", "https://github.com/gijouma-maker/joum-4d-build.git", J4D] : ["-C", J4D, "pull", "--ff-only"];
    const g = spawn("git", args, { stdio: "ignore", windowsHide: true });
    g.on("error", () => {}); g.on("exit", c => console.log("Joum 4D " + (neu ? "geholt" : "aktualisiert") + (c ? " (Fehler " + c + ")" : "") + ": /j4d/"));
  } catch (e) {}
}
APP.start = APP.start || "/";            // Adresse der App nach dem Anmelden
APP.geschuetzt = APP.geschuetzt || [APP.start + "index.html"]; // Seiten nur mit Anmeldung
APP.rollen = APP.rollen || { owner: "Chef", admin: "Mitarbeiter", interact: "Nutzer" };
fs.mkdirSync(path.join(CFG.daten, "dateien"), { recursive: true });
fs.mkdirSync(path.join(CFG.daten, "sicherung"), { recursive: true });

/* ---------- Datenbank ---------- */
/* Modell-Wahl aus der App (KI-Check) überschreibt .env */
const KIWAHL_DATEI = path.join(CFG.daten, "ki-modell.json"), KIWAHL_GEMEINSAM = path.join(require("node:os").homedir(), ".joum-ki-modell.json");
/* Wahl gilt für alle Apps auf dem Lenovo – sonst lädt WN/JoumLive zusätzlich das große 8b-Modell (8 GB RAM, mehr Hitze) */
for (const f of [KIWAHL_DATEI, KIWAHL_GEMEINSAM]) { try { const w = JSON.parse(fs.readFileSync(f, "utf8")); if (w.modell) { CFG.ollamaModell = w.modell; break; } } catch (e) {} }
try { if (fs.existsSync(KIWAHL_DATEI) && !fs.existsSync(KIWAHL_GEMEINSAM)) fs.copyFileSync(KIWAHL_DATEI, KIWAHL_GEMEINSAM); } catch (e) {}
const KIPULL = { modell: "", status: "", fehler: "" };
let HA_OK = ""; // zuletzt funktionierende Home-Assistant-Adresse
const db = new DatabaseSync(path.join(CFG.daten, APP.datenbank || "app.db"));
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS docs(col TEXT, id TEXT, data TEXT, geaendert TEXT, von TEXT, PRIMARY KEY(col,id));
CREATE TABLE IF NOT EXISTS nutzer(id TEXT PRIMARY KEY, login TEXT UNIQUE, name TEXT, rolle TEXT, hash TEXT, aktiv INTEGER DEFAULT 1, angelegt TEXT);
CREATE TABLE IF NOT EXISTS sitzungen(token TEXT PRIMARY KEY, uid TEXT, bis INTEGER);
CREATE TABLE IF NOT EXISTS dateien(id TEXT PRIMARY KEY, typ TEXT, groesse INTEGER, von TEXT, angelegt TEXT);
CREATE TABLE IF NOT EXISTS kilog(uid TEXT, tag TEXT, anzahl INTEGER, PRIMARY KEY(uid,tag));
CREATE TABLE IF NOT EXISTS mandanten(id TEXT PRIMARY KEY, name TEXT, angelegt TEXT);`);
/* Mandanten: mehrere Vermieter auf einem Server, jeder sieht nur seine eigenen Daten.
   ''  = erster Vermieter (bestehende Daten bleiben unverändert). Andere: Sammlung "m_xxx~objekte" usw.
   Rolle "master": eigener Zugang, sieht die Liste aller Vermieter und kann sich in jeden hineinschalten. */
for (const sql of ["ALTER TABLE nutzer ADD COLUMN claude INTEGER DEFAULT 0", "ALTER TABLE nutzer ADD COLUMN stamm TEXT", "ALTER TABLE nutzer ADD COLUMN mastermit INTEGER DEFAULT 0", "ALTER TABLE nutzer ADD COLUMN pwneu INTEGER DEFAULT 0", "CREATE TABLE IF NOT EXISTS ideen(id TEXT PRIMARY KEY, uid TEXT, name TEXT, mandant TEXT, app TEXT, text TEXT, roh TEXT, datum TEXT, status TEXT DEFAULT 'neu')", "ALTER TABLE nutzer ADD COLUMN mandant TEXT DEFAULT ''", "ALTER TABLE sitzungen ADD COLUMN mandant TEXT", "ALTER TABLE dateien ADD COLUMN mandant TEXT DEFAULT ''"]) { try { db.exec(sql); } catch (e) {} }
const MC = (m, col) => (m ? m + "~" + col : col);
const Q = {
  docGet: db.prepare("SELECT data FROM docs WHERE col=? AND id=?"),
  docVon: db.prepare("SELECT von FROM docs WHERE col=? AND id=?"),
  docAll: db.prepare("SELECT id,data FROM docs WHERE col=?"),
  docSet: db.prepare("INSERT INTO docs(col,id,data,geaendert,von) VALUES(?,?,?,?,?) ON CONFLICT(col,id) DO UPDATE SET data=excluded.data,geaendert=excluded.geaendert,von=excluded.von"),
  docDel: db.prepare("DELETE FROM docs WHERE col=? AND id=?"),
  nGet: db.prepare("SELECT * FROM nutzer WHERE id=?"),
  nLogin: db.prepare("SELECT * FROM nutzer WHERE login=?"),
  nAll: db.prepare("SELECT id,login,name,rolle,aktiv,angelegt,IFNULL(mandant,'') mandant,IFNULL(claude,0) claude FROM nutzer ORDER BY angelegt"),
  nAllM: db.prepare("SELECT id,login,name,rolle,aktiv,angelegt,IFNULL(mandant,'') mandant,IFNULL(claude,0) claude, IFNULL(mastermit,0) mastermit FROM nutzer WHERE IFNULL(mandant,'')=? AND rolle<>'master' ORDER BY angelegt"),
  nNewM: db.prepare("INSERT INTO nutzer(id,login,name,rolle,hash,aktiv,angelegt,mandant) VALUES(?,?,?,?,?,1,?,?)"),
  mAll: db.prepare("SELECT * FROM mandanten ORDER BY angelegt"),
  mGet: db.prepare("SELECT * FROM mandanten WHERE id=?"),
  mNew: db.prepare("INSERT INTO mandanten(id,name,angelegt) VALUES(?,?,?)"),
  nCount: db.prepare("SELECT COUNT(*) n FROM nutzer"),
  nNew: db.prepare("INSERT INTO nutzer(id,login,name,rolle,hash,aktiv,angelegt) VALUES(?,?,?,?,?,1,?)"),
  sGet: db.prepare("SELECT * FROM sitzungen WHERE token=?"),
  sNew: db.prepare("INSERT INTO sitzungen(token,uid,bis) VALUES(?,?,?)"),
  sDel: db.prepare("DELETE FROM sitzungen WHERE token=?"),
  sDelUid: db.prepare("DELETE FROM sitzungen WHERE uid=?"),
  sClean: db.prepare("DELETE FROM sitzungen WHERE bis<?"),
  fNew: db.prepare("INSERT INTO dateien(id,typ,groesse,von,angelegt,mandant) VALUES(?,?,?,?,?,?)"),
  fGet: db.prepare("SELECT * FROM dateien WHERE id=?"),
  kiGet: db.prepare("SELECT anzahl FROM kilog WHERE uid=? AND tag=?"),
  kiInc: db.prepare("INSERT INTO kilog(uid,tag,anzahl) VALUES(?,?,1) ON CONFLICT(uid,tag) DO UPDATE SET anzahl=anzahl+1"),
};
const jetzt = () => new Date().toISOString();
const GEMEINSAM = ["reinigung"]; // Kehrwoche: Mieter haken ab und tauschen untereinander – ändern ja, löschen nein
const SCHREIB = new Map(); // Mengen-Bremse je Person
const TMPDL = new Map(); // Downloads für Android (siehe /api/download)
const neueId = (p = "") => p + Date.now().toString(36) + crypto.randomBytes(5).toString("hex");

/* ---------- Rechte: dieselben Regeln wie in der Claude-Version (app.json → rechte) ----------
   Rollen: owner (Chef/Vermieter) ⊃ admin (Mitarbeiter/Verwaltung) ⊃ interact (Kunde/Mieter/Handwerker)
   Regel-Pfade: "" = alles andere, "sammlung", "sammlung/{self}" = nur das eigene Dokument (id = eigene Nutzer-ID) */
const ROLLEN = ["owner", "admin", "interact"];
const ALT = { chef: "owner", mitarbeiter: "admin", mieter: "interact", handwerker: "interact", vermieter: "owner", verwaltung: "admin" };
const normRolle = r => ALT[r] || (ROLLEN.includes(r) ? r : "interact");
const STUFE = { owner: 3, admin: 2, interact: 1, view: 1 };
const REGELN = {}; for (const r of APP.rechte || []) REGELN[r.path] = r;
function regelFuer(col, id, u) {
  if (id != null && u && id === u.id && REGELN[col + "/{self}"]) return REGELN[col + "/{self}"];
  return REGELN[col] || REGELN[""] || { read: "owner", write: "owner" };
}
function darf(u, col, id, art) {
  if (!u || u.rolle === "master") return false;
  if (u.rolle === "owner") return true;
  const r = regelFuer(col, id, u); const noetig = STUFE[art === "r" ? r.read : r.write] || 3;
  return (STUFE[u.rolle] || 1) >= noetig;
}
const istOwner = u => u.rolle === "owner";
const istTeam = u => u.rolle === "owner" || u.rolle === "admin";
/* XSS-Schutz: in Texten von Mietern/Handwerkern/Kunden werden < > zu ‹ › (sieht gleich aus, kann aber keinen Code mehr starten) */
function ohneHtml(v, t = 0) { if (t > 20) return v; if (typeof v === "string") return v.replace(/</g, "‹").replace(/>/g, "›"); if (Array.isArray(v)) return v.map(x => ohneHtml(x, t + 1)); if (v && typeof v === "object") { const o = {}; for (const k of Object.keys(v)) { if (k === "__proto__" || k === "constructor" || k === "prototype") continue; o[k] = ohneHtml(v[k], t + 1); } return o; } return v; }
/* Hochgeladene Dateien nur als sichere Typen ausliefern; alles andere als Download (kein HTML/SVG im Browser) */
const SICHERER_TYP = /^(image\/(jpeg|png|webp|gif|heic|heif|avif)|application\/pdf|video\/(mp4|webm|quicktime)|audio\/(mpeg|mp4|webm|ogg|wav|x-m4a)|text\/(plain|csv))$/i;
const sichererTyp = t => SICHERER_TYP.test(String(t || "").split(";")[0].trim()) ? String(t).split(";")[0].trim() : "application/octet-stream";

/* ---------- Passwörter & Sitzungen ---------- */
function hashPw(pw) { const salt = crypto.randomBytes(16); const h = crypto.scryptSync(String(pw), salt, 64); return salt.toString("hex") + ":" + h.toString("hex"); }
function pruefPw(pw, gespeichert) {
  const [s, h] = String(gespeichert || "").split(":"); if (!s || !h) return false;
  const neu = crypto.scryptSync(String(pw), Buffer.from(s, "hex"), 64);
  return crypto.timingSafeEqual(neu, Buffer.from(h, "hex"));
}
const SITZUNG_TAGE = 60;
function cookies(req) { const o = {}; (req.headers.cookie || "").split(";").forEach(c => { const i = c.indexOf("="); if (i > 0) o[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); }); return o; }
function nutzerAus(req) {
  const t = cookies(req).wn_sitzung; if (!t) return null;
  const s = Q.sGet.get(t); if (!s || s.bis < Date.now()) return null;
  const u = Q.nGet.get(s.uid); if (!u || !u.aktiv) return null;
  if (u.rolle === "master") { // Master: ohne Auswahl nur Übersicht, mit Auswahl wie der Vermieter dieses Mandanten
    const m = s.mandant == null ? null : String(s.mandant);
    return { id: u.id, name: u.name, rolle: m === null ? "master" : "owner", master: true, m: m ?? "", gewaehlt: m !== null, login: u.login, token: t };
  }
  if (APP.mandanten && u.mastermit && normRolle(u.rolle) === "owner") { // Vermieter mit Master-Rechten: ein Zugang für beides
    const ueb = s.mandant === "*", m = s.mandant == null ? (u.mandant || "") : ueb ? "" : String(s.mandant);
    return { id: u.id, name: u.name, rolle: ueb ? "master" : "owner", master: true, m, gewaehlt: !ueb, login: u.login, token: t, eigen: u.mandant || "" };
  }
  return { id: u.id, name: u.name, rolle: normRolle(u.rolle), master: false, m: u.mandant || "", login: u.login, token: t };
}
/* Benutzername vorname.nachname (ohne Umlaute, eindeutig) und leicht tippbares Start-Passwort */
function loginVorschlag(name) {
  const t = String(name || "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/ı/g, "i").replace(/đ/g, "d").replace(/ł/g, "l").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/œ/g, "oe").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s-]/g, " ").trim().split(/\s+/).filter(Boolean);
  let b = (t.length > 1 ? t[0] + "." + t[t.length - 1] : (t[0] || "mieter")).slice(0, 34); if (b.length < 3) b = b + ".app";
  let l = b, i = 2; while (Q.nLogin.get(l)) l = b + i++; return l;
}
const PW_W = ["Sonne", "Haus", "Garten", "Tisch", "Apfel", "Blume", "Wolke", "Stern", "Fenster", "Baum", "Vogel", "Kaffee", "Brot", "Wasser", "Berg", "Fluss", "Mond", "Sommer", "Winter", "Licht", "Rose", "Birne", "Kirsche", "Tulpe"];
function startPasswort() { const w = () => PW_W[crypto.randomInt(PW_W.length)]; let a = w(), b = w(); while (b === a) b = w(); return a + "-" + b + "-" + String(crypto.randomInt(10, 100)); }
function setzeSitzung(res, uid) {
  const t = crypto.randomBytes(32).toString("hex");
  Q.sNew.run(t, uid, Date.now() + SITZUNG_TAGE * 864e5);
  res.setHeader("Set-Cookie", `wn_sitzung=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SITZUNG_TAGE * 86400}${CFG.https ? "; Secure" : ""}`);
  return t;
}
const fehlVersuche = new Map();
/* Echte Adresse: X-Forwarded-For nur glauben, wenn die Anfrage vom eigenen Proxy (Tailscale/Caddy auf demselben Rechner) kommt –
   und dann den LETZTEN Eintrag (den der Proxy anhängt). Sonst könnte ein Angreifer die Anmelde-Bremse mit gefälschten Adressen umgehen (13.12.) */
function echteIp(req) { const r = String(req.socket.remoteAddress || ""), lokal = /^(::1|127\.|::ffff:127\.)/.test(r), x = String(req.headers["x-forwarded-for"] || "").split(",").map(v => v.trim()).filter(Boolean); return lokal && x.length ? x[x.length - 1] : r; }
const fehlLogin = new Map(); // Sperre je Benutzername (egal von welcher Adresse): 10 Fehlversuche → 15 Min.
function bremse(ip) { const v = fehlVersuche.get(ip) || { n: 0, t: Date.now() }; if (Date.now() - v.t > 15 * 60e3) { v.n = 0; v.t = Date.now(); } return v; }

/* ---------- Live-Verbindungen (Server-Sent Events) ---------- */
const live = new Set();
function melde(m, col, id, data) {
  const msg = `data: ${JSON.stringify({ col, id, data })}\n\n`;
  for (const c of live) if (c.u.m === m && darf(c.u, col, id, "r")) { try { c.res.write(msg); } catch (e) {} }
}
setInterval(() => { for (const c of live) { try { c.res.write(": ping\n\n"); } catch (e) {} } }, 25e3);

/* ---------- Hilfen ---------- */
function json(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(b); }
function body(req, max = 25e6) {
  return new Promise((ok, no) => {
    const teile = []; let n = 0;
    req.on("data", d => { n += d.length; if (n > max) { no(Object.assign(new Error("zu groß"), { code: 413 })); req.destroy(); } else teile.push(d); });
    req.on("end", () => ok(Buffer.concat(teile))); req.on("error", no);
  });
}
async function bodyJson(req, max) { const b = await body(req, max); try { return JSON.parse(b.toString("utf8") || "{}"); } catch (e) { throw Object.assign(new Error("ungültige Daten"), { code: 400 }); } }
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".pdf": "application/pdf", ".webmanifest": "application/manifest+json" };
function datei(res, f, extra = {}) {
  fs.stat(f, (e, s) => {
    if (e || !s.isFile()) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Nicht gefunden"); return; }
    // ETag: der Browser fragt jedes Mal kurz nach („no-cache“) und bekommt nur bei Änderungen die neue Datei → neue Logos/Programmteile sofort sichtbar
    const etag = '"' + s.size.toString(36) + "-" + Math.floor(s.mtimeMs).toString(36) + '"';
    const req = res.req;
    if (req && req.headers["if-none-match"] === etag) { res.writeHead(304, { ETag: etag, ...extra }); return res.end(); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(f).toLowerCase()] || "application/octet-stream", "Content-Length": s.size, ETag: etag, "Last-Modified": s.mtime.toUTCString(), ...extra });
    fs.createReadStream(f).pipe(res);
  });
}
function mergeTief(a, b) { // wie update(): oberste Ebene ersetzen, "a.b.c" setzt verschachtelt
  const o = JSON.parse(JSON.stringify(a || {}));
  for (const [k, v] of Object.entries(b || {})) {
    if (k.includes(".")) { const ks = k.split("."); let x = o; for (const t of ks.slice(0, -1)) { if (!x[t] || typeof x[t] !== "object") x[t] = {}; x = x[t]; } x[ks.at(-1)] = v; }
    else o[k] = v;
  }
  return o;
}

/* ---------- KI ----------
   lokal:     eigene KI auf dem eigenen Rechner/Server über Ollama (kostenlos, keine Daten nach außen)
   anthropic: Claude über Ihren API-Schlüssel (kostet pro Anfrage) */
const kiAn = () => CFG.kiArt === "lokal" || (CFG.kiArt === "anthropic" && !!CFG.kiKey);
const warteschlange = []; let kiLaeuft = false; let NEUSTART_GEPLANT = false;
function kiLokal(job) { // eine Anfrage nach der anderen, Fotos vor Übersetzungen
  return new Promise((ok, no) => { warteschlange.push({ job, ok, no, prio: job.bilder?.length ? 0 : 1 }); warteschlange.sort((a, b) => a.prio - b.prio); naechste(); });
}
/* Was die eigene KI gerade tut – für die Anzeige „Heute“ (wie lange noch?) */
const KISTAT = { jetzt: null, dauer: [] };
/* Gehalt, Bank, Kredit, Ausweis, Selbstauskunft, Mietvertrag bleiben IMMER auf dem Lenovo – nie DeepSeek EU, auch wenn sie wie ein Beleg gelesen werden (14.12.) */
const PRIVAT_DOK = /lohnsteuer|gehalt|lohnabrechnung|kontoauszug|darlehen|kreditvertrag|kreditrate|zinsbescheinigung|tilgung|ausweis|selbstauskunft|schufa|mietvertrag|einkommen/i;
function kiArtVon(job) { const t = String(job.prompt || "") + JSON.stringify(job.nachrichten || "").slice(-3000); return !job.bilder?.length ? "text" : /mietvertrag|vertrag/i.test(t) && !/kassenbon|beleg/i.test(t) ? "vertrag" : "beleg"; }
async function naechste() {
  if (kiLaeuft || !warteschlange.length) return;
  kiLaeuft = true; const w = warteschlange.shift(); const art = kiArtVon(w.job), t0 = Date.now();
  KISTAT.jetzt = { art, seit: t0, seiten: w.job.bilder?.length || 0 };
  try { w.ok(await ollama(w.job)); } catch (e) { w.no(e); } finally {
    if (art !== "text") { KISTAT.dauer.push({ art, s: Math.round((Date.now() - t0) / 1000), seiten: w.job.bilder?.length || 1 }); if (KISTAT.dauer.length > 30) KISTAT.dauer.shift(); }
    KISTAT.jetzt = null; KISTAT.letzte = Date.now(); kiLaeuft = false; naechste();
  }
}
function kiStatus() {
  const d = a => { const l = KISTAT.dauer.filter(x => x.art === a).slice(-10); return l.length ? Math.round(l.reduce((s, x) => s + x.s, 0) / l.length) : null; };
  const seite = (() => { const l = KISTAT.dauer.filter(x => x.art === "vertrag").slice(-5); return l.length ? Math.round(l.reduce((s, x) => s + x.s / x.seiten, 0) / l.length) : null; })();
  const J = KISTAT.jetzt;
  return { jetzt: J ? { art: J.art, seit: Math.round((Date.now() - J.seit) / 1000), seiten: J.seiten, schritt: J.schritt || "", phase: J.phase || "", zeichen: J.zeichen || 0, denk: J.denk || 0, schrittSeit: J.schrittSeit ? Math.round((Date.now() - J.schrittSeit) / 1000) : 0 } : null,
    wartend: { beleg: warteschlange.filter(w => kiArtVon(w.job) === "beleg").length, vertrag: warteschlange.filter(w => kiArtVon(w.job) === "vertrag").length, text: warteschlange.filter(w => !w.job.bilder?.length).length },
    schnitt: { beleg: d("beleg") ?? 90, vertragSeite: seite ?? 150 }, art: CFG.kiArt, google: CFG.googleKey ? { monat: googleZaehler(false), grenze: CFG.googleLimit } : null, deepseek: CFG.dsKey ? dsZaehler(0) : null };
}
/* Nachrichten vereinheitlichen: entweder ein Prompt oder ein Gesprächsverlauf [{role, content}] */
function verlauf({ prompt, nachrichten, json: alsJson }) {
  const txt = c => typeof c === "string" ? c : Array.isArray(c) ? c.map(x => typeof x === "string" ? x : x?.text || "").join("\n") : String(c ?? "");
  let m = Array.isArray(nachrichten) && nachrichten.length ? nachrichten.slice(-40).map(x => ({ role: x.role === "assistant" ? "assistant" : "user", content: txt(x.content) })) : [{ role: "user", content: String(prompt || "") }];
  if (m[0].role !== "user") m.unshift({ role: "user", content: "." });
  const letzte = m.at(-1); if (letzte.role !== "user") m.push({ role: "user", content: "Bitte fortfahren." });
  if (alsJson) m.at(-1).content += "\n\nAntworte ausschließlich mit gültigem JSON, ohne Erklärung und ohne Codeblock.";
  return m;
}
/* Google Cloud Vision (Texterkennung, auch Handschrift) – nur Belege, EU-Endpunkt, Monatsgrenze unter dem Gratis-Kontingent */
function googleZaehler(plus) { try { db.exec("CREATE TABLE IF NOT EXISTS zaehler(k TEXT PRIMARY KEY, n INTEGER)"); const k = "gvision-" + jetzt().slice(0, 7); if (plus) db.prepare("INSERT INTO zaehler(k,n) VALUES(?,1) ON CONFLICT(k) DO UPDATE SET n=n+1").run(k); const r = db.prepare("SELECT n FROM zaehler WHERE k=?").get(k); return r ? r.n : 0; } catch (e) { return 0; } }
/* DeepSeek-Kosten je Monat (in Millionstel Euro gespeichert) und Anzahl Bons */
function dsZaehler(mikroEuro) { try { db.exec("CREATE TABLE IF NOT EXISTS zaehler(k TEXT PRIMARY KEY, n INTEGER)"); const m = jetzt().slice(0, 7), add = (k, n) => db.prepare("INSERT INTO zaehler(k,n) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET n=n+excluded.n").run(k, n);
  if (mikroEuro) { add("deepseek-eur-" + m, Math.round(mikroEuro)); add("deepseek-n-" + m, 1); } const g = k => db.prepare("SELECT n FROM zaehler WHERE k=?").get(k)?.n || 0;
  return { euro: Math.round(g("deepseek-eur-" + m) / 1e3) / 1e3, bons: g("deepseek-n-" + m), grenze: CFG.dsLimit }; } catch (e) { return { euro: 0, bons: 0, grenze: CFG.dsLimit }; } }
/* Personendaten aus Bon-Text und Auftrag entfernen, bevor etwas den Lenovo verlässt */
const DSLOG = []; // zuletzt an DeepSeek gesendeter Bon-Text (nur zur Kontrolle für den Chef, nur im Arbeitsspeicher)
function personenSchwaerzen(t) {
  let x = zahlungSchwaerzen(t)
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[E-Mail]")
    .replace(/(?:\+49|0049|\b0)[\s\/()-]*\d{2,5}[\s\/()-]*\d{3,}(?:[\s-]?\d{2,})*/g, "[Telefon]")
    .replace(/\b(Herrn?|Frau|Familie|Fam\.)[ \t]+[A-ZÄÖÜ][\wäöüß.-]+(?:[ \t]+[A-ZÄÖÜ][\wäöüß.-]+){0,2}/g, "$1 [Name]")
    .replace(/^(\s*(?:Kunde|Kundin|Kundenname|Empfänger|Rechnung an|Lieferadresse|Rechnungsadresse)\b\s*:?\s*)(.+)$/gim, "$1[geschwärzt]")
    .replace(/^(\s*Name\s*:\s*)(.+)$/gim, "$1[geschwärzt]")
    .replace(/\b(Kunden?-?(?:nr|nummer)\.?\s*:?\s*)[\w-]+/gi, "$1[geschwärzt]")
    .replace(/\b(Geb(?:urtsdatum|\.)\s*:?\s*)[\d.\/-]+/gi, "$1[geschwärzt]");
  for (const n of String(process.env.DEEPSEEK_SCHWAERZEN || "").split(",").map(z => z.trim()).filter(z => z.length > 2)) x = x.split(n).join("[Name]");
  return x;
}
async function deepseekEU({ prompt, json: alsJson }) {
  const st = dsZaehler(0); if (!CFG.dsKey || st.euro >= CFG.dsLimit) return null;
  const t0 = Date.now(); if (KISTAT.jetzt) Object.assign(KISTAT.jetzt, { schritt: "deepseek", phase: "lesen", schrittSeit: t0 });
  const roh = String(prompt || "").replace(/(Tickets:)[^\n]*/g, "$1 (nicht übermittelt)"), geschw = personenSchwaerzen(roh);
  { const bon = (geschw.split("per OCR gelesen")[1] || geschw).replace(/^[^\n]*\n---\n?/, "").slice(0, 1500), n = (geschw.match(/\[(?:Name|Telefon|E-Mail|geschwärzt|IBAN geschwärzt|Karte geschwärzt|Nummer geschwärzt)\]/g) || []).length;
    DSLOG.push({ zeit: jetzt(), stellen: n, text: bon }); if (DSLOG.length > 5) DSLOG.shift(); }
  const inhalt = geschw + (alsJson ? "\n\nAntworte ausschließlich mit gültigem JSON, ohne Erklärung und ohne Codeblock." : "");
  const fehler = f => { console.error("DeepSeek EU:", f); KIFEHLER.push({ art: "deepseek", fehler: String(f).slice(0, 200), zeit: jetzt() }); if (KIFEHLER.length > 30) KIFEHLER.shift(); };
  /* Versuche nacheinander (13.12.: TextCortex meldete „Model generation failed“): 1) mit JSON-Modus, 2) ohne JSON-Modus/Denk-Schalter, 3) zusätzlich kurze System-Anweisung + Antwortgrenze */
  const versuche = [
    { reasoning_effort: "none", temperature: 0.1, ...(alsJson ? { response_format: { type: "json_object" } } : {}) },
    {},
    { max_tokens: 4000, sys: true },
  ];
  let letzter = "";
  for (const v of versuche) {
    if (CFG.dsArt != null && v !== versuche[CFG.dsArt]) continue; // zuletzt funktionierender Weg wird gemerkt
    try {
      const { sys, ...extra } = v;
      const messages = sys ? [{ role: "system", content: "Du liest deutsche Kassenbons und Rechnungen und antwortest nur mit JSON." }, { role: "user", content: inhalt }] : [{ role: "user", content: inhalt }];
      const r = await fetch(CFG.dsUrl, { method: "POST", signal: AbortSignal.timeout(90e3), headers: { "content-type": "application/json", authorization: "Bearer " + CFG.dsKey }, body: JSON.stringify({ model: CFG.dsModell, messages, ...extra }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { letzter = (j.error?.message || j.message || j.detail || ("HTTP " + r.status)) + " (HTTP " + r.status + ", Versuch " + (versuche.indexOf(v) + 1) + ")"; if (r.status === 401 || r.status === 402 || r.status === 403) break; continue; }
      const u = j.usage || {}, ein = u.prompt_tokens || 0, aus = u.completion_tokens || 0;
      dsZaehler(Math.max(1, (ein * CFG.dsPreisEin + aus * CFG.dsPreisAus)));
      KIMESS.push({ art: "deepseek", modell: CFG.dsModell + " (EU)", bilder: 0, gesamt: Math.round((Date.now() - t0) / 100) / 10, laden: 0, lesen: 0, lesenTokens: ein, antworten: 0, antwortTokens: aus, zeit: jetzt() }); if (KIMESS.length > 20) KIMESS.shift();
      const txt = String(j.choices?.[0]?.message?.content || "").trim();
      if (txt) { CFG.dsArt = versuche.indexOf(v); return txt; }
      letzter = "leere Antwort (Versuch " + (versuche.indexOf(v) + 1) + ")";
    } catch (e) { letzter = e.message + " (Versuch " + (versuche.indexOf(v) + 1) + ")"; }
  }
  CFG.dsArt = null; fehler(letzter); return null;
}
/* Joum-OCR (RapidOCR, Open Source, läuft als eigener kleiner Dienst auf dem Lenovo, Port 8868): gedruckter Text in 1–3 Sek. */
const RAPID = { ok: null, t: 0 };
async function rapidBereit() {
  if (process.env.WN_JOUM_OCR === "0") return false;
  if (Date.now() - RAPID.t < 60e3 && RAPID.ok != null) return RAPID.ok;
  try { const r = await fetch((process.env.WN_OCR_URL || "http://127.0.0.1:8868") + "/gesund", { signal: AbortSignal.timeout(1500) }); RAPID.ok = r.ok; } catch (e) { RAPID.ok = false; }
  RAPID.t = Date.now(); return RAPID.ok;
}
async function rapidOcr(b64, opt) {
  const t0 = Date.now();
  if (KISTAT.jetzt) Object.assign(KISTAT.jetzt, { schritt: "ocr", phase: "lesen", schrittSeit: t0 });
  try {
    const r = await fetch((process.env.WN_OCR_URL || "http://127.0.0.1:8868") + "/ocr", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ bild: b64, ohne_cls: !!(opt && opt.ohneCls) }), signal: AbortSignal.timeout(60e3) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { console.error("Joum-OCR:", j.fehler || r.status); return null; }
    KIMESS.push({ art: "ocr", modell: "joum-ocr (RapidOCR)", bilder: 1, gesamt: Math.round((Date.now() - t0) / 100) / 10, laden: 0, lesen: Math.round((j.ms || 0) / 100) / 10, lesenTokens: 0, antworten: 0, antwortTokens: 0, zeit: jetzt() }); if (KIMESS.length > 20) KIMESS.shift();
    return String(j.text || "").trim();
  } catch (e) { RAPID.ok = false; RAPID.t = Date.now(); console.error("Joum-OCR:", e.message); return null; }
}
async function googleOcr(b64) {
  if (!CFG.googleKey || googleZaehler(false) >= CFG.googleLimit) return null;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30e3);
  try {
    const r = await fetch("https://eu-vision.googleapis.com/v1/images:annotate?key=" + encodeURIComponent(CFG.googleKey), { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json" },
      body: JSON.stringify({ requests: [{ image: { content: b64 }, features: [{ type: "DOCUMENT_TEXT_DETECTION" }], imageContext: { languageHints: ["de", "nl", "en"] } }] }) });
    googleZaehler(true);
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.responses?.[0]?.error) { console.error("Google Vision:", j.error?.message || j.responses?.[0]?.error?.message || r.status); return null; }
    return String(j.responses?.[0]?.fullTextAnnotation?.text || "").trim();
  } catch (e) { console.error("Google Vision:", e.message); return null; } finally { clearTimeout(t); }
}
/* Ollama immer mit stream:true aufrufen. Grund (Fehler 10.12.2026 „fetch failed“): Node-fetch bricht ab, wenn 5 Minuten
   lang keine Antwort-Kopfzeile kommt (undici headersTimeout). Bei stream:true schickt Ollama sofort Kopf und dann laufend Teile.
   Nebenbei: Ollama liefert Zeiten (Laden, Bild/Text lesen, Antworten) → /api/ki-diagnose zeigt, wo die Zeit hängt. */
const KIMESS = [], KIFEHLER = [];
/* Kartennummern und IBAN auf Kassenbons unkenntlich machen, bevor der Text weiterverarbeitet oder gespeichert wird */
function zahlungSchwaerzen(t) {
  return String(t || "")
    .replace(/\b[A-Z]{2}\s?\d{2}(?:\s?[0-9Xx*•]{4}){3,7}(?:\s?[0-9Xx*•]{1,4})?\b/g, "[IBAN geschwärzt]")
    .replace(/(?:[Xx*•]{2,}[\s-]?){2,}\d{2,4}/g, "[Karte geschwärzt]")
    .replace(/\b(?:\d[ -]?){15,19}\b/g, m => /\d{13}/.test(m.replace(/\D/g, "")) && m.replace(/\D/g, "").length >= 15 ? "[Nummer geschwärzt]" : m);
}
/* Schnell-Leser für das JoumHome-Mietvertragsformular (Wohnungs-Mietvertrag): liest die Werte hinter den bekannten Beschriftungen.
   Liefert nur ein Ergebnis, wenn Name, Kaltmiete und Mietbeginn gefunden wurden – sonst übernimmt die KI. */
function schnellVertrag(t) {
  const T = String(t || "").replace(/\r/g, "").replace(/[ \t]+/g, " ");
  const hol = re => { const m = T.match(re); return m ? m[1].trim().replace(/[_\s]+$/g, "") : null; };
  const zahl = re => { const x = hol(re); if (!x) return null; const m = x.replace(/[ ]/g, "").match(/\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?/); if (!m) return null; const n = Number(m[0].replace(/\./g, "").replace(",", ".")); return isFinite(n) && n > 0 ? n : null; };
  const datum = x => { const m = String(x || "").match(/(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{2,4})/); if (!m) return null; let j = +m[3]; if (j < 100) j += j < 50 ? 2000 : 1900; return `${j}-${String(+m[2]).padStart(2, "0")}-${String(+m[1]).padStart(2, "0")}`; };
  const mieter = hol(/\bMieter\s*:\s*([^\n]+)/i);
  const namen = mieter ? mieter.split(/\s*\/\s*|\s+und\s+|\s*&\s*/).map(x => x.replace(/[^A-Za-zÄÖÜäöüß\- ]/g, "").trim()).filter(x => x.length > 2) : [];
  const v = {
    vermieter: hol(/\bVermieter\s*:\s*([^\n]+)/i),
    name: namen[0] || null, name2: namen[1] || null,
    telefon: hol(/Telefon[^:\n]*:\s*([+0-9][0-9 /()-]{6,})/i), email: hol(/([\w.+-]+@[\w-]+\.[\w.]+)/),
    beginn: datum(hol(/beginnt am\s*([0-9. ]{6,12})/i) || hol(/Mietbeginn[^0-9\n]{0,20}([0-9. ]{6,12})/i)),
    kalt: zahl(/Nettokaltmiete beträgt\s*:?\s*([^\n]{1,20})/i) || zahl(/Kaltmiete[^0-9\n]{0,30}([0-9][^\n]{0,15})/i),
    heiz: zahl(/Heizung und Warmwasser eine Vorauszahlung von\s*:?\s*([^\n]{1,20})/i),
    nk: zahl(/eine Vorauszahlung in Höhe von\s*([^\n]{1,20})/i) || zahl(/Betriebskosten[^0-9\n]{0,40}([0-9][^\n]{0,15})\s*(?:€|Euro)/i),
    stellplatz: zahl(/Stellplatz beträgt\s*([^\n]{1,20})/i),
    kaution: zahl(/Höhe von insgesamt\s*([^\n]{1,20})/i) || zahl(/Kaution[^0-9\n]{0,40}([0-9][^\n]{0,15})/i),
    gesamt: zahl(/Gesamtbetrag in Höhe von\s*([^\n]{1,20})/i),
    adresse: (hol(/Im Hause\s*([^\n(]+)/i) || "").replace(/[_]+/g, "").trim() || null,
    lage: hol(/\b(\d\.\s?OG|EG|DG|UG|Erdgeschoss|Dachgeschoss)\b/i),
    personen: namen.length || null,
  };
  if (!v.name || !v.kalt || !v.beginn) return null;
  v.unsicher = ["telefon", "nk", "heiz", "kaution"].filter(k => v[k] == null);
  v._schnell = true;
  return v;
}
/* Rechnet Ollama nur auf dem Prozessor? (alle 5 Min. über /api/ps geprüft). Dann bekommt das Hauptmodell kein Bild mehr,
   sobald die Texterkennung genug Text gefunden hat – Bilder kosten ohne Grafikchip viele Minuten (Lenovo 10.12.: >10 Min. pro Vertrag). */
const KIGPU = { nurCpu: null, t: 0 };
async function nurCpu() {
  if (Date.now() - KIGPU.t < 5 * 60e3 && KIGPU.nurCpu != null) return KIGPU.nurCpu;
  try { const j = await (await fetch(CFG.ollamaUrl.replace(/\/$/, "") + "/api/ps", { signal: AbortSignal.timeout(4000) })).json(); const m = j.models || [];
    if (m.length) { KIGPU.nurCpu = m.every(x => !x.size_vram); KIGPU.t = Date.now(); } } catch (e) {}
  return process.env.WN_KI_BILDER === "immer" ? false : !!KIGPU.nurCpu;
}
async function ollamaChat(body, ms, art) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms), t0 = Date.now();
  if (KISTAT.jetzt) Object.assign(KISTAT.jetzt, { schritt: art, phase: "lesen", zeichen: 0, schrittSeit: t0, abbruch: () => ctl.abort() });
  try {
    const r = await fetch(CFG.ollamaUrl.replace(/\/$/, "") + "/api/chat", { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, stream: true }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw Object.assign(new Error((art === "ocr" ? "OCR (" + body.model + "): " : "Eigene KI: ") + (j.error || r.status)), { status: 502, code: "ki_fehler" }); }
    const dec = new TextDecoder(); let rest = "", text = "", ende = null;
    for await (const teil of r.body) {
      rest += dec.decode(teil, { stream: true }); let i;
      while ((i = rest.indexOf("\n")) >= 0) { const z = rest.slice(0, i).trim(); rest = rest.slice(i + 1); if (!z) continue; let j; try { j = JSON.parse(z); } catch (e) { continue; }
        if (j.error) throw Object.assign(new Error("Eigene KI: " + j.error), { status: 502, code: "ki_fehler" });
        if (j.message?.content) { text += j.message.content; if (KISTAT.jetzt) { KISTAT.jetzt.phase = "schreiben"; KISTAT.jetzt.zeichen = text.length; } } else if (j.message?.thinking && KISTAT.jetzt) { KISTAT.jetzt.phase = "denkt"; KISTAT.jetzt.denk = (KISTAT.jetzt.denk || 0) + j.message.thinking.length; } if (j.done) ende = j; }
    }
    const s = x => Math.round((x || 0) / 1e9 * 10) / 10;
    if (ende) { KIMESS.push({ art, modell: body.model, bilder: (body.messages?.at(-1)?.images || []).length, gesamt: s(ende.total_duration), laden: s(ende.load_duration), lesen: s(ende.prompt_eval_duration), lesenTokens: ende.prompt_eval_count || 0, antworten: s(ende.eval_duration), antwortTokens: ende.eval_count || 0, zeit: jetzt() }); if (KIMESS.length > 20) KIMESS.shift(); }
    return text;
  } catch (e) {
    if (e.name === "AbortError") throw Object.assign(new Error("Eigene KI hat zu lange gebraucht (" + Math.round((Date.now() - t0) / 60e3) + " Min.)."), { status: 504, code: "ki_fehler" });
    if (e.cause?.code === "ECONNREFUSED") throw Object.assign(new Error("Eigene KI (Ollama) läuft nicht."), { status: 503, code: "no_key" });
    throw e;
  } finally { clearTimeout(t); }
}
async function ollamaOcr(b64) { // DeepSeek-OCR: Bild → reiner Text
  const t = await ollamaChat({ model: CFG.ocrModell, keep_alive: "24h", options: { temperature: 0, num_thread: KI_THREADS }, messages: [{ role: "user", content: "Free OCR.", images: [b64] }] }, 10 * 60e3, "ocr");
  return String(t || "").trim();
}
async function ollama({ prompt, nachrichten, bilder, json: alsJson, schnell }) {
  const istBeleg = bilder?.length && kiArtVon({ prompt, nachrichten, bilder }) === "beleg";
  const rapidDa = istBeleg && await rapidBereit();
  if ((CFG.ocrModell || rapidDa || (CFG.googleKey && istBeleg)) && bilder?.length) { // Schritt 1: Text lesen (Belege: Joum-OCR auf dem Lenovo, sonst Google/DeepSeek-OCR), Schritt 2: Hauptmodell ordnet ihn ein
    const texte = [];
    for (const b of bilder.slice(0, 4)) if (b?.data) {
      let t = rapidDa ? await rapidOcr(b.data) : null;
      if (t != null && t.replace(/\s+/g, "").length < 40) t = null; // fast nichts erkannt → gründlichere OCR
      if (t == null && istBeleg) t = await googleOcr(b.data);
      if (t == null && CFG.ocrModell) { try { t = await ollamaOcr(b.data); } catch (e) { console.error(e.message); } }
      if (t) texte.push(t);
    }
    if (schnell && !texte.some(Boolean) && kiArtVon({ prompt, nachrichten, bilder }) === "beleg") throw Object.assign(new Error("schwer lesbar"), { status: 422, code: "schwer" });
    if (texte.some(Boolean)) {
      const art0 = kiArtVon({ prompt, nachrichten, bilder });
      if (art0 === "beleg") for (let i = 0; i < texte.length; i++) texte[i] = zahlungSchwaerzen(texte[i]);
      // Schnell-Leser: eigenes JoumHome-Vertragsformular → feste Regeln statt KI (Sekunden statt Minuten)
      if (art0 === "vertrag" && alsJson && !/KONTROLLE/.test(String(prompt || "")) && process.env.WN_SCHNELL_LESER !== "0") { const sv = schnellVertrag(texte.join("\n")); if (sv) { if (KISTAT.jetzt) KISTAT.jetzt.phase = "schreiben"; return JSON.stringify(sv); } }
      const zusatz = "\n\nText, der auf dem Foto steht (per OCR gelesen, kann kleine Lesefehler haben):\n---\n" + texte.join("\n---\n").slice(0, 12000) + "\n---";
      const genugText = texte.join("").replace(/\s+/g, "").length >= 80 * Math.max(1, texte.length);
      if (schnell && !genugText && kiArtVon({ prompt, nachrichten, bilder }) === "beleg") throw Object.assign(new Error("schwer lesbar"), { status: 422, code: "schwer" }); // schneller Durchgang: später gründlich
      const nurText = process.env.WN_OCR_NUR_TEXT !== "0" && genugText && (kiArtVon({ prompt, nachrichten, bilder }) === "beleg" || await nurCpu());
      const mitBild = /vl|vision|llava|gemma3/i.test(CFG.ollamaModell) && !nurText; // Verträge (oft handschriftlich) behalten das Bild // Bild nur, wenn die OCR zu wenig Text fand – spart auf dem Laptop viele Minuten
      if (Array.isArray(nachrichten) && nachrichten.length) { nachrichten = nachrichten.slice(); const l = nachrichten.at(-1); nachrichten[nachrichten.length - 1] = { ...l, content: (typeof l.content === "string" ? l.content : JSON.stringify(l.content)) + zusatz }; }
      else prompt = String(prompt || "") + zusatz;
      if (CFG.dsKey && art0 === "beleg" && genugText && !PRIVAT_DOK.test(String(prompt || "")) && !(Array.isArray(nachrichten) && nachrichten.length)) { const ds = await deepseekEU({ prompt, json: alsJson }); if (ds) return ds.replace(/^```(?:json)?\s*|\s*```$/g, ""); } // DeepSeek EU: Sekunden statt Minuten; bei Fehler/Grenze weiter lokal
      if (!mitBild) bilder = [];
      else if (kiArtVon({ prompt, nachrichten, bilder }) === "vertrag" && bilder.length > 2) bilder = bilder.slice(0, 2); // jedes Bild kostet auf dem Prozessor Minuten; Text aller Seiten ist schon dabei
    }
  }
  const text = await ollamaChat({
    model: (!bilder?.length && CFG.textModell) ? CFG.textModell : CFG.ollamaModell, keep_alive: "24h", think: false, options: { temperature: 0.1, num_ctx: KI_CTX, num_thread: KI_THREADS }, /* immer gleich, sonst lädt Ollama das Modell neu */
    ...(alsJson ? { format: "json" } : {}),
    messages: verlauf({ prompt, nachrichten, json: alsJson }).map((m, i, a) => i === a.length - 1 ? { ...m, images: (bilder || []).slice(0, 4).map(b => b.data).filter(Boolean) } : m),
  }, (bilder?.length ? 15 : 8) * 60e3, bilder?.length ? "bild" : "text");
  return String(text || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}
/* Wer darf Claude benutzen? Nur der Master und die Vermieter, die er freischaltet – alle anderen nutzen die eigene KI */
/* Chef-Rechte: in Apps mit Mandanten (JoumHome) der Master, in Apps ohne Mandanten (WN, JoumLive) der Inhaber/Chef */
function istChef(u) { return !!(u && (u.master || (!APP.mandanten && u.rolle === "owner"))); }
function darfClaude(u) { if (!CFG.kiKey || CFG.kiArt === "aus" || CFG.kiArt === "lokal-nur") return false; if (istChef(u)) return true; const n = Q.nGet.get(u.id); return !!(n && n.claude); }
/* Kassenbons/Rechnungen enthalten kaum Personendaten → dürfen zur Auswertung an Claude (gespeichert wird nur hier).
   Mietverträge, Ausweise, Selbstauskunft, Gehaltsnachweise, Kontoauszüge bleiben immer bei der eigenen KI. */
function belegFoto(a) {
  const t = String(a.prompt || "") + " " + (Array.isArray(a.nachrichten) ? a.nachrichten.map(m => typeof m.content === "string" ? m.content : "").join(" ") : "");
  if (/mietvertrag|ausweis|personalausweis|selbstauskunft|gehalt|lohnabrechnung|kontoauszug|schufa|reisepass|vertrag/i.test(t)) return false;
  return /kassenbon|rechnung|quittung|beleg/i.test(t);
}
async function kiAnfrage(u, a) {
  if (CFG.kiArt === "aus") throw Object.assign(new Error("KI ist ausgeschaltet."), { status: 503, code: "no_key" });
  const fotos = !!(a.bilder && a.bilder.length);
  if (darfClaude(u) && (!fotos || CFG.claudeBilder || belegFoto(a))) {
    try { return await kiClaude(u, a); }
    catch (e) { if (CFG.kiArt === "anthropic" && !CFG.ollamaUrl) throw e; console.log("Claude nicht möglich (" + e.message + ") – eigene KI übernimmt"); }
  }
  if (CFG.kiArt === "anthropic" && !CFG.ollamaUrl) throw Object.assign(new Error("Keine KI für diesen Zugang freigeschaltet."), { status: 403, code: "no_key" });
  return kiLokal(a);
}
async function kiClaude(u, { prompt, nachrichten, bilder, json: alsJson }) {
  const tag = jetzt().slice(0, 10), limit = istChef(u) ? CFG.kiLimit : Math.min(CFG.claudeLimit, CFG.kiLimit);
  if ((Q.kiGet.get(u.id, tag)?.anzahl || 0) >= limit) throw Object.assign(new Error("Tageslimit für Claude erreicht."), { status: 429, code: "rate_limited" });
  Q.kiInc.run(u.id, tag);
  const inhalt = [];
  for (const b of (bilder || []).slice(0, 8)) if (b && b.data) inhalt.push({ type: "image", source: { type: "base64", media_type: /^image\/(jpeg|png|gif|webp)$/.test(b.media_type) ? b.media_type : "image/jpeg", data: b.data } });
  const msgs = verlauf({ prompt, nachrichten, json: alsJson });
  inhalt.push({ type: "text", text: msgs.at(-1).content });
  msgs[msgs.length - 1] = { role: "user", content: inhalt };
  const r = await fetch(CFG.kiUrl, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": CFG.kiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: CFG.kiModell, max_tokens: 4096, messages: msgs }),
  });
  if (r.status === 429 || r.status === 529) throw Object.assign(new Error("KI gerade ausgelastet – bitte gleich nochmal."), { status: 429, code: "rate_limited" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error("KI-Fehler: " + (j?.error?.message || r.status)), { status: 502, code: "ki_fehler" });
  return (j.content || []).filter(c => c.type === "text").map(c => c.text).join("\n");
}

/* ---------- API ---------- */
const COL_OK = /^[a-z0-9_]{1,40}$/i, ID_OK = /^[A-Za-z0-9_\-.:@]{1,120}$/, DATEI_OK = /^[A-Za-z0-9_\-]{1,120}$/;
const KIJOBS = new Map();
async function kiRoute(u, d, res) {
    // Prüf-Modus: eigene KI liest den Beleg, Claude liest denselben Beleg gleichzeitig – die App vergleicht beides
    if (d.pruefen && d.json && d.bilder?.length && darfClaude(u) && CFG.kiKey && CFG.ollamaUrl && CFG.kiArt !== "aus") {
      const [l, c] = await Promise.allSettled([kiLokal(d), kiClaude(u, d)]);
      if (l.status === "fulfilled") return json(res, 200, { text: l.value, ...(c.status === "fulfilled" ? { vergleich: c.value } : { vergleichFehler: String(c.reason?.message || "Claude nicht erreichbar") }) });
      if (c.status === "fulfilled") return json(res, 200, { text: c.value, vergleichFehler: "Eigene KI: " + String(l.reason?.message || "Fehler") });
      return json(res, l.reason?.status || 500, { fehler: l.reason?.message || "KI-Fehler", code: l.reason?.code || "fehler" });
    }
    try { return json(res, 200, { text: await kiAnfrage(u, d) }); }
    catch (e) { return json(res, e.status || 500, { fehler: e.message, code: e.code || "fehler" }); }
  }
async function api(req, res, url) {
  const p = url.pathname.replace(/^\/api\//, "").split("/").map(decodeURIComponent);
  const ip = echteIp(req);

  /* Anmelden / Ersteinrichtung (ohne Sitzung) */
  if (p[0] === "status" && req.method === "GET") return json(res, 200, { eingerichtet: Q.nCount.get().n > 0, setupCode: !!CFG.setupCode, ki: kiAn(), name: APP.name, logo: APP.logo || "", start: APP.start, rollen: APP.rollen });
  if (p[0] === "setup" && req.method === "POST") {
    if (Q.nCount.get().n > 0) return json(res, 409, { fehler: "Es gibt schon einen Chef-Zugang." });
    const d = await bodyJson(req, 1e5);
    if (CFG.setupCode && d.code !== CFG.setupCode) return json(res, 403, { fehler: "Einrichtungs-Code stimmt nicht." });
    if (!d.login || String(d.pass || "").length < 8) return json(res, 400, { fehler: "Benutzername und Passwort (mind. 8 Zeichen) eingeben." });
    const id = neueId("u_"); Q.nNew.run(id, String(d.login).trim().toLowerCase(), String(d.name || APP.rollen.owner).trim(), "owner", hashPw(d.pass), jetzt());
    setzeSitzung(res, id); return json(res, 200, { ok: true });
  }
  if (p[0] === "login" && req.method === "POST") {
    const v = bremse(ip); if (v.n >= 10) return json(res, 429, { fehler: "Zu viele Versuche – bitte 15 Minuten warten." });
    const d = await bodyJson(req, 1e5), ln = String(d.login || "").trim().toLowerCase().slice(0, 100);
    const vl = fehlLogin.get(ln) || { n: 0, t: Date.now() }; if (Date.now() - vl.t > 15 * 60e3) { vl.n = 0; vl.t = Date.now(); }
    if (vl.n >= 10) return json(res, 429, { fehler: "Zu viele Versuche für diesen Zugang – bitte 15 Minuten warten." });
    const u = Q.nLogin.get(ln);
    if (!u || !u.aktiv || !pruefPw(d.pass, u.hash)) { v.n++; fehlVersuche.set(ip, v); vl.n++; fehlLogin.set(ln, vl); if (fehlLogin.size > 5000) fehlLogin.clear(); return json(res, 401, { fehler: "Benutzername oder Passwort falsch." }); }
    fehlVersuche.delete(ip); fehlLogin.delete(ln); const tk = setzeSitzung(res, u.id);
    // Master mit eigenem Vermieter-Profil: direkt dort starten – kein Hin-und-her-Wechseln
    const stamm = u.rolle === "master" && APP.mandanten && u.stamm != null && (u.stamm === "" || Q.mGet.get(u.stamm)) ? u.stamm : null;
    if (stamm !== null) db.prepare("UPDATE sitzungen SET mandant=? WHERE token=?").run(stamm, tk);
    return json(res, 200, { ok: true, rolle: u.rolle === "master" ? "master" : normRolle(u.rolle), start: u.rolle === "master" && stamm === null ? "/zugaenge" : APP.start });
  }

  const u = nutzerAus(req);
  if (!u) return json(res, 401, { fehler: "Bitte anmelden." });
  if (req.method !== "GET" && req.headers["x-wn"] !== "1") return json(res, 403, { fehler: "Ungültige Anfrage." }); // Schutz gegen fremde Seiten (CSRF)
  if (req.method !== "GET" && !istChef(u)) { // Mengen-Bremse je Person: max. 240 Änderungen/Min., KI max. 30/Min. (Chef ohne Grenze)
    const k = u.id, z = SCHREIB.get(k) || { n: 0, ki: 0, t: Date.now() }; if (Date.now() - z.t > 60e3) { z.n = 0; z.ki = 0; z.t = Date.now(); }
    z.n++; if (/^(ki|ki-job|ocr-text|j4d)$/.test(p[0])) z.ki++; SCHREIB.set(k, z);
    if (z.n > 240 || z.ki > 30) return json(res, 429, { fehler: "Zu viele Anfragen – bitte kurz warten.", code: "rate_limited" }); }

  if (p[0] === "logout") { Q.sDel.run(u.token); res.setHeader("Set-Cookie", "wn_sitzung=; Path=/; Max-Age=0"); return json(res, 200, { ok: true }); }
  if (p[0] === "ich") return json(res, 200, { updateHinweis: istChef(u) ? UPDATE_HINWEIS : "", claude: darfClaude(u), claudeSchluessel: !!CFG.kiKey, deepseek: istChef(u) && CFG.dsKey ? { ...dsZaehler(0), joumOcr: RAPID.ok, fehler: (KIFEHLER.filter(f => f.art === "deepseek").at(-1) || null), letzte: (KIMESS.filter(m => m.art !== "text").slice(-4).map(m => m.art + " " + m.gesamt + "s")), gesendet: DSLOG.at(-1) || null } : null, stand: STAND, ohneKi: !!APP.ohneKi, master: !!u.master, chef: istChef(u), mandanten: !!APP.mandanten, mandant: u.m, mandantName: mandantName(u.m), pwNeu: !!Q.nGet.get(u.id)?.pwneu, stamm: u.master ? (Q.nGet.get(u.id)?.stamm ?? (u.eigen !== undefined ? u.eigen : null)) : null, gewaehlt: !!u.gewaehlt, id: u.id, name: u.name, rolle: u.rolle, rolleName: APP.rollen[u.rolle] || u.rolle, login: u.login, ki: kiAn(), kiArt: CFG.kiArt, app: APP.name, start: APP.start, rollen: APP.rollen, zugangsRollen: APP.zugangsRollen || ROLLEN, importKarte: !!APP.importKarte });
  /* ---------- Home Assistant (echte Geräte für JoumLive) – Token bleibt auf dem Server (.env: HA_URL, HA_TOKEN) ---------- */
  if (p[0] === "ha") {
    if (!(u.master || u.rolle === "master" || ["owner", "admin"].includes(normRolle(u.rolle)))) return json(res, 403, { fehler: "Nur Master und Familie." });
    const tok = (process.env.HA_TOKEN || "").trim();
    // Adresse: .env, sonst/ersatzweise homeassistant.local (falls die VM eine neue IP bekommen hat) – die funktionierende wird gemerkt
    let datei = ""; try { datei = fs.readFileSync(process.env.HA_ADRESSE_DATEI || "C:\\Joum\\HomeAssistant\\adresse.txt", "utf8").trim(); } catch (e) {} // schreibt die Aufgabe Joum-HA-Adresse (interner Anschluss)
    const kandidaten = [...new Set([HA_OK, datei, (process.env.HA_URL || "").trim(), "http://homeassistant.local:8123"].filter(Boolean).map(x => x.replace(/\/$/, "")).flatMap(x => /:8123$/.test(x) ? [x, x.replace(/:8123$/, "")] : [x]))]; // neuere Versionen laufen auf Port 80
    let url = kandidaten[0];
    if (!tok) return json(res, 200, { verbunden: false, fehler: "HA_TOKEN fehlt in der .env auf dem Lenovo", url });
    const grund = e => { const c = (e && e.cause && (e.cause.code || e.cause.message)) || (e && e.name === "TimeoutError" ? "TIMEOUT" : "") || ""; return { ECONNREFUSED: "Home Assistant läuft (noch) nicht – Port 8123 geschlossen. VM startet evtl. noch (5–10 Min.)", EHOSTUNREACH: "Adresse nicht erreichbar – VM aus oder neue IP", ENETUNREACH: "Netzwerk nicht erreichbar", ETIMEDOUT: "keine Antwort – VM aus oder neue IP", TIMEOUT: "keine Antwort – VM aus oder neue IP", ENOTFOUND: "Name nicht gefunden", ECONNRESET: "Verbindung abgebrochen" }[c] || (c ? String(c) : String(e && e.message || e)); };
    const ha = async (pfad, opt = {}) => { let letzt = null;
      for (const k of (HA_OK ? [url] : kandidaten)) { try { const r = await fetch(k + "/api" + pfad, { ...opt, headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, signal: AbortSignal.timeout(6000) });
          if (!r.ok) throw Object.assign(new Error("Home Assistant antwortet " + r.status + (r.status === 401 ? " (Token falsch oder unvollständig kopiert)" : r.status === 404 ? " – richtet sich noch ein, bitte 10–20 Min. warten und Konto anlegen" : "")), { http: true });
          HA_OK = k; url = k; return r.json(); } catch (e) { if (e.http) throw e; letzt = new Error(grund(e) + " (" + k + ")"); } }
      HA_OK = ""; throw letzt; };
    try {
      if (p[1] === "status") { const c = await ha("/config"); return json(res, 200, { verbunden: true, url, version: c.version, ort: c.location_name }); }
      if (p[1] === "geraete") {
        const arten = /^(light|switch|climate|sensor|binary_sensor|camera|media_player|cover|fan|lock|vacuum|input_boolean|scene|script)\./;
        const z = (await ha("/states")).filter(x => arten.test(x.entity_id) && !/^(sensor|binary_sensor)\.(sun|date|time|uptime|.*_last_|.*backup)/.test(x.entity_id));
        return json(res, 200, { verbunden: true, geraete: z.map(x => ({ id: x.entity_id, name: x.attributes.friendly_name || x.entity_id, zustand: x.state, art: x.entity_id.split(".")[0], hell: x.attributes.brightness != null ? Math.round(x.attributes.brightness / 2.55) : null, temp: x.attributes.current_temperature ?? null, soll: x.attributes.temperature ?? null, einheit: x.attributes.unit_of_measurement || "", bild: x.attributes.entity_picture || "" })) });
      }
      if (p[1] === "bild") { // Kamerabild aus Home Assistant (Snapshot) – Token bleibt auf dem Server
        const id = String(new URL(req.url, "http://x").searchParams.get("id") || "");
        if (!/^camera\.[a-z0-9_]+$/.test(id)) return json(res, 400, { fehler: "Ungültige Kamera" });
        await ha("/config"); // findet die funktionierende Adresse
        const r = await fetch(url + "/api/camera_proxy/" + id, { headers: { Authorization: "Bearer " + tok }, signal: AbortSignal.timeout(10000) });
        if (!r.ok) return json(res, 502, { fehler: "Kamera antwortet nicht (" + r.status + ") – schläft sie (Akku)?" });
        const b = Buffer.from(await r.arrayBuffer());
        res.writeHead(200, { "Content-Type": r.headers.get("content-type") || "image/jpeg", "Cache-Control": "no-store", "Content-Length": b.length });
        return res.end(b);
      }
      if (p[1] === "schalten" && req.method === "POST") {
        const d = await bodyJson(req, 1e4), id = String(d.id || ""), art = id.split(".")[0];
        if (!/^[a-z_]+\.[a-z0-9_]+$/.test(id)) return json(res, 400, { fehler: "Ungültiges Gerät" });
        let dom = art, svc = d.an ? "turn_on" : "turn_off", data = { entity_id: id };
        if (art === "light" && d.an && d.hell != null) data.brightness_pct = Math.max(1, Math.min(100, Math.round(+d.hell)));
        if (art === "climate" && d.soll != null) { svc = "set_temperature"; data.temperature = +d.soll; }
        if (art === "cover") svc = d.an ? "open_cover" : "close_cover";
        if (art === "lock") svc = d.an ? "unlock" : "lock";
        if (art === "scene" || art === "script") svc = "turn_on";
        if (!["light", "switch", "climate", "cover", "fan", "lock", "media_player", "input_boolean", "scene", "script", "vacuum"].includes(art)) return json(res, 400, { fehler: "Dieses Gerät kann man nicht schalten" });
        await ha("/services/" + dom + "/" + svc, { method: "POST", body: JSON.stringify(data) });
        return json(res, 200, { ok: true });
      }
      return json(res, 404, { fehler: "Unbekannt" });
    } catch (e) { return json(res, 200, { verbunden: false, url, fehler: String(e.message || e).slice(0, 160) }); }
  }
  if (p[0] === "suche" && req.method === "POST") { // Personen suchen (zum Verbinden in der App)
    if (!istTeam(u)) return json(res, 403, { fehler: "Keine Berechtigung." });
    const q = String((await bodyJson(req, 1e5)).q || "").trim().toLowerCase();
    const l = Q.nAllM.all(u.m).filter(n => n.aktiv && (!q || (n.name || "").toLowerCase().includes(q) || n.login.includes(q))).slice(0, 30);
    return json(res, 200, l.map(n => ({ id: n.id, name: n.name, isMe: n.id === u.id, rolle: normRolle(n.rolle) })));
  }
  if (p[0] === "passwort" && req.method === "POST") {
    const d = await bodyJson(req, 1e5); const n = Q.nGet.get(u.id);
    if (!pruefPw(d.alt, n.hash)) return json(res, 403, { fehler: "Altes Passwort stimmt nicht." });
    if (String(d.neu || "").length < 8) return json(res, 400, { fehler: "Neues Passwort: mindestens 8 Zeichen." });
    db.prepare("UPDATE nutzer SET hash=?, pwneu=0 WHERE id=?").run(hashPw(d.neu), u.id); return json(res, 200, { ok: true });
  }
  if (p[0] === "profile" && req.method === "POST") {
    const d = await bodyJson(req, 1e5); const o = {};
    for (const id of (d.ids || []).slice(0, 500)) { const n = Q.nGet.get(String(id)); if (n) o[id] = { name: n.name }; }
    return json(res, 200, o);
  }

  /* Zugänge verwalten (nur Chef) */
  if (p[0] === "nutzer") {
    if (!istOwner(u)) return json(res, 403, { fehler: "Nur für den Inhaber." });
    const darfMaster = APP.mandanten && (u.master || u.m === "");
    if (req.method === "GET") return json(res, 200, Q.nAllM.all(u.m).map(n => ({ ...n, rolle: normRolle(n.rolle) })).concat(u.master ? Q.nAll.all().filter(n => n.rolle === "master").map(n => ({ ...n, rolle: "master" })) : []));
    if (req.method === "POST") {
      const d = await bodyJson(req, 1e5); const login = String(d.login || "").trim().toLowerCase();
      if (!/^[a-z0-9._@-]{3,40}$/.test(login)) return json(res, 400, { fehler: "Benutzername: 3–40 Zeichen, nur Buchstaben, Zahlen, Punkt, Strich." });
      if (String(d.pass || "").length < 8) return json(res, 400, { fehler: "Passwort: mindestens 8 Zeichen." });
      if (Q.nLogin.get(login)) return json(res, 409, { fehler: "Diesen Benutzernamen gibt es schon." });
      let id = neueId("u_");
      let verkn = null; // Datensatz (z. B. Mieter), der mit dem neuen Zugang verbunden wird
      const dm = typeof d.uebernehmen === "string" && d.uebernehmen.match(/^doc:([a-z]+):([A-Za-z0-9_.-]+)$/);
      if (dm) { const qq = (APP.personen || []).find(x => x.col === dm[1]); const z = qq && Q.docGet.get(MC(u.m, dm[1]), dm[2]); if (!z) return json(res, 400, { fehler: "Diese Person gibt es nicht mehr." }); const dd = JSON.parse(z.data); if (dd[qq.id]) return json(res, 400, { fehler: "Diese Person hat schon einen Zugang." }); verkn = { qq, col: MC(u.m, dm[1]), docId: dm[2], data: dd }; }
      else if (d.uebernehmen) { if (!ID_OK.test(d.uebernehmen) || Q.nGet.get(d.uebernehmen)) return json(res, 400, { fehler: "Diese Person hat schon einen Zugang." }); id = d.uebernehmen; }
      const rw = ALT[d.rolle] || d.rolle; // unbekannte Rolle nie stillschweigend zu „Verwaltung“ machen
      if (!(rw === "master" && darfMaster) && !ROLLEN.includes(rw)) return json(res, 400, { fehler: "Bitte eine Rolle auswählen." });
      const rolle = rw === "master" ? "master" : rw;
      Q.nNewM.run(id, login, String(d.name || login).trim(), rolle, hashPw(d.pass), jetzt(), rolle === "master" ? "" : u.m);
      db.prepare("UPDATE nutzer SET pwneu=1 WHERE id=?").run(id); // Start-Passwort: beim ersten Anmelden eigenes wählen
      if (verkn) { const nd = { ...verkn.data, [verkn.qq.id]: id }; Q.docSet.run(verkn.col, verkn.docId, JSON.stringify(nd), jetzt(), u.id); try { melde(u.m, verkn.qq.col, verkn.docId, nd); } catch (e) {} }
      return json(res, 200, { ok: true, id });
    }
    if (req.method === "PATCH" && p[1]) {
      const d = await bodyJson(req, 1e5); const n = Q.nGet.get(p[1]); if (!n) return json(res, 404, { fehler: "Unbekannt." });
      if (n.rolle === "master" && !u.master) return json(res, 403, { fehler: "Den Master-Zugang kann nur der Master selbst ändern." });
      if (typeof d.mastermit === "boolean") { if (!u.master || !APP.mandanten) return json(res, 403, { fehler: "Master-Rechte vergibt nur der Master." }); if (normRolle(n.rolle) !== "owner") return json(res, 400, { fehler: "Master-Rechte gibt es nur für Vermieter." }); if (!d.mastermit && n.id === u.id) return json(res, 400, { fehler: "Eigene Master-Rechte bitte über einen anderen Master-Zugang entfernen." }); db.prepare("UPDATE nutzer SET mastermit=? WHERE id=?").run(d.mastermit ? 1 : 0, n.id); }
      if (n.rolle === "master" ? !darfMaster : (n.mandant || "") !== u.m) return json(res, 403, { fehler: "Keine Berechtigung." });
      if (p[1] === u.id && (d.aktiv === false || (d.rolle && d.rolle !== "owner"))) return json(res, 400, { fehler: "Den eigenen Inhaber-Zugang kann man nicht sperren." });
      if (d.name) db.prepare("UPDATE nutzer SET name=? WHERE id=?").run(String(d.name).trim(), p[1]);
      if (d.login) { const lg = String(d.login).trim().toLowerCase();
        if (!/^[a-z0-9._@-]{3,40}$/.test(lg)) return json(res, 400, { fehler: "Benutzername: 3–40 Zeichen, nur Buchstaben, Zahlen, Punkt, Strich." });
        const da = Q.nLogin.get(lg); if (da && da.id !== p[1]) return json(res, 409, { fehler: "Diesen Benutzernamen gibt es schon." });
        db.prepare("UPDATE nutzer SET login=? WHERE id=?").run(lg, p[1]); }
      if (d.rolle && ROLLEN.includes(d.rolle)) db.prepare("UPDATE nutzer SET rolle=? WHERE id=?").run(d.rolle, p[1]);
      if (d.pass) { if (String(d.pass).length < 8) return json(res, 400, { fehler: "Passwort: mindestens 8 Zeichen." }); db.prepare("UPDATE nutzer SET hash=?, pwneu=1 WHERE id=?").run(hashPw(d.pass), p[1]); Q.sDelUid.run(p[1]); }
      if (typeof d.claude === "boolean") { if (!istChef(u)) return json(res, 403, { fehler: "Claude freischalten darf nur der Master bzw. Chef." }); db.prepare("UPDATE nutzer SET claude=? WHERE id=?").run(d.claude ? 1 : 0, p[1]); }
      if (typeof d.aktiv === "boolean") { db.prepare("UPDATE nutzer SET aktiv=? WHERE id=?").run(d.aktiv ? 1 : 0, p[1]); if (!d.aktiv) Q.sDelUid.run(p[1]); }
      return json(res, 200, { ok: true });
    }
  }

  /* Sicherungen (nur Inhaber) */
  if (p[0] === "sicherung") {
    if (!(u.master || (istOwner(u) && u.m === ""))) return json(res, 403, { fehler: "Nur für den Haupt-Vermieter oder Master." });
    if (req.method === "POST") { const z = sichern("hand"); return z ? json(res, 200, { ok: true, datei: path.basename(z) }) : json(res, 500, { fehler: "Sicherung fehlgeschlagen" }); }
    const liste = fs.readdirSync(SICH).filter(f => /^app-.*\.db$/.test(f)).sort().reverse();
    if (p[1] === "herunterladen") {
      const f = liste[0]; if (!f) return json(res, 404, { fehler: "Noch keine Sicherung" });
      return datei(res, path.join(SICH, f), { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${(APP.name || "app").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^A-Za-z0-9]+/g, "-")}-${f}"` });
    }
    return json(res, 200, { anzahl: liste.length, neueste: liste.slice(0, 5), zeiten: SICH_ZEITEN, tage: SICH_TAGE, kopie: !!SICH_KOPIE });
  }

  /* Zugang automatisch anlegen (z. B. nach unterschriebenem Mietvertrag): vorname.nachname + Start-Passwort, verknüpft mit dem Datensatz */
  if (p[0] === "zugang-auto" && req.method === "POST") {
    if (!istOwner(u) && !u.master) return json(res, 403, { fehler: "Nur für den Vermieter." });
    const d = await bodyJson(req, 1e4); const qq = (APP.personen || []).find(x => x.col === d.col);
    if (!qq || qq.id === "$id" || !ID_OK.test(String(d.id || ""))) return json(res, 400, { fehler: "Unbekannte Person." });
    const col = MC(u.m, qq.col), z = Q.docGet.get(col, d.id); if (!z) return json(res, 404, { fehler: "Diese Person gibt es nicht." });
    const dd = JSON.parse(z.data), name = dd[qq.name || "name"] || "";
    if (dd[qq.id] && Q.nGet.get(dd[qq.id])) {
      const n = Q.nGet.get(dd[qq.id]);
      if (d.neu) { const pass = startPasswort(); db.prepare("UPDATE nutzer SET hash=?, pwneu=1 WHERE id=?").run(hashPw(pass), n.id); Q.sDelUid.run(n.id); return json(res, 200, { ok: true, neuesPw: true, login: n.login, pass, name, telefon: dd.telefon || String(d.telefon || "") }); }
      return json(res, 200, { ok: true, schon: true, login: n.login, name, telefon: dd.telefon || String(d.telefon || "") });
    }
    const login = loginVorschlag(name), pass = startPasswort(), id = neueId("u_");
    Q.nNewM.run(id, login, String(name || login).trim(), qq.rolle || "interact", hashPw(pass), jetzt(), u.m);
    db.prepare("UPDATE nutzer SET pwneu=1 WHERE id=?").run(id);
    const nd = { ...dd, [qq.id]: id }; Q.docSet.run(col, d.id, JSON.stringify(nd), jetzt(), u.id); try { melde(u.m, qq.col, d.id, nd); } catch (e) {}
    return json(res, 200, { ok: true, login, pass, name, telefon: dd.telefon || String(d.telefon || "") });
  }
  if (p[0] === "ki-status" && req.method === "GET") return json(res, 200, kiStatus());
  if (p[0] === "ki-abbrechen" && req.method === "POST") { // laufenden/wartenden Vertrag abbrechen (rechnet sonst minutenlang weiter)
    if (!istOwner(u) && !u.master) return json(res, 403, { fehler: "Nur für den Vermieter." });
    const d = await bodyJson(req, 1e3); const art = String(d.art || "vertrag"); let n = 0;
    for (let i = warteschlange.length - 1; i >= 0; i--) if (kiArtVon(warteschlange[i].job) === art) { const w = warteschlange.splice(i, 1)[0]; w.no(Object.assign(new Error("Abgebrochen"), { status: 499, code: "abgebrochen" })); n++; }
    if (KISTAT.jetzt?.art === art && KISTAT.jetzt.abbruch) { KISTAT.jetzt.abbruch(); n++; }
    return json(res, 200, { ok: true, abgebrochen: n });
  }
  if (p[0] === "ki-diagnose" && req.method === "GET") {
    if (!istTeam(u) && !u.master) return json(res, 403, { fehler: "Nur für Chef/Team." });
    const o = CFG.ollamaUrl.replace(/\/$/, ""), hol = async u => { try { const r = await fetch(o + u, { signal: AbortSignal.timeout(5000) }); return await r.json(); } catch (e) { return null; } };
    const [ver, ps] = await Promise.all([hol("/api/version"), hol("/api/ps")]);
    const modelle = (ps?.models || []).map(m => ({ name: m.name, groesseGB: Math.round(m.size / 1e8) / 10, imGrafikchipGB: Math.round((m.size_vram || 0) / 1e8) / 10, grafikAnteil: m.size ? Math.round((m.size_vram || 0) / m.size * 100) : 0 }));
    // Warum (nicht) Grafikchip? Ollama schreibt es beim Start in sein Protokoll (Windows: %LOCALAPPDATA%\Ollama\server.log)
    let gpuLog = [];
    try { const lp = process.env.OLLAMA_LOG || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Ollama", "server.log") : "");
      if (lp && fs.existsSync(lp)) { const st = fs.statSync(lp), fd = fs.openSync(lp, "r"), n = Math.min(st.size, 3000000), b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, st.size - n); fs.closeSync(fd);
        const zl = b.toString("utf8").split(/\r?\n/), kurz = z => z.replace(/\b[A-Z]:\\Users\\[^\\]+/gi, "…").slice(0, 300);
        gpuLog = [...zl.filter(z => /inference compute|vulkan|rocm|hip|no compatible gpu|discovering|amdgpu|radeon/i.test(z)).slice(-8), ...zl.filter(z => /reloading model|offload/i.test(z)).slice(-3)].map(kurz); } } catch (e) {}
    const tags = await hol("/api/tags"); await rapidBereit();
    return json(res, 200, { ollama: ver?.version || null, erreichbar: !!ver, nurCpu: KIGPU.nurCpu, fehler: KIFEHLER.slice(-8), warteschlange: warteschlange.length, modelle, messungen: KIMESS.slice(-10), status: kiStatus(), gpuLog, vorhanden: (tags?.models || []).map(m => m.name), download: KIPULL, einstellung: { joumOcr: RAPID.ok, threads: KI_THREADS, modell: CFG.ollamaModell, text: CFG.textModell || null, ocr: CFG.ocrModell || null, google: !!CFG.googleKey, deepseek: CFG.dsKey ? { modell: CFG.dsModell, ...dsZaehler(0), gesendet: istChef(u) ? (DSLOG.at(-1) || null) : null } : null } });
  }
  if (p[0] === "ki-modell" && req.method === "POST") { // Chef: schnelles (4b) oder genaues (8b) Bild-Modell wählen, fehlendes Modell lädt Ollama selbst herunter
    if (!istChef(u)) return json(res, 403, { fehler: "Nur für den Master/Chef" });
    const d = await bodyJson(req, 1e3); const m = String(d.modell || ""); if (!["qwen3-vl:2b", "qwen3-vl:4b", "qwen3-vl:8b", "qwen3-vl:2b-instruct", "qwen3-vl:4b-instruct", "qwen3-vl:8b-instruct"].includes(m)) return json(res, 400, { fehler: "Unbekanntes Modell" });
    const o = CFG.ollamaUrl.replace(/\/$/, "");
    const setzen = () => { CFG.ollamaModell = m; for (const f of [KIWAHL_DATEI, KIWAHL_GEMEINSAM]) { try { fs.writeFileSync(f, JSON.stringify({ modell: m, zeit: jetzt() })); } catch (e) {} } };
    let da = false; try { const t = await (await fetch(o + "/api/tags", { signal: AbortSignal.timeout(5000) })).json(); da = (t.models || []).some(x => x.name === m || x.name === m + ":latest"); } catch (e) {}
    if (da) { setzen(); KIPULL.modell = m; KIPULL.status = "fertig"; KIPULL.fehler = ""; return json(res, 200, { ok: true, modell: m }); }
    if (KIPULL.status === "lädt") return json(res, 200, { ok: true, laedt: KIPULL.modell });
    Object.assign(KIPULL, { modell: m, status: "lädt", fehler: "", prozent: 0, gb: null, schritt: "", seit: Date.now() });
    fetch(o + "/api/pull", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: m, stream: true }) })
      .then(async r => { let txt = "", rest = ""; for await (const t of r.body) { const c = Buffer.from(t).toString("utf8"); txt = (txt + c).slice(-500); rest += c; const z = rest.split("\n"); rest = z.pop(); for (const l of z) { try { const j = JSON.parse(l); if (j.total && j.completed != null) { KIPULL.prozent = Math.min(100, Math.round(j.completed / j.total * 100)); KIPULL.gb = [+(j.completed / 1e9).toFixed(1), +(j.total / 1e9).toFixed(1)]; } if (j.status) KIPULL.schritt = String(j.status).slice(0, 60); } catch (e) {} } } if (!r.ok || /"error"/.test(txt)) throw new Error(txt.slice(0, 200)); setzen(); KIPULL.status = "fertig"; })
      .catch(e => { KIPULL.status = "fehler"; KIPULL.fehler = String(e.message || e).slice(0, 200); });
    return json(res, 200, { ok: true, laedt: m });
  }
  if (p[0] === "zugang-vorschlag" && req.method === "GET") { if (!istOwner(u) && !u.master) return json(res, 403, { fehler: "Nur für den Vermieter." }); return json(res, 200, { login: loginVorschlag(url.searchParams.get("name") || ""), pass: startPasswort() }); }
  /* Personen aus übernommenen Daten, die noch keinen Zugang haben */
  if (p[0] === "ohnezugang" && req.method === "GET") {
    if (!istOwner(u)) return json(res, 403, { fehler: "Nur für den Inhaber." });
    const l = [], schon = new Set();
    for (const qq of APP.personen || []) for (const z of Q.docAll.all(MC(u.m, qq.col))) {
      const d = JSON.parse(z.data); let id = qq.id === "$id" ? z.id : d[qq.id];
      // In der App angelegte Mieter/Handwerker haben noch keine userId → trotzdem anbieten, Zugang wird mit dem Datensatz verknüpft
      if (!id && qq.id !== "$id" && d.aktiv !== false && !d.auszug) id = "doc:" + qq.col + ":" + z.id;
      if (!id || typeof id !== "string" || schon.has(id) || Q.nGet.get(id)) continue;
      schon.add(id); l.push({ id, name: d[qq.name || "name"] || d.userName || id, rolle: qq.rolle || "admin", art: qq.art || "", telefon: d.telefon || "" });
    }
    return json(res, 200, l);
  }

  /* Datenübernahme aus der Claude-Version (Export-Datei) */
  if (p[0] === "import" && req.method === "POST") {
    if (!istOwner(u)) return json(res, 403, { fehler: "Nur für den Inhaber." });
    const d = await bodyJson(req, 600e6);
    if (d.format !== "wn-export" || !d.daten) return json(res, 400, { fehler: "Das ist keine WN-Export-Datei." });
    sichern("vor-import");
    let docs = 0, dateien = 0;
    db.exec("BEGIN");
    try {
      if (d.chefId && d.chefId !== u.id && ID_OK.test(d.chefId) && !Q.nGet.get(d.chefId)) { // eigener Chef-Zugang übernimmt die alte Chef-ID
        db.prepare("UPDATE nutzer SET id=? WHERE id=?").run(d.chefId, u.id);
        db.prepare("UPDATE sitzungen SET uid=? WHERE uid=?").run(d.chefId, u.id);
        for (const c of APP.eigeneDokumente || []) Q.docDel.run(MC(u.m, c), u.id);
      }
      for (const [col, o] of Object.entries(d.daten)) {
        if (!COL_OK.test(col) || !o || typeof o !== "object") continue;
        for (const [id, data] of Object.entries(o)) if (ID_OK.test(id) && data && typeof data === "object") { Q.docSet.run(MC(u.m, col), id, JSON.stringify(data), jetzt(), "import"); docs++; }
      }
      db.exec("COMMIT");
    } catch (e) { db.exec("ROLLBACK"); throw e; }
    for (const [id, f] of Object.entries(d.dateien || {})) {
      if (!DATEI_OK.test(id) || !f?.data || Q.fGet.get(id)) continue;
      const b = Buffer.from(f.data, "base64"); fs.writeFileSync(path.join(CFG.daten, "dateien", id), b);
      Q.fNew.run(id, String(f.typ || "application/octet-stream").slice(0, 100), b.length, "import", jetzt(), u.m); dateien++;
    }
    return json(res, 200, { ok: true, docs, dateien });
  }

  /* Live-Änderungen */
  if (p[0] === "live") {
    if (u.rolle === "master") return json(res, 403, { fehler: "Bitte zuerst einen Vermieter wählen." });
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    res.write("retry: 3000\n\n");
    const c = { u, res }; live.add(c); req.on("close", () => live.delete(c)); return;
  }

  /* Datenbank */
  if (p[0] === "col" && req.method === "GET") {
    const col = p[1]; if (!COL_OK.test(col)) return json(res, 400, { fehler: "?" });
    const o = {};
    if (darf(u, col, null, "r")) { for (const z of Q.docAll.all(MC(u.m, col))) o[z.id] = JSON.parse(z.data); }
    else if (darf(u, col, u.id, "r")) { const z = Q.docGet.get(MC(u.m, col), u.id); if (z) o[u.id] = JSON.parse(z.data); }
    else return json(res, 403, { fehler: "Keine Berechtigung." });
    return json(res, 200, o);
  }
  if (p[0] === "doc") {
    const col = p[1], id = p[2];
    if (!COL_OK.test(col) || !ID_OK.test(id || "")) return json(res, 400, { fehler: "?" });
    if (req.method === "GET") {
      if (!darf(u, col, id, "r")) return json(res, 403, { fehler: "Keine Berechtigung." });
      const z = Q.docGet.get(MC(u.m, col), id); return json(res, 200, { exists: !!z, data: z ? JSON.parse(z.data) : null });
    }
    if (!darf(u, col, id, "w")) return json(res, 403, { fehler: "Keine Berechtigung." });
    if (!istTeam(u) && id !== u.id) { const alt = Q.docVon.get(MC(u.m, col), id); // Mieter/Handwerker/Kunde: fremde Einträge nicht ändern oder löschen (13.12.)
      if (alt && alt.von && alt.von !== u.id && !GEMEINSAM.includes(col)) return json(res, 403, { fehler: "Diesen Eintrag kann nur der Vermieter ändern." });
      if (req.method === "DELETE" && GEMEINSAM.includes(col)) return json(res, 403, { fehler: "Löschen kann nur der Vermieter." });
      if (req.method === "DELETE" && !alt) return json(res, 200, { ok: true }); }
    if (req.method === "DELETE") { Q.docDel.run(MC(u.m, col), id); melde(u.m, col, id, null); return json(res, 200, { ok: true }); }
    const d = await bodyJson(req, 8e6);
    let neu = d.data && typeof d.data === "object" ? d.data : {};
    if (!istTeam(u) && u.rolle !== "master") neu = ohneHtml(neu); // Sicherheits-Check 14.12.: Texte von außen ohne < >
    if (req.method === "PATCH") { const alt = Q.docGet.get(MC(u.m, col), id); neu = mergeTief(alt ? JSON.parse(alt.data) : {}, neu); }
    Q.docSet.run(MC(u.m, col), id, JSON.stringify(neu), jetzt(), u.id); melde(u.m, col, id, neu);
    return json(res, 200, { ok: true });
  }

  /* Dateien (Fotos, Belege, Verträge) */
  /* Download über eine echte Adresse statt blob: – in der installierten App am Android-Handy schlägt der Blob-Download oft fehl
     („Download fehlgeschlagen“, 13.12.). Datei liegt 15 Min. im Speicher, Adresse mit Zufallsschlüssel. */
  if (p[0] === "download" && req.method === "GET" && p[1]) { const f = TMPDL.get(p[1]); return json(res, 200, { da: !!f, hits: (f && f.hits) || [] }); }
  if (p[0] === "download" && req.method === "POST") {
    const b = await body(req, 60e6), name = String(url.searchParams.get("name") || "datei").replace(/[\\/:*?"<>|\r\n]+/g, "_").slice(0, 120) || "datei";
    const typ = String(req.headers["content-type"] || "application/octet-stream").slice(0, 100), tok = crypto.randomBytes(18).toString("hex");
    for (const [k, v] of TMPDL) if (Date.now() - v.t > 15 * 60e3) TMPDL.delete(k);
    let summe = 0; for (const v of TMPDL.values()) summe += v.b.length; if (summe + b.length > 300e6) return json(res, 429, { fehler: "Gerade zu viele Downloads – bitte gleich nochmal." });
    TMPDL.set(tok, { b, typ, name, t: Date.now() });
    return json(res, 200, { url: "/dl/" + tok + "/" + encodeURIComponent(name) });
  }
  if (p[0] === "datei") {
    if (req.method === "POST") {
      const b = await body(req, 60e6); let id = neueId("f_");
      const wunsch = url.searchParams.get("id"); // beim Umzug die alte Datei-ID behalten
      if (wunsch && istOwner(u) && DATEI_OK.test(wunsch)) { if (Q.fGet.get(wunsch)) return json(res, 200, { id: wunsch, schon: true }); id = wunsch; }
      const typ = String(req.headers["content-type"] || "application/octet-stream").slice(0, 100);
      if (u.rolle === "master") return json(res, 403, { fehler: "Bitte zuerst einen Vermieter wählen." });
      fs.writeFileSync(path.join(CFG.daten, "dateien", id), b); Q.fNew.run(id, typ, b.length, u.id, jetzt(), u.m);
      return json(res, 200, { id, url: "/api/datei/" + id });
    }
    if (req.method === "DELETE" && p[1]) {
      const f = DATEI_OK.test(p[1]) && Q.fGet.get(p[1]); if (!f || (f.mandant || "") !== u.m) return json(res, 200, { ok: true });
      if (!istTeam(u) && f.von !== u.id) return json(res, 403, { fehler: "Keine Berechtigung." });
      try { fs.renameSync(path.join(CFG.daten, "dateien", f.id), path.join(PAPIERKORB, f.id)); } catch (e) {} db.prepare("DELETE FROM dateien WHERE id=?").run(f.id); return json(res, 200, { ok: true });
    }
    if (req.method === "GET" && p[1]) {
      const f = DATEI_OK.test(p[1]) && Q.fGet.get(p[1]); if (!f || (f.mandant || "") !== u.m) return json(res, 404, { fehler: "Nicht gefunden" });
      { const ty = sichererTyp(f.typ); return datei(res, path.join(CFG.daten, "dateien", f.id), { "Content-Type": ty, "Cache-Control": "private, max-age=31536000, immutable", ...(ty === "application/octet-stream" ? { "Content-Disposition": "attachment" } : {}) }); }
    }
  }

  /* Mandanten (nur Master) */
  if (p[0] === "mandanten" || p[0] === "mandant-wahl") {
    if (!APP.mandanten || !u.master) return json(res, 403, { fehler: "Nur für den Master." });
    if (p[0] === "mandant-wahl" && req.method === "POST") {
      const d = await bodyJson(req, 1e4); const id = d.id === null || d.id === undefined ? null : String(d.id);
      if (id !== null && id !== "" && !Q.mGet.get(id)) return json(res, 404, { fehler: "Unbekannter Vermieter." });
      db.prepare("UPDATE sitzungen SET mandant=? WHERE token=?").run(id === null && u.eigen !== undefined ? "*" : id, u.token); // Vermieter+Master: Übersicht = "*"
      if (id !== null && d.stamm !== false) db.prepare("UPDATE nutzer SET stamm=? WHERE id=?").run(id, u.id); // zuletzt gewählter Vermieter = Startprofil
      return json(res, 200, { ok: true, start: id === null ? "/zugaenge" : APP.start });
    }
    if (req.method === "GET") {
      const zahl = m => db.prepare(m ? "SELECT COUNT(*) n FROM docs WHERE col LIKE ?" : "SELECT COUNT(*) n FROM docs WHERE col NOT LIKE '%~%'").get(...(m ? [m + "~%"] : [])).n;
      const inhaber = m => Q.nAllM.all(m).filter(n => n.rolle === "owner").map(n => n.name + " (" + n.login + ")");
      const l = [{ id: "", name: mandantName(""), inhaber: inhaber(""), eintraege: zahl(""), zugaenge: Q.nAllM.all("").length }]
        .concat(Q.mAll.all().map(x => ({ id: x.id, name: x.name, inhaber: inhaber(x.id), eintraege: zahl(x.id), zugaenge: Q.nAllM.all(x.id).length })));
      return json(res, 200, l);
    }
    if (req.method === "POST") {
      const d = await bodyJson(req, 1e5); const login = String(d.login || "").trim().toLowerCase(), name = String(d.name || "").trim();
      if (!name) return json(res, 400, { fehler: "Bitte einen Namen für den Vermieter eintragen." });
      if (!/^[a-z0-9._@-]{3,40}$/.test(login)) return json(res, 400, { fehler: "Benutzername: 3–40 Zeichen, nur Buchstaben, Zahlen, Punkt, Strich." });
      if (String(d.pass || "").length < 8) return json(res, 400, { fehler: "Passwort: mindestens 8 Zeichen." });
      if (Q.nLogin.get(login)) return json(res, 409, { fehler: "Diesen Benutzernamen gibt es schon." });
      const mid = neueId("m_"); Q.mNew.run(mid, name, jetzt());
      const id = neueId("u_"); Q.nNewM.run(id, login, String(d.person || name).trim(), "owner", hashPw(d.pass), jetzt(), mid);
      return json(res, 200, { ok: true, id: mid });
    }
    if (req.method === "PATCH" && p[1] !== undefined) {
      const d = await bodyJson(req, 1e4); const name = String(d.name || "").trim(); if (!name) return json(res, 400, { fehler: "Name fehlt." });
      if (p[1] === "" || p[1] === "haupt") { Q.docSet.run("_mandant", "haupt", JSON.stringify({ name }), jetzt(), u.id); return json(res, 200, { ok: true }); }
      if (!Q.mGet.get(p[1])) return json(res, 404, { fehler: "Unbekannt." });
      db.prepare("UPDATE mandanten SET name=? WHERE id=?").run(name, p[1]); return json(res, 200, { ok: true });
    }
  }

  /* KI */
  /* Ideen-Kasten: Vermieter sprechen Ideen ein, der Master entscheidet (Einbauen / Nein) */
  if (p[0] === "ideen") {
    const chef = istChef(u);
    if (req.method === "POST") {
      if (!istOwner(u) && !istChef(u)) return json(res, 403, { fehler: "Nur Vermieter bzw. Chef können Ideen einreichen." });
      const d = await bodyJson(req, 2e4); const roh = String(d.text || "").trim().slice(0, 4000);
      if (roh.length < 3) return json(res, 400, { fehler: "Bitte die Idee sagen oder schreiben." });
      const id = neueId("i_");
      db.prepare("INSERT INTO ideen(id,uid,name,mandant,app,text,roh,datum,status) VALUES(?,?,?,?,?,?,?,?,?)").run(id, u.id, u.name, u.m || "", APP.name, roh, roh, jetzt(), "neu");
      // im Hintergrund sauber formulieren lassen (Claude, falls freigeschaltet, sonst eigene KI)
      kiAnfrage(u, { prompt: "Formuliere diese gesprochene Idee für eine App-Funktion als kurzen, klaren Wunsch auf Deutsch (Titel in der ersten Zeile, danach 1–3 Sätze). Nichts erfinden.\n\nIdee: \"\"\"" + roh + "\"\"\"" })
        .then(t => { t = String(t || "").trim(); if (t) db.prepare("UPDATE ideen SET text=? WHERE id=?").run(t.slice(0, 4000), id); }).catch(() => {});
      return json(res, 200, { ok: true, id });
    }
    if (!chef) return json(res, 403, { fehler: "Nur für den Master." });
    if (req.method === "GET") return json(res, 200, db.prepare("SELECT i.*, IFNULL(m.name,'') vermieter FROM ideen i LEFT JOIN mandanten m ON m.id=i.mandant ORDER BY datum DESC LIMIT 300").all());
    if (req.method === "PATCH" && p[1]) { const d = await bodyJson(req, 1e4); const st = ["neu", "einbauen", "nein", "erledigt"].includes(d.status) ? d.status : null;
      if (st) db.prepare("UPDATE ideen SET status=? WHERE id=?").run(st, p[1]); return json(res, 200, { ok: true }); }
  }
  /* Nur Text lesen (Joum-OCR, lokal auf dem Lenovo, 1–3 Sek.) – zum automatischen Sortieren hochgeladener Dokumente (13.12.).
     Nichts verlässt den Lenovo, keine Cloud – auch Mietverträge und Bankunterlagen dürfen hier durch. */
  if (p[0] === "ocr-text" && req.method === "POST") {
    if (!istTeam(u) && u.rolle !== "master") return json(res, 403, { fehler: "Nur Vermieter/Team" });
    const bild = await body(req, 12e6);
    if (!(await rapidBereit())) return json(res, 200, { text: null, grund: "Joum-OCR läuft nicht" });
    const roh = /[?&]roh=1/.test(req.url || "");
    const t = await rapidOcr(bild.toString("base64"), { ohneCls: roh });
    return json(res, 200, { text: t });
  }
  /* KI-Check: warum ist die KI nicht da? (für den Hinweis in der App) */
  if (p[0] === "kistatus" && req.method === "GET") {
    const o = { art: CFG.kiArt, an: kiAn(), claude: darfClaude(u), schluessel: !!CFG.kiKey, ollama: null, modelle: [], modell: CFG.ollamaModell || null };
    if (CFG.kiArt !== "aus" && CFG.ollamaUrl) { try { const r = await fetch(CFG.ollamaUrl + "/api/tags", { signal: AbortSignal.timeout(2500) }); const j = await r.json(); o.ollama = r.ok; o.modelle = (j.models || []).map(m => m.name); } catch (e) { o.ollama = false; } }
    return json(res, 200, o);
  }
  /* KI im Hintergrund: Auftrag abgeben, sofort eine Nummer zurück, Ergebnis später abholen.
     So bricht nichts ab, wenn die eigene KI mehrere Minuten braucht, das Handy kurz offline ist oder die App im Hintergrund war. */
  if (p[0] === "ki-job" && !p[1] && req.method === "POST") {
    const d = await bodyJson(req, 30e6);
    /* Gleicher Auftrag schon unterwegs? (App neu geöffnet → schickt denselben Vertrag/Bon nochmal) → dieselbe Nummer zurück,
       statt ihn ein zweites Mal in die Warteschlange zu stellen (Lenovo 10.12.: Vertrag lag mehrfach in der Schlange). */
    const schluessel = crypto.createHash("sha1").update(u.id + "|" + JSON.stringify(d)).digest("hex");
    for (const [k, v] of KIJOBS) if (v.schluessel === schluessel && (v.status === "laeuft" || (v.status === "fertig" && Date.now() - v.t < 30 * 60e3))) return json(res, 202, { id: k, schon: true });
    const id = neueId("kj_");
    KIJOBS.set(id, { u: u.id, status: "laeuft", t: Date.now(), schluessel });
    (async () => {
      let st = 200, j;
      const fake = { headersSent: false, writeHead(c) { st = c; }, setHeader() {}, end(b) { try { j = JSON.parse(b); } catch (e) { j = {}; } } };
      try { await kiRoute(u, d, fake); } catch (e) { st = e.status || 500; j = { fehler: e.message, code: e.code || "fehler" }; }
      KIJOBS.set(id, st < 300 ? { u: u.id, status: "fertig", r: j, t: Date.now(), schluessel } : { u: u.id, status: "fehler", fehler: j?.fehler || "KI-Fehler", code: j?.code || "fehler", t: Date.now() });
      if (st >= 300 && j?.code !== "schwer") { KIFEHLER.push({ zeit: jetzt(), art: kiArtVon(d), fehler: String(j?.fehler || "KI-Fehler").slice(0, 200), code: j?.code || "" }); if (KIFEHLER.length > 15) KIFEHLER.shift(); }
    })();
    for (const [k, v] of KIJOBS) if (Date.now() - v.t > 2 * 3600e3) KIJOBS.delete(k);
    return json(res, 202, { id });
  }
  if (p[0] === "ki-job" && p[1] && req.method === "GET") {
    const j = KIJOBS.get(p[1]); if (!j || j.u !== u.id) return json(res, 404, { fehler: "Auftrag nicht gefunden (Server neu gestartet?)", code: "weg" });
    const { u: _u, ...rest } = j; return json(res, 200, rest);
  }
  if (p[0] === "ki" && req.method === "POST") return kiRoute(u, await bodyJson(req, 30e6), res);

  /* Joum 4D Build: Raum-Ideen und Grundriss-Erkennung mit derselben eigenen KI */
  if (p[0] === "j4d" && req.method === "POST" && (p[1] === "raum-ideen" || p[1] === "grundriss")) {
    try {
      if (p[1] === "raum-ideen") {
        const d = await bodyJson(req, 1e5);
        const zahl = (x, std) => Math.max(50, Math.min(2000, Math.round(+x || std)));
        const B = zahl(d.breite, 300), T = zahl(d.tiefe, 300), H = zahl(d.hoehe, 250);
        const prompt = `Du bist Innenarchitekt in Deutschland. Raum: ${String(d.raum || "wohnen").slice(0, 30)}, Breite ${B} cm, Tiefe ${T} cm, Höhe ${H} cm.` +
          (d.fenster ? ` Fenster: ${JSON.stringify(d.fenster).slice(0, 200)}.` : "") + ` Stil: ${String(d.stil || "modern").slice(0, 30)}` + (d.stil2 ? ` gemischt mit ${String(d.stil2).slice(0, 30)} (${String(d.mix || "70")} %)` : "") + "." +
          (d.wuensche ? ` Wünsche: ${JSON.stringify(d.wuensche).slice(0, 400)}.` : "") +
          ` Mach 3 verschiedene, umsetzbare Einrichtungs-Ideen. Antworte NUR mit JSON: {"ideen":[{"titel":"kurz","text":"1 Satz","plan":[{"n":"Name des Möbels auf Deutsch","g":"Möbel|Licht|Technik|Lager|Deko|Sanitär","w":Breite_cm,"d":Tiefe_cm,"h":Höhe_cm,"x":links_cm,"y":oben_cm,"rot":0}]}]}.` +
          ` x+w darf höchstens ${B}, y+d höchstens ${T} sein. Höchstens 8 Teile je Idee. Keine Sanitärobjekte außer im Bad/WC.`;
        const t = await kiAnfrage(u, { prompt, json: true });
        const j = leseKiJson(t) || {};
        const ideen = (Array.isArray(j.ideen) ? j.ideen : []).slice(0, 4).map(i => ({
          titel: String(i.titel || "Idee").slice(0, 60), text: String(i.text || "").slice(0, 200),
          plan: (Array.isArray(i.plan) ? i.plan : []).slice(0, 10).map(o => {
            const w = Math.max(5, Math.min(B, Math.round(+o.w || 60))), dd = Math.max(5, Math.min(T, Math.round(+o.d || 60)));
            return { n: String(o.n || "Möbel").slice(0, 60), g: String(o.g || "Möbel").slice(0, 20), w, d: dd, h: Math.max(1, Math.min(H, Math.round(+o.h || 80))),
              x: Math.max(0, Math.min(B - w, Math.round(+o.x || 0))), y: Math.max(0, Math.min(T - dd, Math.round(+o.y || 0))), rot: [0, 90, 180, 270].includes(+o.rot) ? +o.rot : 0 };
          }) }));
        return json(res, 200, { ideen });
      }
      const bild = await body(req, 12e6);
      const groesse = jpegGroesse(bild);
      const prompt = "Das Bild zeigt einen Grundriss (Plan, Foto oder Handskizze). Finde alle Wände als gerade Linien. Antworte NUR mit JSON: " +
        '{"linien":[[x1,y1,x2,y2]],"oeff":[],"breite_cm":Gesamtbreite_in_cm_oder_null}. Koordinaten von 0 bis 1000 relativ zur Bildbreite und Bildhöhe. Höchstens 60 Linien.';
      const t = await kiAnfrage(u, { prompt, json: true, bilder: [{ media_type: "image/jpeg", data: bild.toString("base64") }] });
      const j = leseKiJson(t) || {}, W = groesse?.w || 1000, Hh = groesse?.h || 1000;
      const linien = (Array.isArray(j.linien) ? j.linien : []).slice(0, 80).filter(l => Array.isArray(l) && l.length === 4 && l.every(v => isFinite(+v)))
        .map(l => [l[0] * W / 1000, l[1] * Hh / 1000, l[2] * W / 1000, l[3] * Hh / 1000].map(v => Math.round(v)));
      let cmPx = null; if (+j.breite_cm > 0 && linien.length) { const xs = linien.flatMap(l => [l[0], l[2]]); const pxB = Math.max(...xs) - Math.min(...xs); if (pxB > 20) cmPx = +j.breite_cm / pxB; }
      return json(res, 200, { linien, oeff: [], cmPx });
    } catch (e) { return json(res, e.status || 500, { fehler: e.message, code: e.code || "fehler" }); }
  }
  return json(res, 404, { fehler: "Unbekannte Adresse" });
}
function mandantName(m) {
  if (m) return Q.mGet.get(m)?.name || m;
  const z = Q.docGet.get("_mandant", "haupt"); if (z) { try { return JSON.parse(z.data).name || "Haupt-Vermieter"; } catch (e) {} }
  return "Haupt-Vermieter";
}
function leseKiJson(t) { t = String(t || "").replace(/```(?:json)?/g, "").trim(); try { return JSON.parse(t); } catch (e) {} const a = t.indexOf("{"), b = t.lastIndexOf("}"); if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {} } return null; }
function jpegGroesse(b) { // Breite/Höhe aus dem JPEG-Kopf lesen (SOF-Marker)
  try { let i = 2; while (i < b.length) { if (b[i] !== 0xFF) return null; const m = b[i + 1], l = b.readUInt16BE(i + 2); if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }; i += 2 + l; } } catch (e) {} return null; }

/* ---------- Server ---------- */
const OEFFENTLICH_VERBOTEN = /(^|\/)(\.|server\/|data\/|node_modules\/)/;
const server = http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), interest-cohort=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  if (!res.hasHeader("Content-Security-Policy")) res.setHeader("Content-Security-Policy", "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'");
  if (CFG.https) res.setHeader("Strict-Transport-Security", "max-age=31536000");
  try {
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/dl/") && (req.method === "GET" || req.method === "HEAD")) { /* HEAD + Range: der Download-Manager von Android/Samsung fragt erst nach und lädt oft in Stücken (Download-Booster) */
      const tok = url.pathname.split("/")[2] || "", f = TMPDL.get(tok), rg = String(req.headers.range || "");
      const merk = st => { if (f) { f.hits = f.hits || []; if (f.hits.length < 20) f.hits.push({ m: req.method, st, r: rg.slice(0, 30), ua: String(req.headers["user-agent"] || "").replace(/^Mozilla\/5\.0 /, "").slice(0, 60), t: Date.now() }); } };
      if (!f || Date.now() - f.t > 15 * 60e3) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); return res.end("Download abgelaufen – bitte in der App nochmal tippen."); }
      const n = f.b.length, name = f.name, ascii = name.replace(/[^\x20-\x7e]/g, c => ({ "ä": "ae", "ö": "oe", "ü": "ue", "Ä": "Ae", "Ö": "Oe", "Ü": "Ue", "ß": "ss" }[c] || "_")).replace(/"/g, "");
      const h = { "Content-Type": sichererTyp(f.typ), "Cache-Control": "no-store", "Accept-Ranges": "bytes", "Content-Disposition": (url.searchParams.get("inline") ? "inline" : "attachment") + '; filename="' + ascii + "\"; filename*=UTF-8''" + encodeURIComponent(name) };
      const m = rg.match(/^bytes=(\d*)-(\d*)$/);
      if (m && (m[1] || m[2])) { let von = m[1] ? +m[1] : Math.max(0, n - +m[2]), bis = m[1] && m[2] ? Math.min(+m[2], n - 1) : n - 1;
        if (von >= n || von > bis) { merk(416); res.writeHead(416, { "Content-Range": "bytes */" + n }); return res.end(); }
        merk(206); res.writeHead(206, { ...h, "Content-Range": `bytes ${von}-${bis}/${n}`, "Content-Length": bis - von + 1 }); return res.end(req.method === "HEAD" ? undefined : f.b.subarray(von, bis + 1)); }
      merk(200); res.writeHead(200, { ...h, "Content-Length": n }); return res.end(req.method === "HEAD" ? undefined : f.b); }
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    if (/\/(wn-server|server-modus)\.js$/.test(url.pathname)) return datei(res, path.join(HIER, "client.js"), { "Cache-Control": "no-cache" });
    /* App-Manifest dynamisch (13.12.): Samsung Internet kann Teilen-Ziele (ab Version 12), die Installation scheiterte aber an unserem
       ersten share_target (vermutlich die Endung „.pdf“ statt Dateityp in „accept“). Jetzt nur Dateitypen → für alle Browser gleich.
       Notschalter: WN_SAMSUNG_TEILEN=aus in .env liefert Samsung das Manifest ohne Teilen-Ziel. */
    if (req.method === "GET" && url.pathname.endsWith("/manifest.webmanifest")) { try {
      const f = path.resolve(WEB, decodeURIComponent(url.pathname).replace(/^\/+/, "")); if (f.startsWith(WEB + path.sep) && fs.existsSync(f)) {
        const m = JSON.parse(fs.readFileSync(f, "utf8")); if (process.env.WN_SAMSUNG_TEILEN === "aus" && /SamsungBrowser/i.test(String(req.headers["user-agent"] || ""))) delete m.share_target; // Notschalter, falls Samsung wieder nicht installiert
        res.writeHead(200, { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "no-cache" }); return res.end(JSON.stringify(m)); } } catch (e) {} }
    if (url.pathname === "/sw.js") return datei(res, path.join(HIER, "sw.js"), { "Cache-Control": "no-cache" });
    if (req.method === "POST" && /\/teilen\/?$/.test(url.pathname)) { req.resume(); res.writeHead(303, { Location: url.pathname.replace(/teilen\/?$/, "") + "?geteilt=x" }); return res.end(); } // „Teilen“ ohne Service Worker: App öffnen, sie bittet um nochmal teilen
    if (J4D && (url.pathname === "/j4d" || url.pathname.startsWith("/j4d/"))) { // Joum 4D Build
      if (url.pathname === "/j4d") { res.writeHead(302, { Location: "/j4d/" }); return res.end(); }
      let r = decodeURIComponent(url.pathname.slice(5)); if (r === "" || r.endsWith("/")) r += "index.html";
      if (/(^|\/)\./.test(r)) { res.writeHead(404); return res.end(); }
      const f = path.resolve(J4D, r);
      if (!f.startsWith(J4D + path.sep)) { res.writeHead(404); return res.end(); }
      return datei(res, f, { "Cache-Control": "no-cache" });
    }
    if (url.pathname === "/app-installieren.js") return datei(res, path.join(HIER, "app-installieren.js"), { "Cache-Control": "no-cache" });
    if (url.pathname === "/anmelden") return fs.readFile(path.join(HIER, "anmelden.html"), "utf8", (e, html) => { // Anmeldeseite: App-Symbol + „Als App installieren?“
      if (e) { res.writeHead(404); return res.end(); }
      const start = APP.start || "/", mf = fs.existsSync(path.join(WEB, start.replace(/^\/+/, ""), "manifest.webmanifest")) ? `<link rel="manifest" href="${start}manifest.webmanifest">` : "";
      html = html.replace(/<\/head>/i, `${mf}${stilCss()}<script src="/app-installieren.js" defer></script></head>`);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }); res.end(html);
    });
    if (url.pathname === "/zugaenge") return fs.readFile(path.join(HIER, "zugaenge.html"), "utf8", (e, html) => {
      if (e) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }); res.end(html.replace(/__START__/g, APP.start || "/").replace(/__LOGO__/g, APP.logo || "/icon-192.png").replace(/<\/head>/i, stilCss() + "</head>"));
    });
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    if (rel === "" || rel.endsWith("/")) rel += "index.html";
    if (APP.start !== "/" && "/" + rel + "/" === APP.start) { res.writeHead(302, { Location: APP.start }); return res.end(); }
    if (OEFFENTLICH_VERBOTEN.test(rel)) { res.writeHead(404); return res.end(); }
    if (APP.geschuetzt.includes("/" + rel) && !nutzerAus(req)) { res.writeHead(302, { Location: "/anmelden" + (url.search ? "?weiter=" + encodeURIComponent(url.pathname + url.search) : "") }); return res.end(); } // Link-Daten (z. B. ?claude=…) nach der Anmeldung nicht verlieren
    const f = path.resolve(WEB, rel);
    if (!f.startsWith(WEB + path.sep)) { res.writeHead(404); return res.end(); }
    if (APP.geschuetzt.includes("/" + rel) && rel.endsWith(".html")) { // Server-Modus vor allen anderen Skripten einbinden (App-Datei bleibt unverändert)
      return fs.readFile(f, "utf8", (e, html) => {
        if (e) { res.writeHead(404); return res.end(); }
        if (!/(wn-server|server-modus)\.js/.test(html)) html = html.replace(/<head[^>]*>/i, m => m + '\n<script src="/server-modus.js"></script>');
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }); res.end(html);
      });
    }
    datei(res, f, { "Cache-Control": "no-cache" });
  } catch (e) {
    if (!res.headersSent) json(res, e.code === 413 ? 413 : e.code === 400 ? 400 : 500, { fehler: e.code === 413 ? "Datei zu groß" : e.code === 400 ? e.message : "Serverfehler" });
    if (!e.code) console.error(e);
  }
});

/* ---------- Sicherung: mehrmals täglich (Standard 6, 14 und 22 Uhr) ----------
   Belege, Fotos, Verträge (data/dateien) werden NIE automatisch gelöscht.
   Datenbank → data/sicherung/app-JJJJ-MM-TT-HHMM.db: alle Sicherungen WN_SICHERUNG_TAGE (30) Tage, danach bleibt
   die erste Sicherung jedes Tages für immer. Gelöschte Fotos → data/sicherung/geloescht/ (für immer, außer WN_PAPIERKORB_TAGE)
   Zusätzlich auf Wunsch eine Kopie außerhalb (WN_SICHERUNG_KOPIE=/mnt/backup), z. B. Storage-Box des Hosters */
const SICH = path.join(CFG.daten, "sicherung"), PAPIERKORB = path.join(SICH, "geloescht");
fs.mkdirSync(PAPIERKORB, { recursive: true });
const SICH_ZEITEN = String(process.env.WN_SICHERUNG_ZEITEN || "6,14,22").split(",").map(x => +x).filter(x => x >= 0 && x < 24);
const SICH_TAGE = +process.env.WN_SICHERUNG_TAGE || 30;
const PK_TAGE = +process.env.WN_PAPIERKORB_TAGE || 0; // 0 = gelöschte Dateien für immer aufheben
const SICH_KOPIE = process.env.WN_SICHERUNG_KOPIE || "";
const ortszeit = () => { const d = new Date(new Date().toLocaleString("en-US", { timeZone: process.env.TZ || "Europe/Berlin" })); const z = n => String(n).padStart(2, "0"); return { tag: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, std: d.getHours(), hhmm: z(d.getHours()) + z(d.getMinutes()) }; };
let letzteSicherung = null;
function sichern(grund = "") {
  try {
    const t = ortszeit();
    const ziel = path.join(SICH, `app-${t.tag}-${t.hhmm}${grund ? "-" + grund : ""}.db`);
    if (!fs.existsSync(ziel)) db.exec(`VACUUM INTO '${ziel.replace(/'/g, "''")}'`);
    letzteSicherung = { datei: path.basename(ziel), zeit: jetzt() };
    aufraeumen(); kopieAussen(); Q.sClean.run(Date.now());
    return ziel;
  } catch (e) { console.error("Sicherung:", e.message); return null; }
}
function aufraeumenOrdner(ordner) { // ältere Sicherungen ausdünnen: pro Tag bleibt die erste für immer
  if (!fs.existsSync(ordner)) return;
  const grenze = Date.now() - SICH_TAGE * 864e5, tage = new Set();
  for (const f of fs.readdirSync(ordner).filter(f => /^app-\d{4}-\d{2}-\d{2}-.*\.db$/.test(f)).sort()) {
    const tag = f.slice(4, 14);
    if (!tage.has(tag)) { tage.add(tag); continue; }
    if (fs.statSync(path.join(ordner, f)).mtimeMs < grenze) fs.unlinkSync(path.join(ordner, f));
  }
}
function aufraeumen() {
  aufraeumenOrdner(SICH);
  if (SICH_KOPIE) { try { aufraeumenOrdner(path.join(SICH_KOPIE, "sicherung")); } catch (e) {} }
  if (PK_TAGE > 0) { const g = Date.now() - PK_TAGE * 864e5; for (const f of fs.readdirSync(PAPIERKORB)) if (fs.statSync(path.join(PAPIERKORB, f)).mtimeMs < g) fs.unlinkSync(path.join(PAPIERKORB, f)); }
}
function kopieAussen() { // Datenbank-Sicherungen und alle Fotos zusätzlich an einen zweiten Ort spiegeln
  if (!SICH_KOPIE) return;
  try {
    for (const [von, nach] of [[SICH, path.join(SICH_KOPIE, "sicherung")], [path.join(CFG.daten, "dateien"), path.join(SICH_KOPIE, "dateien")], [PAPIERKORB, path.join(SICH_KOPIE, "geloescht")]]) {
      fs.mkdirSync(nach, { recursive: true });
      for (const f of fs.readdirSync(von)) { const a = path.join(von, f), b = path.join(nach, f); if (fs.statSync(a).isFile() && !fs.existsSync(b)) fs.copyFileSync(a, b); }
    }
  } catch (e) { console.error("Kopie nach " + SICH_KOPIE + ":", e.message); }
}
let letzterSlot = "";
setInterval(() => { const t = ortszeit(); const slot = t.tag + "-" + t.std; if (SICH_ZEITEN.includes(t.std) && slot !== letzterSlot) { letzterSlot = slot; sichern(); } }, 60e3);
setTimeout(() => sichern("start"), 5e3);

/* Eigene KI braucht für Verträge mit mehreren Fotos mehrere Minuten – Node bricht sonst nach 5 Minuten ab */
server.requestTimeout = 0; server.timeout = 0; server.headersTimeout = 120e3; server.keepAliveTimeout = 65e3;
/* Joum-OCR neu starten, wenn joum-ocr.py mit einem Update neu kam (aktualisieren.cmd startet nur die Apps neu) – 14.12. */
(function ocrAktuell() {
  try {
    const f = path.join(__dirname, "joum-ocr.py"); if (process.platform !== "win32" || !fs.existsSync(f)) return;
    const h = crypto.createHash("sha1").update(fs.readFileSync(f)).digest("hex"), merk = path.join(require("node:os").tmpdir(), "joum-ocr.hash");
    const alt = fs.existsSync(merk) ? fs.readFileSync(merk, "utf8").trim() : "";
    if (alt === h) return; fs.writeFileSync(merk, h);
    const { execFile } = require("node:child_process");
    execFile("schtasks", ["/End", "/TN", "Joum-OCR"], { windowsHide: true }, () => setTimeout(() => execFile("schtasks", ["/Run", "/TN", "Joum-OCR"], { windowsHide: true }, () => { RAPID.ok = false; RAPID.t = 0; console.log("Joum-OCR neu gestartet (neue Version)"); }), 1500));
  } catch (e) { console.error("OCR-Neustart:", e.message); }
})();
server.listen(CFG.port, CFG.host, () => {
  console.log(`${APP.name}-Server läuft auf http://${CFG.host}:${CFG.port}  ·  KI: ${CFG.kiArt === "lokal" ? "eigene KI (" + CFG.ollamaModell + (CFG.ocrModell ? " + " + CFG.ocrModell + " für Belege" : "") + " über " + CFG.ollamaUrl + ")" : kiAn() ? "Anthropic (" + CFG.kiModell + ")" : "AUS"}`);
  if (!Q.nCount.get().n) console.log("Noch kein Zugang – bitte /anmelden öffnen und den Zugang für " + APP.rollen.owner + " anlegen" + (CFG.setupCode ? " (Einrichtungs-Code aus .env)." : "."));
});
