/* Mikrofon & Vorlesen: AUS = grau, durchgestrichen + roter Punkt · AN = farbiger Leuchtring (Vorschlag 2, 13.12.2026)
   Gilt für JoumHome, JoumLive und WN. Farbe: data-farbe am <script>-Tag (Gold bzw. WN-Logo-Blau). */
(function(){
  if(window.__jmic) return; window.__jmic=1;
  var sc=document.currentScript, F=(sc&&sc.dataset.farbe)||"#c9a35b";
  var r=parseInt(F.slice(1,3),16), g=parseInt(F.slice(3,5),16), b=parseInt(F.slice(5,7),16);
  var J='.jmic:not(#j1):not(#j2)';
  var AN=[J+'.an',J+'.on',J+'.rec',J+'[aria-pressed="true"]','html.joum-hoert '+J+'.mic'];
  var css=document.createElement("style");
  css.textContent=J+'{position:relative!important;overflow:visible!important;color:#7a756b!important}'
   +J+'::after{content:"";position:absolute;left:50%;top:50%;width:56%;height:2px;border-radius:2px;background:currentColor;transform:translate(-50%,-50%) rotate(45deg);pointer-events:none;display:block}'
   +J+'::before{content:"";position:absolute;top:3px;right:3px;width:7px;height:7px;border-radius:50%;background:#e05a4f;pointer-events:none;display:block}'
   +AN.join(",")+'{color:'+F+'!important;background:transparent!important;box-shadow:0 0 0 2px '+F+',0 0 12px rgba('+r+','+g+','+b+',.45)!important}'
   +AN.map(function(s){return s+"::after,"+s+"::before"}).join(",")+'{display:none!important}';
  (document.head||document.documentElement).appendChild(css);
  /* Spracherkennung des Browsers: während des Zuhörens html.joum-hoert setzen */
  ["SpeechRecognition","webkitSpeechRecognition"].forEach(function(n){
    var SR=window[n]; if(!SR||!SR.prototype||SR.prototype.__jmic) return; SR.prototype.__jmic=1;
    var st=SR.prototype.start;
    SR.prototype.start=function(){ var self=this, aus=function(){ document.documentElement.classList.remove("joum-hoert"); };
      try{ self.addEventListener("start",function(){ document.documentElement.classList.add("joum-hoert"); }); self.addEventListener("end",aus); self.addEventListener("error",aus); }catch(e){}
      return st.apply(this,arguments); };
  });
})();
