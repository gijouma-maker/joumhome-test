/* Lern-Speicher + Stapel-Scan für Belege (JoumHome)
   Lern-Speicher: Jede Korrektur am KI-Ergebnis wird gemerkt (config/lernen) und beim nächsten Bon
   als Regel mitgegeben bzw. direkt angewendet. Bleibt auf dem eigenen Server.
   Stapel: viele Bon-Fotos auf einmal auswählen – die KI liest sie nacheinander im Hintergrund,
   du prüfst jeden nur noch kurz und speicherst. */
(function(){
const FELDER=["haendler","kategorie","umlage","datum","betrag"];
const LN=x=>String(x||"").toLowerCase().replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue").replace(/ß/g,"ss").replace(/[^a-z0-9]+/g," ").trim().split(" ").slice(0,2).join(" ");
let L=null; // {e:[], n:{}, k:{}}
function lernDaten(){ return L||{e:[],n:{},k:{}}; }
let B=null; // Beispiele: {b:{haendler:[{k:kasse,j:json}]}}
if(typeof isAdmin==="function") setTimeout(()=>{ try{ if(isAdmin()&&st.db){ st.db.doc("config/lernen").onSnapshot(s=>{ L=s.exists?s.data():null; },()=>{}); st.db.doc("config/lernbsp").onSnapshot(s=>{ B=s.exists?s.data():null; },()=>{}); } }catch(e){} },1500);
/* Beispiele: geprüfte Bons je Händler – die KI sieht „so sah die richtige Lösung beim letzten Mal aus“ */
window.lernBspTxt=function({kasse,haendler}={}){ try{
  const b=B?.b||{}; let l=null;
  if(kasse) for(const v of Object.values(b)){ const x=v.filter(e=>e.k&&e.k===kasse); if(x.length){ l=x; break; } }
  if(!l&&haendler){ const k=LN(L?.n?.[LN(haendler)]||haendler); l=b[k]||null; }
  if(!l||!l.length) return "";
  return `Geprüfte Beispiele früherer Bons aus demselben Geschäft (vom Vermieter korrigiert – Aufbau, Schreibweise, privat/Wohnung genau so übernehmen, Beträge aber vom aktuellen Foto lesen):\n${l.slice(-2).map(e=>JSON.stringify(e.j)).join("\n")}\n\n`;
}catch(e){ return ""; } };
/* Zeit-Wächter: kein Schritt darf ewig hängen (WN-Probelauf blieb bei Bon 3 stehen – 13.12.) */
const zeitW=(p,ms,was)=>Promise.race([p,new Promise((_,n)=>setTimeout(()=>n(new Error(was)),ms))]);
async function bspMerken(ki,data){
  const hk=LN(data.haendler); if(!hk||!Array.isArray(data.positionen)||!data.positionen.length) return;
  const j={haendler:data.haendler,betrag:data.bonGesamt??data.betrag,kategorie:data.kategorie,positionen:data.positionen.slice(0,25).map(p=>({text:p.text,betrag:p.betrag,...(p.privat?{privat:true}:{})}))};
  const d=JSON.parse(JSON.stringify(B||{b:{}})); d.b=d.b||{}; const l=(d.b[hk]||[]).concat([{k:ki.kasse||"",j}]).slice(-3); delete d.b[hk]; d.b[hk]=l;
  const e=Object.entries(d.b); if(e.length>80) d.b=Object.fromEntries(e.slice(-80));
  B=d; await st.db.doc("config/lernbsp").set(d);
}

function feldWert(k){ const el=document.getElementById("f_"+k); if(!el) return undefined; if(el.type==="checkbox") return !!el.checked; return String(el.value??"").trim(); }
window.lernSnap=function(){ const o={}; FELDER.forEach(k=>{ const v=feldWert(k); if(v!==undefined) o[k]=v; }); return o; };

function gleich(k,a,b){ if(k==="betrag"){ const x=num(a), y=num(b); return x==null&&y==null||x!=null&&y!=null&&Math.abs(x-y)<0.01; } if(k==="umlage") return !!a===!!b; return String(a??"").trim().toLowerCase()===String(b??"").trim().toLowerCase(); }

window.lernMerken=async function(ki,data){
  if(!ki||!isAdmin()||isTenant()) return;
  const d=JSON.parse(JSON.stringify(lernDaten())); d.e=d.e||[]; d.n=d.n||{}; d.k=d.k||{};
  const t=new Date().toISOString(), neu=[];
  FELDER.forEach(k=>{ if(!(k in ki)) return; let ok=data[k]; if(k==="betrag") ok=data.betrag; if(!gleich(k,ki[k],ok)) neu.push({t,h:data.haendler||"",feld:k,ki:ki[k]??"",ok:ok??""}); });
  const hk=LN(data.haendler);
  if(ki.haendler&&data.haendler&&!gleich("haendler",ki.haendler,data.haendler)) d.n[LN(ki.haendler)]=data.haendler;
  if(hk&&data.kategorie){ const alt=d.k[hk]||{n:0}; d.k[hk]={name:data.haendler,kategorie:data.kategorie,umlage:!!data.umlage,n:(alt.kategorie===data.kategorie?alt.n:0)+1}; }
  d.e=d.e.concat(neu).slice(-300);
  const nn=Object.entries(d.n).slice(-150), kk=Object.entries(d.k).slice(-200); d.n=Object.fromEntries(nn); d.k=Object.fromEntries(kk);
  d.ok=(d.ok||0)+(neu.length?0:1); d.korr=(d.korr||0)+(neu.length?1:0);
  L=d; await st.db.doc("config/lernen").set(d);
  bspMerken(ki,data).catch(()=>{});
  if(neu.length) toast(`🧠 Gemerkt: ${neu.map(x=>({haendler:"Händler",kategorie:"Kategorie",umlage:"Umlage",datum:"Datum",betrag:"Betrag"})[x.feld]).join(", ")}`);
};

/* Prüf-Modus: Unterschiede Lenovo ↔ Claude mitschreiben (für die Auswertung mit Claude) */
window.lernVergleich=async function(u,h){ try{ if(!isAdmin()||isTenant()) return;
  const d=JSON.parse(JSON.stringify(lernDaten())); d.vg=(d.vg||0)+(u.length?0:1); d.vu=(d.vu||0)+(u.length?1:0);
  d.v=(d.v||[]).concat(u.length?[{t:new Date().toISOString(),h:h||"",u}]:[]).slice(-300); L=d; await st.db.doc("config/lernen").set(d); }catch(e){} };
window.lernAnwenden=function(v){ try{
  const d=lernDaten(); if(!v) return;
  const nk=LN(v.haendler); if(nk&&d.n?.[nk]) v.haendler=d.n[nk];
  const r=d.k?.[LN(v.haendler)]; if(r&&r.n>=1&&r.kategorie){ v.kategorie=r.kategorie; v.umlage=!!r.umlage; }
}catch(e){} };

window.lernTxt=function(){ try{
  const d=lernDaten(), t=[];
  Object.entries(d.n||{}).slice(-25).forEach(([a,b])=>t.push(`Händler „${a}“ heißt richtig „${b}“`));
  Object.values(d.k||{}).filter(r=>r.n>=2).slice(-25).forEach(r=>t.push(`Einkäufe bei „${r.name}“ = Kategorie „${r.kategorie}“`));
  const e=d.e||[], nb=e.filter(x=>x.feld==="betrag").length, nd=e.filter(x=>x.feld==="datum").length;
  if(nb) e.filter(x=>x.feld==="betrag").slice(-5).forEach(x=>t.push(`Betrag einmal falsch gelesen: ${x.ki} statt richtig ${x.ok} – Ziffern auf Thermopapier (3/8, 1/7, 5/6, 0/9) genau prüfen, Summe der Positionen nachrechnen`));
  if(nd) t.push(`Datum wurde ${nd}× korrigiert – Datum steht meist oben oder ganz unten neben der Uhrzeit, Format TT.MM.JJ`);
  return t.length?`Frühere Korrekturen des Vermieters (daraus lernen, genau so übernehmen): ${t.join("; ")}.\n\n`:"";
}catch(e){ return ""; } };

/* ---------- Funktionen-Menü ---------- */
window.lernRow=function(){ if(!isAdmin()||isTenant()) return ""; const d=lernDaten(), n=(d.e||[]).length, s=S.items.filter(i=>!["gespeichert","uebersprungen"].includes(i.status)).length;
  return `<div class="fn-lab">Belege</div><div class="fn-group"><button class="fn-row" data-act="stapelOpen"><span class="tx"><b>Viele Bons auf einmal</b><small>${s?`${s} im Stapel offen`:"Fotos aus der Galerie auswählen – die KI liest sie nacheinander"}</small></span><span aria-hidden="true">›</span></button><button class="fn-row" data-act="lernOpen"><span class="tx"><b>Lern-Speicher der KI</b><small>${n?`${n} Korrekturen gemerkt`:"merkt sich jede deiner Korrekturen"}</small></span><span aria-hidden="true">›</span></button></div>`; };

const FN={haendler:"Händler",kategorie:"Kategorie",umlage:"Umlage",datum:"Datum",betrag:"Betrag"};
ACT.lernOpen=()=>{ const d=lernDaten(), e=(d.e||[]).slice().reverse(), r=Object.values(d.k||{}).sort((a,b)=>b.n-a.n);
  const q=(d.ok||0)+(d.korr||0), quote=q?Math.round((d.ok||0)/q*100):null;
  openSheet(`<div class="spread"><h2>Lern-Speicher</h2><button class="btn sm ghost" data-act="close">Schließen</button></div>
  <p class="muted">Die KI lernt nicht von selbst – aber jede Korrektur von dir wird hier gemerkt und beim nächsten Bon mitgegeben. Alles bleibt auf deinem Server.</p>
  ${quote!=null?`<div class="item"><div class="head"><b>Trefferquote</b><span class="pill">${quote} %</span></div><div class="meta">${d.ok||0} Bons ohne Korrektur · ${d.korr||0} mit Korrektur</div></div>`:""}
  ${(()=>{ const ich=window.__wnIch||{}, an=localStorage.getItem("joum_pruefen")==="1", geht=ich.claude&&ich.claudeSchluessel, n=(d.vg||0)+(d.vu||0);
    return `<div class="item"><div class="head"><b>Prüf-Modus: Claude liest mit</b>${geht?`<button class="btn sm ${an?"pri":"ghost"}" data-act="pruefToggle">${an?"An":"Aus"}</button>`:`<span class="pill">wartet auf Schlüssel</span>`}</div><div class="meta">${geht?"Jeder Bon wird gleichzeitig von der eigenen KI und von Claude gelesen. Die App zeigt sofort, wo die beiden sich unterscheiden (ca. 1–2 Cent pro Bon).":"Wird aktiv, sobald der Claude-Schlüssel auf dem Lenovo eingetragen ist."}${n?`<br>Bisher: ${d.vg||0} Bons gleich gelesen · ${d.vu||0} mit Unterschieden`:""}</div></div>`; })()}
  ${(()=>{ const t=Object.values(st.data.ausgaben||{}).filter(a=>a.kiGeprueft&&a.belegAsset).length, z=300; return `<div class="item"><div class="head"><b>Trainings-Beispiele</b><span class="pill">${t} / ${z}</span></div><div class="meta">Jeder geprüfte Bon (Foto + richtiges Ergebnis) wird gesammelt. Ab ca. ${z} kann die eigene KI damit nachtrainiert werden.</div><div style="height:6px;border-radius:3px;background:rgba(128,128,128,.25);margin-top:8px"><div style="height:6px;border-radius:3px;background:var(--acc,#e0b040);width:${Math.min(100,t/z*100)}%"></div></div></div>`; })()}
  ${r.length?`<h3>Händler-Regeln</h3>${r.slice(0,30).map(x=>`<div class="item"><div class="head"><b>${esc(x.name)}</b><span class="pill">${esc(x.kategorie)}</span></div><div class="meta">${x.n}× so gespeichert${x.umlage?" · umlagefähig":""}</div></div>`).join("")}`:""}
  <h3>Letzte Korrekturen</h3>${e.length?e.slice(0,40).map(x=>`<div class="item"><div class="head"><b>${esc(x.h||"–")}</b><span class="pill">${FN[x.feld]||x.feld}</span></div><div class="meta">KI: ${esc(String(x.ki))} → richtig: ${esc(String(x.ok))} · ${fmtDate(String(x.t).slice(0,10))}</div></div>`).join(""):`<p class="muted">Noch keine Korrekturen.</p>`}
  <div class="row" style="margin-top:12px"><button class="btn pri" data-act="lernExport">Liste exportieren (für Claude)</button>${e.length||r.length?`<button class="btn ghost" data-act="lernLeeren">Leeren</button>`:""}</div>`); };
ACT.pruefToggle=()=>{ try{ localStorage.setItem("joum_pruefen",localStorage.getItem("joum_pruefen")==="1"?"0":"1"); }catch(e){} toast(localStorage.getItem("joum_pruefen")==="1"?"Prüf-Modus an – Claude liest jeden Bon mit":"Prüf-Modus aus"); ACT.lernOpen(); };
ACT.lernExport=async()=>{ const d=lernDaten(); const q=x=>`"${String(x??"").replace(/"/g,'""')}"`;
  const csv="﻿Zeit;Händler;Feld;KI las;Richtig\n"+(d.e||[]).map(x=>[x.t,x.h,FN[x.feld]||x.feld,x.ki,x.ok].map(q).join(";")).join("\n")+"\n\nPrüf-Modus: Zeit;Händler;Feld;Lenovo;Claude\n"+(d.v||[]).flatMap(x=>x.u.map(y=>[x.t,x.h,y.feld,y.lokal,y.claude].map(q).join(";"))).join("\n")+"\n\nHändler;Kategorie;Umlage;Anzahl\n"+Object.values(d.k||{}).map(x=>[x.name,x.kategorie,x.umlage?"ja":"nein",x.n].map(q).join(";")).join("\n");
  await saveFile(`KI-Lernliste_${new Date().toISOString().slice(0,10)}.csv`,new Blob([csv],{type:"text/csv"})); };
ACT.lernLeeren=async()=>{ if(!window.confirm("Lern-Speicher wirklich leeren?")) return; L={e:[],n:{},k:{}}; await st.db.doc("config/lernen").set(L); toast("Lern-Speicher geleert"); ACT.lernOpen(); };

/* ---------- Stapel: viele Bons auf einmal – komplett im Hintergrund ----------
   Fotos wählen → sofort weiterarbeiten. Die KI liest einen Bon nach dem anderen und legt jede Ausgabe
   direkt an (Markierung „bitte prüfen“). Doppelte Bons werden erkannt und übersprungen.
   Danach unter „Heute“ → „Belege prüfen“: pro Bon „✓ Passt“ oder ändern – Korrekturen lernt die KI. */
const S={items:[],laeuft:false,geladen:false};
window.__stapel=S;
async function sichern(){ try{ await stashSet("stapel",S.items.filter(i=>["warten","lesen","schwer"].includes(i.status)).map(i=>({id:i.id,file:i.file,schwer:i.status==="schwer"||i.durchgang==="gruendlich",q:i.q}))); }catch(e){} }
async function laden(){ if(S.geladen) return; S.geladen=true; try{ const l=await stashGet("stapel"); if(Array.isArray(l)&&l.length){ l.forEach(x=>{ if(x&&x.file&&!S.items.some(i=>i.id===x.id)) S.items.push({id:x.id,file:x.file,status:x.schwer?"schwer":"warten",q:x.q}); }); } }catch(e){} }
const hk=x=>String(x||"").toLowerCase().replace(/[^a-z0-9äöüß]+/g," ").trim().split(" ").slice(0,2).join(" ");
function ortVorschlag(v){ const h=hk(v.haendler);
  const fr=h&&list("ausgaben").filter(a=>a.objektId&&hk(a.haendler)===h).sort((a,b)=>String(b.datum||"").localeCompare(String(a.datum||"")))[0];
  if(S.objekt&&st.data.objekte[S.objekt]) return {objektId:S.objekt,wohnungId:fr&&fr.objektId===S.objekt?fr.wohnungId||"":""};
  if(fr) return {objektId:fr.objektId,wohnungId:fr.wohnungId||""};
  const os=list("objekte").filter(o=>!o.verkauft&&(typeof inMyObj!=="function"||inMyObj(o.id))); return os.length===1?{objektId:os[0].id,wohnungId:""}:{objektId:"",wohnungId:""}; }
const fpOf=async f=>{ const b=await crypto.subtle.digest("SHA-256",await f.arrayBuffer()); return [...new Uint8Array(b)].slice(0,12).map(x=>x.toString(16).padStart(2,"0")).join(""); };
/* Lese-Gedächtnis (13.12.2026): ein Bon-Foto, das die KI schon gelesen hat, wird nie ein zweites Mal gelesen –
   auch nicht nach Update, Neuladen oder erneutem Hochladen. Schlüssel = Fingerabdruck der Datei. */
const LCK="joum_lesecache";
function lcGet(fp){ if(!fp) return null; try{ return (JSON.parse(localStorage.getItem(LCK)||"{}")[fp])||null; }catch(e){ return null; } }
function lcSet(fp,v){ if(!fp||!v) return; try{ const m=JSON.parse(localStorage.getItem(LCK)||"{}"); m[fp]={...v,_t:Date.now()}; const k=Object.keys(m); if(k.length>400) k.sort((a,b)=>(m[a]._t||0)-(m[b]._t||0)).slice(0,k.length-400).forEach(x=>delete m[x]); localStorage.setItem(LCK,JSON.stringify(m)); }catch(e){} }
function doppelt(d){ return list("ausgaben").some(a=>a.datum===d.datum&&Math.abs((+a.bonGesamt||+a.betrag||0)-(+d.bonGesamt||+d.betrag||0))<0.01&&(!d.haendler||!a.haendler||hk(a.haendler)===hk(d.haendler))); }
async function anlegen(it){
  const L=it.pre, qr=L.qr, v={...(L.r.v||{})};
  if(typeof lernAnwenden==="function") lernAnwenden(v);
  const P=(Array.isArray(v.positionen)?v.positionen:[]).map(p=>({text:String(p?.text||"").slice(0,80),betrag:rc2(num(p?.betrag)),privat:!!p?.privat,unsicher:!p?.privat&&!!p?.unsicher,grund:p?.privat?String(p?.grund||"").slice(0,80):""})).filter(p=>p.text||p.betrag);
  const rules=st.bregeln?.r||{}; P.forEach(p=>{ const k=rules[posKey(p.text)]; if(k){ p.privat=k==="p"; p.unsicher=false; if(p.privat&&!p.grund) p.grund="wie beim letzten Mal"; } });
  if(qr&&qr.gesamt>0){ v.betrag=qr.gesamt; v.mwst=qr.mwst; if(qr.datum) v.datum=qr.datum; }
  const gesamt=num(v.betrag), mwst=num(v.mwst); let betrag=gesamt, mw=mwst, pr=0;
  if(P.length){ const c=posCalc(P,gesamt); pr=c.pr; betrag=c.w; if(mwst!=null&&c.g>0) mw=rc2(mwst*c.w/c.g); }
  if(betrag==null||!v.datum) return {fehler:"Betrag oder Datum nicht erkannt"};
  const ort=ortVorschlag(v);
  const d={datum:v.datum,haendler:v.haendler||"",betrag,mwst:mw,kategorie:KAT.includes(v.kategorie)?v.kategorie:"Sonstiges",umlage:!!v.umlage,kostentraeger:"Vermieter",beschreibung:v.beschreibung||"",
    objektId:ort.objektId,wohnungId:ort.wohnungId,pruefen:true,ausStapel:true,bonFp:it.fp||"",kiFelder:{haendler:v.haendler||"",kategorie:v.kategorie||"",umlage:!!v.umlage,datum:v.datum||"",betrag},kiRoh:JSON.stringify(v).slice(0,8000)};
  if(P.length) Object.assign(d,{positionen:P.map(({korr,...p})=>p),bonGesamt:gesamt??null,mwstBon:mwst??null,privatAbzug:pr});
  if(d.betrag<0||(gesamt!=null&&gesamt<0)){ d.gutschrift=true; d.beschreibung=("Gutschrift/Rückgabe (Minusbetrag) – mindert die Ausgaben. "+d.beschreibung).trim(); d.pruefen=true; } // Finanzamt: Minus bleibt Minus, immer zur Prüfung
  /* Schon vorhanden? Fehlt dort das Foto (von Hand eingetragen), wird der Bon angehängt statt übersprungen (13.12.2026) */
  const dup=list("ausgaben").find(a=>a.datum===d.datum&&Math.abs((+a.bonGesamt||+a.betrag||0)-(+d.bonGesamt||+d.betrag||0))<0.01&&(!d.haendler||!a.haendler||hk(a.haendler)===hk(d.haendler)));
  const hand=!dup&&list("ausgaben").find(a=>!a.belegAsset&&!a.kiFelder&&a.datum===d.datum&&a.haendler&&d.haendler&&hk(a.haendler).split(" ")[0]===hk(d.haendler).split(" ")[0]);
  const ziel=dup||hand;
  if(ziel){ if(ziel.belegAsset) return {doppelt:true};
    try{ const up=await st.assets.upload(L.blob||await compress(it.file)); const {id:_i,...r}=ziel; r.belegAsset=up.id; r.bonFp=d.bonFp;
      if(!r.positionen&&d.positionen) Object.assign(r,{positionen:d.positionen,bonGesamt:d.bonGesamt,mwstBon:d.mwstBon,privatAbzug:d.privatAbzug});
      if(hand&&Math.abs((+hand.betrag||0)-(+d.betrag||0))>=0.01){ r.abw={betrag:{alt:hand.betrag,neu:d.betrag}}; r.abwQuelle="Bon"; }
      await st.db.collection("ausgaben").doc(ziel.id).set(r); return {id:ziel.id,angehaengt:true}; }catch(e){ return {doppelt:true}; } }
  try{ const up=await st.assets.upload(L.blob||await compress(it.file)); d.belegAsset=up.id; }catch(e){}
  Object.keys(d).forEach(k=>{ if(d[k]==null||d[k]==="") delete d[k]; });
  const id="aus-"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  await st.db.collection("ausgaben").doc(id).set(d); return {id};
}
/* Zwei Durchgänge (10.12.2026):
   1. Schnell: gut lesbare Fotos zuerst (nach Schärfe/Kontrast sortiert), nur OCR-Text – findet die KI zu wenig Text
      oder passt die Summe nicht, kommt der Bon als „schwer“ ans Ende.
   2. Gründlich: die schweren mit größerem Bild, Bild an die KI und zweitem Kontroll-Durchgang. */
const offenSt=["warten","lesen","schwer"];
async function arbeiten(){ if(S.laeuft) return; S.laeuft=true; S.start=S.start||Date.now();
  try{
    for(const i of S.items) if(i.status==="warten"&&i.q==null&&window.bonQualitaet){ try{ const q=await window.bonQualitaet(i.file); i.q=q.score; i.qGrund=q.grund||""; }catch(e){ i.q=50; } }
    let it;
    const naechster=()=>{ const w=S.items.filter(i=>i.status==="warten"&&(i.q==null||i.q>=25)).sort((a,b)=>(b.q??50)-(a.q??50));
      if(w.length) return [w[0],"schnell"];
      const h=S.items.find(i=>i.status==="schwer"||i.status==="warten"); return h?[h,"gruendlich"]:[null]; };
    let art; while(([it,art]=naechster())[0]){
    /* Gleiches Foto zweimal hochgeladen? (Fingerabdruck der Datei) – dann gar nicht erst lesen */
    try{ it.fp=it.fp||await zeitW(fpOf(it.file),30000,"Fingerabdruck hängt"); }catch(e){}
    if(it.fp&&(list("ausgaben").some(a=>a.bonFp===it.fp)||S.items.some(o=>o!==it&&o.fp===it.fp&&o.fpAn&&["warten","lesen","schwer"].includes(o.status)))){ it.status="doppelt"; it.err="Gleiches Foto schon hochgeladen"; zeig(); continue; }
    it.fpAn=1;
    if(!await nutzen("scans")){ paketSperre("scans"); break; }
    it.status="lesen"; it.durchgang=art; S.durchgang=art; zeig();
    try{ let blob=await zeitW(compress(it.file),60000,"Foto lässt sich nicht öffnen – übersprungen"); if(window.bonZuschnitt&&/jpe?g/i.test(blob.type||"")){ try{ blob=await zeitW(window.bonZuschnitt(blob),20000,"Zuschneiden hängt"); }catch(e){} } const C=lcGet(it.fp); it.pre=C?{r:C.r,qr:C.qr,blob}:await Promise.race([belegLesen(it.file,blob,art==="schnell"?{schnell:true}:{fein:true}),new Promise(r=>setTimeout(()=>r({r:{err:"KI hat 5 Minuten nicht geantwortet – übersprungen"}}),300000))]); it.pre.blob=it.pre.blob||blob; if(!C&&!it.pre.schwer&&it.pre.r&&!it.pre.r.err) lcSet(it.fp,{r:it.pre.r,qr:it.pre.qr||null});
      if(it.pre?.schwer){ it.status="schwer"; it.err=""; }
      else if(it.pre?.r?.err){ it.status="fehler"; it.err=it.pre.r.err; }
      else { const e=await zeitW(anlegen(it),90000,"Speichern hängt – übersprungen"); it.status=e.doppelt?"doppelt":e.fehler?"fehler":"gespeichert"; it.err=e.fehler||""; it.aid=e.id||""; }
    }catch(e){ it.status=art==="schnell"?"schwer":"fehler"; it.err=String(e?.message||e).slice(0,100); }
    it.pre=null; await sichern(); zeig();
  } }finally{ S.laeuft=false; S.durchgang=""; }
  const z=s=>S.items.filter(i=>i.status===s).length;
  if(S.items.length&&!S.items.some(i=>offenSt.includes(i.status))) toast(`Belege fertig: ${z("gespeichert")} angelegt${z("doppelt")?`, ${z("doppelt")} doppelt übersprungen`:""}${z("fehler")?`, ${z("fehler")} nicht lesbar`:""} – unter „Heute“ prüfen`);
  zeig();
}
let zT=0; function zeig(){ clearTimeout(zT); zT=setTimeout(()=>{ try{ if(st.tab==="start"&&!document.getElementById("bd").classList.contains("open")) render(); }catch(e){} },300); }
/* Für „Heute“: Fortschritt und Prüfaufgabe */
window.__stapelOffen=()=>S.items.some(i=>offenSt.includes(i.status));
window.stapelAufgaben=function(att){ try{
  const z=s=>S.items.filter(i=>i.status===s).length, n=S.items.length, offen=z("warten")+z("lesen")+z("schwer");
  if(offen){ const K=typeof kiStatusHol==="function"?kiStatusHol():null, mt=typeof minTxt==="function"?minTxt:(x=>Math.round(x/60)+" Min.");
    const fertig=`${z("gespeichert")} angelegt${z("doppelt")?` · ${z("doppelt")} doppelt`:""}${z("fehler")?` · ${z("fehler")} nicht lesbar`:""}`;
    const schw=z("schwer")+S.items.filter(i=>i.status==="lesen"&&i.durchgang==="gruendlich").length;
    let s2=fertig+" · du kannst weiterarbeiten";
    if(K){ const proBon=K.schnitt.beleg, belegeZeit=offen*proBon;
      if(K.jetzt?.art==="vertrag"){ const rest=Math.min(K.jetzt.seiten,3)*K.schnitt.vertragSeite-K.jetzt.seit; s2=`Wartet, bis der Vertrag fertig gelesen ist${rest>30?` (noch ca. ${mt(rest)})`:""}. Danach ca. ${mt(belegeZeit)} für ${offen} Beleg${offen>1?"e":""}.`; }
      else if(S.durchgang==="gruendlich") s2=`${fertig} · jetzt die schwer lesbaren: noch ${schw}, ca. ${mt(schw*proBon*2)}`;
      else s2=`${fertig} · noch ca. ${mt(Math.max(0,offen-schw)*proBon)} für die gut lesbaren${schw?`, ${schw} schwer lesbare kommen am Ende dran`:""}`; }
    else if(schw) s2=`${fertig} · ${schw} schwer lesbare kommen am Ende dran`;
    att.unshift({c:"neutral",prog:1,x:`data-act="stapelAbbruch"`,pct:Math.round((n-offen)/n*100),t:`Belege werden gelesen: ${n-offen} von ${n}${S.durchgang==="gruendlich"?" · 2. Durchgang":""}`,s:s2+" · Bitte die App ab und zu öffnen – geschlossen pausiert das Lesen.",a:""}); }
  const fe=S.items.filter(i=>i.status==="fehler");
  if(fe.length&&!offen) att.unshift({c:"bad",t:`${fe.length} Bon${fe.length>1?"s":""} nicht lesbar`,s:fe[0].err||"Bitte einzeln scannen oder von Hand eintragen",a:`<button class="btn sm" data-act="stapelFehler">Ansehen</button><button class="btn sm ghost" data-act="stapelLeeren">Ausblenden</button>`});
  const pr=list("ausgaben").filter(a=>a.pruefen);
  if(pr.length) att.unshift({c:"warn",t:pr.length>1?`${pr.length} neue Belege prüfen`:"1 neuer Beleg prüfen",s:`${eur(pr.reduce((x,a)=>x+(+a.betrag||0),0))} · ${pr.filter(a=>!a.objektId).length?`${pr.filter(a=>!a.objektId).length} ohne Objekt · `:""}einmal kurz drüberschauen`,a:`<button class="btn sm pri" data-act="belegPruefliste">Prüfen</button>`});
}catch(e){} };
ACT.belegPruefliste=()=>{ const pr=list("ausgaben").filter(a=>a.pruefen).sort((a,b)=>String(b.datum||"").localeCompare(String(a.datum||"")));
  if(!pr.length){ closeSheet(); toast("Alles geprüft ✓"); render(); return; }
  openSheet(`<div class="spread"><h2>Belege prüfen (${pr.length})</h2><button class="btn sm ghost" data-act="close">Schließen</button></div>
  <div class="small">Stimmt alles? Dann „✓ Passt“. Sonst „Ändern“ – deine Korrektur merkt sich die KI.</div>
  <div class="row"><button class="btn sm" data-act="belegAllePassen">Alle ohne Fehler übernehmen</button><button class="btn sm ghost" data-act="belegExportClaude">📦 Für Claude zum Gegenprüfen</button></div>
  <div class="list">${pr.slice(0,80).map(a=>`<div class="item${a.objektId?"":" s-warn"}"><div class="head" style="align-items:center">${a.belegAsset?`<a href="${esc(assetUrl(a.belegAsset))}" target="_blank" rel="noopener"><img class="thumb" style="width:46px;height:46px;object-fit:cover;border-radius:10px" src="${esc(assetUrl(a.belegAsset))}" alt="Bon"></a>`:""}<div style="flex:1;min-width:0"><b>${esc(a.haendler||"Unbekannt")} · ${esc(eur(a.betrag))}</b><div class="meta">${esc(fmtDate(a.datum))} · ${esc(a.kategorie||"")}${a.privatAbzug?` · − ${esc(eur(a.privatAbzug))} privat`:""} · ${a.objektId?esc(objName(a.objektId)+(a.wohnungId?" · "+(wohn(a.wohnungId)?.lage||""):"")):"<b>Objekt fehlt</b>"}</div></div></div>
    <div class="row"><button class="btn sm pri" data-act="belegPasst" data-id="${esc(a.id)}" ${a.objektId?"":"disabled"}>✓ Passt</button><button class="btn sm" data-act="belegAendern" data-id="${esc(a.id)}">Ändern</button><button class="btn sm ghost" data-act="belegWeg" data-id="${esc(a.id)}">Löschen</button></div>${a.objektId?"":`<div class="row"><span class="small">Für welches Haus?</span>${list("objekte").filter(o=>!o.verkauft).map(o=>`<button class="btn sm" data-act="belegObj" data-id="${esc(a.id)}" data-o="${esc(o.id)}">${esc(o.name||o.id)}</button>`).join("")}</div>`}</div>`).join("")}</div>`); };
ACT.belegObj=async d=>{ const a=st.data.ausgaben[d.id]; if(!a) return; const {id:_i,...r}=a; r.objektId=d.o; await st.db.collection("ausgaben").doc(d.id).set(r); setTimeout(ACT.belegPruefliste,150); };
async function passt(id,still){ const a=st.data.ausgaben[id]; if(!a) return; const {id:_i,...r}=a; delete r.pruefen; await st.db.collection("ausgaben").doc(id).set(r);
  if(typeof lernMerken==="function"&&a.kiFelder){ try{ await lernMerken({...a.kiFelder,kasse:""},r); }catch(e){} } if(!still) setTimeout(ACT.belegPruefliste,150); }
ACT.belegPasst=d=>passt(d.id);
/* Paket für Claude: Bon-Fotos + was die KI gelesen hat → in den Claude-Chat hochladen, Claude vergleicht Foto ↔ Ergebnis */
ACT.belegExportClaude=async()=>{ try{
  let l=list("ausgaben").filter(a=>a.ausStapel||a.pruefen); if(!l.length){ const ab=new Date(Date.now()-90*864e5).toISOString().slice(0,10); l=list("ausgaben").filter(a=>a.belegAsset&&String(a.datum||"")>=ab); }
  l=l.sort((a,b)=>String(a.datum||"").localeCompare(String(b.datum||""))).slice(-150);
  if(!l.length){ toast("Noch keine Belege mit Foto gefunden – erst über „Viele Bons auf einmal“ hochladen"); return; }
  toast(`Paket wird gepackt (${l.length} Belege) …`);
  if(!window.JSZip) await new Promise((res,rej)=>{ const sc=document.createElement("script"); sc.src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"; sc.onload=res; sc.onerror=rej; document.head.appendChild(sc); });
  const zip=new JSZip(), q=x=>`"${String(x??"").replace(/"/g,'""')}"`, zeilen=[["Nr","Foto","Haendler","Datum","Betrag_Wohnung","Bon_gesamt","Privat_abgezogen","MwSt","Kategorie","Umlage","Haus","Positionen","Status","KI_gelesen"].join(";")];
  let n=0;
  for(const a of l){ n++; const nr=String(n).padStart(3,"0"), name=`${nr}_${String(a.haendler||"bon").replace(/[^A-Za-z0-9äöüÄÖÜß]+/g,"-").slice(0,30)}.jpg`;
    if(a.belegAsset){ try{ const r=await fetch(assetUrl(a.belegAsset)); if(r.ok) zip.file("fotos/"+name,await r.blob()); }catch(e){} }
    const pos=(a.positionen||[]).map(p=>`${p.privat?"[privat] ":""}${p.text}: ${p.betrag}`).join(" | ");
    zeilen.push([nr,name,a.haendler,a.datum,a.betrag,a.bonGesamt??a.betrag,a.privatAbzug||0,a.mwst??"",a.kategorie,a.umlage?"ja":"nein",a.objektId?objName(a.objektId):"",pos,a.pruefen?"noch prüfen":"bestätigt",a.kiFelder?JSON.stringify(a.kiFelder):""].map(q).join(";")); }
  zip.file("ergebnisse.csv","\ufeff"+zeilen.join("\r\n"));
  zip.file("LIES-MICH.txt","Dieses Paket in den Claude-Chat hochladen und schreiben: \"Bitte Belege gegenprüfen\".\nClaude vergleicht jedes Foto in fotos/ mit der Zeile in ergebnisse.csv und meldet Fehler sowie Regeln für den Lern-Speicher.");
  const blob=await zip.generateAsync({type:"blob"});
  await saveFile(`Belege-fuer-Claude_${today()}.zip`,blob); toast(`Paket fertig: ${l.length} Belege, ${(blob.size/1048576).toFixed(1)} MB – jetzt in den Claude-Chat hochladen`);
}catch(e){ toast("Paket konnte nicht erstellt werden: "+(e.message||e)); } };
ACT.belegAllePassen=async()=>{ const l=list("ausgaben").filter(a=>a.pruefen&&a.objektId); for(const a of l) await passt(a.id,true); toast(`${l.length} übernommen`); setTimeout(ACT.belegPruefliste,200); };
ACT.belegAendern=d=>{ closeSheet(); setTimeout(()=>openForm("ausgaben",d.id),60); };
ACT.belegWeg=async d=>{ if(!await ask("Diesen Beleg wieder löschen?")) return; await st.db.collection("ausgaben").doc(d.id).delete(); setTimeout(ACT.belegPruefliste,150); };
ACT.stapelFehler=()=>{ const fe=S.items.filter(i=>i.status==="fehler"); openSheet(`<div class="spread"><h2>Nicht lesbare Bons</h2><button class="btn sm ghost" data-act="close">Schließen</button></div><div class="list">${fe.map(i=>`<div class="item"><div class="head"><b>${esc(i.file?.name||"Foto")}</b></div><div class="meta">${esc(i.err||"")}</div><div class="row"><button class="btn sm pri" data-act="stapelEinzeln" data-id="${i.id}">Einzeln scannen</button><button class="btn sm ghost" data-act="stapelSkip" data-id="${i.id}">Weg</button></div></div>`).join("")}</div>`); };
ACT.stapelAbbruch=async()=>{ const n=S.items.filter(i=>offenSt.includes(i.status)).length; if(!confirm(`Die restlichen ${n} Belege nicht mehr lesen? (Die Fotos werden verworfen – schon angelegte Belege bleiben.)`)) return; S.items=S.items.filter(i=>!offenSt.includes(i.status)||i.status==="lesen"); S.items.forEach(i=>{ if(i.status==="lesen") i.abbruch=true; }); await sichern(); render(); toast("Beleg-Lesen gestoppt"); };
ACT.stapelLeeren=()=>{ S.items=S.items.filter(i=>offenSt.includes(i.status)); render(); };
ACT.stapelEinzeln=d=>{ const it=S.items.find(i=>i.id===d.id); if(!it) return; closeSheet(); it.status="uebersprungen"; setTimeout(()=>scanBeleg({files:[it.file]}),80); };
ACT.stapelSkip=d=>{ const it=S.items.find(i=>i.id===d.id); if(it) it.status="uebersprungen"; ACT.stapelFehler(); if(!S.items.some(i=>i.status==="fehler")) closeSheet(); render(); };
ACT.stapelPruefen=()=>ACT.belegPruefliste();
/* Ein Knopf für alle Belege: fotografieren (einer nach dem anderen) oder Fotos/PDFs wählen (auch mehrere) – alles läuft im Hintergrund */
async function hinzu(files){ const neu=[]; for(const f of files){ if(f.type==="application/pdf"||/\.pdf$/i.test(f.name||"")){ try{ const ims=await pdfPages(f,1); if(ims[0]){ const b=ims[0]; neu.push(new File([b],(f.name||"rechnung").replace(/\.pdf$/i,"")+".jpg",{type:"image/jpeg"})); } else toast("PDF konnte nicht gelesen werden: "+(f.name||"")); }catch(e){ toast("PDF konnte nicht gelesen werden"); } } else neu.push(f); }
  neu.slice(0,200).forEach((f,n)=>S.items.push({id:Date.now().toString(36)+n+Math.random().toString(36).slice(2,5),file:f,status:"warten"})); await sichern(); arbeiten(); return neu.length; }
ACT.belegeNeu=async()=>{ await laden(); let anzahl=0;
  const zeichne=()=>{ const prN=list("ausgaben").filter(a=>a.pruefen).length; return openSheet(`<div class="spread"><h2>Belege & Rechnungen</h2><button class="btn sm ghost" data-act="close">${anzahl?"Fertig":"Schließen"}</button></div>
  ${prN?`<div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin:8px 0"><b>${prN} Beleg${prN>1?"e":""} kurz prüfen</b><button class="btn sm pri" data-act="belegPruefliste">Jetzt prüfen</button></div>`:""}
  ${anzahl?`<div class="note">✓ ${anzahl} Beleg${anzahl>1?"e":""} übernommen – die KI liest im Hintergrund. Du kannst weiterfotografieren oder auf „Fertig“ tippen.</div>`:`<div class="small">Ein Foto pro Bon. Du kannst auch viele auf einmal wählen – die KI liest alles im Hintergrund, du prüfst später unter „Heute“.</div>`}
  <button type="button" class="btn pri upl" style="width:100%;margin:10px 0 8px" data-upl-cam="bnCam" data-upl-gal="bnGal">${typeof UPLSVG!=="undefined"?UPLSVG:""}<span>${anzahl?"Nächsten Bon hochladen":"Bons hochladen – Kamera, Fotos oder PDF"}</span></button><input id="bnCam" class="hide" type="file" accept="image/*" capture="environment"><input id="bnGal" class="hide" type="file" accept="image/*,application/pdf,.pdf" multiple>
  <button class="btn" style="width:100%;margin-top:8px" data-act="belegeKopie">📋 Für Claude kopieren</button>
  ${list("objekte").filter(o=>!o.verkauft).length>1?`<div class="field" style="margin-top:10px"><label for="bnObj" class="small">Für welches Haus? (optional)</label><select id="bnObj"><option value="">Automatisch erkennen</option>${list("objekte").filter(o=>!o.verkauft).map(o=>`<option value="${esc(o.id)}"${S.objekt===o.id?" selected":""}>${esc(o.name||o.id)}</option>`).join("")}</select></div>`:""}`); };
  const verbinde=()=>{ const ob=document.getElementById("bnObj"); if(ob) ob.onchange=()=>{ S.objekt=ob.value||""; };
    const nimm=async inp=>{ const fs=[...inp.files]; inp.value=""; if(!fs.length) return; if(ob) S.objekt=ob.value||""; const n=await hinzu(fs); anzahl+=n; if(fs.length>1||!inp.hasAttribute("capture")){ closeSheet(); st.tab="start"; render(); toast(`${n} Beleg${n>1?"e":""} übernommen – die KI liest im Hintergrund`); } else { zeichne(); verbinde(); } };
    const c=document.getElementById("bnCam"), g=document.getElementById("bnGal"); if(c) c.onchange=()=>nimm(c); if(g) g.onchange=()=>nimm(g); };
  zeichne(); verbinde(); };
ACT.belegeKopie=()=>{ const pr=list("ausgaben").filter(a=>a.pruefen).sort((a,b)=>String(b.datum||"").localeCompare(String(a.datum||""))), neu=list("ausgaben").filter(a=>a.ausStapel&&!a.pruefen).sort((a,b)=>String(b.datum||"").localeCompare(String(a.datum||""))).slice(0,40), ab=list("ausgaben").filter(a=>a.abw);
  const z=a=>`${a.haendler||"?"} | ${(+a.betrag||0).toFixed(2)} | ${a.datum||"?"} | ${a.kategorie||""}${a.privatAbzug?` | privat ${(+a.privatAbzug).toFixed(2)}`:""}${(a.positionen||[]).length?` | ${a.positionen.length} Pos.`:""}${a.objektId?` | ${st.data.objekte[a.objektId]?.name||a.objektId}`:" | ohne Haus"}`;
  const txt="JoumHome-Belege "+new Date().toLocaleString("de-DE")+"\n\nZum Prüfen ("+pr.length+"):\n"+pr.map((a,i)=>`${i+1}: ${z(a)}`).join("\n")
    +(ab.length?"\n\nAbweichungen ("+ab.length+"):\n"+ab.map(a=>`${z(a)} | ${Object.entries(a.abw).map(([k,v])=>`${k}: ${v.alt} → ${v.neu}`).join(", ")}`).join("\n"):"")
    +(neu.length?"\n\nSchon bestätigt (zuletzt "+neu.length+"):\n"+neu.map(z).join("\n"):"")
    +(S.items.length?"\n\nStapel: "+S.items.map(i=>i.status+(i.err?"("+i.err+")":"")).join(", "):"");
  try{ navigator.clipboard.writeText(txt); toast("Kopiert – im Claude-Chat einfügen"); }catch(e){ prompt("Kopieren:",txt); } };
ACT.stapelOpen=async()=>{ await laden();
  openSheet(`<div class="spread"><h2>Viele Bons auf einmal</h2><button class="btn sm ghost" data-act="close">Schließen</button></div>
  <p class="muted">Wähle alle Bon-Fotos oder Screenshots auf einmal aus (bis zu 200, ein Bon pro Foto). Danach kannst du sofort weiterarbeiten: Die KI liest im Hintergrund, legt jede Ausgabe an und erkennt doppelte Bons. Unter „Heute“ prüfst du am Ende alles mit „✓ Passt“.</p>
  ${list("objekte").filter(o=>!o.verkauft).length>1?`<label class="small" for="stapelObj">Für welches Haus? (optional)</label><select id="stapelObj"><option value="">Automatisch erkennen</option>${list("objekte").filter(o=>!o.verkauft).map(o=>`<option value="${esc(o.id)}"${S.objekt===o.id?" selected":""}>${esc(o.name||o.id)}</option>`).join("")}</select>`:""}
  <label class="btn pri" style="display:block;text-align:center;margin:8px 0">📷 Fotos auswählen<input id="stapelIn" type="file" accept="image/*" multiple hidden></label>
  ${S.items.some(i=>offenSt.includes(i.status))?`<div class="small">Gerade in Arbeit: ${S.items.filter(i=>offenSt.includes(i.status)).length} Bons.</div>`:""}`);
  const so=document.getElementById("stapelObj"); if(so) so.onchange=()=>{ S.objekt=so.value||""; };
  const inp=document.getElementById("stapelIn"); if(inp) inp.onchange=async()=>{ const fs=[...inp.files].slice(0,200); if(!fs.length) return; if(so) S.objekt=so.value||""; S.start=Date.now(); fs.forEach((f,n)=>S.items.push({id:Date.now().toString(36)+n+Math.random().toString(36).slice(2,5),file:f,status:"warten"})); await sichern(); closeSheet(); st.tab="start"; render(); toast(`${fs.length} Bons übernommen – die KI liest im Hintergrund, du kannst weiterarbeiten`); arbeiten(); };
  if(S.items.some(i=>i.status==="warten")) arbeiten(); };

/* „Teilen“ aus anderen Apps (13.12., Giyan): PDF-Rechnung/Foto/Screenshot in Adobe, Mail, WhatsApp … → Teilen → JoumHome.
   Fenster „Für welches Haus?“ – meistgenutztes Haus zuerst (wie WhatsApp die häufigen Kontakte). Mit „Immer direkt“ geht es ohne Frage. */
const TK="jh_teilen_haeufig", TI="jh_teilen_immer";
const lsJ=(k,d)=>{ try{ return JSON.parse(localStorage.getItem(k))??d; }catch(e){ return d; } }, lsS=(k,v)=>{ try{ localStorage.setItem(k,JSON.stringify(v)); }catch(e){} };
async function teilenUebernehmen(files,oid,immer){ closeSheet(); await laden(); const h=lsJ(TK,{}); const k=oid||"_auto"; h[k]=(h[k]||0)+1; lsS(TK,h); if(immer) lsS(TI,oid||"_auto");
  files=await bankWeiche([...files]); if(!files.length) return; S.objekt=oid||""; const n=await hinzu(files); st.tab="start"; render();
  toast(n?`✓ ${n} Beleg${n>1?"e":""} ${oid?"für "+(st.data.objekte[oid]?.name||"Haus"):""} übernommen – die KI liest im Hintergrund`:"Datei konnte nicht gelesen werden"); }
/* Nichts angekommen (14.12.): statt nur einer Meldung ein Fenster mit „Datei auswählen“ und was genau ankam */
function teilenLeer(g){ const d=(g.diag||[]).length?g.diag.join("<br>"):`${esc(String(g.anzahl??"0"))} Datei(en) empfangen`;
  openSheet(`<div class="spread"><h2>Datei kam nicht an</h2><button class="btn sm ghost" data-act="close">Schließen</button></div>
  <div class="small">${g.fehlt?"Die App war beim Teilen noch nicht bereit.":g.text?"Die andere App hat nur einen Text oder Link geschickt, keine Datei.":"Die andere App hat keine lesbare PDF- oder Foto-Datei mitgeschickt."} Wähle die Datei einfach hier aus – z. B. aus „Downloads“.</div>
  <div class="row"><button type="button" class="btn pri upl" data-upl-cam="tlCam" data-upl-gal="tlGal">${typeof UPLSVG!=="undefined"?UPLSVG:""}<span>Datei auswählen</span></button><input id="tlCam" class="hide" type="file" accept="image/*" capture="environment"><input id="tlGal" class="hide" type="file" accept="image/*,application/pdf,.pdf" multiple data-selbst></div>
  <details class="small" style="margin-top:8px"><summary>Was angekommen ist</summary><div style="margin-top:6px">${d}${g.text?`<br>Text: ${esc(String(g.text).slice(0,160))}`:""}</div></details>`);
  const go=e=>{ const fs=[...e.target.files]; e.target.value=""; if(fs.length&&window.dokEingang){ closeSheet(); window.dokEingang(fs); } };
  document.getElementById("tlGal").onchange=go; document.getElementById("tlCam").onchange=go; }
async function teilenFenster(g){ const files=(g.files||[]).filter(f=>/^image\//.test(f.type)||f.type==="application/pdf"||/\.(pdf|jpe?g|png|heic|webp)$/i.test(f.name||""));
  if(!files.length){ teilenLeer(g); return; }
  const obs=list("objekte").filter(o=>!o.verkauft), h=lsJ(TK,{}), immer=lsJ(TI,"");
  const name=o=>o?(st.data.objekte[o]?.name||o):"KI erkennt das Haus";
  if(immer&&(immer==="_auto"||st.data.objekte[immer])){ let t=3; const oid=immer==="_auto"?"":immer;
    openSheet(`<h2>Beleg empfangen</h2><div class="small">${esc(files.map(f=>f.name).join(", "))}</div><div class="note" style="margin:10px 0">Geht direkt an <b>${esc(name(oid))}</b> … <span id="tlZ">${t}</span></div>
      <div class="row"><button class="btn pri" data-act="teilenJetzt">Jetzt</button><button class="btn" data-act="teilenAnders">Anderes Haus</button></div>`);
    const iv=setInterval(()=>{ t--; const z=document.getElementById("tlZ"); if(!z){ clearInterval(iv); return; } z.textContent=t; if(t<=0){ clearInterval(iv); teilenUebernehmen(files,oid); } },1000);
    ACT.teilenJetzt=()=>{ clearInterval(iv); teilenUebernehmen(files,oid); };
    ACT.teilenAnders=()=>{ clearInterval(iv); lsS(TI,""); teilenFenster(g); }; return; }
  const ids=[...obs.map(o=>o.id),"_auto"].sort((a,b)=>(h[b]||0)-(h[a]||0));
  openSheet(`<div class="spread"><h2>Beleg für …</h2><button class="btn sm ghost" data-act="close">Abbrechen</button></div>
    <div class="small" style="margin-bottom:8px">${files.length>1?files.length+" Dateien":esc(files[0].name)}</div>
    <div class="list">${ids.map((id,i)=>`<button class="item tap" style="width:100%;text-align:left;display:flex;flex-direction:row;align-items:center;justify-content:flex-start;gap:12px;padding:14px" data-act="teilenZiel" data-id="${esc(id)}"><span class="tile" style="flex:none">${id==="_auto"?"✨":"🏠"}</span><span style="flex:1;text-align:left"><b>${esc(name(id==="_auto"?"":id))}</b>${i===0&&h[id]?`<div class="meta">zuletzt am häufigsten</div>`:""}</span><span style="flex:none;font-size:20px;opacity:.6">›</span></button>`).join("")}</div>
    <label style="display:flex;margin-top:12px;gap:8px;align-items:center"><input type="checkbox" id="tlImmer"><span class="small">Nächstes Mal ohne Frage an dieses Ziel</span></label>`);
  ACT.teilenZiel=d=>{ const im=document.getElementById("tlImmer")?.checked; teilenUebernehmen(files,d.id==="_auto"?"":d.id,im); }; }
(async()=>{ if(typeof window.joumGeteilt!=="function"||!/[?&]geteilt=/.test(location.search)) return;
  for(let i=0;i<60;i++){ try{ if(isAdmin()&&!isTenant()&&list("objekte").length) break; }catch(e){} await new Promise(r=>setTimeout(r,250)); }
  try{ const g=await window.joumGeteilt(); if(g){ if(window.dokEingang&&(g.files||[]).length){ const h=lsJ(TK,{}), im=lsJ(TI,""), top=Object.entries(h).filter(([k])=>k!=="_auto"&&st.data.objekte[k]).sort((a,b)=>b[1]-a[1])[0]; window.dokEingang(g.files,(im&&im!=="_auto"&&st.data.objekte[im])?im:(top?top[0]:"")); } else teilenFenster(g); } }catch(e){ toast("Teilen fehlgeschlagen: "+(e.message||e)); } })();
window.__jhTeilenTest=teilenFenster; window.__jhTeilenLeer=teilenLeer;
/* Kontoauszug als „Beleg“ geschickt? → nicht als Beleg speichern, sondern Mieteingänge zuordnen (14.12.: 2 Kontoauszüge wurden als Belege über 7.023,80 € gelesen) */
async function bankWeiche(files){ const rest=[]; for(const f of files){ let tx=null;
    if((f.type==="application/pdf"||/\.pdf$/i.test(f.name||""))&&typeof pdfZeilen==="function"){ try{ const z=await pdfZeilen(f), t=z.join("\n"); if(/kontoauszug|kontostand|buchungstag|wertstellung|valuta|ums(ä|ae)tze/i.test(t)){ const x=parseBankText(z); if(x.length>=2) tx=x; } }catch(e){} }
    if(tx){ setTimeout(()=>window.openBankTx&&window.openBankTx(tx),500); toast("Das ist ein Kontoauszug – die Eingänge werden den Mieten zugeordnet"); } else rest.push(f); }
  return rest; }
window.__jhBelegeHinzu=async(files,oid)=>{ files=await bankWeiche([...files]); if(!files.length) return 0; await laden(); S.objekt=oid||""; if(oid){ const h=lsJ(TK,{}); h[oid]=(h[oid]||0)+1; lsS(TK,h); } return hinzu(files); };
setTimeout(async()=>{ try{ if(isAdmin()&&!isTenant()){ await laden(); if(S.items.length){ toast(`${S.items.length} Bons warten noch – KI liest im Hintergrund weiter`); arbeiten(); } } }catch(e){} },5000);
})();
