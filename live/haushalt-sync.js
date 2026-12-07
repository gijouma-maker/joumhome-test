/* JoumLive auf dem eigenen Server: Einstellungen (Räume, Lampen, Heizung …) gehören dem Haushalt.
   Beim Start vom Server laden, bei jeder Änderung zurückschreiben → Jamal, Frau und Master sehen dasselbe.
   In Claude oder lokal (ohne /api) passiert nichts: dann bleibt alles wie bisher im Browser. */
(function () {
  var AUS = { "joum-apps-v1": 1 };           // gehört nur zu diesem Gerät
  var URL_ = "/api/doc/haushalt/daten", ls;
  try { ls = window.localStorage; } catch (e) { return; }
  function holen() { var x = new XMLHttpRequest(); x.open("GET", URL_, false); x.setRequestHeader("x-wn", "1"); x.send(null); return x; }
  var x; try { x = holen(); } catch (e) { return; }
  if (x.status === 401) { location.href = "/anmelden"; return; }
  if (x.status !== 200) return;                // kein eigener Server → nichts tun
  var d = {}; try { d = JSON.parse(x.responseText) || {}; } catch (e) {}
  var stand = (d.exists && d.data && d.data.stand) || "";
  var setzen = Storage.prototype.setItem, loeschen = Storage.prototype.removeItem;
  function sammeln() { var o = {}; for (var i = 0; i < ls.length; i++) { var k = ls.key(i); if (k && !AUS[k]) o[k] = ls.getItem(k); } return o; }
  function uebernehmen(werte) {
    Object.keys(sammeln()).forEach(function (k) { if (!(k in werte)) loeschen.call(ls, k); });
    Object.keys(werte).forEach(function (k) { if (!AUS[k]) setzen.call(ls, k, werte[k]); });
  }
  var t = null;
  function senden() {
    stand = new Date().toISOString();
    fetch(URL_, { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json", "x-wn": "1" }, body: JSON.stringify({ data: { werte: sammeln(), stand: stand } }) }).catch(function () {});
  }
  if (d.exists && d.data && d.data.werte) uebernehmen(d.data.werte); else senden(); // erster Start: Werte dieses Geräts hochladen
  Storage.prototype.setItem = function (k, v) { setzen.call(this, k, v); if (this === ls && !AUS[k]) { clearTimeout(t); t = setTimeout(senden, 700); } };
  Storage.prototype.removeItem = function (k) { loeschen.call(this, k); if (this === ls && !AUS[k]) { clearTimeout(t); t = setTimeout(senden, 700); } };
  // Hat jemand anderes etwas geändert? Beim Zurückkommen zur App prüfen und neu laden.
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible") return;
    fetch(URL_, { credentials: "same-origin", headers: { "x-wn": "1" } }).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.exists && j.data && j.data.stand && j.data.stand > stand) { stand = j.data.stand; uebernehmen(j.data.werte || {}); location.reload(); }
    }).catch(function () {});
  });
})();
