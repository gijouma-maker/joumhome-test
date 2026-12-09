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

/* ---------- Stapel ---------- */
const S={items:[],laeuft:false,geladen:false};
const ST_TXT={warten:"⏳ wartet",lesen:"🔍 KI liest …",bereit:"✓ bereit zum Prüfen",fehler:"⚠ nicht lesbar",gespeichert:"💾 gespeichert",uebersprungen:"✕ übersprungen"};
async function sichern(){ try{ await stashSet("stapel",S.items.filter(i=>!["gespeichert","uebersprungen"].includes(i.status)).map(i=>({id:i.id,file:i.file}))); }catch(e){} }
async function laden(){ if(S.geladen) return; S.geladen=true; try{ const l=await stashGet("stapel"); if(Array.isArray(l)&&l.length){ l.forEach(x=>{ if(x&&x.file&&!S.items.some(i=>i.id===x.id)) S.items.push({id:x.id,file:x.file,status:"warten"}); }); } }catch(e){} }
function neuZeichnen(){ const b=document.getElementById("stapelBox"); if(b) b.innerHTML=boxHtml(); }
function boxHtml(){ const z=s=>S.items.filter(i=>i.status===s).length, offen=S.items.filter(i=>!["gespeichert","uebersprungen"].includes(i.status));
  return `<div class="item"><div class="head"><b>${S.items.length} Bons im Stapel</b><span class="pill">${z("bereit")} bereit</span></div><div class="meta">${z("warten")+z("lesen")} warten auf die KI · ${z("gespeichert")} gespeichert${z("fehler")?` · ${z("fehler")} nicht lesbar`:""}</div></div>
  <div class="row"><button class="btn pri" data-act="stapelPruefen" ${z("bereit")?"":"disabled"}>Nächsten prüfen & speichern</button></div>
  ${offen.slice(0,60).map((i,n)=>`<div class="item"><div class="head"><b>Bon ${S.items.indexOf(i)+1}${i.pre?.r?.v?.haendler?` · ${esc(i.pre.r.v.haendler)}`:""}</b><span class="pill">${ST_TXT[i.status]}</span></div><div class="meta">${i.pre?.r?.v?`${i.pre.r.v.betrag!=null?eur(num(i.pre.qr?.gesamt??i.pre.r.v.betrag)):""} ${i.pre.r.v.datum?fmtDate(i.pre.qr?.datum||i.pre.r.v.datum):""}${i.pre.qr?" · QR ✓":""}`:""}</div><div class="row"><button class="btn sm ghost" data-act="stapelSkip" data-id="${i.id}">Überspringen</button>${i.status==="fehler"||i.status==="bereit"?`<button class="btn sm" data-act="stapelEinzeln" data-id="${i.id}">Öffnen</button>`:""}</div></div>`).join("")}`; }
async function arbeiten(){ if(S.laeuft) return; S.laeuft=true;
  try{ let it; while((it=S.items.find(i=>i.status==="warten"))){
    if(!await nutzen("scans")){ paketSperre("scans"); break; }
    it.status="lesen"; neuZeichnen();
    try{ const blob=await compress(it.file); it.pre=await belegLesen(it.file,blob,{}); it.status=it.pre?.r?.err?"fehler":"bereit"; }catch(e){ it.status="fehler"; }
    neuZeichnen();
  } }finally{ S.laeuft=false; }
  const b=S.items.filter(i=>i.status==="bereit").length; if(b&&!document.getElementById("stapelBox")) toast(`Stapel: ${b} Bons fertig gelesen – bitte prüfen`);
}
function oeffne(it){ if(!it) { toast("Stapel fertig ✓"); setTimeout(ACT.stapelOpen,400); return; }
  scanBeleg({files:[it.file],pre:it.status==="bereit"?it.pre:null,afterSave:async()=>{ it.status="gespeichert"; it.pre=null; await sichern(); setTimeout(()=>oeffne(S.items.find(i=>i.status==="bereit")),700); }}); }
ACT.stapelOpen=async()=>{ await laden();
  openSheet(`<div class="spread"><h2>Viele Bons auf einmal</h2><button class="btn sm ghost" data-act="close">Schließen</button></div>
  <p class="muted">Fotografiere deine Bons vorher mit der Handy-Kamera (ein Bon pro Foto, QR-Code mit drauf) und wähle hier alle auf einmal aus – bis zu 200. Die KI liest sie nacheinander im Hintergrund (eigene KI ca. ½–1 Min. pro Bon). Du prüfst jeden kurz und speicherst – jede Korrektur landet im Lern-Speicher.</p>
  <label class="btn" style="display:block;text-align:center;margin:8px 0">📷 Fotos auswählen<input id="stapelIn" type="file" accept="image/*" multiple hidden></label>
  <div id="stapelBox">${boxHtml()}</div>`);
  const inp=document.getElementById("stapelIn"); if(inp) inp.onchange=async()=>{ const fs=[...inp.files].slice(0,200); fs.forEach((f,n)=>S.items.push({id:Date.now().toString(36)+n+Math.random().toString(36).slice(2,5),file:f,status:"warten"})); await sichern(); neuZeichnen(); toast(`${fs.length} Bons im Stapel – KI liest …`); arbeiten(); };
  if(S.items.some(i=>i.status==="warten")) arbeiten(); };
ACT.stapelPruefen=()=>oeffne(S.items.find(i=>i.status==="bereit"));
ACT.stapelEinzeln=d=>oeffne(S.items.find(i=>i.id===d.id));
ACT.stapelSkip=async d=>{ const it=S.items.find(i=>i.id===d.id); if(it){ it.status="uebersprungen"; it.pre=null; await sichern(); neuZeichnen(); } };
setTimeout(async()=>{ try{ if(isAdmin()&&!isTenant()){ await laden(); if(S.items.length){ toast(`${S.items.length} Bons im Stapel – KI liest weiter`); arbeiten(); } } }catch(e){} },5000);
})();
