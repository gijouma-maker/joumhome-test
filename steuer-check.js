/* Steuer-Check (13.12.2026): alle Kosten eines Jahres einordnen –
   „absetzbar“ (sicher Werbungskosten V+V), „bitte prüfen“ (Steuerberater soll entscheiden), „nicht absetzbar“.
   Für die unklaren Posten ein eigenes PDF an den Steuerberater. Keine Steuerberatung – nur Vorsortierung. */
(function(){
  var JA_FIX={"Grundsteuer":"Grundsteuer","Müllabfuhr":"Müllabfuhr","Wasser / Abwasser":"Wasser/Abwasser","Stadtwerke (Strom/Gas)":"Versorgung (Gas/Wasser/Strom)","Heizung / Brennstoff":"Heizkosten","Versicherung":"Gebäudeversicherung","Reinigung / Hausmeister":"Hausmeister/Reinigung"};
  var PR_FIX={"Hausgeld / Rücklage":"Zuführung zur Erhaltungsrücklage ist erst bei Verwendung absetzbar – Anteil klären","Internet / TV":"Nur absetzbar, wenn für die vermieteten Wohnungen (nicht privat)","Sonstiges":"Art der Kosten unklar"};
  var JA_KAT=["Heizung/Brennstoff","Wasser/Abwasser","Strom (Allgemein)","Müllabfuhr","Grundsteuer","Versicherung","Hausmeister/Reinigung","Winterdienst/Straßenreinigung","Gartenpflege","Schornsteinfeger/Wartung","Rechtsanwalt/Gericht"];
  var REN_KAT=["Reparatur/Handwerker","Material/Baumarkt"];
  function monateImJahr(f,y){ var n=0; for(var m=1;m<=12;m++){ var ym=y+"-"+String(m).padStart(2,"0"); if(ym>curYm()) break; if((!f.seit||f.seit<=ym+"-31")&&(!f.bis||f.bis>=ym+"-01")) n++; } return n; }
  window.steuerCheck=function(y){ y=String(y||st.year||today().slice(0,4)); var R=[];
    var oname=function(id){ return (st.data.objekte[id]||{}).name||id||"–"; };
    list("fixkosten").forEach(function(f){ var n=monateImJahr(f,y); if(!n) return; var b=fixMonat(f)*n, o=oname(f.objektId);
      if(f.kategorie==="Kreditrate Bank"){ var z=window.kreditZinsenJahr?kreditZinsenJahr(f.objektId,y):null;
        if(z!=null){ R.push({k:"ja",art:"Schuldzinsen",o:o,b:z,t:(f.anbieter||"Bank")+" · Zinsanteil laut Tilgungsplan",q:"Kosten"}); R.push({k:"nein",art:"Tilgung",o:o,b:Math.max(0,b-z),t:"Tilgung ist nicht absetzbar",q:"Kosten"}); }
        else R.push({k:"pruefen",art:"Kreditrate",o:o,b:b,t:(f.anbieter||"Bank")+" · nur der Zinsanteil ist absetzbar – Zinsbescheinigung der Bank nötig",q:"Kosten"}); return; }
      if(JA_FIX[f.kategorie]) R.push({k:"ja",art:JA_FIX[f.kategorie],o:o,b:b,t:(f.anbieter||"")+(f.umlage?" · auf Mieter umgelegt (Umlage = Einnahme)":""),q:"Kosten"});
      else R.push({k:"pruefen",art:f.kategorie,o:o,b:b,t:PR_FIX[f.kategorie]||"Art der Kosten unklar",q:"Kosten"}); });
    var g15={}; list("objekte").forEach(function(o){ try{ var g=grenze15(o.id); if(g&&g.aktiv&&g.r>=0.8) g15[o.id]=g; }catch(e){} });
    list("ausgaben").forEach(function(a){ if(!String(a.datum||"").startsWith(y)) return; var b=Number(a.betrag)||0; if(!b) return; var o=oname(a.objektId), kat=a.kategorie||"Sonstiges", txt=[a.haendler,a.beschreibung].filter(Boolean).join(" · ");
      var base={art:kat,o:o,b:b,t:txt,d:a.datum,q:"Beleg",id:a.id};
      if(typeof isMK==="function"&&isMK(a)){ R.push(Object.assign(base,{k:a.erstattet?"nein":"pruefen",t:txt+(a.erstattet?" · vom Mieter erstattet":" · Mieter soll erstatten – erst nach Erstattung klären")})); return; }
      if(/mahn|säumnis|saeumnis|verspätung|bussgeld|bußgeld|strafe/i.test(txt)){ R.push(Object.assign(base,{k:"pruefen",t:txt+" · Mahn-/Säumnisgebühr"})); return; }
      if(!a.objektId){ R.push(Object.assign(base,{k:"pruefen",t:txt+" · keinem Haus zugeordnet"})); return; }
      if(REN_KAT.indexOf(kat)>=0){ if(g15[a.objektId]) R.push(Object.assign(base,{k:"pruefen",t:txt+" · 15-%-Grenze fast erreicht/überschritten: evtl. nur über AfA"})); else R.push(Object.assign(base,{k:"ja",art:kat==="Material/Baumarkt"?"Erhaltungsaufwand (Material)":"Erhaltungsaufwand"})); return; }
      if(JA_KAT.indexOf(kat)>=0){ R.push(Object.assign(base,{k:"ja"})); return; }
      if(kat==="Möbel/Ausstattung"){ R.push(Object.assign(base,{k:"pruefen",t:txt+" · Einrichtung: sofort (bis 800 € netto) oder über Jahre abschreiben"})); return; }
      R.push(Object.assign(base,{k:"pruefen",t:txt+" · Kategorie „"+kat+"“ – gehört das zur Vermietung?"})); });
    var S=function(k){ return R.filter(function(r){ return r.k===k; }).reduce(function(s,r){ return s+r.b; },0); };
    return {y:y,R:R,ja:S("ja"),pruefen:S("pruefen"),nein:S("nein")}; };
  window.steuerCheckPdf=function(y){ var C=steuerCheck(y), P=C.R.filter(function(r){ return r.k==="pruefen"; }), J=C.R.filter(function(r){ return r.k==="ja"; });
    var jsPDF=window.jspdf.jsPDF, d=new jsPDF({unit:"mm",format:"a4"}); if(typeof pdfSafe==="function") pdfSafe(d); var cf=st.cfg||{}, yy=22, E=function(n){ return eur(n).replace("€","EUR"); };
    var np=function(){ d.addPage(); return 20; };
    try{ jhLogo(d,172,10,16,18.3); }catch(e){}
    d.setFont("helvetica","bold"); d.setFontSize(16); d.text("Steuerberater – bitte prüfen ("+C.y+")",20,yy); yy+=7;
    d.setFont("helvetica","normal"); d.setFontSize(9.5); [cf.name,cf.adresse,cf.steuernr?"Steuernummer: "+cf.steuernr:"","Erstellt am "+fmtDate(today())+" mit JoumHome"].filter(Boolean).forEach(function(l){ d.text(l,20,yy); yy+=4.6; }); yy+=3;
    d.setFontSize(10); d.text(d.splitTextToSize("Bei diesen Posten ist nicht sicher, ob bzw. wie sie bei Vermietung und Verpachtung (Anlage V) absetzbar sind. Bitte prüfen und kurz Bescheid geben. Die sicher absetzbaren Kosten stehen am Ende als Übersicht.",170),20,yy); yy+=14;
    d.setFont("helvetica","bold"); d.text("Bitte prüfen: "+P.length+" Posten, zusammen "+E(C.pruefen),20,yy); yy+=6;
    d.setFontSize(8.5); d.text("Datum",20,yy); d.text("Haus",40,yy); d.text("Art",80,yy); d.text("Betrag",190,yy,{align:"right"}); yy+=2; d.line(20,yy,190,yy); yy+=4; d.setFont("helvetica","normal");
    P.forEach(function(r){ if(yy>272) yy=np(); d.setFontSize(8.5); d.text(r.d?fmtDate(r.d):"lfd. "+C.y,20,yy); d.text(d.splitTextToSize(String(r.o),38)[0],40,yy); d.text(d.splitTextToSize(String(r.art),80)[0],80,yy); d.text(E(r.b),190,yy,{align:"right"}); yy+=4;
      d.setFontSize(7.8); d.setTextColor(90); d.splitTextToSize("Grund: "+(r.t||""),150).slice(0,3).forEach(function(l){ d.text(l,40,yy); yy+=3.6; }); d.setTextColor(0); yy+=1.6; });
    if(!P.length){ d.setFontSize(9.5); d.text("Keine unklaren Posten.",20,yy); yy+=6; }
    yy+=4; if(yy>250) yy=np(); d.setFont("helvetica","bold"); d.setFontSize(10); d.text("Übersicht: sicher absetzbar ("+E(C.ja)+")",20,yy); yy+=6; d.setFont("helvetica","normal"); d.setFontSize(8.5);
    var grp={}; J.forEach(function(r){ var k=r.o+" · "+r.art; grp[k]=(grp[k]||0)+r.b; });
    Object.keys(grp).sort().forEach(function(k){ if(yy>280) yy=np(); d.text(k,20,yy); d.text(E(grp[k]),190,yy,{align:"right"}); yy+=4.4; });
    if(C.nein){ yy+=3; if(yy>280) yy=np(); d.setTextColor(90); d.text("Nicht absetzbar (z. B. Tilgung, vom Mieter erstattet): "+E(C.nein),20,yy); d.setTextColor(0); }
    return d.output("blob"); };
  window.steuerCheckOpen=function(){ var C=steuerCheck(st.year), P=C.R.filter(function(r){ return r.k==="pruefen"; });
    var row=function(r){ return '<div class="item"><div class="head"><div style="flex:1;min-width:0"><b>'+esc(r.art)+'</b><div class="meta">'+esc((r.d?fmtDate(r.d)+" · ":"")+r.o+(r.t?" · "+r.t:""))+'</div></div><b class="num">'+esc(eur(r.b))+'</b></div></div>'; };
    openSheet('<div class="spread"><h2>Steuer-Check '+esc(C.y)+'</h2><button class="btn sm ghost" data-act="close">Schließen</button></div>'
      +'<div class="kpis"><div class="kpi"><div class="v">'+esc(eur(C.ja))+'</div><div class="l">sicher absetzbar</div></div><div class="kpi '+(C.pruefen?"warn":"")+'"><div class="v">'+esc(eur(C.pruefen))+'</div><div class="l">Steuerberater prüft ('+P.length+')</div></div></div>'
      +'<div class="small" style="margin:8px 0">Nicht absetzbar (Tilgung, vom Mieter erstattet): '+esc(eur(C.nein))+'. Umgelegte Nebenkosten sind absetzbar, die Umlage der Mieter ist dafür Einnahme. Keine Steuerberatung – nur Vorsortierung.</div>'
      +'<div class="row"><button class="btn pri" id="scPdf">📄 PDF „Bitte prüfen“ für den Steuerberater</button></div>'
      +'<h3 style="margin-top:12px">Bitte prüfen</h3><div class="list">'+(P.length?P.map(row).join(""):'<div class="small">Nichts Unklares – alles eingeordnet.</div>')+'</div>'
      +'<details style="margin-top:10px"><summary>Sicher absetzbar ('+C.R.filter(function(r){ return r.k==="ja"; }).length+')</summary><div class="list">'+C.R.filter(function(r){ return r.k==="ja"; }).map(row).join("")+'</div></details>');
    var b=document.getElementById("scPdf"); if(b) b.onclick=async function(){ var blob=steuerCheckPdf(C.y), f=new File([blob],"Steuerberater_bitte_pruefen_"+C.y+".pdf",{type:"application/pdf"});
      if(window.pdfZeigen){ pdfZeigen(blob,f.name,{titel:"Steuer "+C.y+": bitte prüfen",text:"Guten Tag,\n\nanbei die Punkte zur Steuer "+C.y+", die Sie bitte prüfen.\n\nMit freundlichen Grüßen\n"+((st.cfg||{}).name||""),mail:(st.cfg||{}).stbEmail||""}); return; } var data={files:[f],title:"Steuer "+C.y+": bitte prüfen"}; if(navigator.canShare&&navigator.canShare(data)){ try{ await navigator.share(data); return; }catch(e){ if(e&&e.name==="AbortError") return; } }
      if(typeof saveFile==="function") await saveFile(f.name,f); else { var a=document.createElement("a"); a.href=URL.createObjectURL(f); a.download=f.name; a.click(); } toast("PDF gespeichert"); }; };
})();
