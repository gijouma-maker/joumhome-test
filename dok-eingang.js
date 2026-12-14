/* Dokument-Eingang (13.12.2026, Giyan): Foto oder PDF hochladen bzw. per „Teilen“ schicken → die App erkennt selbst,
   was es ist (Beleg/Rechnung, Mietvertrag, Kaufvertrag, Bank/Kredit, Versicherung, Grundsteuer …) und für welches Haus,
   schneidet Fotos zu, rückt sie gerade, dreht sie aufrecht und speichert Dokumente als PDF.
   Erkennen läuft lokal: Joum-OCR auf dem Lenovo liest den Text (1–3 Sek.), Stichwörter entscheiden – nichts geht in eine Cloud. */
(function(){
  const ARTEN=[["beleg","Beleg / Rechnung"],["bank","Kontoauszug → Mieteingänge"],["mietvertrag","Mietvertrag → Mieter anlegen"],["kaufvertrag","Kaufvertrag"],...DOK_KAT.filter(k=>k!=="Kaufvertrag & Grundbuch").map(k=>["dok:"+k,k])];
  const artName=a=>(ARTEN.find(x=>x[0]===a)||[a,a])[1];
  const norm=t=>String(t||"").toLowerCase().replace(/ß/g,"ss").replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue");
  /* Stichwörter → Art (Punkte; die höchste gewinnt) */
  const REGELN=[
    ["mietvertrag",/mietvertrag|wohnraummietvertrag|mietvertrages/g,6],["mietvertrag",/\bmieter\b.*\bvermieter\b|\bvermieter\b.*\bmieter\b/g,2],["mietvertrag",/kaution|mietbeginn|nettokaltmiete|mietsache/g,1],
    ["kaufvertrag",/kaufvertrag|notar|urkundenrolle|auflassung|kaufpreis/g,3],
    ["dok:Finanzierung & Kredit",/darlehen|tilgung|sollzins|zinsbindung|annuitaet|kreditvertrag|zinsbescheinigung|restschuld|finanzierung/g,3],
    ["bank",/kontoauszug|alter kontostand|neuer kontostand|kontostand|buchungstag|wertstellung|valuta|umsaetze|gutschrift|lastschrift|dauerauftrag/g,2],
    ["dok:Versicherungen",/versicherungsschein|versicherungsnehmer|police\b|beitragsrechnung|gebaeudeversicherung|haftpflicht/g,3],
    ["dok:Grundsteuer & Behörden",/grundsteuer|steuerbescheid|abgabenbescheid|bescheid|stadtverwaltung|ordnungsamt|bauamt|gebuehrenbescheid/g,2],
    ["dok:Energieausweis",/energieausweis|endenergie|energieeffizienzklasse/g,5],
    ["dok:Wartung & Prüfungen",/wartung|pruefbericht|schornsteinfeger|feuerstaette|legionellen|rauchwarnmelder/g,2],
    ["dok:Teilungserklärung & WEG",/teilungserklaerung|eigentuemerversammlung|hausgeld|weg-verwalt|wirtschaftsplan/g,3],
    ["dok:Pläne & Grundrisse",/grundriss|massstab|bauzeichnung/g,3],
    ["dok:Mietverträge & Protokolle",/uebergabeprotokoll|kuendigung|mieterhoehung|nebenkostenabrechnung|abmahnung/g,3],
    ["beleg",/kassenbon|summe|gesamt|\bbar\b|ec-?karte|girocard|mwst|ust\.|zu zahlen|rechnungsnummer|rechnung nr|bon-?nr|kartenzahlung|rueckgeld|netto|brutto/g,1],
  ];
  function erkenne(text,name){ const t=norm(text+" "+(name||"")); const P={};
    REGELN.forEach(([a,re,w])=>{ const m=t.match(re); if(m) P[a]=(P[a]||0)+Math.min(m.length,4)*w; });
    const best=Object.entries(P).sort((a,b)=>b[1]-a[1])[0];
    return best&&best[1]>=2?{art:best[0],sicher:best[1]>=4}:{art:text&&text.length>30?"beleg":"",sicher:false}; }
  /* Haus aus Adresse im Text: Straßenname (ohne „straße/str.“) */
  const objs=()=>list("objekte").filter(o=>!o.verkauft);
  function strassen(o){ const out=new Set(); [o.name,o.adresse].forEach(x=>{ const m=norm(x).match(/([a-z\-]{3,})(strasse|str\.?|weg|allee|platz|ring|gasse|damm|ufer)/); if(m) out.add(m[1]); }); return [...out]; }
  function hausVon(text){ const t=norm(text); const hit=objs().filter(o=>strassen(o).some(s=>t.includes(s))); return hit.length===1?hit[0].id:""; }
  const datumVon=t=>{ const m=String(t||"").match(/\b(\d{1,2})\.(\d{1,2})\.(20\d{2}|19\d{2})\b/); return m?`${m[3]}-${String(m[2]).padStart(2,"0")}-${String(m[1]).padStart(2,"0")}`:""; };
  /* Wie „echt“ ist ein gelesener Text? Richtig geschriebene Wörter + bekannte Wörter zählen (Kauderwelsch aus gedrehten Fotos zählt kaum) */
  const LEX=/^(der|die|das|und|mit|fuer|von|bis|nr|eur|euro|summe|gesamt|datum|strasse|str|miete|mieter|vermieter|vertrag|darlehen|zins|monat|monatlich|rechnung|betrag|mwst|bar|versicherung|bescheid|grundsteuer|seite|herr|frau|bank|sparkasse|kaution|wohnung|haus|objekt|tilgung|uhr|tel|iban|kunde|nummer|jahr|euro|netto|brutto|zahlung|konto|stadt|gmbh|und)$/;
  const woerter_alt=t=>{ let n=0; (String(t||"").match(/[A-Za-zÄÖÜäöüß]{2,}/g)||[]).forEach(w=>{ if(/^[A-ZÄÖÜ]?[a-zäöüß]{2,}$|^[A-ZÄÖÜ]{2,}$/.test(w)) n++; if(LEX.test(norm(w))) n+=3; }); return n; };
  /* Fotos/Seiten richten: gemeinsame Funktion seiteRichten/pdfRichten in fotos-pdf.js (JoumHome + WN) */
  async function fpVon(f){ try{ const h=await crypto.subtle.digest("SHA-256",await f.arrayBuffer()); return [...new Uint8Array(h)].slice(0,12).map(x=>x.toString(16).padStart(2,"0")).join(""); }catch(e){ return ""; } }
  async function lesen(files,box){ const ocr=window.joumOcrText||null, G=[]; let n=0;
    for(const f of files){ n++; const fp=await fpVon(f); if(box) box.textContent=`Lese ${n} von ${files.length} …`;
      const pdf=f.type==="application/pdf"||/\.pdf$/i.test(f.name||"");
      if(pdf){ const R=await pdfRichten(f,ocr,(i,m)=>{ if(box) box.textContent=`Datei ${n}/${files.length} · Seite ${i}/${m} …`; }); if(!R.pages.length){ toast("PDF nicht lesbar: "+(f.name||"")); continue; }
        const e=erkenne(R.text,f.name);
        G.push({fp,pdf:R.file,pages:R.pages,text:R.text,art:e.art,sicher:e.sicher,haus:hausVon(R.text),gerichtet:R.geaendert,name:(R.geaendert?"gerichtet · ":"")+(f.name||"Dokument.pdf")}); continue; }
      const r=await seiteRichten(f,ocr); const e=erkenne(r.text,f.name), haus=hausVon(r.text), last=G[G.length-1];
      /* mehrere Fotos derselben Art nacheinander = Seiten EINES Dokuments (außer Belege – jeder Bon für sich) */
      if(last&&!last.pdf&&e.art&&e.art!=="beleg"&&(last.art===e.art||(!e.sicher&&last.art!=="beleg"))&&(!haus||!last.haus||haus===last.haus)){ last.pages.push(r.blob); last.text+="\n"+r.text; if(!last.haus) last.haus=haus; if(r.zugeschnitten||r.gedreht) last.gerichtet=true; continue; }
      G.push({fp,pages:[r.blob],text:r.text,art:e.art,sicher:e.sicher,haus,name:f.name||"Foto.jpg",gerichtet:!!(r.zugeschnitten||r.gedreht)}); }
    return G; }
  async function speichern(g){ const oid=g.haus||"";
    if(g.art==="beleg"){ const files=g.pdf?[g.pdf]:g.pages.map((b,i)=>new File([b],`beleg_${Date.now()}_${i}.jpg`,{type:"image/jpeg"})); return window.__jhBelegeHinzu?window.__jhBelegeHinzu(files,oid):0; }
    if(g.art==="mietvertrag"){ scanVertrag(null,g.pages); return 1; }
    if(g.art==="bank"){ /* Kontoauszug: Eingänge lesen → Mieten zuordnen (bleibt lokal) */
      let tx=[]; try{ tx=g.pdf?await readBankFile(g.pdf):parseBankText(String(g.text||"").split(/\n/)); }catch(e){ console.warn(e); }
      if(!tx.length&&g.text) tx=parseBankText(String(g.text).split(/\n/));
      setTimeout(()=>window.openBankTx?window.openBankTx(tx):toast("Kontoauszug gelesen"),700); return 1; }
    if(g.art==="kaufvertrag"){ kaufAuslesen(oid,g.pages,g.pdf||null); return 1; }
    const kat=g.art.startsWith("dok:")?g.art.slice(4):"Sonstiges";
    if(!oid){ toast("Bitte ein Haus wählen für: "+kat); return 0; }
    /* Nie doppelt: gleiche Datei – oder gleiche Art + gleicher Text – schon beim Haus → verwerfen (14.12.) */
    const tk=String(g.text||"").replace(/\s+/g," ").trim().slice(0,400);
    if(list("dokumente").some(d=>d.objektId===oid&&((g.fp&&d.fp===g.fp)||(tk.length>80&&d.kat===kat&&d.textKopf===tk)))){ toast(`„${kat}“ gibt es schon – nicht doppelt gespeichert`); return 0; }
    const blob=g.pdf||await imagesToPdf(g.pages), up=await st.assets.upload(blob), dat=datumVon(g.text);
    await st.db.collection("dokumente").doc(newId("dok")).set({objektId:oid,wohnungId:"",kat,titel:`${kat}${dat?" "+fmtDate(dat):""}`,datum:dat,gueltigBis:"",asset:up.id,mime:"application/pdf",erstellt:new Date().toISOString(),auto:true,gerichtet:new Date().toISOString(),gerichtetBeimHochladen:!!g.gerichtet,fp:g.fp||"",textKopf:tk});
    /* Kreditvertrag / Darlehen (14.12.): nicht nur ablegen – Rate, Darlehen, Zins sofort als „Kreditrate Bank“ eintragen (ohne KI, aus dem Text) */
    if(kat==="Finanzierung & Kredit"&&typeof kreditRegeln==="function"){ const KR=kreditRegeln(g.text);
      if(KR.betrag!=null||KR.darlehen!=null||KR.zinssatz!=null||/kreditvertrag|darlehensvertrag/i.test(String(g.text||""))){
        if(KR.zinsenJahr&&KR.zinsJahr){ try{ const o=st.data.objekte[oid]; const zz={...(o?.kauf?.zinsen||{}),[KR.zinsJahr]:KR.zinsenJahr}; await st.db.collection("objekte").doc(oid).update({kauf:{...(o?.kauf||{}),zinsen:zz}}); toast(`Zinsen ${KR.zinsJahr}: ${eur(KR.zinsenJahr)} für den Steuerberater übernommen`); }catch(e){} }
        if(KR.betrag==null&&KR.zinsenJahr) return 1; /* reine Zinsbescheinigung: kein Kredit-Formular */
        const pre={...KR,kategorie:"Kreditrate Bank",intervall:KR.intervall||"monatlich"};
        FIX_GELESEN={v:KR,txt:String(g.text||"").slice(0,2500),seiten:g.pages.length,fehler:"",quelle:"schnell, ohne KI – aus dem Text"};
        let zid=null; if(KR.betrag!=null){ try{ zid=await fixZuordnen(oid,pre,blob); }catch(e){} }
        setTimeout(()=>{ if(zid) openFix(oid,zid); else openFix(oid,null,pre,blob); },900); } }
    return 1; }
  function fenster(G,vorHaus){ if(!G.length){ closeSheet(); return; }
    const H=objs(); G.forEach(g=>{ if(!g.haus&&(vorHaus||H.length===1)) g.haus=vorHaus||H[0].id; });
    const fertig=()=>G.every(g=>g.art&&(g.art==="beleg"||g.art==="mietvertrag"||g.art==="bank"||g.haus));
    const urls=G.map(g=>URL.createObjectURL(g.pages[0]));
    openSheet(`<h2>Erkannt (${G.length})</h2><div class="small" style="margin-bottom:8px">Fotos sind zugeschnitten, gerade gerückt und aufrecht. Dokumente werden als PDF gespeichert.</div>
      <div class="list">${G.map((g,i)=>`<div class="item" style="display:flex;flex-direction:row;gap:10px;align-items:flex-start"><img src="${urls[i]}" alt="" style="width:62px;height:82px;object-fit:cover;border-radius:6px;background:#fff;flex:none">
        <div style="flex:1;min-width:0"><div class="meta">${g.pages.length>1?g.pages.length+" Seiten · ":""}${esc(g.name)}</div>
        <select data-de="art" data-i="${i}" style="width:100%;margin:4px 0">${g.art?"":`<option value="">Bitte wählen …</option>`}${ARTEN.map(([v,t])=>`<option value="${esc(v)}"${v===g.art?" selected":""}>${esc(t)}</option>`).join("")}</select>
        <select data-de="haus" data-i="${i}" style="width:100%">${g.art==="beleg"?`<option value="">KI erkennt das Haus</option>`:g.haus?"":`<option value="">Haus wählen …</option>`}${H.map(o=>`<option value="${esc(o.id)}"${o.id===g.haus?" selected":""}>${esc(o.name||o.id)}</option>`).join("")}</select></div></div>`).join("")}</div>
      <button class="btn pri" id="deGo" style="width:100%;margin-top:10px">Alles übernehmen<span id="deZ"></span></button>`);
    let t=fertig()?5:0, iv=null; const z=()=>{ const e=document.getElementById("deZ"); if(e) e.textContent=t>0?` (${t})`:""; };
    const stop=()=>{ clearInterval(iv); t=0; z(); };
    document.querySelectorAll("[data-de]").forEach(s=>s.onchange=()=>{ stop(); const g=G[+s.dataset.i]; g[s.dataset.de]=s.value; if(s.dataset.de==="art") fenster(G,vorHaus); });
    const los=async()=>{ stop(); if(!fertig()){ toast("Bitte bei jedem Dokument Art und Haus wählen"); return; } const b=document.getElementById("deGo"); if(b){ b.disabled=true; b.textContent="Speichert …"; }
      let ok=0; for(const g of G){ try{ ok+=await speichern(g)?1:0; }catch(e){ console.error(e); toast("Speichern fehlgeschlagen: "+artName(g.art)); } }
      urls.forEach(u=>URL.revokeObjectURL(u)); closeSheet(); st.tab="start"; render();
      const nB=G.filter(g=>g.art==="beleg").length, nV=G.filter(g=>g.art==="mietvertrag").length, nD=G.length-nB-nV;
      if(!ok) return; toast([nB?`${nB} Beleg${nB>1?"e":""} → KI liest`:"",nV?`${nV} Mietvertrag → Mieter wird angelegt`:"",nD?`${nD} Dokument${nD>1?"e":""} als PDF beim Haus`:""].filter(Boolean).join(" · ")||"Übernommen"); };
    document.getElementById("deGo").onclick=los;
    if(t){ z(); iv=setInterval(()=>{ if(!document.getElementById("deGo")){ clearInterval(iv); return; } t--; z(); if(t<=0){ clearInterval(iv); los(); } },1000); } }
  /* Einstieg: Dateien → lesen → Fenster */
  async function typPruefen(f){ if(/^image\//.test(f.type)||f.type==="application/pdf") return f; try{ const k=new Uint8Array(await f.slice(0,4).arrayBuffer()); const h=[...k].map(x=>x.toString(16).padStart(2,"0")).join("");
      if(h==="25504446") return new File([f],/\.pdf$/i.test(f.name||"")?f.name:(f.name||"Dokument")+".pdf",{type:"application/pdf"}); if(h.startsWith("ffd8ff")) return new File([f],(f.name||"Foto")+(/\.jpe?g$/i.test(f.name||"")?"":".jpg"),{type:"image/jpeg"}); if(h==="89504e47") return new File([f],(f.name||"Bild")+(/\.png$/i.test(f.name||"")?"":".png"),{type:"image/png"}); }catch(e){} return f; }
  window.dokEingang=async function(files,vorHaus){ const alle=await Promise.all([...(files||[])].map(typPruefen)); files=alle.filter(f=>/^image\//.test(f.type)||f.type==="application/pdf"||/\.(pdf|jpe?g|png|heic|webp)$/i.test(f.name||""));
    if(!files.length){ if(window.__jhTeilenLeer) window.__jhTeilenLeer({diag:alle.map(f=>`${f.name||"Datei"} · ${f.type||"?"} · ${Math.round((f.size||0)/1024)} KB`)}); else toast("Keine PDF oder Foto erhalten"); return; }
    openSheet(`<h2>Wird sortiert …</h2><div class="note info" id="deSt">Lese 1 von ${files.length} …</div><div class="small">Zuschneiden, gerade rücken, Text lesen – alles hier auf deinem Server.</div>`);
    try{ const G=await lesen(files,document.getElementById("deSt")); fenster(G,vorHaus); }catch(e){ console.error(e); toast("Sortieren fehlgeschlagen: "+(e.message||e)); } };
  /* Alte Dokumente nachträglich richten (13.12.): Haus-Dokumente + Mietverträge. Foto-Seiten werden gerichtet, Text-Seiten bleiben.
     Fotos (JPG) werden dabei zu PDF. Das Original bleibt als assetAlt/vertragAssetAlt erhalten (rückholbar). Schon gerichtete werden übersprungen. */
  ACT.dokeRichten=async d=>{ const oid=d&&d.o||"";
    const ziele=[...list("dokumente").filter(x=>x.asset&&!x.gerichtet&&(!oid||x.objektId===oid)).map(x=>({col:"dokumente",id:x.id,feld:"asset",asset:x.asset,mime:x.mime||"",titel:x.titel||x.kat})),
      ...list("mieter").filter(m=>m.vertragAsset&&!m.vertragGerichtet&&(!oid||(wohn(m.wohnungId)||{}).objektId===oid)).map(m=>({col:"mieter",id:m.id,feld:"vertragAsset",asset:m.vertragAsset,mime:"",titel:"Mietvertrag "+(m.name||"")}))];
    if(!ziele.length){ toast("Alles schon gerichtet – nichts zu tun"); return; }
    openSheet(`<h2>Alte Dokumente richten</h2><div class="note info" id="drSt">Starte … (${ziele.length} Dokumente)</div><div class="small">Schiefe Foto-Seiten werden zugeschnitten, gerade und aufrecht. Digitale Seiten bleiben unverändert. Das Original bleibt gespeichert.</div>`);
    const zeig=t=>{ const e=document.getElementById("drSt"); if(e) e.textContent=t; }; let n=0, neu=0;
    for(const z of ziele){ n++; try{ zeig(`${n} von ${ziele.length}: ${z.titel}`);
        const r=await fetch(assetUrl(z.asset)); if(!r.ok) continue; const b=await r.blob(), pdf=/pdf/i.test(b.type||z.mime)||(await b.slice(0,4).text())==="%PDF";
        let out=null;
        if(pdf){ const R=await pdfRichten(new File([b],"d.pdf",{type:"application/pdf"}),undefined,(i,m)=>zeig(`${n} von ${ziele.length}: ${z.titel} · Seite ${i}/${m}`)); if(R.geaendert) out=R.file; }
        else if(/^image\//.test(b.type)){ const R=await seiteRichten(b); out=await bilderZuPdf([R.blob]); }
        const up={}; if(z.col==="dokumente") up.gerichtet=new Date().toISOString(); else up.vertragGerichtet=new Date().toISOString();
        if(out){ const a=await st.assets.upload(out); up[z.feld]=a.id; up[z.feld+"Alt"]=z.asset; if(z.col==="dokumente") up.mime="application/pdf"; neu++; }
        await st.db.collection(z.col).doc(z.id).update(up);
      }catch(e){ console.warn("richten",z,e); } }
    closeSheet(); render(); toast(neu?`✓ ${neu} von ${ziele.length} Dokumenten gerichtet (Original bleibt gespeichert)`:`Geprüft: ${ziele.length} Dokumente – alle waren schon sauber`); };
  ACT.fotosPdf=()=>window.fotosZuPdf(files=>window.dokEingang(files));
  ACT.dokEingang=()=>{ closeSheet(); const mk=(cap)=>{ const i=document.createElement("input"); i.type="file"; if(cap){ i.accept="image/*"; i.setAttribute("capture","environment"); } else { i.multiple=true; i.accept="image/*,application/pdf,.pdf"; } i.onchange=()=>{ const fs=[...i.files]; i.remove(); if(fs.length) window.dokEingang(fs); }; return i; };
    setTimeout(()=>window.uplMenu(mk(true),mk(false),null),120); };
  /* Kassenbons im Stapel: nur lokal zuschneiden + gerade rücken (schnell, ohne KI) */
  window.bonZuschnitt=async function(b){ try{ const img=await loadImg(b), q=localQuad(img); if(!q) return b; const W=img.width,H=img.height, cx=q.reduce((s,p)=>s+p[0],0)/4, cy=q.reduce((s,p)=>s+p[1],0)/4;
    return await canvasBlob(warpDoc(img,q.map(p=>[Math.max(0,Math.min(W-1,(cx+(p[0]-cx)*1.02)*W)),Math.max(0,Math.min(H-1,(cy+(p[1]-cy)*1.02)*H))]))); }catch(e){ return b; } };
  window.__dokErkenne=erkenne; window.__dokHaus=hausVon; window.__dokFenster=fenster;
})();
