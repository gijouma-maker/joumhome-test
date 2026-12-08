/* Trainingsdaten für die eigene KI sammeln (Schritt 5: Nachtrainieren)
   Nimmt jeden geprüften Bon (Foto + vom Vermieter korrigiertes Ergebnis) und schreibt einen Trainings-Ordner:
     data/training/<datum>/bilder/*.jpg  +  train.jsonl  (Format: LLaMA-Factory / ShareGPT, passt für Qwen3-VL)
   Start (auf dem Lenovo, im server-Ordner):  node --no-warnings trainingsdaten.js
   Die Daten bleiben auf dem Lenovo. Zum Trainieren den Ordner nur auf einen Server in Deutschland kopieren. */
const fs = require("fs"), path = require("path");
const { DatabaseSync } = require("node:sqlite");
const HIER = __dirname;
try { for (const z of fs.readFileSync(path.join(HIER, ".env"), "utf8").split(/\r?\n/)) { const m = z.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^"|"$/g, ""); } } catch (e) {}
const APP = JSON.parse(fs.readFileSync(path.join(HIER, process.env.WN_APP || "app.json"), "utf8"));
const DATEN = path.resolve(HIER, process.env.WN_DATEN || "data");
const db = new DatabaseSync(path.join(DATEN, APP.datenbank || "app.db"), { readOnly: true });
const stempel = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const ziel = path.join(DATEN, "training", stempel); fs.mkdirSync(path.join(ziel, "bilder"), { recursive: true });

const PROMPT = "<image>Lies diesen deutschen Kassenbon bzw. diese Rechnung. Antworte nur mit JSON: Händler, Datum (YYYY-MM-DD), Gesamtbetrag brutto, Kategorie und alle Positionen mit Text, Betrag brutto und privat=true bei privaten Artikeln (z. B. Lebensmittel, Süßigkeiten, Getränke, Zigaretten).";
const zeilen = []; let ohneBild = 0;
for (const row of db.prepare("SELECT col, id, data FROM docs").all()) {
  const col = String(row.col).split("~").pop(); if (col !== "ausgaben" && col !== "belege") continue;
  let d; try { d = JSON.parse(row.data); } catch (e) { continue; }
  if (!d || !d.kiGeprueft || d.storniert) continue;
  const bild = d.belegAsset || d.bildId || (Array.isArray(d.bildIds) && d.bildIds[0]); const quelle = bild && path.join(DATEN, "dateien", String(bild));
  if (!bild || !fs.existsSync(quelle)) { ohneBild++; continue; }
  const P = Array.isArray(d.positionen) ? d.positionen : [];
  const antwort = {
    haendler: d.haendler || null, datum: d.datum || null,
    betrag: d.bonGesamt ?? d.gesamt ?? d.betrag ?? d.brutto ?? null,
    kategorie: d.kategorie || null,
    positionen: P.map(p => ({ text: p.text, betrag: p.betrag ?? p.brutto ?? null, ...(p.privat ? { privat: true } : {}) })),
  };
  const datei = `${col}-${String(row.id).replace(/[^a-zA-Z0-9_-]/g, "_")}.jpg`;
  fs.copyFileSync(quelle, path.join(ziel, "bilder", datei));
  zeilen.push(JSON.stringify({ messages: [{ role: "user", content: PROMPT }, { role: "assistant", content: JSON.stringify(antwort) }], images: ["bilder/" + datei] }));
}
fs.writeFileSync(path.join(ziel, "train.jsonl"), zeilen.join("\n") + "\n");
fs.writeFileSync(path.join(ziel, "dataset_info.json"), JSON.stringify({ belege: { file_name: "train.jsonl", formatting: "sharegpt", columns: { messages: "messages", images: "images" }, tags: { role_tag: "role", content_tag: "content", user_tag: "user", assistant_tag: "assistant" } } }, null, 2));
console.log(`${zeilen.length} Trainings-Beispiele geschrieben nach ${ziel}${ohneBild ? ` (${ohneBild} ohne Foto übersprungen)` : ""}`);
console.log(zeilen.length >= 300 ? "Genug Beispiele zum Nachtrainieren – Claude Bescheid geben." : `Für ein gutes Nachtrainieren werden ca. 300 gebraucht – noch ${300 - zeilen.length}.`);
