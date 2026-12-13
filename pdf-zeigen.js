/* PDF ansehen + senden (13.12.2026, Giyan): Jedes PDF für Bank, Steuerberater/Finanzamt usw. erst in der App ansehen,
   dann „Senden“ (öffnet das Teilen-Menü: WhatsApp, E-Mail …), „Speichern“ oder „Groß öffnen“. Gleiche Datei in JoumHome und WN (team/). */
(function(){
  var PDFJS="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
  function ladePdfJs(){ if(window.pdfjsLib) return Promise.resolve(true);
    return new Promise(function(res){ var s=document.createElement("script"); s.src=PDFJS+"pdf.min.js"; s.onload=function(){ try{ window.pdfjsLib.GlobalWorkerOptions.workerSrc=PDFJS+"pdf.worker.min.js"; }catch(e){} res(true); }; s.onerror=function(){ res(false); }; document.head.appendChild(s); setTimeout(function(){ res(!!window.pdfjsLib); },8000); }); }
  function ex(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  function meldung(t){ try{ toast(t); }catch(e){} }
  async function speichern(f){
    try{ if(typeof saveFile==="function"&&typeof st!=="undefined"&&st.dl){ await saveFile(f.name,f); return; } }catch(e){}
    try{ if(typeof st!=="undefined"&&st.dl){ await st.dl.save({filename:f.name,data:f}); return; } }catch(e){ if(e&&e.code==="declined") return; }
    var a=document.createElement("a"); a.href=URL.createObjectURL(f); a.download=f.name; document.body.appendChild(a); a.click(); setTimeout(function(){ a.remove(); },500); }
  async function vorschau(blob,box){
    if(!await ladePdfJs()){ box.innerHTML='<div class="small">Vorschau nicht möglich – „Groß öffnen“ zeigt das PDF.</div>'; return; }
    try{ var doc=await window.pdfjsLib.getDocument({data:await blob.arrayBuffer()}).promise, n=Math.min(doc.numPages,6); box.innerHTML="";
      for(var i=1;i<=n;i++){ var pg=await doc.getPage(i), vp0=pg.getViewport({scale:1}), sc=Math.min(2,(box.clientWidth||340)*2/vp0.width), vp=pg.getViewport({scale:sc});
        var c=document.createElement("canvas"); c.width=vp.width; c.height=vp.height; c.style.cssText="width:100%;height:auto;display:block;background:#fff;border-radius:6px;margin:0 0 8px;box-shadow:0 0 0 1px rgba(127,127,127,.25)";
        box.appendChild(c); await pg.render({canvasContext:c.getContext("2d"),viewport:vp}).promise; }
      if(doc.numPages>n){ var m=document.createElement("div"); m.className="small"; m.textContent="… und "+(doc.numPages-n)+" weitere Seite(n) – „Groß öffnen“"; box.appendChild(m); }
    }catch(e){ box.innerHTML='<div class="small">Vorschau nicht möglich – „Groß öffnen“ zeigt das PDF.</div>'; } }
  window.pdfZeigen=function(blob,name,opt){ opt=opt||{}; name=String(name||"Dokument.pdf"); if(!/\.pdf$/i.test(name)) name+=".pdf";
    var f=new File([blob],name,{type:"application/pdf"}), titel=opt.titel||name.replace(/\.pdf$/i,"").replace(/_/g," ");
    var data={files:[f],title:titel,text:opt.text||titel}, kannTeilen=!!(navigator.canShare&&navigator.canShare({files:[f]}));
    openSheet('<div class="spread"><h2 style="margin:0">'+ex(titel)+'</h2></div>'
      +'<div class="small" style="margin:4px 0 10px">'+ex(name)+' · v3</div>'
      +'<div style="display:grid;gap:8px;margin-bottom:12px">'
      +'<button class="btn pri" id="pzSend" style="width:100%">Senden – WhatsApp, E-Mail …</button>'
      +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button class="btn" id="pzSave">Speichern</button><button class="btn" id="pzOpen">Groß öffnen</button></div>'+(opt.extra?'<button class="btn" id="pzExtra" style="width:100%">'+ex(opt.extra.label)+'</button>':'')+'</div>'
      +'<div id="pzDl" style="margin-bottom:10px"></div><div id="pzBox" style="max-height:60vh;overflow:auto"><div class="small">Vorschau wird geladen …</div></div>');
    var url=URL.createObjectURL(f);
    document.getElementById("pzSend").onclick=async function(){
      if(kannTeilen){ try{ await navigator.share(data); if(opt.gesendet) opt.gesendet(); return; }catch(e){ if(e&&e.name==="AbortError") return; } }
      await speichern(f); var m=opt.mail||""; window.open("mailto:"+encodeURIComponent(m)+"?subject="+encodeURIComponent(titel)+"&body="+encodeURIComponent((opt.text||"")+"\n\n(Anhang: "+name+")"),"_blank");
      meldung("PDF gespeichert – bitte an die E-Mail bzw. WhatsApp anhängen"); };
    document.getElementById("pzSave").onclick=async function(){
      /* Eigener Server: erst Adresse holen, dann ECHTER Link zum Antippen (Samsung/Android laden so am zuverlässigsten) + Anzeige, ob das Handy die Datei abgeholt hat */
      if(window.joumDlUrl){ var b=this; b.disabled=true; b.textContent="Wird vorbereitet …";
        try{ var u=await window.joumDlUrl(f,name), tok=u.split("/")[2], box=document.getElementById("pzDl");
          box.innerHTML='<a class="btn pri" style="width:100%;display:block;text-align:center" href="'+ex(u)+'" download="'+ex(name)+'">PDF jetzt herunterladen</a>'
            +'<a class="btn" style="width:100%;display:block;text-align:center;margin-top:8px" href="'+ex(u)+'?inline=1" target="_blank" rel="noopener">Im Browser öffnen</a><div class="small" id="pzDiag" style="margin-top:6px">Tippe auf „PDF jetzt herunterladen“.</div>';
          b.textContent="Speichern"; b.disabled=false;
          var n=0, iv=setInterval(async function(){ if(++n>40||!document.getElementById("pzDiag")){ clearInterval(iv); return; }
            try{ var r=await fetch("/api/download/"+tok,{credentials:"same-origin",headers:{"x-wn":"1"}}), j=await r.json(), h=j.hits||[];
              if(h.length) document.getElementById("pzDiag").textContent="Server: "+h.map(function(x){ return x.m+" "+x.st+(x.r?" ("+x.r+")":""); }).join(" · ")+" · "+(h[h.length-1].ua||""); }catch(e){} },1500);
          return; }catch(e){ b.textContent="Speichern"; b.disabled=false; } }
      speichern(f).then(function(){ meldung("PDF gespeichert"); }); };
    if(opt.extra) document.getElementById("pzExtra").onclick=function(){ opt.extra.fn(); };
    document.getElementById("pzOpen").onclick=async function(){ if(window.joumDlUrl){ try{ var w=await window.joumDlUrl(f,name,true); window.open(w,"_blank")||(location.href=w); return; }catch(e){} } window.open(url,"_blank"); };
    vorschau(f,document.getElementById("pzBox")); };
})();
