/* Seiten richten + Fotos zu PDF (13.12.2026, Giyan) – gleiche Datei in JoumHome und WN (team/).
   - Foto: Dokument finden, zuschneiden, gerade rücken (Perspektive), Kontrast; aufrecht drehen (Joum-OCR liest bei 0/90/270°, die Lage mit den meisten echten Wörtern gewinnt).
   - PDF: Seiten mit echtem Text (digitale Rechnung) bleiben unverändert. Seiten, die nur ein Foto/Scan sind, werden wie Fotos gerichtet,
     danach wird das PDF neu zusammengesetzt. So werden auch krumme „Bilder-als-PDF“ sauber.
   - Fotos zu PDF: mehrere Fotos → gerichtet → ein PDF → ansehen, senden, speichern (pdf-zeigen.js). Alles lokal (Lenovo), keine Cloud. */
(function(){
  var CDN="https://cdnjs.cloudflare.com/ajax/libs/";
  function skript(src){ return new Promise(function(r){ var s=document.createElement("script"); s.src=src; s.onload=function(){ r(true); }; s.onerror=function(){ r(false); }; document.head.appendChild(s); setTimeout(function(){ r(false); },12000); }); }
  async function pdfJs(){ if(window.pdfjsLib) return true; await skript(CDN+"pdf.js/3.11.174/pdf.min.js"); if(window.pdfjsLib){ try{ window.pdfjsLib.GlobalWorkerOptions.workerSrc=CDN+"pdf.js/3.11.174/pdf.worker.min.js"; }catch(e){} return true; } return false; }
  async function jsPdf(){ if(window.jspdf) return true; return skript(CDN+"jspdf/2.5.1/jspdf.umd.min.js"); }
  const toBlob=c=>new Promise(r=>c.toBlob(b=>r(b),"image/jpeg",0.88));
  const norm=t=>String(t||"").toLowerCase().replace(/ß/g,"ss").replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue");
  const LEX=/^(der|die|das|und|mit|fuer|von|bis|nr|eur|euro|summe|gesamt|datum|strasse|str|miete|mieter|vermieter|vertrag|darlehen|zins|monat|monatlich|rechnung|betrag|mwst|bar|versicherung|bescheid|grundsteuer|seite|herr|frau|bank|sparkasse|kaution|wohnung|haus|objekt|tilgung|uhr|tel|iban|kunde|nummer|jahr|netto|brutto|zahlung|konto|stadt|gmbh)$/;
  /* Wie „echt“ ist ein gelesener Text? Kauderwelsch aus gedrehten Fotos zählt kaum */
  window.textWert=function(t){ let n=0; (String(t||"").match(/[A-Za-zÄÖÜäöüß]{2,}/g)||[]).forEach(w=>{ if(/^[A-ZÄÖÜ]?[a-zäöüß]{2,}$|^[A-ZÄÖÜ]{2,}$/.test(w)) n++; if(LEX.test(norm(w))) n+=3; }); return n; };
  function rot(src,deg){ if(typeof rotateCanvas==="function") return rotateCanvas(src,deg); const r=((deg%360)+360)%360; if(!r) return src; const c=document.createElement("canvas"); c.width=r===180?src.width:src.height; c.height=r===180?src.height:src.width; const x=c.getContext("2d"); x.translate(c.width/2,c.height/2); x.rotate(r*Math.PI/180); x.drawImage(src,-src.width/2,-src.height/2); return c; }
  /* Ein Foto (oder eine Scan-Seite) richten → {blob, text, gedreht, zugeschnitten} */
  window.seiteRichten=async function(f,ocr0){ ocr0=ocr0===undefined?(window.joumOcrText||null):ocr0; const ocr=ocr0?async b=>{ try{ return await ocr0(b); }catch(e){ return null; } }:null; // Texterkennung weg → trotzdem zuschneiden
    const small=await compress(f,2000), img=await loadImg(small); let c=null, zu=false;
    try{ const q=localQuad(img); if(q){ const W=img.width,H=img.height, cx=q.reduce((s,p)=>s+p[0],0)/4, cy=q.reduce((s,p)=>s+p[1],0)/4;
      c=warpDoc(img,q.map(p=>[Math.max(0,Math.min(W-1,(cx+(p[0]-cx)*1.015)*W)),Math.max(0,Math.min(H-1,(cy+(p[1]-cy)*1.015)*H))])); zu=true; } }catch(e){}
    if(!c){ c=document.createElement("canvas"); c.width=img.width; c.height=img.height; c.getContext("2d").drawImage(img,0,0); }
    if(!ocr){ if(!zu&&typeof docFix==="function"&&typeof st!=="undefined"&&st.sample){ try{ const r=await docFix(f); return {blob:r.blob,text:"",gedreht:false,zugeschnitten:true}; }catch(e){} } return {blob:await toBlob(c),text:"",gedreht:false,zugeschnitten:zu}; }
    let best={c,text:await ocr(await toBlob(c))||"",deg:0};
    if(textWert(best.text)<30){ for(const deg of [90,270]){ const r=rot(c,deg), t=await ocr(await toBlob(r))||""; if(textWert(t)>textWert(best.text)*1.3+4) best={c:r,text:t,deg}; } }
    return {blob:await toBlob(best.c),text:best.text,gedreht:!!best.deg,zugeschnitten:zu}; };
  /* PDF richten: Text-Seiten bleiben, Foto-Seiten werden gerichtet → {file, pages:[Bild-Blobs], text, geaendert} */
  window.pdfRichten=async function(file,ocr,info){ ocr=ocr===undefined?(window.joumOcrText||null):ocr;
    if(!await pdfJs()) return {file,pages:[],text:"",geaendert:false};
    const doc=await window.pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise, n=Math.min(doc.numPages,30), pages=[]; let text="", geaendert=false;
    for(let i=1;i<=n;i++){ if(info) try{ info(i,n); }catch(e){}
      const pg=await doc.getPage(i), tc=await pg.getTextContent(), t=tc.items.map(x=>x.str).join(" ").trim();
      const v1=pg.getViewport({scale:1}), vp=pg.getViewport({scale:Math.min(3,Math.max(1.4,2000/Math.max(v1.width,v1.height)))}), c=document.createElement("canvas"); c.width=vp.width; c.height=vp.height;
      const x=c.getContext("2d"); x.fillStyle="#fff"; x.fillRect(0,0,c.width,c.height); await pg.render({canvasContext:x,viewport:vp}).promise; const b=await toBlob(c);
      if(t.length>40){ pages.push(b); text+=t+"\n"; continue; } // digitale Seite (echter Text): unverändert lassen
      const r=await seiteRichten(b,ocr); pages.push(r.blob); text+=r.text+"\n"; if(r.gedreht||r.zugeschnitten) geaendert=true; }
    if(!geaendert) return {file,pages,text,geaendert:false};
    const neu=await window.bilderZuPdf(pages); return {file:new File([neu],(file.name||"Dokument.pdf").replace(/\.pdf$/i,"")+"_gerichtet.pdf",{type:"application/pdf"}),pages,text,geaendert:true}; };
  /* Bilder → PDF (A4, Bild passend eingepasst) */
  window.bilderZuPdf=async function(blobs){ if(typeof imagesToPdf==="function"){ try{ if(!window.jspdf) await jsPdf(); return await imagesToPdf(blobs); }catch(e){} }
    if(!await jsPdf()) throw new Error("PDF-Programm lädt nicht");
    const {jsPDF}=window.jspdf, d=new jsPDF({unit:"mm",format:"a4"}); d.__noLogo=true;
    for(let i=0;i<blobs.length;i++){ const du=await new Promise(r=>{ const fr=new FileReader(); fr.onload=()=>r(fr.result); fr.readAsDataURL(blobs[i]); }); const im=new Image(); im.src=du; await im.decode();
      const W=190,H=277,s=Math.min(W/im.naturalWidth,H/im.naturalHeight),w=im.naturalWidth*s,h=im.naturalHeight*s; if(i) d.addPage(); d.addImage(du,"JPEG",10+(W-w)/2,10+(H-h)/2,w,h); }
    return d.output("blob"); };
  /* „Fotos zu PDF“: wählen → richten → ein PDF → ansehen/senden/speichern (+ optional einsortieren) */
  window.fotosZuPdf=function(einsortieren){ const inp=document.createElement("input"); inp.type="file"; inp.multiple=true; inp.accept="image/*,application/pdf,.pdf";
    inp.onchange=async()=>{ const files=[...inp.files]; if(!files.length) return;
      openSheet('<h2>Fotos zu PDF</h2><div class="note info" id="fpSt">Richte Seite 1 …</div><div class="small">Zuschneiden, gerade rücken, aufrecht drehen – alles auf deinem Server.</div>');
      try{ const pages=[]; let k=0; const st_=document.getElementById("fpSt"), schritt=t=>{ const e=document.getElementById("fpSt"); if(e) e.textContent=t; };
        for(const f of files){ k++;
          if(f.type==="application/pdf"||/\.pdf$/i.test(f.name||"")){ const r=await pdfRichten(f,undefined,(i,n)=>schritt(`Datei ${k}/${files.length} · Seite ${i}/${n} …`)); pages.push(...r.pages); }
          else { schritt(`Foto ${k} von ${files.length} …`); pages.push((await seiteRichten(f)).blob); } }
        if(!pages.length){ toast("Nichts zum Umwandeln"); closeSheet(); return; }
        const pdf=await bilderZuPdf(pages), d=new Date(), name=`Scan_${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}_${String(d.getHours()).padStart(2,"0")}${String(d.getMinutes()).padStart(2,"0")}.pdf`;
        pdfZeigen(pdf,name,{titel:`PDF aus ${pages.length} Seite${pages.length>1?"n":""}`,extra:einsortieren?{label:"In der App einsortieren",fn:()=>einsortieren([new File([pdf],name,{type:"application/pdf"})])}:null}); }
      catch(e){ console.error(e); toast("Umwandeln fehlgeschlagen: "+(e.message||e)); } };
    inp.click(); };
})();
