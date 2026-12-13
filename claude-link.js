/* „Von Claude übernehmen“ per Link (13.12.2026): Claude schickt im Chat einen Link mit ?claude=…,
   die App zeigt die Werte zum Prüfen und speichert sie erst nach „Übernehmen“. Kein Zugriff von außen auf die Daten. */
(function(){
  function b64d(s){ s=s.replace(/-/g,"+").replace(/_/g,"/"); while(s.length%4) s+="="; return decodeURIComponent(escape(atob(s))); }
  var LK="joum_claude_link", data=null;
  var src=location.search+location.hash, m=/[?&#]claude=([A-Za-z0-9_-]+)/.exec(src);
  if(m){ try{ localStorage.setItem(LK,m[1]); }catch(e){} /* gemerkt – auch wenn erst angemeldet werden muss */
    try{ var q=location.search.replace(/[?&]claude=[A-Za-z0-9_-]+/,""); if(q&&q[0]==="&") q="?"+q.slice(1); history.replaceState(null,"",location.pathname+q+location.hash.replace(/[?&#]claude=[A-Za-z0-9_-]+/,"")); }catch(e){} }
  var nrm=function(x){ return String(x||"").toLowerCase().replace(/ß/g,"ss").replace(/[^a-z0-9äöü]+/g," ").trim(); };
  function warten(){ var n=0, t=setInterval(function(){ n++; if(n>240){ clearInterval(t); return; } if(typeof st==="undefined"||!st.loaded||!st.db||typeof openSheet!=="function") return; clearInterval(t); laden(); },500); }
  function laden(){ var c=""; try{ c=localStorage.getItem(LK)||""; }catch(e){} if(!c) return; try{ data=JSON.parse(b64d(c)); }catch(e){ try{ localStorage.removeItem(LK); }catch(x){} toast("Claude-Link ist beschädigt"); return; } zeigen(); }
  var fertig=function(){ try{ localStorage.removeItem(LK); }catch(e){} };
  /* Notweg: Link oder Code aus dem Chat einfügen (Einstellungen → „Von Claude übernehmen“) */
  window.claudeEinfuegen=function(){ openSheet('<div class="spread"><h2>Von Claude übernehmen</h2><button class="btn sm ghost" data-act="close">Schließen</button></div><div class="small">Den Link aus dem Claude-Chat lange drücken → „Link kopieren“ → hier einfügen.</div><textarea id="clIn" rows="4" style="width:100%;margin:8px 0" placeholder="https://…?claude=…"></textarea><div class="row end"><button class="btn pri" id="clGo">Weiter</button></div>');
    var g=document.getElementById("clGo"); if(g) g.onclick=function(){ var v=(document.getElementById("clIn").value||"").trim(), mm=/claude=([A-Za-z0-9_-]+)/.exec(v)||/^([A-Za-z0-9_-]{40,})$/.exec(v); if(!mm){ toast("Kein Claude-Link erkannt"); return; } try{ localStorage.setItem(LK,mm[1]); }catch(e){} closeSheet(); setTimeout(laden,120); }; };
  warten();
  function zeigen(){
    if(typeof isAdmin==="function"&&!isAdmin()){ toast("Nur der Vermieter kann das übernehmen"); return; }
    var H=nrm(data.haus), o=list("objekte").find(function(x){ var k=nrm((x.name||"")+" "+(x.adresse||"")); return H&&(k.indexOf(H)>=0||H.indexOf(nrm(x.name))>=0); });
    if(!o){ fertig(); toast("Haus „"+(data.haus||"?")+"“ nicht gefunden"); return; }
    var F=(data.fix||[]).filter(function(f){ return f&&f.kategorie&&Number(f.betrag)>0; });
    var gleich=function(f){ return list("fixkosten").some(function(x){ return x.objektId===o.id&&x.kategorie===f.kategorie&&Math.abs((+x.betrag||0)-(+f.betrag))<0.005&&(x.intervall||"monatlich")===(f.intervall||"monatlich")&&(x.seit||"")===(f.seit||""); }); };
    var fd=function(d){ return d?fmtDate(d):""; };
    openSheet('<div class="spread"><h2>Von Claude übernehmen</h2><button class="btn sm ghost" data-act="close">Schließen</button></div>'
      +'<div class="small">Laufende Kosten für <b>'+esc(o.name||o.id)+'</b> – bitte kurz prüfen. Es wird erst nach „Übernehmen“ gespeichert.</div>'
      +'<div class="list">'+F.map(function(f){ var d=gleich(f); return '<div class="item'+(d?" ehem":"")+'"><div class="head"><div style="flex:1;min-width:0"><b>'+esc(f.kategorie)+(f.anbieter?' · '+esc(f.anbieter):'')+'</b><div class="meta">'+esc(eur(+f.betrag))+' '+esc(f.intervall||"monatlich")+(f.seit?' · seit '+esc(fd(f.seit)):'')+(f.bis?' · bis '+esc(fd(f.bis)):'')+(f.umlage?' · umlegbar':'')+(f.notiz?' · '+esc(f.notiz):'')+(d?' · schon eingetragen':'')+'</div></div><b class="num">'+esc(eur((+f.betrag)/(FIXINT[f.intervall||"monatlich"]||1)))+'/Mon.</b></div></div>'; }).join("")+'</div>'
      +'<div class="row end"><button class="btn pri" id="clUebernehmen">Übernehmen</button></div>');
    var b=document.getElementById("clUebernehmen"); if(b) b.onclick=async function(){ b.disabled=true; b.textContent="Speichert …"; var k=0;
      for(var i=0;i<F.length;i++){ var f=F[i]; if(gleich(f)) continue; var doc={objektId:o.id,kategorie:f.kategorie,anbieter:f.anbieter||"",betrag:+f.betrag,intervall:f.intervall||"monatlich",seit:f.seit||"",bis:f.bis||"",umlage:!!f.umlage,notiz:f.notiz||"",ausClaude:true};
        try{ await st.db.collection("fixkosten").doc("fix-"+Date.now().toString(36)+i).set(doc); k++; }catch(e){} }
      fertig(); closeSheet(); toast(k?k+" Kosten bei "+(o.name||o.id)+" eingetragen":"War schon alles eingetragen"); try{ ACT.finHaus({o:o.id}); }catch(e){ render(); } };
  }
})();
