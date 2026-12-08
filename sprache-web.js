/* JoumHome – Sprachausgabe über den Browser (für GitHub Pages / ohne Claude-Anmeldung)
   Nutzt die eingebaute Vorlesefunktion von Chrome, Edge, Safari, Android und iPhone. */
(function(){
  if(!("speechSynthesis" in window) || window.__webTts) return;
  var S=window.speechSynthesis, cbs=[];
  var MALE=/\b(male|mann|viktor|eddy|reed|rocko|grandpa|großvater|grossvater|jonas|bernd|hans|klaus|seraphim|daniel|markus|stefan|thomas|yannick|conrad|killian|florian|guy|ryan|andrew|christopher|eric|davis|tony|george|james|david|mark|jorge|pablo|diego|alvaro|henri|paul|thomas|dmitri|dmitry|pavel|maxim|ahmet|tolga|hamed|naayf|shakir)\b/i;
  var FEMALE=/\b(female|frau|flo|sandy|shelley|grandma|großmutter|grossmutter|seraphina|louisa|ingrid|tanja|gisela|vanessa|anna|petra|helena|katja|hedda|marlene|vicki|amala|zira|samantha|karen|susan|hazel|jenny|aria|emma|sonia|libby|elena|laura|lucia|paulina|monica|irina|svetlana|ekaterina|milena|yelda|filiz|emel|zariyah|salma|hoda|julie|amelie|denise|audrey|google deutsch|google fran)\b/i;
  function fire(s){ cbs.forEach(function(c){ try{ c({state:s}); }catch(e){} }); }
  function pick(lang,voice){
    var vs=S.getVoices()||[], L=String(lang||"de-DE").toLowerCase(), two=L.slice(0,2);
    var c=vs.filter(function(v){ return String(v.lang).toLowerCase().replace("_","-")===L; });
    if(!c.length) c=vs.filter(function(v){ return String(v.lang).toLowerCase().indexOf(two)===0; });
    if(!c.length) return null;
    var spass=/\b(bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|albert|fred|junior|kathy|ralph)\b/i; // Mac-Spaßstimmen auslassen
    var ernst=c.filter(function(v){ return !spass.test(v.name); }); if(ernst.length) c=ernst;
    // Handys nennen Stimmen oft nur mit Codes (z. B. „de-de-x-deb-local“, „SMTf00“) – dann je Stil eine ANDERE Stimme nehmen
    c=c.slice().sort(function(a,b){ return (b.localService?1:0)-(a.localService?1:0) || String(a.name).localeCompare(String(b.name)); });
    var male=(voice==="rounded"||voice==="glassy"), want=male?MALE:FEMALE, other=male?FEMALE:MALE;
    var g=c.filter(function(v){ return want.test(v.name) || (male?/smtm|male/i:/smtf|female/i).test(v.name); });
    var idx=({buttery:0,airy:1,rounded:2,glassy:3})[voice]||0;
    if(g.length) return g[idx%g.length];
    var n=c.filter(function(v){ return !other.test(v.name); }); if(!n.length) n=c;
    return n[idx%n.length];
  }
  var tts={ web:true, stimme:pick, // stimme(sprache, stil) – auch für WN/JoumLive
    speak:function(text,o){ o=o||{}; if(!o.voice){ try{ o.voice=localStorage.getItem("joum_stimme")||""; }catch(e){} } else { try{ localStorage.setItem("joum_stimme",o.voice); }catch(e){} } return new Promise(function(res,rej){
      try{
        var los=function(){ var u=new SpeechSynthesisUtterance(String(text).slice(0,2000)), fertig=false;
          var L=o.language||document.documentElement.lang||"de-DE"; if(/^[a-z]{2}$/i.test(L)) L=({de:"de-DE",en:"en-US",tr:"tr-TR",ar:"ar-SA",ru:"ru-RU",pl:"pl-PL",fr:"fr-FR",es:"es-ES",it:"it-IT",uk:"uk-UA",fa:"fa-IR",nl:"nl-NL",ro:"ro-RO",bg:"bg-BG",hr:"hr-HR",sr:"sr-RS",el:"el-GR"})[L.toLowerCase()]||L;
          u.lang=L; var v=pick(u.lang,o.voice); if(v) u.voice=v;
          var stil=({rounded:[0.78,0.94],airy:[1.22,1.04],glassy:[0.95,0.9],buttery:[1.0,1.0]})[o.voice]||[1,1]; // Tonhöhe, Tempo je Stil – hörbar verschieden, auch wenn das Handy nur 1 Stimme hat
          u.pitch=stil[0]; u.rate=Math.max(0.6,Math.min(1.6,(Number(o.rate)||1)*stil[1])); u.volume=1;
          var ende=function(ok,e){ if(fertig) return; fertig=true; clearInterval(wach); fire("idle"); ok?res():rej({code:(e&&e.error)||"error"}); };
          u.onend=function(){ ende(true); }; u.onerror=function(e){ ende(e&&(e.error==="interrupted"||e.error==="canceled"),e); };
          // Android/Chrome: hängt manchmal im Pausenzustand – anstupsen; Sicherheits-Ende nach geschätzter Sprechdauer
          var wach=setInterval(function(){ try{ if(S.paused) S.resume(); }catch(x){} },4000);
          setTimeout(function(){ ende(true); }, 4000+String(text).length*120);
          fire("speaking"); S.speak(u); try{ if(S.paused) S.resume(); }catch(x){} };
        if(S.speaking||S.pending){ S.cancel(); setTimeout(los,160); } else los();
      }catch(e){ rej({code:"error"}); } }); },
    stop:function(){ S.cancel(); fire("idle"); },
    onState:function(cb){ cbs.push(cb); return function(){}; }
  };
  try{ S.getVoices(); S.onvoiceschanged=function(){ S.getVoices(); }; }catch(e){}
  window.__webTts=tts;
  /* Handy-Browser sprechen erst, nachdem einmal getippt wurde – beim ersten Tippen still „freischalten“ */
  var frei=false;
  function freischalten(){ if(frei) return; frei=true; try{ var u=new SpeechSynthesisUtterance(" "); u.volume=0; u.lang="de-DE"; S.speak(u); }catch(e){} }
  ["pointerdown","touchend","click","keydown"].forEach(function(ev){ document.addEventListener(ev,freischalten,{capture:true,passive:true}); });
  /* In die App einhängen, wenn Claude keine Sprachausgabe liefert */
  function attach(){ try{
    if(typeof st==="undefined") return false;
    if(!st.tts){ st.tts=tts; }
    var b=document.getElementById("ttsBtn"); if(b){ b.classList.remove("hide"); b.classList.toggle("on",!!st.speakHints); }
    if(typeof render==="function") render();
    return true; }catch(e){ return false; } }
  var n=0, t=setInterval(function(){ n++; if((typeof st!=="undefined" && document.getElementById("ttsBtn") && n>3 && attach()) || n>40) clearInterval(t); },300);
})();
