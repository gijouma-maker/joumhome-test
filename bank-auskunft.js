/* Für die Bank (13.12.2026, Giyan – Vorschlag 1+2): Fenster „Bank-Auskunft“ (Haus, Zeitraum) → PDF mit Mieten, Kosten,
   Kreditrate, Überschuss, Restschuld, Belegung – ohne Mieternamen. Danach ansehen + senden (pdf-zeigen.js). */
(function(){
  const BA={haus:"",zeit:"12"};
  const objs=()=>list("objekte").filter(o=>!o.verkauft);
  function zeitraum(oids){ const bis=curYm();
    if(BA.zeit==="jahr"){ const y=String(st.year||bis.slice(0,4)); return {von:y+"-01",bis:y<bis.slice(0,4)?y+"-12":bis,txt:"Jahr "+y}; }
    if(BA.zeit==="kauf"){ const s=cfStart(oids)||ymAdd(bis,-11); return {von:s,bis,txt:"seit "+fmtYm(s)}; }
    return {von:ymAdd(bis,-11),bis,txt:"letzte 12 Monate"}; }
  function zeichne(){ const os=objs(), oids=BA.haus?[BA.haus]:os.map(o=>o.id), Z=zeitraum(oids);
    const chip=(k,v,t)=>`<button class="btn sm ${BA[k]===v?"pri":"ghost"}" data-act="bankSet" data-k="${k}" data-v="${esc(v)}" style="margin:0 6px 6px 0">${esc(t)}</button>`;
    const R=cfIst(oids,Z.von,Z.bis), n=R.M.length||1; R.S.erg=R.S.ein-R.S.lfd-R.S.bank; /* Bank: ohne Umbau/Reparatur-Belege (14.12., Giyan) */
    openSheet(`<h2>Für die Bank</h2><div class="small" style="margin-bottom:10px">Übersicht, wie viel reinkommt – als PDF zum Senden. Ohne Mieternamen.</div>
      <div class="small">Welches Haus?</div><div>${os.length>1?chip("haus","","Alle Häuser"):""}${os.map(o=>chip("haus",o.id,o.name||o.id)).join("")}</div>
      <div class="small" style="margin-top:6px">Zeitraum</div><div>${chip("zeit","12","12 Monate")}${chip("zeit","jahr","Jahr "+(st.year||""))}${chip("zeit","kauf","Seit Kauf")}</div>
      <div class="card" style="margin:10px 0"><div class="spread"><span>Überschuss ${esc(Z.txt)}</span><b class="${R.S.erg<0?"neg":""}">${esc(eur(R.S.erg))}</b></div>
        <div class="small">Ø pro Monat ${esc(eur(R.S.erg/n))} · Mieten ${esc(eur(R.S.ein))} · laufende Kosten ${esc(eur(R.S.lfd))} · Kreditrate ${esc(eur(R.S.bank))}${R.S.zins?` (davon Zinsen ${esc(eur(R.S.zins))})`:""}</div><div class="small" style="margin-top:4px">Für die Bank ohne Umbau- und Reparatur-Belege – die stehen nur beim Steuerberater.${window.JH_STAND?` · App-Stand ${esc(String(window.JH_STAND).split("-")[0])}`:""}</div></div>${(()=>{ /* Kredite: sehen, eintragen, ändern (14.12.) */ const K=list("fixkosten").filter(f=>oids.includes(f.objektId)&&istKredit(f));
  return `<div class="card" style="margin-top:8px"><b>Kredite (Spalte „Bank“)</b>${K.map(f=>`<div class="cfz tap" style="cursor:pointer" data-act="fixOpen" data-id="${esc(f.id)}" role="button" tabindex="0"><span>${esc(f.anbieter||"Kredit")} · ${esc(objName(f.objektId))}<small>${f.darlehen?"Darlehen "+esc(eur(Number(f.darlehen)))+" · ":""}${f.zinssatz!=null&&f.zinssatz!==""?"Zins "+esc(String(f.zinssatz))+" % · ":""}${f.seit?"ab "+esc(fmtDate(f.seit)):"Beginn fehlt"}${f.seit&&f.seit>today()?" – zählt erst ab dann":""}${f.bis&&f.bis<today()?" · beendet":""} · antippen = ändern</small></span><b>${esc(eur(Number(f.betrag)||0))} ${esc(f.intervall==="monatlich"?"/ Monat":f.intervall||"")}</b></div>`).join("")||`<div class="small" style="margin:6px 0">Noch keine Kreditrate eingetragen – deshalb ist die Spalte „Bank“ leer.</div>`}
  ${(()=>{ const D=list("dokumente").filter(x=>oids.includes(x.objektId)&&/finanzierung|kredit/i.test(x.kat||"")); return D.length?`<div class="small" style="margin-top:6px">Hochgeladene Kredit-Dokumente – antippen, die App liest Rate, Darlehen und Zins daraus:</div>${D.map(x=>`<button class="btn sm ghost" style="margin:4px 4px 0 0" data-act="kreditAusDok" data-id="${esc(x.id)}">📄 ${esc(x.titel||x.kat)} übernehmen</button>`).join("")}`:""; })()}
  <div class="row" style="margin-top:6px">${oids.map(o=>`<button class="btn sm" data-act="fixNew" data-o="${esc(o)}" data-k="Kreditrate Bank">+ Kreditrate${oids.length>1?" "+esc(objName(o)):""}</button>`).join("")}</div></div>`; })()}
<div class="row" style="margin-top:6px"><button class="btn sm ghost" data-act="diagGeld">Stimmt etwas nicht? Diagnose für Claude kopieren</button></div>
${(()=>{ const W=typeof mietCheck==="function"?mietCheck(oids,Z.von,Z.bis):[]; return W.length?`<div class="note warn" style="margin-top:8px"><b>Bitte vor dem Senden prüfen (${W.length})</b>${W.slice(0,12).map(w=>`<div class="tap" style="margin-top:6px;cursor:pointer" data-act="quelleAuf" data-col="${w.col}" data-id="${esc(w.id)}" role="button" tabindex="0">• ${esc(w.t)} ›<div class="small">${esc(w.s)}</div></div>`).join("")}</div>`:`<div class="small" style="margin-top:6px">✓ Mieten geprüft: Mietbeginn überall eingetragen, keine Zahlung vor Einzug, keine doppelte Monatsmiete.</div>`; })()}
      <div class="small" style="margin-bottom:10px">Im PDF: Mieten (warm, Soll/Ist), laufende Kosten (Stadtwerke, Wasser, Grundsteuer …), Kreditrate mit Zins- und Tilgungsanteil, Überschuss je Monat, Restschuld, Wohnungen und Belegung.</div>
      <button class="btn pri" data-act="bankPdf" style="width:100%">PDF ansehen &amp; senden</button>`); }
  function pdf(){ const os=objs(), oids=BA.haus?[BA.haus]:os.map(o=>o.id), Z=zeitraum(oids), c=st.cfg||{};
    const {jsPDF}=window.jspdf, d=new jsPDF({unit:"mm",format:"a4"}); jhLogo(d,172,10,16,18.3);
    const W=210,M=20,E=v=>eur(v).replace("−","-"); let y=38;
    const need=h=>{ if(y+h>275){ d.addPage(); y=20; } };
    const H=t=>{ need(14); y+=3; d.setFont("helvetica","bold"); d.setFontSize(11.5); d.text(t,M,y); y+=2; d.setDrawColor(150); d.line(M,y,W-M,y); y+=6; };
    const row=(cols,b)=>{ need(6); d.setFont("helvetica",b?"bold":"normal"); d.setFontSize(9); cols.forEach(([x,t,r])=>d.text(String(t??""),x,y,r?{align:"right"}:{})); y+=5; };
    d.setFont("helvetica","bold"); d.setFontSize(15); d.text("Einnahmen- und Objektübersicht für die Bank",M,y); y+=6;
    d.setFont("helvetica","normal"); d.setFontSize(9.5); d.setTextColor(80);
    d.text(`${BA.haus?objName(BA.haus):"Alle Objekte"} · Zeitraum ${fmtYm(Z.von)} – ${fmtYm(Z.bis)} · Stand ${fmtDate(today())}`,M,y); y+=4.5;
    if(c.name) d.text("Eigentümer: "+c.name,M,y), y+=4.5; d.setTextColor(0);
    const R=cfIst(oids,Z.von,Z.bis), S=R.S, n=R.M.length||1, rest=oids.reduce((a,o)=>{ const r=window.kreditRest?kreditRest(o,Z.bis):null; return r==null?a:(a||0)+r; },null);
    const nk=S.ein-S.lfd, dscr=S.bank>0?nk/S.bank:null; S.erg=nk-S.bank; R.M.forEach(m=>m.erg=m.ein-m.lfd-m.bank); /* Bank: Umbau/Reparatur nicht abziehen */
    H("Zusammenfassung");
    row([[M,""],[W-M-40,"Ø pro Monat",1],[W-M,"Summe Zeitraum",1]],true);
    [["Mieteinnahmen (warm: Kaltmiete + Nebenkosten)",S.ein],["  davon gebucht (Kontoeingang)",S.gebucht],["  davon laut Mietvertrag (noch nicht gebucht)",S.erw],["Laufende Kosten (Grundsteuer, Versicherung, Versorger …)",-S.lfd],["Ergebnis vor Kapitaldienst",nk],["Kapitaldienst Bank (Zins + Tilgung)",-S.bank],["  davon Zinsen",-(S.zins||0)],["  davon Tilgung",-(S.zins?Math.max(0,S.bank-S.zins):0)],["Überschuss (Cashflow)",S.erg]]
      .filter(([t,v])=>!(t.includes("laut Mietvertrag")&&!v)&&!(t.includes("davon Zinsen")&&!v)&&!(t.includes("davon Tilgung")&&!v))
      .forEach(([t,v])=>row([[M,t],[W-M-40,E(v/n),1],[W-M,E(v),1]],/^(Überschuss|Ergebnis)/.test(t)));
    y+=2; if(dscr!=null) row([[M,"Kapitaldienstdeckung (Ergebnis vor Kapitaldienst ÷ Kreditrate)"],[W-M,dscr.toFixed(2).replace(".",",")+"-fach",1]]);
    if(rest!=null) row([[M,`Restschuld Darlehen (Stand ${fmtYm(Z.bis)})`],[W-M,E(rest),1]]);
    oids.forEach(oid=>{ const o=st.data.objekte[oid]; if(!o) return; const ws=list("wohnungen").filter(w=>w.objektId===oid);
      H(`Objekt: ${o.name||oid}${o.adresse?" · "+o.adresse:""}`);
      const istW=w=>!w.art||w.art==="Wohnung"||w.art==="Gewerbe", wo=ws.filter(istW), verm=wo.filter(w=>mieterOf(w.id)); let soll=0;
      row([[M,"Einheit"],[M+70,"Status"],[W-M-30,"Kaltmiete",1],[W-M,"Warmmiete",1]],true);
      ws.forEach(w=>{ const art=w.art&&w.art!=="Wohnung"?w.art+": ":"", name=(art+einhName(w)).slice(0,40);
        if(w.gehoertZu){ const p=wohn(w.gehoertZu), pm=mieterOf(w.gehoertZu), k=(Number(w.kalt)||0)+(Number(w.extra)||0); if(pm) soll+=k;
          row([[M,name],[M+70,`gehört zu ${p?einhName(p):"?"}${pm?" (vermietet)":""}`],[W-M-30,k?E(k):"–",1],[W-M,k?E(k):"–",1]]); return; }
        const m=mieterOf(w.id), T=typeof mieteTeile==="function"?mieteTeile(w.id,m):{kalt:Number(w.kalt)||Number(m?.kalt)||0,nk:Number(w.nk)||Number(m?.nk)||0,extra:Number(w.extra)||0}, k=T.kalt, nkv=T.nk, ex=T.extra; if(m) soll+=k+nkv+ex;
        row([[M,name],[M+70,m?`vermietet${m.beginn?" seit "+fmtDate(m.beginn):""}`:"frei"],[W-M-30,m?E(k):"–",1],[W-M,m?E(k+nkv+ex):"–",1]]); });
      const neben=ws.length-wo.length;
      row([[M,`${verm.length} von ${wo.length} Wohnungen vermietet${neben?` · ${neben} Garage/Stellplatz/Keller`:""} · Soll-Miete pro Monat`],[W-M,E(soll),1]],true);
      const r=window.kreditRest?kreditRest(oid,Z.bis):null; const kr=list("fixkosten").filter(f=>f.objektId===oid&&(typeof istKredit==="function"?istKredit(f):f.kategorie==="Kreditrate Bank")&&(!f.bis||f.bis>=Z.bis+"-01"));
      kr.forEach(f=>row([[M,`Darlehen ${f.anbieter||""}${f.zinssatz?` · ${String(f.zinssatz).replace(".",",")} %`:""}${f.zinsbindung?` · Zinsbindung bis ${fmtDate(f.zinsbindung)}`:""}`.slice(0,90)],[W-M,E(fixMonat(f))+"/Monat",1]]));
      if(!kr.length) row([[M,"Kreditrate: keine eingetragen (Spalte „Bank“ bleibt leer)"],[W-M,"–",1]]);
      if(r!=null) row([[M,"Restschuld"],[W-M,E(r),1]]); });
    H("Monate");
    row([[M,"Monat"],[M+70,"Mieten",1],[M+100,"Kosten",1],[M+130,"Bank",1],[W-M,"Überschuss",1]],true);
    R.M.forEach(m=>row([[M,fmtYm(m.ym)+(m.erw?" *":"")],[M+70,E(m.ein),1],[M+100,E(m.lfd),1],[M+130,E(m.bank),1],[W-M,E(m.erg),1]]));
    y+=3; need(14); d.setFont("helvetica","normal"); d.setFontSize(7.5); d.setTextColor(100);
    d.text(d.splitTextToSize("Mieten = gebuchte Zahlungseingänge; * = Monat enthält Miete laut Mietvertrag, die noch nicht als bezahlt gebucht ist. Kosten = laufende Kosten (Versorger, Grundsteuer, Versicherung …). Einmalige Umbau- und Reparaturkosten sind nicht abgezogen. Aus Datenschutzgründen ohne Namen der Mieter. Erstellt mit JoumHome"+(window.JH_STAND?" (Stand "+String(window.JH_STAND).split("-")[0]+")":"")+".",W-2*M),M,y); d.setTextColor(0);
    return {blob:d.output("blob"),name:`Bank-Uebersicht_${(BA.haus?objName(BA.haus):"alle_Objekte").replace(/[^\wäöüÄÖÜß]+/g,"_")}_${today()}.pdf`,titel:`Einnahmenübersicht ${BA.haus?objName(BA.haus):"alle Objekte"} (${Z.txt})`}; }
  ACT.bankOpen=d=>{ if(d&&d.o) BA.haus=d.o; const os=objs(); if(!os.length){ toast("Noch keine Häuser angelegt"); return; } if(BA.haus&&!st.data.objekte[BA.haus]) BA.haus=""; if(os.length===1) BA.haus=os[0].id; zeichne(); };
  ACT.bankSet=d=>{ BA[d.k]=d.v; zeichne(); };
  ACT.bankPdf=()=>{ try{ const p=pdf(); const c=st.cfg||{};
      pdfZeigen(p.blob,p.name,{titel:p.titel,text:`Guten Tag,\n\nanbei die Übersicht über Mieteinnahmen, Kosten und Kreditraten (${p.titel}).\n\nMit freundlichen Grüßen\n${c.name||""}${c.telefon?"\n"+c.telefon:""}`}); }
    catch(e){ console.error(e); toast("PDF konnte nicht erstellt werden"); } };
  window.__bankPdfTest=()=>pdf();
})();
