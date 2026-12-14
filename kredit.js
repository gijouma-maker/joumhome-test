/* Kredit einmal eintragen – die App rechnet den Tilgungsplan selbst:
   Zinsen pro Monat/Jahr, Restschuld, Ende der Zinsbindung. Grundlage: laufende Kosten mit Art „Kreditrate Bank“
   und den Feldern darlehen (Restschuld zum Stand „seit“), zinssatz (% p. a.), zinsbindung (Datum).
   Annuitätendarlehen: jeden Monat Zinsen = Restschuld × Zinssatz / 12, Tilgung = Rate − Zinsen. */
(function(){
const r2=x=>Math.round(x*100)/100;
function plan(f){
  const D=Number(f.darlehen)||0, p=Number(String(f.zinssatz??"").replace(",","."))||0, iv=({"monatlich":1,"vierteljährlich":3,"halbjährlich":6,"jährlich":12})[f.intervall]||1;
  const rate=(Number(f.betrag)||0)/iv; // Monatsrate
  if(!D||!p||!rate||!f.seit) return null;
  const out=[]; let rest=D, [y,m]=String(f.seit).slice(0,7).split("-").map(Number); if(!y||!m) return null;
  for(let i=0;i<600&&rest>0.005;i++){
    const ym=`${y}-${String(m).padStart(2,"0")}`; if(f.bis&&!(f.seit&&f.bis<f.seit)&&ym>String(f.bis).slice(0,7)) break;
    const zins=rest*p/100/12, tilg=Math.min(rest,rate-zins);
    if(tilg<=0){ out.push({ym,zins:r2(zins),tilg:0,rest:r2(rest),fehler:"Rate deckt die Zinsen nicht"}); break; }
    rest-=tilg; out.push({ym,zins:r2(zins),tilg:r2(tilg),rest:r2(Math.max(0,rest))});
    m++; if(m>12){ m=1; y++; }
  }
  return {monate:out,rate:r2(rate),ende:out.length?out[out.length-1].ym:null};
}
function kredite(oid){ return (typeof list==="function"?list("fixkosten"):[]).filter(f=>f.objektId===oid&&(typeof istKredit==="function"?istKredit(f):f.kategorie==="Kreditrate Bank")&&Number(f.darlehen)&&Number(String(f.zinssatz??"").replace(",","."))); }
window.kreditPlan=plan;
window.kreditZinsenJahr=function(oid,y){ let s=0,hat=false; for(const f of kredite(oid)){ const pl=plan(f); if(!pl) continue; hat=true; pl.monate.forEach(x=>{ if(x.ym.startsWith(String(y))) s+=x.zins; }); } return hat?r2(s):null; };
window.kreditZinsMonat=function(oid,ym){ let s=0,hat=false; for(const f of kredite(oid)){ const pl=plan(f); if(!pl) continue; const x=pl.monate.find(v=>v.ym===ym); if(x){ hat=true; s+=x.zins; } } return hat?r2(s):null; };
window.kreditRest=function(oid,ym){ let s=0,hat=false; for(const f of kredite(oid)){ const pl=plan(f); if(!pl) continue; hat=true; const x=pl.monate.filter(v=>v.ym<=ym).pop(); s+=x?x.rest:Number(f.darlehen)||0; } return hat?r2(s):null; };
window.kreditBindungen=function(){ const t=today(), out=[]; for(const f of list("fixkosten")){ if(f.kategorie!=="Kreditrate Bank"||!f.zinsbindung) continue; const tage=Math.round((new Date(f.zinsbindung)-new Date(t))/864e5); if(tage<=365&&tage>=-30) out.push({f,tage}); } return out; };
/* Ansicht Tilgungsplan */
ACT.kreditPlan=d=>{ const f=st.data.fixkosten[d.id]; if(!f) return; const pl=plan(f), o=st.data.objekte[f.objektId];
  if(!pl){ toast("Für den Plan fehlen Darlehen, Zinssatz, Rate oder Startdatum"); return; }
  const jahre={}; pl.monate.forEach(x=>{ const y=x.ym.slice(0,4); const j=jahre[y]||(jahre[y]={zins:0,tilg:0,rest:0}); j.zins+=x.zins; j.tilg+=x.tilg; j.rest=x.rest; });
  const ym=curYm(), jetzt=pl.monate.filter(x=>x.ym<=ym).pop(), mo=s=>{ const [y,m]=String(s).split("-"); return `${m}.${y}`; };
  const fb=pl.monate.find(x=>x.fehler);
  const bindRest=f.zinsbindung?pl.monate.filter(x=>x.ym<=String(f.zinsbindung).slice(0,7)).pop():null;
  openSheet(`<div class="spread"><h2>Tilgungsplan</h2><button class="btn sm ghost" data-act="close">Schließen</button></div>
  <div class="small">${esc(f.anbieter||"Kredit")} · ${esc(o?.name||"")} · Rate ${eur(pl.rate)}/Monat · ${String(f.zinssatz).replace(".",",")} % Sollzins</div>
  ${fb?`<div class="note warn">${esc(fb.fehler)} – bitte Rate und Zinssatz prüfen.</div>`:""}
  <div class="kpis" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0">
   <div class="item"><div class="meta">Restschuld heute</div><b>${eur(jetzt?jetzt.rest:Number(f.darlehen))}</b></div>
   <div class="item"><div class="meta">Zinsen ${ym.slice(0,4)}</div><b>${eur(r2(jahre[ym.slice(0,4)]?.zins||0))}</b></div>
   <div class="item"><div class="meta">Zinsbindung bis</div><b>${f.zinsbindung?fmtDate(f.zinsbindung):"–"}</b>${bindRest?`<div class="meta">Rest dann ${eur(bindRest.rest)}</div>`:""}</div>
   <div class="item"><div class="meta">Abbezahlt</div><b>${pl.ende?mo(pl.ende):"–"}</b><div class="meta">bei gleicher Rate</div></div></div>
  <div class="small" style="margin-bottom:6px">Pro Jahr (Zinsen gehen automatisch in Steuer & Cashflow, solange keine Zinsbescheinigung eingetragen ist):</div>
  <div class="list">${Object.entries(jahre).slice(0,40).map(([y,j])=>`<div class="item"><div class="head"><b>${y}</b><span class="pill">${eur(r2(j.zins))} Zinsen</span></div><div class="meta">Tilgung ${eur(r2(j.tilg))} · Rest Ende ${y}: ${eur(j.rest)}</div></div>`).join("")}</div>
  <div class="small" style="margin-top:8px">Berechnet als Annuitätendarlehen. Sondertilgungen oder Zinsänderungen: Restschuld und Stand-Datum unter „Bearbeiten“ neu eintragen – oder die jährliche Zinsbescheinigung scannen, die hat Vorrang.</div>`); };
})();
