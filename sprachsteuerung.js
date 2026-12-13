/* JoumHome – Sprachsteuerung
   1) Diktieren im Browser (Web Speech API), wenn Claudes Diktat fehlt (z. B. GitHub, Safari).
   2) Mikrofon-Knopf „Sprechen“: Satz sagen → App erkennt die Aktion und SPEICHERT automatisch
      (Verstoß, Schaden, Ausgabe, Zählerstand, Mieteingang, Aushang, Garten; Mieter: auch Anfragen
      wie Bescheinigung, Stellplatz, Ratenzahlung, Zwischenzähler). 10 Sekunden „Rückgängig“.
      Fehlt etwas Wichtiges, bleibt das Formular offen und die App fragt nur danach.
      Verträge und Kündigungen werden vorbereitet (Unterschrift nötig).
   Mit Claude-KI wird der Satz von der KI verstanden, sonst über eingebaute Wortregeln. */
(function(){
  /* ---------- 1) Browser-Diktat ---------- */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var LANGMAP = { de:"de-DE", en:"en-US", tr:"tr-TR", ar:"ar-SA", ru:"ru-RU", pl:"pl-PL", uk:"uk-UA", ro:"ro-RO", it:"it-IT", fr:"fr-FR", es:"es-ES", hr:"hr-HR", sr:"sr-RS", bg:"bg-BG", el:"el-GR", fa:"fa-IR", ku:"tr-TR", hi:"hi-IN" };
  if (SR){
    var rec = null, on = false, FIN = [], PAR = [], STA = [];
    window.__webDict = {
      web: true,
      active: function(){ return on; },
      onFinal: function(f){ FIN.push(f); }, onPartial: function(f){ PAR.push(f); }, onState: function(f){ STA.push(f); },
      start: function(opts){ return new Promise(function(res, rej){
        try {
          if (rec){ try { rec.abort(); } catch(e){} }
          rec = new SR();
          var L = (opts && opts.language) || document.documentElement.lang || "de";
          rec.lang = LANGMAP[L] || L; rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
          var started = false, prevFin = "";
          rec.onstart = function(){ started = true; on = true; STA.forEach(function(f){ f({ state: "listening" }); }); res(); };
          rec.onresult = function(e){ var interim = "";
            for (var i = e.resultIndex; i < e.results.length; i++){ var r = e.results[i];
              if (r.isFinal){ var t = r[0].transcript.trim(); if (!t) continue;
                /* Android liefert oft den ganzen Satz immer wieder („wie“, „wie ist“, „wie ist die …“) – nur das Neue anhängen (13.12.2026) */
                var tl = t.toLowerCase(), pl = prevFin.toLowerCase(), neu = t;
                if (pl && tl.indexOf(pl) === 0) neu = t.slice(prevFin.length).trim();
                else if (pl && pl.indexOf(tl) === 0) neu = "";
                prevFin = (pl && tl.indexOf(pl) === 0) || !pl || pl.indexOf(tl) !== 0 ? t : prevFin;
                if (neu) FIN.forEach(function(f){ f({ text: neu + " " }); }); }
              else interim += r[0].transcript; }
            PAR.forEach(function(f){ f({ text: interim }); }); };
          rec.onerror = function(e){ var c = (e.error === "not-allowed" || e.error === "service-not-allowed") ? "not_granted" : (e.error === "no-speech" || e.error === "aborted") ? "stopped" : "unavailable"; if (!started) rej({ code: c }); };
          rec.onend = function(){ on = false; PAR.forEach(function(f){ f({ text: "" }); }); STA.forEach(function(f){ f({ state: "idle" }); }); };
          rec.start();
        } catch(e){ rej({ code: "unavailable" }); }
      }); },
      stop: function(){ try { if (rec) rec.stop(); } catch(e){} return Promise.resolve(); }
    };
  }

  /* ---------- 2) Sprachbefehle ---------- */
  var low = function(s){ return String(s || "").toLowerCase().replace(/ß/g, "ss").normalize("NFC"); };
  var cap = function(s){ s = String(s || "").trim(); return s ? s[0].toUpperCase() + s.slice(1) : s; };
  var has = function(t, re){ return re.test(t); };

  function wohnungen(){ return list("wohnungen").map(function(w){ var o = st.data.objekte[w.objektId] || {}; var m = mieterOf(w.id); return { w: w, o: o, m: m }; }); }

  function findeWohnung(t){
    var best = null, bestS = 0, objOnly = null, objS = 0;
    var lageTok = [
      [/\b(eg|erdgeschoss|parterre)\b/, /eg|erdgeschoss|parterre/],
      [/\b(1\.? ?og|erste[nrs]? (stock|etage|og|obergeschoss)|1\. stock|ersten stock)\b/, /1\.? ?og|1\. ?stock|erste/],
      [/\b(2\.? ?og|zweite[nrs]? (stock|etage|og|obergeschoss)|2\. stock)\b/, /2\.? ?og|2\. ?stock|zweite/],
      [/\b(3\.? ?og|dritte[nrs]? (stock|etage|og|obergeschoss)|3\. stock)\b/, /3\.? ?og|3\. ?stock|dritte/],
      [/\b(dg|dachgeschoss|dach)\b/, /dg|dach/],
      [/\b(ug|keller|souterrain|untergeschoss)\b/, /ug|keller|souterrain/],
      [/\blinks\b/, /links/], [/\brechts\b/, /rechts/], [/\bmitte\b/, /mitte/]
    ];
    wohnungen().forEach(function(x){
      var s = 0, os = 0;
      if (x.m && x.m.name) low(x.m.name).split(/[\s\-]+/).forEach(function(p){ if (p.length >= 3 && new RegExp("\\b" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(t)) s += 6; });
      var on = low((x.o.name || "") + " " + (x.o.adresse || ""));
      on.split(/[\s,]+/).forEach(function(p){ if (p.length >= 4 && !/^(str|strasse|weg|platz|allee)$/.test(p) && t.indexOf(p) >= 0) os += 2; });
      var hn = (x.o.name || "").match(/\d+/); if (hn && os && new RegExp("\\b" + hn[0] + "\\b").test(t)) os += 1;
      var lg = low(x.w.lage || "");
      lageTok.forEach(function(p){ if (p[0].test(t) && p[1].test(lg)) s += 3; });
      s += os;
      if (s > bestS){ bestS = s; best = x; }
      if (os > objS){ objS = os; objOnly = x.o; }
    });
    var r = {};
    if (best && bestS >= 3){ r.wohnungId = best.w.id; r.objektId = best.w.objektId; }
    else if (objOnly){ r.objektId = objOnly.id; }
    var objs = list("objekte"); if (!r.objektId && objs.length === 1) r.objektId = objs[0].id;
    return r;
  }

  function zahl(t){ var m = t.match(/(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/); if (!m) return null; return Number(m[1].replace(/\./g, "") + (m[2] ? "." + m[2] : "")); }
  function betrag(t){ var m = t.match(/(\d{1,3}(?:\.\d{3})+|\d+)(?:[,.](\d{1,2}))?\s*(€|euro|eur\b)/); if (m) return Number(m[1].replace(/\./g, "") + (m[2] ? "." + m[2] : "")); return null; }
  function verstossArt(t){
    var R = [[/bio|essensrest|kompost/, "Biomüll in Restmüll"], [/gelb/, "Falsches in Gelber Tonne"], [/papier|karton|pappe/, "Papiertonne falsch befüllt"], [/glas|flasche/, "Glas falsch entsorgt"],
      [/sperrm|matratze|sofa|möbel/, "Sperrmüll abgestellt"], [/neben (der|die) tonne|neben den tonnen/, "Müll neben der Tonne"], [/kehrwoche|treppe (nicht )?(geputzt|gereinigt)|nicht geputzt/, "Kehrwoche nicht erledigt"],
      [/garten/, "Garten nicht gepflegt"], [/treppenhaus|keller|zugestellt|fahrrad|kinderwagen|flur/, "Treppenhaus/Keller zugestellt"], [/ruhe|lärm|laut|musik|party|nachts|bohren/, "Ruhezeiten nicht eingehalten"]];
    for (var i = 0; i < R.length; i++) if (R[i][0].test(t)) return R[i][1];
    return "Sonstiges";
  }
  function zaehlerArt(t){ if (/warm/.test(t) && /wasser/.test(t)) return "Wasser warm"; if (/wasser/.test(t)) return "Wasser kalt"; if (/gas/.test(t)) return "Gas"; if (/wärmemenge|waermemenge/.test(t)) return "Wärmemenge"; if (/heiz/.test(t)) return "Heizung (Heizkostenverteiler)"; if (/strom/.test(t)) return "Strom"; return ""; }
  function kategorie(t){
    var R = [[/heiz|öl|oel|pellet|brennstoff/, "Heizung/Brennstoff"], [/wasser|abwasser/, "Wasser/Abwasser"], [/strom/, "Strom (Allgemein)"], [/müllabfuhr|abfall/, "Müllabfuhr"], [/grundsteuer/, "Grundsteuer"], [/versicherung/, "Versicherung"],
      [/hausmeister|reinigung|putz/, "Hausmeister/Reinigung"], [/garten|hecke|rasen/, "Gartenpflege"], [/schornstein|wartung/, "Schornsteinfeger/Wartung"], [/handwerker|reparatur|klempner|elektriker|monteur/, "Reparatur/Handwerker"],
      [/baumarkt|obi|hornbach|bauhaus|toom|hagebau|material|farbe|silikon|schraube|dichtung|werkzeug/, "Material/Baumarkt"], [/möbel|moebel|ikea|küche|kueche|lampe|ausstattung|waschmaschine|kühlschrank/, "Möbel/Ausstattung"], [/anwalt|gericht/, "Rechtsanwalt/Gericht"]];
    for (var i = 0; i < R.length; i++) if (R[i][0].test(t)) return R[i][1];
    return "Sonstiges";
  }
  function haendler(orig){ var m = orig.match(/\bbei (?:der |dem |den )?([A-ZÄÖÜ][\wäöüß&\-]+(?: [A-ZÄÖÜ][\wäöüß&\-]+)?)/); return m ? m[1] : ""; }
  function datum(t){
    var d = new Date(); d.setHours(12, 0, 0, 0);
    var iso = function(x){ return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
    if (/übermorgen|uebermorgen/.test(t)){ d.setDate(d.getDate() + 2); return iso(d); }
    if (/morgen/.test(t)){ d.setDate(d.getDate() + 1); return iso(d); }
    if (/heute/.test(t)) return iso(d);
    var tage = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
    for (var i = 0; i < 7; i++) if (new RegExp("\\b" + tage[i]).test(t)){ var diff = (i - d.getDay() + 7) % 7 || 7; d.setDate(d.getDate() + diff); return iso(d); }
    var m = t.match(/\b(\d{1,2})\.\s?(\d{1,2})\.?(\d{2,4})?/);
    if (m){ var y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : d.getFullYear(); var x = new Date(y, Number(m[2]) - 1, Number(m[1]), 12); if (!m[3] && x < d) x.setFullYear(y + 1); return iso(x); }
    return "";
  }
  function zeiten(t){ var m = t.match(/(?:von|ab)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr)?\s*(?:bis)\s*(\d{1,2})(?:[:.](\d{2}))?/); if (!m) return {}; var f = function(h, mi){ return String(h).padStart(2, "0") + ":" + (mi || "00"); }; return { von: f(m[1], m[2]), bis: f(m[3], m[4]) }; }

  var NAV = [[/finanz|geld|steuer|einnahme|ausgabenübersicht/, "geld", "Finanzen"], [/häuser|haeuser|wohnungen|objekte|mieterliste|alle mieter/, "haeuser", "Häuser"], [/aufträge|auftraege|handwerker/, "hw", "Aufträge"],
    [/tickets|meldungen|schäden|schaeden|verstösse|verstoesse/, "tickets", "Tickets"], [/gemeinschaft|schwarze[sn]? brett|aushänge/, "gemein", "Gemeinschaft"], [/start|übersicht|uebersicht|home/, "start", "Start"]];

  function regeln(orig){
    var t = low(orig), tenant = isTenant();
    var prio = /dringend|sofort|notfall|eilig|schnell/.test(t) ? "Dringend" : "Normal";
    var W = tenant ? {} : findeWohnung(t);
    var navigiere = /^(öffne|oeffne|zeig|zeige|geh|gehe|wechsel|wechsle|bring mich|zu den|zur|zum)\b/.test(t) || /\b(öffnen|oeffnen|anzeigen|zeigen)\b\s*$/.test(t);
    if (navigiere && !tenant){ for (var i = 0; i < NAV.length; i++) if (NAV[i][0].test(t)) return { aktion: "bereich", tab: NAV[i][1], name: NAV[i][2] }; }
    if (tenant){
      if (/mietbescheinigung|bescheinigung.*(jobcenter|wohngeld|amt)/.test(t)) return { aktion: "anfrage", art: "mietbesch", text: cap(orig) };
      if (/wohnungsgeber|meldebescheinigung|bürgeramt|buergeramt|ummelden/.test(t)) return { aktion: "anfrage", art: "wgb", text: cap(orig) };
      if (/(stellplatz|parkplatz|garage|carport|tiefgarage)/.test(t) && /(miet|brauch|möcht|moecht|hätte|haette|will|suche|anfrag)/.test(t)) return { aktion: "stellplatz", sArt: /tiefgarage/.test(t) ? "Tiefgaragenstellplatz" : /carport/.test(t) ? "Carport" : /garage/.test(t) ? "Garage" : "Außenstellplatz", text: cap(orig) };
      if (/ratenzahlung|in raten|raten zahlen|ratenweise/.test(t)) return { aktion: "rate", rate: betrag(t) || zahl(t), text: cap(orig) };
      if (/zwischenzähler|zwischenzaehler/.test(t)) return { aktion: "verbrauch", medium: /wasser/.test(t) && /strom/.test(t) ? "Strom und Wasser" : /wasser/.test(t) ? "Wasser (kalt und warm)" : "Strom" };
      if (/kündig|kuendig/.test(t)) return { aktion: "kuendigung" };
    } else if (/(vertrag|vereinbarung|bescheinigung|vollmacht|selbstauskunft|kündigung|kuendigung|aufhebung|bestätigung|bestaetigung)/.test(t) && /(mach|erstell|schreib|vorbereit|neu|brauch|für|fuer|aufsetz)/.test(t)){
      var TPLR = [[/mietbescheinigung/, "mietbesch"], [/wohnungsgeber/, "wgb"], [/selbstauskunft/, "selbst"], [/vollmacht/, "vollm"], [/aufhebung/, "aufheb"], [/ratenzahlung|raten/, "rate"], [/zwischenzähler|zwischenzaehler|strom.*wasser/, "verbrauch"], [/stellplatz|garage|parkplatz|carport/, "stell"], [/hausmeister|reinigung/, "dienst"], [/handwerker|werkvertrag/, "hwauftrag"], [/anwalt|mandat/, "anwalt"], [/whatsapp|datenschutz|einwilligung/, "dsgvo"], [/mietvertrag/, "miet"]];
      for (var q = 0; q < TPLR.length; q++) if (TPLR[q][0].test(t) && typeof VTPL === "object" && VTPL[TPLR[q][1]]) return Object.assign({ aktion: "vertrag", tpl: TPLR[q][1] }, W);
    }
    if (/miete/.test(t) && /(bezahlt|gezahlt|eingegangen|überwiesen|ueberwiesen|erhalten|mieteingang)/.test(t) && !tenant) return Object.assign({ aktion: "mieteingang", bezahlt: betrag(t) || zahl(t) }, W);
    if (/zählerstand|zaehlerstand|zähler|zaehler/.test(t)){ var n = t.match(/(?:stand|steht auf|bei|ist)\s*(\d[\d.,]*)/); var stand = n ? Number(n[1].replace(/\.(?=\d{3})/g, "").replace(",", ".")) : zahl(t.replace(/\b\d{1,2}\.\s?og\b/g, "")); return Object.assign({ aktion: "zaehler", art: zaehlerArt(t), stand: stand }, W); }
    if (/versto(ss|ß)|hausordnung|biomüll|biomuell|restmüll|tonne|ruhezeit|lärm|laerm|zu laut|sperrmüll|zugestellt|kehrwoche (nicht|wieder)|nicht geputzt|müll (im|in|neben)/.test(t)) return Object.assign({ aktion: "verstoss", art: verstossArt(t), prio: prio, text: cap(orig) }, W);
    if (/schaden|kaputt|defekt|tropft|undicht|leck|läuft aus|funktioniert nicht|geht nicht|schimmel|verstopft|zerbrochen|gebrochen|riss|klemmt|kein warmwasser|keine heizung|kalt bleibt|bleibt kalt|wird nicht warm|nicht warm|ist kalt|keine heizung|kein strom|kein licht|heizung (ist |bleibt )?(kalt|aus)|ausgefallen|wasserschaden/.test(t)) return Object.assign({ aktion: "schaden", prio: prio, text: cap(orig) }, W);
    if (/aushang|schwarze[sn]? brett|zu verschenken|verschenke|verkaufe|zu verkaufen|suche |gesucht/.test(t)){ var art = /verschenk/.test(t) ? "Zu verschenken" : /verkauf/.test(t) ? "Zu verkaufen" : /such/.test(t) ? "Gesucht" : /feier|geburtstag|party/.test(t) ? "Feier / Geburtstag" : (tenant ? "Sonstiges" : "Info vom Vermieter"); var tx = orig.replace(/^.*?(aushang|schwarze[sn]? brett)\s*(:|mit|erstellen|machen)?\s*/i, ""); return Object.assign({ aktion: "aushang", art: art, text: cap(tx || orig), preis: betrag(t) }, W); }
    if (/garten/.test(t) && /(reserv|buchen|grill|feier|nutzen)/.test(t)){ var z = zeiten(t); return Object.assign({ aktion: "garten", datum: datum(t), von: z.von, bis: z.bis, anlass: /geburtstag/.test(t) ? "Geburtstag" : /grill/.test(t) ? "Grillen" : "" }, W); }
    if (!tenant && (/ausgabe|gekauft|kassenbon|beleg|rechnung|bezahlt|gezahlt|kosten/.test(t) || betrag(t) != null)){ return Object.assign({ aktion: "ausgabe", betrag: betrag(t) || zahl(t), kategorie: kategorie(t), haendler: haendler(orig), text: cap(orig) }, W); }
    if (!tenant){ for (var j = 0; j < NAV.length; j++) if (NAV[j][0].test(t) && t.split(/\s+/).length <= 4) return { aktion: "bereich", tab: NAV[j][1], name: NAV[j][2] }; }
    return { aktion: "unklar" };
  }

  async function perKi(orig){
    if (!st.sample) return null;
    try { if (typeof nutzen === "function" && !(await nutzen("ki"))) return null; } catch(e){ return null; }
    var tenant = isTenant();
    var ws = tenant ? "" : wohnungen().map(function(x){ return x.w.id + " = " + (x.o.name || x.w.objektId) + ", " + (x.w.lage || "") + (x.m ? ", Mieter " + x.m.name : ", leer"); }).join("\n");
    var ob = tenant ? "" : list("objekte").map(function(o){ return o.id + " = " + (o.name || "") + (o.adresse ? " (" + o.adresse + ")" : ""); }).join("\n");
    var aktionen = tenant
      ? 'schaden {text, prio}; verstoss {art, text}; zaehler {art, stand}; aushang {art, text, preis}; garten {datum, von, bis, anlass}; anfrage {art: mietbesch|wgb, text}; stellplatz {sArt: Außenstellplatz|Tiefgaragenstellplatz|Garage|Carport, beginn, kennz, text}; rate {rate, ersteRate, text}; verbrauch {medium: Strom|Wasser (kalt und warm)|Strom und Wasser}; kuendigung {}; unklar {}'
      : 'verstoss {wohnungId, art, prio, text}; schaden {wohnungId, prio, text}; ausgabe {objektId, wohnungId, betrag, kategorie, haendler, text}; zaehler {wohnungId, art, stand}; mieteingang {wohnungId, bezahlt}; aushang {objektId, art, text, preis}; garten {objektId, wohnungId, datum, von, bis, anlass}; vertrag {tpl, wohnungId} (tpl genau eins von: ' + (typeof VTPL === "object" ? Object.keys(VTPL).map(function(k){ return k + "=" + VTPL[k].t; }).join(", ") : "") + '); bereich {tab} (tab: start|haeuser|hw|geld|tickets|gemein); unklar {}';
    var p = "Du übersetzt einen gesprochenen Satz in eine Aktion der Vermieter-App JoumHome. Antworte NUR mit einem JSON-Objekt, ohne weiteren Text.\n"
      + "Heute ist " + today() + ". Rolle: " + (tenant ? "Mieter" : "Vermieter") + ".\n"
      + "Aktionen mit Feldern: " + aktionen + "\n"
      + "Pflicht: Feld \"aktion\". Datum als JJJJ-MM-TT, Zeiten als HH:MM, Beträge als Zahl. prio: Normal|Dringend. text = kurze, saubere Beschreibung auf Deutsch.\n"
      + "art bei verstoss genau eins von: " + VERSTOSS.join(" | ") + "\n"
      + "art bei zaehler genau eins von: " + ZAEHLER.join(" | ") + "\n"
      + "kategorie bei ausgabe genau eins von: " + KAT.join(" | ") + "\n"
      + "art bei aushang genau eins von: " + BRETT_ART.join(" | ") + "\n"
      + (tenant ? "" : "Wohnungen (id = Haus, Lage, Mieter):\n" + ws + "\nHäuser:\n" + ob + "\nNimm nur IDs aus diesen Listen; wenn unklar, Feld weglassen.\n")
      + "Satz: \"" + orig.replace(/"/g, "'") + "\"";
    try {
      var r = await st.sample([{ role: "user", content: p }], { cache: false });
      var m = String(r && r.text || "").match(/\{[\s\S]*\}/); if (!m) return null;
      var a = JSON.parse(m[0]); if (!a || !a.aktion) return null;
      if (a.wohnungId && !st.data.wohnungen[a.wohnungId]) delete a.wohnungId;
      if (a.objektId && !st.data.objekte[a.objektId]) delete a.objektId;
      if (a.wohnungId && !a.objektId) a.objektId = st.data.wohnungen[a.wohnungId].objektId;
      return a;
    } catch(e){ console.warn("KI-Sprachbefehl", e); return null; }
  }

  var HINWEIS = '<div class="note info" style="margin-bottom:8px">🎤 Per Sprache ausgefüllt – bitte kurz prüfen und dann speichern.</div>';
  function banner(){ var sh = document.getElementById("sheet"); var f = sh && sh.querySelector(".fields"); if (f) f.insertAdjacentHTML("beforebegin", HINWEIS); }
  function setM(k, v){ if (v == null || v === "") return; var el = document.getElementById("m_" + k); if (!el) return; if (el.type === "checkbox") el.checked = !!v; else el.value = v; }
  var clean = function(o){ var r = {}; for (var k in o) if (o[k] != null && o[k] !== "") r[k] = o[k]; return r; };

  /* ---- automatisch speichern + Rückgängig ---- */
  var NEED = {
    verstoss: ["wohnungId", "art"], schaden: ["wohnungId", "text"], ausgabe: ["betrag", "objektId", "kategorie"], zaehler: ["wohnungId", "stand", "art"],
    mieteingang: ["wohnungId", "bezahlt"], aushang: ["objektId", "text", "art"], garten: ["objektId", "wohnungId", "datum", "von", "bis"]
  };
  var NEED_M = { schaden: ["text"], verstoss: ["art"], zaehler: ["art", "stand"], brett: ["art", "text"], garten: ["datum", "von", "bis"], anfrage: ["art"], vstell: ["sArt"], vrate: ["rate"], vverbr: ["medium"] };
  var NAMEN = { wohnungId: "die Wohnung", objektId: "das Haus", text: "die Beschreibung", art: "die Art", betrag: "den Betrag", kategorie: "die Kategorie", stand: "den Zählerstand", bezahlt: "den Betrag", datum: "das Datum", von: "die Uhrzeit von", bis: "die Uhrzeit bis", rate: "die Monatsrate", sArt: "Stellplatz oder Garage", medium: "Strom oder Wasser" };
  var TITEL = { verstoesse: "Verstoß", schaeden: "Schaden", ausgaben: "Ausgabe", zaehler: "Zählerstand", zahlungen: "Mieteingang", brett: "Aushang", garten: "Garten-Reservierung" };
  var undoT = null;
  function undoBar(text, undoFn){
    var u = document.getElementById("vcUndo"); if (!u){ u = document.createElement("div"); u.id = "vcUndo"; document.body.appendChild(u); }
    var left = 10; clearInterval(undoT);
    function draw(){ u.innerHTML = '<span>✓ ' + esc(text) + '</span><button type="button" id="vcUndoB">Rückgängig (' + left + ')</button>'; var bb = document.getElementById("vcUndoB"); if (bb) bb.onclick = async function(){ clearInterval(undoT); u.classList.remove("show"); try { await undoFn(); toast("Rückgängig gemacht"); } catch(e){ toast("Rückgängig nicht mehr möglich"); } }; }
    draw(); u.classList.add("show");
    undoT = setInterval(function(){ left--; if (left <= 0){ clearInterval(undoT); u.classList.remove("show"); return; } draw(); }, 1000);
  }
  function sprich(msg){ toast(msg); try { if (st.tts && st.speakHints !== false) say(msg); } catch(e){} }
  var warte = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };

  async function ausfuehren(a){
    var tenant = isTenant(), msg = "";
    if (a.aktion === "bereich"){ closeSheet(); ACT.tab({ tab: a.tab }); toast((a.name || "Bereich") + " geöffnet"); return true; }
    if (tenant){
      if (a.aktion === "kuendigung"){ closeSheet(); if (typeof openMKuend === "function") openMKuend(); sprich("Die Kündigung braucht deine Unterschrift. Bitte Formular prüfen und unterschreiben."); return true; }
      var map = { schaden: "schaden", verstoss: "verstoss", zaehler: "zaehler", aushang: "brett", garten: "garten", anfrage: "anfrage", stellplatz: "vstell", rate: "vrate", verbrauch: "vverbr" };
      var typ = map[a.aktion]; if (!typ) return false;
      openMForm(typ); banner();
      if (typ === "schaden"){ setM("text", a.text); setM("dringend", a.prio === "Dringend"); }
      if (typ === "verstoss"){ setM("art", a.art); setM("text", a.text); }
      if (typ === "zaehler"){ setM("art", a.art); setM("stand", a.stand); }
      if (typ === "brett"){ setM("art", a.art === "Info vom Vermieter" ? "Sonstiges" : a.art); setM("text", a.text); setM("preis", a.preis); }
      if (typ === "garten"){ setM("datum", a.datum); setM("von", a.von); setM("bis", a.bis); setM("anlass", a.anlass); }
      if (typ === "anfrage"){ setM("art", a.art); setM("text", a.text && a.text.length < 120 ? a.text : ""); }
      if (typ === "vstell"){ setM("sArt", a.sArt); setM("beginn", a.beginn); setM("kennz", a.kennz); }
      if (typ === "vrate"){ setM("rate", a.rate); setM("ersteRate", a.ersteRate); setM("text", a.text); }
      if (typ === "vverbr"){ setM("medium", a.medium); }
      var vals = { text: a.text, art: a.art, stand: a.stand, datum: a.datum, von: a.von, bis: a.bis, sArt: a.sArt, rate: a.rate, medium: a.medium };
      if (typ === "brett" && !vals.art) vals.art = "Sonstiges";
      var fehltM = (NEED_M[typ] || []).filter(function(k){ var el = document.getElementById("m_" + k); return vals[k] == null || vals[k] === "" || (el && !el.value); });
      if (fehltM.length || st.preview){ sprich(st.preview ? "Vorschau – es wird nichts gesendet." : "Bitte noch " + fehltM.map(function(k){ return NAMEN[k] || k; }).join(" und ") + " ergänzen, dann senden."); return true; }
      window.__jhLastM = null; window.__jhVoice = true;
      var sb = document.getElementById("mSend"); if (sb) sb.click();
      for (var i = 0; i < 40 && !window.__jhLastM && document.getElementById("mSend"); i++) await warte(200);
      window.__jhVoice = false;
      var mid = window.__jhLastM;
      if (mid){
        var tt = MFORM[typ] ? MFORM[typ].t : "Meldung";
        undoBar(tt + " gesendet", async function(){ var cur = st.ein || {}; var it = (cur.items || []).find(function(x){ return x.id === mid; }); var p = pm(); if (!it || (p && p.done && p.done[mid])) throw new Error("schon übernommen"); await einSave({ items: (cur.items || []).filter(function(x){ return x.id !== mid; }) }); render(); });
        try { if (st.tts && st.speakHints !== false) say(tt + " gesendet."); } catch(e){}
      }
      return true;
    }
    var w = a.wohnungId && st.data.wohnungen[a.wohnungId]; if (w && !a.objektId) a.objektId = w.objektId;
    if (a.aktion === "vertrag"){
      closeSheet(); var m0 = a.wohnungId ? mieterOf(a.wohnungId) : null;
      openVertrag(a.tpl, clean({ wohnungId: a.wohnungId, mieterId: m0 && m0.id }));
      var T0 = VTPL[a.tpl], fehltV = [];
      try { fehltV = T0.f.filter(function(f){ return f.req && (VF.v[f.k] == null || VF.v[f.k] === ""); }).map(function(f){ return f.l; }); } catch(e){}
      if (!fehltV.length && typeof vertragVorschau === "function"){ vertragVorschau(); sprich(T0.t + " ist fertig. Bitte die Übersicht prüfen und unterschreiben – oder an die Mieter-App senden."); }
      else sprich(T0.t + " vorbereitet. Bitte noch " + fehltV.join(", ") + " eintragen.");
      return true;
    }
    if (a.aktion === "ausgabe" && !a.__neu && (a.betrag == null || a.betrag === "") && a.text){ var vh = vbSuche(a.text); if (vh.length){ closeSheet(); vbZeigen(a.text, vh); return true; } }
    var col = null;
    if (a.aktion === "verstoss"){ col = "verstoesse"; openForm(col, null, clean({ wohnungId: a.wohnungId, art: a.art || "Sonstiges", prio: a.prio, notiz: a.text, quelle: "Selbst festgestellt" })); }
    else if (a.aktion === "schaden"){ col = "schaeden"; openForm(col, null, clean({ wohnungId: a.wohnungId, beschreibung: a.text, prio: a.prio })); }
    else if (a.aktion === "ausgabe"){ col = "ausgaben"; openForm(col, null, clean({ betrag: a.betrag, objektId: a.objektId, wohnungId: a.wohnungId, kategorie: a.kategorie, haendler: a.haendler, beschreibung: a.text })); }
    else if (a.aktion === "zaehler"){ col = "zaehler"; openForm(col, null, clean({ wohnungId: a.wohnungId, art: a.art, stand: a.stand })); }
    else if (a.aktion === "mieteingang"){ col = "zahlungen"; openForm(col, null, clean({ wohnungId: a.wohnungId, bezahlt: a.bezahlt, eingang: today(), monat: curYm() })); }
    else if (a.aktion === "aushang"){ col = "brett"; openForm(col, null, clean({ objektId: a.objektId, art: a.art, text: a.text, preis: a.preis })); }
    else if (a.aktion === "garten"){ col = "garten"; openForm(col, null, clean({ objektId: a.objektId, wohnungId: a.wohnungId, datum: a.datum, von: a.von, bis: a.bis, anlass: a.anlass })); }
    else return false;
    banner();
    if (a.aktion === "verstoss" && !a.art) a.art = "Sonstiges";
    if (a.aktion === "aushang" && !a.art) a.art = "Info vom Vermieter";
    if (a.aktion === "ausgabe" && !a.kategorie) a.kategorie = "Sonstiges";
    var fehlt = (NEED[a.aktion] || []).filter(function(k){ return a[k] == null || a[k] === ""; });
    if (fehlt.length){ sprich("Bitte noch " + fehlt.map(function(k){ return NAMEN[k] || k; }).join(" und ") + " auswählen, dann speichern."); return true; }
    window.__jhLast = null;
    await saveForm();
    var L = window.__jhLast;
    if (!L || L.col !== col){ sprich("Bitte das Formular noch ergänzen und speichern."); return true; }
    var d = st.data[col] && st.data[col][L.id];
    var tx = TITEL[col] + (L.nr ? " #" + L.nr : "") + " gespeichert" + (a.wohnungId ? " · " + wohnFull(a.wohnungId) : (a.objektId ? " · " + objName(a.objektId) : ""));
    undoBar(tx, async function(){ await st.db.collection(L.col).doc(L.id).delete(); closeSheet(); render(); });
    try { if (st.tts && st.speakHints !== false) say(TITEL[col] + " gespeichert."); } catch(e){}
    return true;
  }

  function beispiele(){
    return isTenant()
      ? ["Die Heizung im Bad bleibt kalt, dringend", "Biomüll war wieder im Restmüll", "Mein Stromzähler steht auf 12345", "Ich brauche eine Mietbescheinigung fürs Jobcenter", "Ich möchte einen Stellplatz mieten", "Garten reservieren am Samstag von 14 bis 18 Uhr"]
      : ["Verstoß Musterstraße 1 EG links: Biomüll im Restmüll", "Schaden bei Demir, Wasserhahn tropft", "Ausgabe 84,90 Euro bei Obi für Silikon", "Zählerstand Strom 1. OG 12345", "Miete von Mustermann 830 Euro bezahlt", "Mietbescheinigung für EG erstellen", "Öffne Finanzen"];
  }

  function vorlesenAn(){ try { return localStorage.getItem("jh_vc_vorlesen") !== "0"; } catch(e){ return true; } }
  function sheetHtml(){
    var micOk = !!st.dict;
    var vor = vorlesenAn();
    return '<div class="spread"><h2>🎙 Ansage</h2><button class="btn sm ghost" data-act="close">Schließen</button></div>'
      + '<div class="row" style="justify-content:space-between;align-items:center;margin:2px 0 6px"><span class="small">' + (st.tts ? "Antworten vorlesen" : "Vorlesen geht in der Claude-App nicht") + '</span>' + (st.tts ? '<button class="btn sm' + (vor ? ' pri' : '') + '" data-act="vcVorlesen">' + (vor ? "🔊 An" : "🔇 Aus") + '</button>' : '<button class="btn sm" data-act="vcTtsHilfe">Lösung</button>') + '</div>'
      + '<div class="small">' + (micOk ? "Sag einfach, was passiert ist. Ich speichere es automatisch – 10 Sekunden lang kannst du es rückgängig machen. Verträge bereite ich vor." : "Spracheingabe ist in diesem Browser nicht verfügbar (am besten Chrome, Edge oder Safari). Du kannst den Satz aber hier eintippen.") + '</div>'
      + (micOk ? '<div style="display:flex;justify-content:center;margin:14px 0 6px"><button type="button" class="mic vc-big" data-act="vcMic" data-target="vcTxt" aria-label="Sprechen">' + MIC_SVG + '</button></div>' : "")
      + '<div class="small mic-live" id="vcTxt_live" style="text-align:center;min-height:18px"></div>'
      + '<div class="field full"><textarea id="vcTxt" class="fx" rows="2" placeholder="z. B. ' + esc(beispiele()[0]) + '"></textarea></div>'
      + '<div class="row end"><button class="btn pri" data-act="vcGo" id="vcGoBtn">Ausführen</button></div>'
      + '<div id="vcOut"></div>'
      + '<div class="small" style="margin-top:6px">Beispiele:</div><div class="chips">' + beispiele().map(function(b){ return '<button data-act="vcEx" data-q="' + esc(b) + '">' + esc(b) + '</button>'; }).join("") + '</div>';
  }

  var watch = null, warAktiv = false;
  function oeffnen(){
    openSheet(sheetHtml());
    var ta = document.getElementById("vcTxt");
    if (ta) ta.addEventListener("keydown", function(e){ if (e.key === "Enter" && !e.shiftKey){ e.preventDefault(); los(); } });
    clearInterval(watch); warAktiv = false;
    watch = setInterval(function(){
      var t = document.getElementById("vcTxt"); if (!t){ clearInterval(watch); if (warAktiv && st.dict && st.dict.active()) st.dict.stop().catch(function(){}); return; }
      var a = !!(st.dict && st.dict.active());
      var b = document.querySelector(".vc-big"); if (b) b.classList.toggle("rec", a);
      if (warAktiv && !a && t.value.trim()) setTimeout(los, 350);
      warAktiv = a;
    }, 300);
    if (st.dict) setTimeout(function(){ micStart("vcTxt"); }, 250);
  }

  var busy = false;

  /* ---------- 3) Quittung per Sprache finden (Finanzamt, Garantie) ---------- */
  var VB_STOP = ("ich habe hab hat haben wir gekauft kauf kaufen gekaufte gekauften angeschafft besorgt eingebaut einbauen lassen zeig zeige zeigen such suche suchen finde finden raussuchen heraussuchen wo ist sind war die der das den dem des ein eine einen einem einer eines "
    + "fuer von vom im in am an auf bei mit und oder zu zum zur quittung quittungen rechnung rechnungen beleg belege bon kassenbon kaufbeleg garantie garantiefall gewaehrleistung finanzamt steuer steuererklaerung reklamation reklamieren "
    + "objekt objekte haus wohnung wohnungen strasse str weg platz allee obergeschoss dachgeschoss erdgeschoss untergeschoss etage stock og dg eg ug keller links rechts mitte erste ersten erster zweite zweiten zweiter dritte dritten dritter "
    + "moechte moechten mochte will wollen haette alle allen alles liste uebersicht anzeigen anzeige gib gibt geben ausspucken spuck spucken welche welchen kosten ausgaben bons belegen gemacht gespeichert sehen nachschauen nachsehen haus haeuser steuerberater "
    + "bitte mal mir mich mein meine meinen meinem neue neuen neu alte alten raus heraus brauche brauch letzte letzten letztes jahr monat woche heute gestern dort da hier wegen fall gerade schon noch auch nur dann was welche welcher wann wie").split(" ");
  function norm(s){ return low(s).replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue"); }
  function vbIntent(orig){
    var t = low(orig);
    if (/gekauft/.test(t) && betrag(t) != null && !/(zeig|such|find|wo (ist|sind|war)|quittung|rechnung|beleg)/.test(t)) return null; // „Farbe für 30 € bei Obi gekauft“ = neue Ausgabe
    if (/(zeig|such|find|wo (ist|sind|war)|raus|brauch|garantie|gewährleistung|gewaehrleistung|reklam|finanzamt|haben|hätte|haette|möcht|moecht|will|wollen|gib|alle|liste|übersicht|uebersicht|anzeig|spuck|steuerberater|welche|was habe ich)/.test(t) && /(quittung|rechnung|beleg|bon\b|bons\b|kassenbon|garantie|gewährleistung|gewaehrleistung|reklam|ausgaben|gekauft)/.test(t)) return "suche";
    return null;
  }
  function vbSuche(orig){
    var t = low(orig), W = findeWohnung(t), stop = {};
    VB_STOP.forEach(function(w){ stop[w] = 1; });
    list("objekte").forEach(function(o){ norm((o.name || "") + " " + (o.adresse || "")).split(/[^a-z0-9]+/).forEach(function(w){ if (w) stop[w] = 1; }); });
    list("mieter").forEach(function(m){ norm(m.name || "").split(/[^a-z0-9]+/).forEach(function(w){ if (w) stop[w] = 1; }); });
    var jahr = (t.match(/\b(20\d\d)\b/) || [])[1];
    var toks = norm(orig).split(/[^a-z0-9]+/).filter(function(w){ return w.length >= 3 && !stop[w] && !/^\d+$/.test(w) && !/^(\d+og|\d+)$/.test(w); });
    var stems = toks.map(function(w){ return w.length >= 6 ? w.slice(0, w.length - 2) : w.length >= 5 ? w.slice(0, w.length - 1) : w; });
    var hits = [];
    list("ausgaben").forEach(function(a){
      if (jahr && String(a.datum || "").slice(0, 4) !== jahr) return;
      var pos = (a.positionen || []).map(function(p){ return p.text || ""; });
      var hayA = norm(pos.join(" | ") + " | " + (a.beschreibung || "")), hayB = norm((a.haendler || "") + " " + (a.notiz || "") + " " + (a.kategorie || ""));
      var s = 0, treffer = "";
      stems.forEach(function(st0){
        var re = new RegExp((st0.length < 4 ? "\\b" : "") + st0.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
        if (re.test(hayA)){ s += 10; if (!treffer){ treffer = pos.find(function(p){ return re.test(norm(p)); }) || a.beschreibung || ""; } }
        else if (re.test(hayB)) s += 6;
      });
      if (stems.length && !s) return;
      if (W.wohnungId && a.wohnungId === W.wohnungId) s += 4; else if (W.wohnungId && a.wohnungId && a.wohnungId !== W.wohnungId) s -= 3;
      if (W.objektId && a.objektId === W.objektId) s += 4; else if (W.objektId && a.objektId && a.objektId !== W.objektId) s -= 4;
      if (!stems.length && !(W.wohnungId && a.wohnungId === W.wohnungId) && !(W.objektId && a.objektId === W.objektId)) return;
      hits.push({ a: a, s: s, treffer: treffer });
    });
    if (W.objektId){ var hO = hits.filter(function(h){ return !h.a.objektId || h.a.objektId === W.objektId; }); if (hO.length) hits = hO; }
    if (W.wohnungId){ var hW = hits.filter(function(h){ return !h.a.wohnungId || h.a.wohnungId === W.wohnungId; }); if (hW.length) hits = hW; }
    if (!stems.length){ hits.sort(function(x, y){ return String(y.a.datum || "").localeCompare(String(x.a.datum || "")); }); return hits.slice(0, 200); } // „alle Belege für Riestestraße“
    hits.sort(function(x, y){ return y.s - x.s || String(y.a.datum || "").localeCompare(String(x.a.datum || "")); });
    return hits.slice(0, 8);
  }
  function plusMon(d, n){ var x = new Date(d + "T12:00:00"); x.setMonth(x.getMonth() + n); return x.toISOString().slice(0, 10); }
  var VB_LAST = "";
  function vbKarte(h){
    var a = h.a, url = a.belegAsset ? assetUrl(a.belegAsset) : "", heute = today();
    var gw = a.datum ? plusMon(a.datum, 24) : null, gwOk = gw && gw >= heute;
    var auf = a.datum ? (Number(a.datum.slice(0, 4)) + 10) + "-12-31" : null;
    var ort = a.wohnungId ? wohnFull(a.wohnungId) : (a.objektId ? objName(a.objektId) + " · ganzes Haus" : "");
    return '<div class="card" style="padding:12px;margin:10px 0"><div style="display:flex;gap:12px;align-items:flex-start">'
      + (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener" style="flex:none"><img src="' + esc(url) + '" alt="Quittung" style="width:70px;height:92px;object-fit:cover;border-radius:10px;background:#fff;border:1px solid var(--line)"></a>'
             : '<div class="small" style="flex:none;width:70px;height:92px;border-radius:10px;border:1px dashed var(--line);display:grid;place-items:center;text-align:center">kein Foto</div>')
      + '<div style="flex:1;min-width:0"><div class="spread"><b>' + esc(a.haendler || a.kategorie || "Ausgabe") + '</b><b class="num">' + esc(eur(a.betrag)) + '</b></div>'
      + '<div class="small">' + esc(a.datum ? fmtDate(a.datum) : "ohne Datum") + (ort ? " · " + esc(ort) : "") + '</div>'
      + (h.treffer ? '<div class="small" style="margin-top:4px">„' + esc(String(h.treffer).slice(0, 70)) + '“</div>' : "")
      + (gw ? '<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><span class="pill ' + (gwOk ? "ok" : "neutral") + '">Gewährleistung ' + (gwOk ? "bis " : "endete ") + esc(fmtDate(gw)) + '</span><span class="pill neutral">Aufbewahren bis ' + esc(fmtDate(auf)) + '</span></div>' : "")
      + '</div></div><div class="row acts" style="margin-top:10px">'
      + (url ? '<a class="btn sm" href="' + esc(url) + '" target="_blank" rel="noopener">Quittung öffnen</a><button class="btn sm" data-act="vbTeilen" data-id="' + esc(a.id) + '">Teilen</button>' : "")
      + '<button class="btn sm" data-act="vbGarantie" data-id="' + esc(a.id) + '">Garantiefall</button>'
      + '<button class="btn sm ghost" data-act="edit" data-col="ausgaben" data-id="' + esc(a.id) + '">Ausgabe öffnen</button>'
      + (window.JOUM ? '<button class="btn sm ghost" data-act="vbJ4d" data-id="' + esc(a.id) + '" data-t="' + esc(h.treffer || "") + '">Ersatz in Joum 4D planen</button>' : "") + '</div></div>';
  }
  function vbZeigen(orig, hits){
    VB_LAST = orig; VB_HITS = hits;
    var summe = hits.reduce(function(x, h){ return x + (Number(h.a.betrag) || 0); }, 0), viele = hits.length > 8;
    openSheet('<div class="spread"><h2>' + (hits.length ? (hits.length === 1 ? "Passende Quittung" : hits.length + " " + (viele ? "Belege" : "passende Quittungen")) : "Keine Quittung gefunden") + '</h2><button class="btn sm ghost" data-act="close">Schließen</button></div>'
      + '<div class="small">Gesucht: „' + esc(orig) + '“' + (hits.length > 1 ? ' · zusammen <b>' + esc(eur(summe)) + '</b>' : "") + '</div>'
      + (viele ? '<div class="row" style="margin-top:8px"><button class="btn sm" data-act="vbCsv">Liste für Steuerberater (CSV)</button></div>' : "")
      + (hits.length ? hits.slice(0, 60).map(vbKarte).join("") + (hits.length > 60 ? '<div class="small">… und ' + (hits.length - 60) + ' weitere – alle stehen in der CSV-Liste.</div>' : "") + '<div class="small" style="margin-top:6px">Gewährleistung beim Händler: 2 Jahre ab Kauf. Hat ein Handwerker es fest eingebaut, gilt meist 5 Jahre (Werkvertrag). Belege für die Steuer 10 Jahre aufheben.</div>'
        : '<div class="note info" style="margin-top:10px">Ich habe keinen passenden Beleg gefunden. Sag z. B. „Zeig die Quittung für die Dusche im Dachgeschoss“ oder scanne den Kassenbon neu ein.</div>')
      + '<div class="row end" style="margin-top:12px"><button class="btn" data-act="vbNeu">Doch neue Ausgabe erfassen</button></div>');
    sprich(hits.length ? (hits.length === 1 ? "Quittung gefunden." : hits.length + " passende Quittungen gefunden.") : "Keine passende Quittung gefunden.");
  }
  var VB_HITS = [];
  var vbCsv = function(){ var q = function(v){ return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"'; };
    var csv = "\ufeffDatum;Händler;Betrag;Haus;Wohnung;Kategorie;Beschreibung\n" + VB_HITS.map(function(h){ var a = h.a; return [a.datum, a.haendler, String(a.betrag || "").replace(".", ","), a.objektId ? objName(a.objektId) : "", a.wohnungId ? wohnFull(a.wohnungId) : "", a.kategorie, a.beschreibung].map(q).join(";"); }).join("\n");
    var l = document.createElement("a"); l.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); l.download = "Belege_" + today() + ".csv"; document.body.appendChild(l); l.click(); setTimeout(function(){ l.remove(); }, 500); };
  /* Für Suchleiste und KI-Assistent: Fragen nach Belegen/Quittungen direkt beantworten */
  window.joumBelegFrage = function(text){ try { if (isTenant() || !vbIntent(text)) return false; closeSheet(); vbZeigen(text, vbSuche(text)); return true; } catch(e){ return false; } };
  var vbNeu = function(){ var t = low(VB_LAST); closeSheet(); ausfuehren(Object.assign({ aktion: "ausgabe", betrag: betrag(t), kategorie: kategorie(t), haendler: haendler(VB_LAST), text: cap(VB_LAST), __neu: true }, findeWohnung(t))); };
  async function vbBlob(a){ var r = await fetch(assetUrl(a.belegAsset)); if (!r.ok) throw new Error("fetch"); return r.blob(); }
  function vbName(a){ return ("Quittung_" + (a.datum || "") + "_" + (a.haendler || a.kategorie || "Beleg")).replace(/[^\wäöüÄÖÜß.\-]+/g, "_"); }
  var vbTeilen = async function(d){
    var a = st.data.ausgaben && st.data.ausgaben[d.id]; if (!a || !a.belegAsset) return;
    try { var b = await vbBlob(a); var ext = /pdf/.test(b.type) ? ".pdf" : /png/.test(b.type) ? ".png" : ".jpg"; var f = new File([b], vbName(a) + ext, { type: b.type || "image/jpeg" });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: "Quittung" }).catch(function(){}); }
      else await saveFile(f.name, b);
    } catch(e){ toast("Quittung konnte nicht geladen werden"); }
  };
  var vbGarantie = function(d){
    var a = st.data.ausgaben && st.data.ausgaben[d.id]; if (!a) return;
    var art = (a.positionen && a.positionen[0] && a.positionen[0].text) || a.beschreibung || "";
    openSheet('<div class="spread"><h2>Garantiefall</h2><button class="btn sm ghost" data-act="close">Schließen</button></div>'
      + '<div class="small">Brief an den Händler mit deinem Briefkopf. Die Quittung wird als zweite Seite angehängt.</div>'
      + '<div class="fields"><div class="field full"><label>Händler / Empfänger</label><input id="vg_an" type="text" value="' + esc(a.haendler || "") + '" placeholder="z. B. Hornbach Berlin"></div>'
      + '<div class="field full"><label>Artikel</label><input id="vg_art" type="text" value="' + esc(art) + '" placeholder="z. B. Duschkabine 90×90"></div>'
      + '<div class="field full"><label>Was ist kaputt?</label><textarea id="vg_mangel" rows="3" placeholder="z. B. Die Tür schließt nicht mehr, Dichtung undicht."></textarea></div></div>'
      + '<div class="row end"><button class="btn" data-act="close">Abbrechen</button><button class="btn pri" id="vg_ok">Brief erstellen</button></div>');
    document.getElementById("vg_ok").onclick = async function(){
      var an = document.getElementById("vg_an").value.trim(), ar = document.getElementById("vg_art").value.trim(), mg = document.getElementById("vg_mangel").value.trim();
      if (!mg){ toast("Bitte kurz beschreiben, was kaputt ist"); return; }
      var du = null; if (a.belegAsset){ try { var b = await vbBlob(a); if (/^image\//.test(b.type)) du = await new Promise(function(res){ var fr = new FileReader(); fr.onload = function(){ res(fr.result); }; fr.readAsDataURL(b); }); } catch(e){} }
      var f14 = new Date(); f14.setDate(f14.getDate() + 14);
      var body = "Sehr geehrte Damen und Herren,\n\nam " + (a.datum ? fmtDate(a.datum) : "…") + " habe ich bei Ihnen folgenden Artikel gekauft: " + (ar || "siehe Kaufbeleg") + " (Gesamtbetrag laut Beleg " + eur(a.betrag) + ").\n\n"
        + "Leider ist die Ware mangelhaft: " + mg + "\n\nIch mache hiermit meine gesetzlichen Gewährleistungsrechte (§ 437 BGB) geltend und bitte um Nacherfüllung – Reparatur oder Lieferung einer mangelfreien Sache – bis zum " + fmtDate(f14.toISOString().slice(0, 10)) + ".\n\n"
        + "Eine Kopie des Kaufbelegs liegt bei.\n\nMit freundlichen Grüßen\n\n" + ((st.cfg && st.cfg.name) || "");
      try {
        var pdf = letter({ toLines: [an || "Händler"], betreff: "Gewährleistungsanspruch – Kauf vom " + (a.datum ? fmtDate(a.datum) : "…") + (ar ? " – " + ar : ""), body: body,
          after: function(doc){ if (!du) return; doc.addPage(); doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(0); doc.text("Anlage: Kaufbeleg", 20, 20);
            try { var pr = doc.getImageProperties(du); var w = 170, h = w * pr.height / pr.width; if (h > 250){ h = 250; w = h * pr.width / pr.height; } doc.addImage(du, /png/.test(du.slice(0, 30)) ? "PNG" : "JPEG", 20, 28, w, h); } catch(e){} } });
        closeSheet(); await saveFile("Garantiefall_" + vbName(a) + ".pdf", pdf); toast("Brief erstellt");
      } catch(e){ console.error(e); toast("Brief konnte nicht erstellt werden"); }
    };
  };
  var vbJ4d = function(d){
    var a = st.data.ausgaben && st.data.ausgaben[d.id]; if (!a || !window.JOUM) return;
    var n = d.t || (a.positionen && a.positionen[0] && a.positionen[0].text) || a.beschreibung || "Ersatz";
    var ort = a.wohnungId ? wohnFull(a.wohnungId) : (a.objektId ? objName(a.objektId) : "");
    JOUM.einkauf([{ n: n, hinweis: ort + (a.haendler ? " · alt von " + a.haendler : "") }], "JoumHome");
    appZeigen("j4d", "„" + n + "“ ist in der Einkaufsliste von Joum 4D. Dort kannst du den Ersatz planen und einen Handwerker finden.");
  };
  var APPS = { live: ["JoumLive", "Licht, Heizung und Szenen"], j4d: ["Joum 4D Build", "Renovieren, 3D, Einkauf, Handwerker"] };
  function appZeigen(k, text){
    var href = window.JOUM ? JOUM.link(k, k === "j4d" ? "projekte" : "") : "#";
    openSheet('<div class="spread"><h2>' + APPS[k][0] + '</h2><button class="btn sm ghost" data-act="close">Schließen</button></div>'
      + '<div class="small">' + esc(text || APPS[k][1]) + '</div>'
      + '<div class="row end" style="margin-top:12px"><a class="btn pri" data-jpgo="' + k + '" href="' + esc(href) + '" target="_blank" rel="noopener">' + APPS[k][0] + ' öffnen ↗</a></div>');
    sprich(APPS[k][0] + " bereit – tippe auf Öffnen.");
  }
  function appIntent(t){
    if (/(j[oau]+m|jum|tschum|dschum|joom)\s*-?\s*(4|vier|four)\s*-?\s*d|4\s*-?\s*d\s*build|vier\s*d\b/.test(t)) return "j4d";
    if (/(j[oau]+m|jum|tschum|dschum|joom)\s*-?\s*(live|leif|laif|life)|haus live|smart ?home|licht (an|aus)|szene/.test(t)) return st.role === "master" ? "live" : null;
    return null;
  }

  /* ---------- 4) Sprach-Assistent: hinführen und vorlesen ----------
     „Zugänge verwalten“, „zeig Finanzen“, „führ mich zu Frau Kasem“ → App geht dorthin und sagt das Wichtigste.
     Nachfragen ohne Namen („wie viel hat sie bezahlt?“, „und der Score?“) beziehen sich auf den zuletzt genannten Mieter. */
  var ctxMieter = null;
  function sag(text){ var o = document.getElementById("vcOut"); if (o) o.innerHTML = '<div class="note" style="margin-top:8px">' + esc(text) + '</div>'; toast(text.length > 90 ? text.slice(0, 88) + " …" : text); try { if (st.tts && vorlesenAn()) say(text); } catch(e){} }
  function euro(n){ return eur(n).replace(/ /g, " "); }
  function findeMieter(t){
    var n = norm(t), best = null, bs = 0;
    list("mieter").forEach(function(m){
      var ws = norm(m.name || "").split(/[^a-z0-9]+/).filter(function(w){ return w.length >= 3 && !/^(herr|frau|familie|und)$/.test(w); });
      var sc = 0;
      ws.forEach(function(w){ var k = w.length >= 6 ? w.slice(0, w.length - 2) : w; if (new RegExp("\\b" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(n)) sc += w.length; });
      if (sc > bs || (sc === bs && sc && m.aktiv !== false)){ bs = sc; best = m; }
    });
    return bs ? best : null;
  }
  function mieterInfo(m, was){
    var name = m.name || "Der Mieter", sc = scoreOf(m), ym = curYm(), jahr = ym.slice(0, 4);
    var zs = list("zahlungen").filter(function(z){ return z.wohnungId === m.wohnungId && (!m.beginn || z.monat >= String(m.beginn).slice(0, 7)) && z.monat <= ym; }).sort(function(a, b){ return b.monat.localeCompare(a.monat); });
    var offen = zs.filter(function(z){ return ["Offen", "Teilzahlung"].indexOf(zStatus(z)) >= 0; }).reduce(function(x, z){ return x + (Number(z.soll) || 0) - (Number(z.bezahlt) || 0); }, 0);
    var imJahr = zs.filter(function(z){ return String(z.monat).slice(0, 4) === jahr; }).reduce(function(x, z){ return x + (Number(z.bezahlt) || 0); }, 0);
    var letzte = zs.filter(function(z){ return Number(z.bezahlt) > 0; })[0];
    var teile = {
      score: name + " hat einen Score von " + sc.score + " von 100, Stufe " + scoreLevel(sc.score)[0] + ". Pünktlich gezahlt: " + sc.rate + " Prozent" + (sc.v ? ", " + sc.v + (sc.v === 1 ? " Verstoß" : " Verstöße") : ", keine Verstöße") + ".",
      bezahlt: (letzte ? name + " hat zuletzt für " + fmtYm(letzte.monat) + " " + euro(letzte.bezahlt) + " bezahlt" + (letzte.eingang ? ", eingegangen am " + fmtDate(letzte.eingang) : "") + ". " : "Für " + name + " ist noch keine Zahlung erfasst. ") + "Im Jahr " + jahr + " zusammen " + euro(imJahr) + ".",
      offen: offen > 0.004 ? "Offen sind noch " + euro(offen) + "." : "Es ist nichts offen.",
      miete: "Die Monatsmiete ist " + euro(sollOf(m.wohnungId)) + " warm.",
      kaution: m.kaution ? "Kaution " + euro(m.kaution) + ", davon bezahlt " + euro(m.kautionGezahlt || 0) + "." : "Keine Kaution eingetragen.",
      seit: m.beginn ? name + " wohnt seit " + fmtDate(m.beginn) + " in " + wohnFull(m.wohnungId) + "." : name + " wohnt in " + wohnFull(m.wohnungId) + ".",
      telefon: m.telefon ? "Telefon: " + m.telefon + "." : "Keine Telefonnummer eingetragen."
    };
    if (was) return was.map(function(k){ return teile[k]; }).join(" ");
    return teile.seit + " " + teile.score + " " + teile.offen;
  }
  function frageArt(t){
    var w = [];
    if (/(score|bewertung|stufe|punkte|zuverlaessig|zuverlässig)/.test(t)) w.push("score");
    if (/(bezahlt|gezahlt|zahlung|ueberwiesen|überwiesen|eingang|eingegangen)/.test(t)) w.push("bezahlt");
    if (/(offen|schuld|rueckstand|rückstand|noch zahlen|ausstehend|mahn)/.test(t) || w.indexOf("bezahlt") >= 0) w.push("offen");
    if (/(\bmiete\b|kaltmiete|warmmiete|monatsmiete|wie viel zahlt)/.test(t) && w.indexOf("bezahlt") < 0) w.push("miete");
    if (/kaution/.test(t)) w.push("kaution");
    if (/(seit wann|eingezogen|einzug|wohnt)/.test(t)) w.push("seit");
    if (/(telefon|nummer|handy|anrufen)/.test(t)) w.push("telefon");
    return w;
  }
  var ZIELE = [
    [/(zug(ae|ä)nge?|benutzer|passw(o|ö)rt|login|anmeldung)\s*(verwalten|anlegen|(ä|ae)ndern|einrichten)?|zug(ae|ä)nge verwalten|neuen? zugang/, "zugaenge", "Ich öffne die Zugänge."],
    [/(finanzen|einnahmen|ausgaben|buchhaltung|steuer|cashflow|kontoauszug|bank)/, "geld", "Hier sind die Finanzen."],
    [/(tickets?|meldungen|sch(ae|ä)den|schadensmeldung|verst(oe|ö)(ss|ß)e)/, "tickets", "Hier sind die Tickets."],
    [/(auftr(ae|ä)ge|handwerker)/, "hw", "Hier sind die Aufträge."],
    [/(gemeinschaft|schwarzes brett|aushang|aush(ae|ä)nge|garten|kehrwoche)/, "gemein", "Hier ist die Gemeinschaft."],
    [/(h(ae|ä)user|objekte|immobilien|wohnungen)/, "haeuser", "Hier sind deine Häuser."],
    [/(alle mieter|mieterliste|mieter(ü|ue)bersicht|mieter ?bewertung)/, "mieterliste", "Hier sind alle Mieter mit Bewertung."],
    [/(startseite|start|anfang|home|zur(ue|ü)ck)$/, "start", "Startseite."]
  ];
  function geheZu(z){
    if (z === "zugaenge"){ if (window.__wnServer){ location.href = "/zugaenge"; return true; } sag("Zugänge gibt es nur auf deinem eigenen Server."); return true; }
    closeSheet();
    if (z === "mieterliste"){ if (ACT.go) ACT.go({ tab: "haeuser", sub: "mieter" }); return true; }
    if (ACT.go) ACT.go({ tab: z }); return true;
  }
  function navAntwort(orig){
    var t = low(orig);
    // Ideen-Kasten: „Ich hab eine Idee: …“ → geht an den Master
    var im = String(orig).match(/^\s*(ich (hab|habe) (da )?(mal )?(eine|ne) idee|idee|neue idee|vorschlag)\s*[:,.-]?\s*([\s\S]*)$/i);
    if (im && window.JH && window.JH.ideeStill){
      var rest = (im[6] || "").trim();
      if (rest.length < 4){ sag("Erzähl mir deine Idee – zum Beispiel: Ich hab eine Idee, die App soll …"); return true; }
      window.JH.ideeStill(rest).then(function(){ sag("Danke! Deine Idee ist beim Master angekommen."); }).catch(function(e){ sag("Die Idee konnte nicht gespeichert werden."); });
      return true;
    }
    var istFrage = frageArt(t), m = findeMieter(orig);
    var hin = /(zeig|f(ue|ü)hr|geh|(ö|oe)ffne|bring|wechsel|navigier|wo ist|wo sind|mach .* auf|ruf .* auf|zu der|zum|zur)\b/.test(t);
    if (m && (hin || istFrage.length || norm(orig).split(/\s+/).length <= 4)){
      ctxMieter = m.id;
      if (hin || !istFrage.length){ ACT.openMieter({ id: m.id }); }
      sag(mieterInfo(m, istFrage.length ? istFrage : null)); return true;
    }
    if (!m && istFrage.length && ctxMieter && /\b(sie|er|ihr|ihm|ihre|seine|der|die|mieter|mieterin|dort|da)\b|^(und|wie|was|hat|ist|seit)/.test(t)){
      var cm = st.data.mieter && st.data.mieter[ctxMieter];
      if (cm){ sag(mieterInfo(cm, istFrage)); return true; }
    }
    if (hin || /^(zug|finanz|ticket|auftr|gemein|h(a|ä)user|start)/.test(t) || /(verwalten|(ü|ue)bersicht)/.test(t)){
      for (var i = 0; i < ZIELE.length; i++){ if (ZIELE[i][0].test(t)){ geheZu(ZIELE[i][1]); if (ZIELE[i][1] !== "zugaenge") sag(ZIELE[i][2]); return true; } }
    }
    return false;
  }
  /* Fragen („Wie ist der Cashflow von Riestestraße?“) beantworten statt etwas anzulegen (13.12.2026) */
  function hausAus(t){ var n = norm(t), best = null;
    list("objekte").forEach(function(o){ norm((o.name || "") + " " + (o.adresse || "")).split(/[^a-z0-9]+/).forEach(function(w){ if (w.length >= 5 && !best){ var k = w.slice(0, 5); if (n.indexOf(k) >= 0) best = o; } }); });
    if (!best){ var W = findeWohnung(t); if (W && W.objektId) best = st.data.objekte[W.objektId]; }
    return best; }
  function istFrageText(t){ return /\?\s*$/.test(t) || /^(wie|was|wieviel|wie viel|welche|welcher|welches|wer|wann|wo|warum|wieso|hat|haben|ist|sind|gibt|zeig|sag mir|erz(ä|ae)hl)\b/.test(t); }
  function frageAntwort(orig){
    var t = low(orig).trim();
    if (!istFrageText(t)) return false;
    if (/(kaputt|defekt|tropft|undicht|melden|anlegen|eintragen|gekauft|verstoss|verstoß|schimmel|leck)/.test(t)) return false;
    if (/(cash ?flow|(ü|ue)brig|verdien|bringt|gewinn|ergebnis|plus|minus|rendite|einnahmen)/.test(t) && typeof cfIstMonat === "function"){
      var ym = curYm(), y = ym.slice(0, 4), o = hausAus(orig), ids = o ? [o.id] : list("objekte").filter(function(x){ return !x.verkauft; }).map(function(x){ return x.id; });
      if (!ids.length) return false;
      var J = cfIst(ids, y + "-01", ym), M = J.M[J.M.length - 1];
      var vz = function(v){ return (v >= 0 ? "plus " : "minus ") + euro(Math.abs(v)); };
      var txt = (o ? (o.name || "Das Haus") : "Alle Häuser zusammen") + ": diesen Monat " + vz(M.erg) + ", im Jahr " + y + " bis jetzt " + vz(J.S.erg) + "."
        + " Mieten " + euro(J.S.ein) + ", Bank " + euro(J.S.bank) + ", laufende Kosten " + euro(J.S.lfd) + ", Ausgaben " + euro(J.S.aus) + "."
        + (J.S.erw > 0 ? " Davon " + euro(J.S.erw) + " Miete laut Vertrag, noch nicht als bezahlt gebucht." : "");
      sag(txt);
      var out = document.getElementById("vcOut"); if (out) out.insertAdjacentHTML("beforeend", '<div class="row" style="margin-top:8px"><button class="btn sm pri" data-act="finHaus" data-o="' + esc(o ? o.id : "") + '">Cashflow öffnen</button></div>');
      return true;
    }
    /* Andere Fragen: an die eigene KI (mit den App-Daten) statt einen Schaden anzulegen */
    if (st.sample){ closeSheet(); st.__sprichEinmal = true; openChat(); var cq = document.getElementById("chatTxt"); if (cq){ cq.value = orig; sendChat(); } return true; }
    sag("Das ist eine Frage – dafür bitte den KI-Assistenten (✦) öffnen.");
    return true;
  }
  window.__vbNav = navAntwort;
  window.__vbSuche = vbSuche;
  async function los(){
    var t = document.getElementById("vcTxt"); if (!t || busy) return;
    var text = t.value.trim(); if (!text){ toast("Bitte etwas sagen oder eintippen"); return; }
    if (st.dict && st.dict.active()){ warAktiv = false; await st.dict.stop().catch(function(){}); }
    busy = true; var out = document.getElementById("vcOut"), btn = document.getElementById("vcGoBtn");
    if (btn){ btn.disabled = true; btn.textContent = "Verstehe …"; }
    try {
      var jk = !isTenant() && appIntent(low(text)); if (jk){ clearInterval(watch); appZeigen(jk); busy = false; return; }
      if (!isTenant() && navAntwort(text)){ clearInterval(watch); busy = false; if (btn && document.body.contains(btn)){ btn.disabled = false; btn.textContent = "Ausführen"; } return; }
      if (!isTenant() && vbIntent(text)){ clearInterval(watch); vbZeigen(text, vbSuche(text)); busy = false; return; }
      if (!isTenant() && frageAntwort(text)){ clearInterval(watch); busy = false; if (btn && document.body.contains(btn)){ btn.disabled = false; btn.textContent = "Ausführen"; } return; }
      var a = await perKi(text);
      if (!a || a.aktion === "unklar") { var r = regeln(text); if (r.aktion !== "unklar" || !a) a = r; }
      clearInterval(watch);
      if (!(await ausfuehren(a))){
        if (st.sample && !isTenant()){ // Frage an die eigene KI weitergeben und die Antwort vorlesen
          closeSheet(); st.__sprichEinmal = true; openChat(); var cq = document.getElementById("chatTxt"); if (cq){ cq.value = text; sendChat(); } busy = false; return;
        }
        if (out) out.innerHTML = '<div class="note warn" style="margin-top:8px">Das habe ich nicht verstanden. Sag z. B. „Verstoß …“, „Schaden …“, „Ausgabe … Euro“ oder „Zählerstand …“.'
          + (st.sample ? ' <button class="btn sm" data-act="vcKi">Stattdessen KI-Assistent fragen</button>' : "") + '</div>';
        try { if (st.tts) say("Das habe ich nicht verstanden. Bitte noch einmal anders sagen."); } catch(e){}
      }
    } catch(e){ console.error(e); toast("Hat nicht geklappt – bitte noch einmal"); }
    busy = false; if (btn && document.body.contains(btn)){ btn.disabled = false; btn.textContent = "Ausführen"; }
  }

  function knopfZeigen(){
    var b = document.getElementById("vcFab"); if (!b) return;
    var ok = false; try { ok = st.loaded && !st.noDb && !st.preview && (isAdmin() || st.role === "mieter"); } catch(e){}
    b.classList.toggle("hide", !ok);
    // Mieter (ohne Suchleiste): Mikrofon als runder Knopf unten rechts, damit die Ansage immer zu sehen ist
    var sb = document.getElementById("sbar"), ohneLeiste = !sb || sb.classList.contains("hide");
    if (ohneLeiste && b.parentNode !== document.body){ document.body.appendChild(b); b.classList.add("vcFloat"); }
    else if (!ohneLeiste && b.parentNode === document.body){ var kf = document.getElementById("kiFab"); if (kf && kf.parentNode) kf.parentNode.insertBefore(b, kf); b.classList.remove("vcFloat"); }
  }

  function init(){
    if (typeof ACT === "undefined" || typeof st === "undefined") return;
    var css = document.createElement("style");
    css.textContent = "#vcFab{bottom:calc(156px + env(safe-area-inset-bottom))}body.hasS #vcFab{bottom:calc(204px + env(safe-area-inset-bottom))}#kiFab.hide~#vcFab{bottom:calc(92px + env(safe-area-inset-bottom))}body.hasS #kiFab.hide~#vcFab{bottom:calc(140px + env(safe-area-inset-bottom))}"
      + ".vc-big{position:static!important;inset:auto!important;transform:none!important;width:84px!important;height:84px!important;border-radius:50%!important;display:grid!important;place-items:center;background:var(--hi)!important;color:var(--hi-ink)!important;border:0!important;cursor:pointer}.vc-big.rec{background:#e5484d!important;color:#fff!important}.vc-big svg{width:38px;height:38px}"
      + "#vcUndo{position:fixed;left:50%;transform:translateX(-50%) translateY(140%);bottom:calc(92px + env(safe-area-inset-bottom));z-index:9999;display:flex;align-items:center;gap:12px;width:min(520px,92vw);box-sizing:border-box;background:var(--ink);color:var(--bg);border-radius:14px;padding:10px 12px 10px 16px;font-size:14px;font-weight:600;box-shadow:0 8px 30px rgba(0,0,0,.35);transition:transform .25s}#vcUndo.show{transform:translateX(-50%) translateY(0)}#vcUndo span{flex:1;min-width:0}#vcUndo button{flex:none;border:0;border-radius:10px;padding:8px 12px;font:inherit;font-weight:700;background:var(--bg);color:var(--ink);cursor:pointer}"
      + "#vcFab.vcFloat{position:fixed!important;right:16px;bottom:calc(96px + env(safe-area-inset-bottom))!important;width:58px!important;height:58px!important;border-radius:50%!important;z-index:40;background:var(--hi,#E3B341)!important;color:var(--hi-ink,#1d1500)!important;box-shadow:0 6px 18px rgba(0,0,0,.35)}"
      + ".vc-big.rec{animation:vcPuls 1.2s ease-in-out infinite}@keyframes vcPuls{0%,100%{box-shadow:0 0 0 0 rgba(255,255,255,.45)}50%{box-shadow:0 0 0 16px rgba(255,255,255,0)}}";
    document.head.appendChild(css);
    var kf = document.getElementById("kiFab");
    var b = document.createElement("button");
    b.className = "fab hide jmic mic"; b.id = "vcFab"; b.setAttribute("data-act", "vcOpen"); b.setAttribute("aria-label", "Sprechen"); b.title = "Per Sprache erledigen";
    b.innerHTML = MIC_SVG.replace("<svg ", '<svg width="24" height="24" ');
    if (kf && kf.parentNode) kf.parentNode.insertBefore(b, kf.nextSibling); else document.body.appendChild(b);
    Object.assign(ACT, {
      vcOpen: function(){ oeffnen(); },
      vcVorlesen: function(){ try { localStorage.setItem("jh_vc_vorlesen", vorlesenAn() ? "0" : "1"); } catch(e){} var t = document.getElementById("vcTxt"), v = t ? t.value : ""; openSheet(sheetHtml()); var n = document.getElementById("vcTxt"); if (n) n.value = v; if (vorlesenAn() && st.tts) say("Vorlesen ist an."); },
      vcTtsHilfe: function(){ if (typeof ttsHilfe === "function") ttsHilfe(); },
      vcGo: function(){ return los(); },
      vbNeu: vbNeu, vbCsv: vbCsv, vbTeilen: vbTeilen, vbGarantie: vbGarantie, vbJ4d: vbJ4d,
      vcMic: function(){ warAktiv = false; micStart("vcTxt"); },
      vcEx: function(d){ var t = document.getElementById("vcTxt"); if (t){ t.value = d.q; los(); } },
      vcKi: function(){ var t = document.getElementById("vcTxt"); var q = t ? t.value : ""; closeSheet(); openChat(); var c = document.getElementById("chatTxt"); if (c){ c.value = q; sendChat(); } }
    });
    if (typeof HINT2 === "object") HINT2.vcOpen = ["Sprechen", "Sag einfach, was du tun möchtest – z. B. einen Verstoß oder Schaden melden. Die App speichert es automatisch; 10 Sekunden lang kannst du es rückgängig machen."];
    setInterval(knopfZeigen, 700); knopfZeigen();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
