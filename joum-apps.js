/* Joum-Apps für JoumHome */
window.JOUM_ME='home';
/* Joum-Pass: gemeinsame Daten und Umschalter für JoumLive, JoumHome und Joum 4D Build.
   Jede App setzt vorher window.JOUM_ME = 'live' | 'home' | 'j4d'.
   Gemeinsam: Name, Adresse, Räume (aus JoumLive), Einkaufs-Übergabe (→ Joum 4D), App-Adressen.
   Übertragung: 1) beim Wechsel über den Link (#joum=…), 2) per Sync-Code,
   3) automatisch und live, sobald alle Apps unter derselben eigenen Domain laufen. */
(function () {
  'use strict';
  var ME = window.JOUM_ME || 'live';
  var KEY = 'joum-pass-v1';
  var DEF_APPS = {
    live: 'https://claude.ai/artifact/FEnRxaG1t97bhsKL2G7uPX',
    home: 'https://claude.ai/artifact/AjZ1BP5pn9HFaZD7BxsYWL',
    j4d: 'https://claude.ai/artifact/8XsMT9KPBAGnS5jWSXn4HT'
  };
  var INFO = {
    live: ['JoumLive', 'Smart Home · Licht · Heizung', 'JL', '#000', '#fff'],
    home: ['JoumHome', 'Hausverwaltung · Mieter · Finanzen', 'JH', '#fff', '#000'],
    j4d: ['Joum 4D Build', 'Plan. Bau. Fertig. – Renovieren, 3D, Handwerker', 'J4D', '#151515', '#fff']
  };
  var NAMEN = { live: 'JoumLive', home: 'JoumHome', j4d: 'Joum 4D' };
  var subs = [];

  function leer() { return { v: 1, t: 0, von: ME, f: {}, name: '', adresse: '', raeume: [], einkauf: [], apps: {} }; }
  function lesen() {
    try { var p = JSON.parse(localStorage.getItem(KEY) || 'null'); if (p && p.v === 1) return Object.assign(leer(), p); } catch (e) {}
    // alte JoumLive-Einstellung übernehmen
    var p2 = leer();
    try { var a = JSON.parse(localStorage.getItem('joum-apps-v1') || 'null'); if (a) { p2.apps = a; p2.f.apps = 1; } } catch (e) {}
    return p2;
  }
  var P = lesen();
  function schreiben() { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) {} }
  function melden(grund) { subs.forEach(function (fn) { try { fn(P, grund); } catch (e) { console.error(e); } }); }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sicher(u, alt) { return /^https:\/\//.test(u || '') ? u : alt; }
  function url(app) { return sicher((P.apps || {})[app], DEF_APPS[app]); }

  /* Zusammenführen: pro Feld gewinnt der neuere Stand; Einkauf wird vereinigt */
  function mischen(q, quelle) {
    if (!q || q.v !== 1) return false;
    var neu = false, qf = q.f || {};
    ['name', 'adresse', 'raeume', 'apps'].forEach(function (k) {
      if ((qf[k] || 0) > (P.f[k] || 0) && q[k] != null) { P[k] = q[k]; P.f[k] = qf[k]; neu = true; }
    });
    var ids = {}; (P.einkauf || []).forEach(function (x) { ids[x.id] = 1; });
    (q.einkauf || []).forEach(function (x) { if (x && x.id && !ids[x.id]) { P.einkauf.push(x); neu = true; } });
    if (P.einkauf.length > 200) P.einkauf = P.einkauf.slice(-200);
    if (neu) { P.t = Math.max(P.t || 0, q.t || 0); P.von = q.von || P.von; schreiben(); melden(quelle || 'sync'); }
    return neu;
  }

  function setzen(patch, grund) {
    var jetzt = Date.now(), neu = false;
    Object.keys(patch).forEach(function (k) {
      if (JSON.stringify(P[k]) === JSON.stringify(patch[k])) return;
      P[k] = patch[k]; P.f[k] = jetzt; neu = true;
    });
    if (!neu) return false;
    P.t = jetzt; P.von = ME; schreiben(); melden(grund || 'lokal');
    return true;
  }

  function einkaufDazu(items, von) {
    var jetzt = Date.now(), dazu = 0;
    var vorhanden = {}; P.einkauf.forEach(function (x) { if (!x.erledigt) vorhanden[x.n + '|' + (x.hinweis || '')] = 1; });
    items.forEach(function (it, i) {
      if (vorhanden[it.n + '|' + (it.hinweis || '')]) return;
      P.einkauf.push({ id: ME + '-' + jetzt.toString(36) + '-' + i, n: it.n, menge: it.menge || 1, einheit: it.einheit || 'Stück', hinweis: it.hinweis || '', von: von || NAMEN[ME], t: jetzt });
      dazu++;
    });
    if (dazu) { P.t = jetzt; schreiben(); melden('einkauf'); }
    return dazu;
  }

  /* Kodieren für Link und Sync-Code (UTF-8 → base64url) */
  function kodieren() {
    var d = { v: 1, t: P.t, von: P.von, f: P.f, name: P.name, adresse: P.adresse, raeume: P.raeume, einkauf: P.einkauf.slice(-60), apps: P.apps };
    var b = btoa(unescape(encodeURIComponent(JSON.stringify(d))));
    return b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function dekodieren(s) {
    s = String(s || '').trim().replace(/^JOUM1\./, '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return JSON.parse(decodeURIComponent(escape(atob(s))));
  }
  function code() { return 'JOUM1.' + kodieren(); }
  function codeEinlesen(s) { try { return mischen(dekodieren(s), 'code'); } catch (e) { return null; } }

  function link(app, route) {
    var u = url(app).replace(/#.*$/, '');
    var r = route ? '/' + route.replace(/^#?\/?/, '') : '/';
    var sep = r.indexOf('?') >= 0 ? '&' : '?';
    return u + '#' + r + sep + 'joum=' + kodieren();
  }

  /* Ankommende Daten aus dem Link lesen und die Adresse wieder säubern */
  function ausLink() {
    var h = location.hash || '', s = location.search || '';
    var m = /[?&#]joum=([A-Za-z0-9_-]+)/.exec(h) || /[?&]joum=([A-Za-z0-9_-]+)/.exec(s);
    if (!m) return;
    try { mischen(dekodieren(m[1]), 'link'); } catch (e) {}
    try {
      var rest = h.replace(/[?&]joum=[A-Za-z0-9_-]+/, '').replace(/[?&]$/, '');
      if (ME !== 'j4d' || rest === '#/' || rest === '#') rest = '';
      history.replaceState(null, '', location.pathname + location.search.replace(/[?&]joum=[A-Za-z0-9_-]+/, '') + rest);
    } catch (e) {}
  }
  ausLink();

  /* Gleiche Domain: Änderungen aus einem anderen Tab sofort übernehmen */
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY || !e.newValue) return;
    try { var q = JSON.parse(e.newValue); P = Object.assign(leer(), q); melden('live'); } catch (err) {}
  });

  /* ---------- Oberfläche ---------- */
  var CSS = '.jp{font-family:Jost,system-ui,sans-serif;color:inherit}' +
    '.jp-h{font-size:12px;letter-spacing:.12em;text-transform:uppercase;opacity:.6;margin:16px 2px 8px;font-weight:500}' +
    '.jp-a{display:flex;align-items:center;gap:12px;padding:11px 12px;border-radius:16px;border:1px solid rgba(140,140,140,.28);margin:0 0 8px;color:inherit;text-decoration:none;background:rgba(128,128,128,.06);cursor:pointer;width:100%;text-align:left;font:inherit}' +
    '.jp-a.cur{border-color:#b8955a;background:rgba(184,149,90,.10)}' +
    '.jp-i{width:40px;height:40px;flex:none;border-radius:11px;overflow:hidden;box-shadow:0 0 0 1px rgba(140,140,140,.35)}' +
    '.jp-n{flex:1;min-width:0}.jp-n b{display:block;font-weight:500;font-size:16px}.jp-n small{display:block;opacity:.62;font-size:12.5px;line-height:1.35}' +
    '.jp-p{font-size:11.5px;padding:4px 9px;border-radius:999px;background:rgba(184,149,90,.18);color:#b8955a;white-space:nowrap}' +
    '.jp-k{border:1px solid rgba(140,140,140,.28);border-radius:16px;padding:12px;margin:0 0 8px;background:rgba(128,128,128,.04)}' +
    '.jp-k label{display:block;font-size:12px;opacity:.7;margin:6px 0 3px}' +
    '.jp-k input,.jp-k textarea{width:100%;box-sizing:border-box;border:1px solid rgba(140,140,140,.4);border-radius:12px;background:transparent;color:inherit;padding:10px 12px;font:inherit;font-size:15px}' +
    '.jp-k textarea{min-height:64px;font-size:12px;word-break:break-all}' +
    '.jp-r{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.jp-r span{font-size:12.5px;padding:4px 9px;border-radius:999px;border:1px solid rgba(140,140,140,.3)}' +
    '.jp-b{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 14px;border-radius:999px;border:1px solid rgba(140,140,140,.45);background:transparent;color:inherit;font:inherit;font-size:14px;cursor:pointer;margin:8px 6px 0 0}' +
    '.jp-b.v{background:#b8955a;border-color:#b8955a;color:#000}' +
    '.jp-s{font-size:12.5px;opacity:.65;line-height:1.45;margin:6px 2px 0}' +
    '.jp-e{display:flex;justify-content:space-between;gap:8px;font-size:13.5px;padding:6px 0;border-top:1px solid rgba(140,140,140,.18)}.jp-e:first-of-type{border-top:0}' +
    '#jpOv{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center}' +
    '#jpOv[hidden]{display:none}#jpOv .jp-sh{background:#0b0b0b;color:#f2f2f2;width:100%;max-width:520px;max-height:88vh;overflow:auto;border-radius:24px 24px 0 0;padding:18px 16px calc(22px + env(safe-area-inset-bottom));box-sizing:border-box}' +
    '.jp-top{display:flex;align-items:center;justify-content:space-between}.jp-top h2{margin:0;font-weight:500;font-size:20px}' +
    '#jpBtn{position:fixed;top:6px;left:max(10px,calc(50% - 250px));z-index:25;width:34px;height:34px;border-radius:50%;border:1px solid #2a2a2a;background:rgba(0,0,0,.8);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}';
  function cssEinfuegen() {
    if (document.getElementById('jpCss')) return;
    var st = document.createElement('style'); st.id = 'jpCss'; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }
  cssEinfuegen();

  var ICONS = {"live": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFgAAABYCAIAAAD+96djAAAEe0lEQVR42u3bu0srSxgA8JnZyWM1MSpCUsQHomJhJ4gGH50ipFJsbOz1D7AU/wFLa7HR0kJBsFfLCFEUUaMIPgkxMWaT7O7c4rtnWdZjPPfcmOwm31RxN5F8v/nmmVkqhCBYCGFIgBAIgRAIgRAIgRAIgRAIgRA/UPgP/V8hhK7rn69LkmRPCGqT1ednOMYYpdTBELquM8Zisdj29jbnHMKjlOq6HgqFlpaWOOd1kRGapkmSdHx8PDIyYrk1OTm5v7+v67q5gQDcycnJ2toa51wIwRgrFotzc3PRaBTuOrKPgO/d19fX1dV1f39PKRVCSJKkadrExAT8+Zvvwfnm5qb5SjQahSbj1FEDGnYgEGhublZVVdM09VcJh8PGGyzvD4fDfX19nHO32y1JUkNDQ39//+c3O2z4hORva2szIoGKDQaDX33E5/P5/X6A0zRNluVAIOB4CAgbIMxXWltbf5sRAOf3+427brfb5/PVyITKiAT6Bc55Y2NjCTgzhNfrlWW5RiAskbjd7tIDp5nJ6/V6PB7HNw0jGAuEy+UqkRHmux6PpzKjZiUgLGFLkvTV/BqqHfIFXsNnKznr/UEIS9iMMajkr7LdfL3C6fCzEJZgKKWlG3wlVxYVhahuYLgfgRAIgRAIgRAIgRAIgRAIgRAIgRAIQb7b+65rCCBAiH+Lqqr1DgF7WYqi/Ke8EEJomkZsflDkLyCy2awlTjMKvIZDBrAPTCkt47ETGzWNTCZj0YFooUDwnHPOOWwLJxKJvb29ZDJZlv6F26GnZIwVCoV0Om3JEU3ThBC5XC6bzaZSqaenp8fHx0QiEY/HT09Pb25uKKXxeLx2mgakQyqVglSXJOn8/DwSieTz+WKxmMlkMplMPp9XFMXSoY6OjoZCISHE/98xt0VGUEqvrq5ub28hCwghqVTq6Ojo28+2t7czxuCMjuMhoDKDweDGxobL5YLWDp2C0fIBq1AoFAoFIYSqqoqipNPp8fHxcv0sZheIzs7OhYWFKv6S9IMQlkGec14igWFS8G1IRr6YRxa7d5aWjq30+QhKaXWPHbIKQEAFyrL81YmZGl99fnx8mCFaWlpkWS7LUOdUCCjd3d3GHLm+IN7f381/DgwM1N3GDCT/8/Mz+XXsklI6NDRUXxCwdlAU5fX11Thb2NHRMTg4WJUzQdWEIIS8vLw8PDwYF6enp5uamv5kplBrEJeXl8lkkjEGp2r/etboeIjDw0OYTeq6PjU1NTw8bHk6ofYhIAsODg4AhXO+urpa9b3ZP6rAMhZVVXVdj8VixoR6eXkZ1hHC3qX8EEKIxcVF6BTHxsZyuRzo1BEEVPvFxQU8atHb23t3d+eIdCgzRLFYFELMzMwQQnp6es7OzpyiUE4IUFhfXyeERCKR6+tro6XUEQRU++7uLiFkfn4+nU47S6E8EKCws7PjcrlWVlbMFx1UyrYp9Pb2trW1NTs7C0ss264pKvQAbMWeVyW2fQDW+FWSOLPY5SF5PDGDEAiBEAiBEAiBEAiBEAiBEDVZ/gFQgrglfvD6OgAAAABJRU5ErkJggg==", "home": "data:image/png;base64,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", "j4d": "data:image/png;base64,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"};
  function ico(app) { return '<img src="' + ICONS[app] + '" alt="" style="width:100%;height:100%;display:block">'; }
  function zeit(t) { if (!t) return 'noch nie'; var d = new Date(t); return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ', ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); }

  function appsHtml() {
    return [ME].concat(['live', 'home', 'j4d'].filter(function (x) { return x !== ME; })).map(function (a) {
      var i = INFO[a];
      if (a === ME) return '<div class="jp-a cur"><div class="jp-i">' + ico(a) + '</div><div class="jp-n"><b>' + i[0] + '</b><small>' + i[1] + '</small></div><span class="jp-p">geöffnet</span></div>';
      return '<a class="jp-a" data-jpgo="' + a + '" href="' + esc(link(a)) + '" target="_blank" rel="noopener"><div class="jp-i">' + ico(a) + '</div><div class="jp-n"><b>' + i[0] + '</b><small>' + i[1] + '</small></div><span>↗</span></a>';
    }).join('');
  }

  function datenHtml() {
    var r = P.raeume || [], e = (P.einkauf || []).filter(function (x) { return !x.erledigt; });
    var raeume = r.length ? '<div class="jp-r">' + r.slice(0, 40).map(function (x) { return '<span>' + esc(x.n) + (x.e ? ' · ' + esc(x.e) : '') + '</span>'; }).join('') + '</div>'
      : '<div class="jp-s">Noch keine Räume. Öffne einmal JoumLive, dann kommen die Räume mit.</div>';
    return '<div class="jp-h">Gemeinsame Daten</div><div class="jp-k">' +
      '<label for="jpName">Dein Name</label><input id="jpName" value="' + esc(P.name) + '" placeholder="z. B. Giyan" autocomplete="given-name">' +
      '<label for="jpAdr">Adresse deines Hauses</label><input id="jpAdr" value="' + esc(P.adresse) + '" placeholder="Straße, Ort" autocomplete="street-address">' +
      '<button class="jp-b v" data-jpsave="1">Speichern</button>' +
      '<label style="margin-top:12px">Räume (' + r.length + ')' + (ME === 'live' ? '' : ' – gepflegt in JoumLive') + '</label>' + raeume +
      (e.length ? '<label style="margin-top:12px">Übergebene Einkäufe (' + e.length + ')</label>' + e.slice(-8).map(function (x) { return '<div class="jp-e"><span>' + esc(x.menge) + ' × ' + esc(x.n) + '</span><small style="opacity:.6">' + esc(x.von || '') + '</small></div>'; }).join('') : '') +
      '<div class="jp-s">Zuletzt geändert: ' + zeit(P.t) + (P.von && NAMEN[P.von] ? ' in ' + NAMEN[P.von] : '') + '</div></div>';
  }

  function syncHtml() {
    return '<details class="jp-k"><summary style="cursor:pointer">Abgleich & App-Adressen</summary>' +
      '<p class="jp-s">Beim Wechsel über die Knöpfe oben reisen die Daten im Link mit. Kommen sie nicht an, kopierst du hier den Sync-Code und fügst ihn in der anderen App ein. Laufen alle Apps später unter deiner eigenen Domain, gleichen sie sich von selbst ab.</p>' +
      '<button class="jp-b" data-jpcopy="1">Sync-Code kopieren</button>' +
      '<label for="jpCode">Sync-Code aus einer anderen Joum-App</label><textarea id="jpCode" placeholder="JOUM1.…"></textarea>' +
      '<button class="jp-b v" data-jpimp="1">Übernehmen</button>' +
      '<label for="jpU_live" style="margin-top:14px">Adresse JoumLive</label><input id="jpU_live" type="url" value="' + esc(url('live')) + '">' +
      '<label for="jpU_home">Adresse JoumHome</label><input id="jpU_home" type="url" value="' + esc(url('home')) + '">' +
      '<label for="jpU_j4d">Adresse Joum 4D Build</label><input id="jpU_j4d" type="url" value="' + esc(url('j4d')) + '">' +
      '<button class="jp-b" data-jpurl="1">Adressen speichern</button><button class="jp-b" data-jpurlreset="1">Zurücksetzen</button></details>';
  }

  function html(extra) {
    return '<div class="jp"><div class="jp-h" style="margin-top:4px">Joum-Apps</div>' + appsHtml() + (extra || '') + datenHtml() + syncHtml() + '</div>';
  }

  function toastLokal(t) { if (typeof window.JOUM_TOAST === 'function') window.JOUM_TOAST(t); else if (typeof window.toast === 'function') window.toast(t); }

  /* Klicks in jedem Joum-Panel */
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-jpgo],[data-jpsave],[data-jpcopy],[data-jpimp],[data-jpurl],[data-jpurlreset],[data-jpclose]');
    if (!el) return;
    var box = el.closest('.jp') || document;
    if (el.dataset.jpgo) { el.href = link(el.dataset.jpgo, el.dataset.jproute || ''); return; }
    e.preventDefault();
    if (el.dataset.jpclose) { var ov = document.getElementById('jpOv'); if (ov) ov.hidden = true; return; }
    if (el.dataset.jpsave) {
      var n = box.querySelector('#jpName'), a = box.querySelector('#jpAdr');
      setzen({ name: n ? n.value.trim() : P.name, adresse: a ? a.value.trim() : P.adresse }, 'profil');
      toastLokal('Gespeichert – geht beim nächsten Wechsel mit'); neuZeichnen(); return;
    }
    if (el.dataset.jpcopy) {
      var c = code(), fertig = function () { toastLokal('Sync-Code kopiert'); };
      try { navigator.clipboard.writeText(c).then(fertig, function () { zeigeCode(box, c); }); } catch (err) { zeigeCode(box, c); }
      return;
    }
    if (el.dataset.jpimp) {
      var ta = box.querySelector('#jpCode'), r = codeEinlesen(ta ? ta.value : '');
      toastLokal(r === null ? 'Code nicht lesbar' : r ? 'Daten übernommen' : 'Schon aktuell'); neuZeichnen(); return;
    }
    if (el.dataset.jpurl) {
      var ap = {}; ['live', 'home', 'j4d'].forEach(function (k) { var i = box.querySelector('#jpU_' + k); ap[k] = sicher(i && i.value.trim(), DEF_APPS[k]); });
      setzen({ apps: ap }, 'apps'); toastLokal('Adressen gespeichert'); neuZeichnen(); return;
    }
    if (el.dataset.jpurlreset) { setzen({ apps: {} }, 'apps'); neuZeichnen(); return; }
  });
  function zeigeCode(box, c) { var ta = box.querySelector('#jpCode'); if (ta) { ta.value = c; ta.select(); } toastLokal('Code markiert – lange drücken und kopieren'); }

  var ziel = null, extraFn = null;
  function neuZeichnen() { if (ziel && document.body.contains(ziel)) ziel.innerHTML = html(extraFn ? extraFn() : ''); }
  function zeichnen(el, extra) { ziel = el; extraFn = extra || null; neuZeichnen(); }

  /* Eigenes Overlay (für Apps ohne passendes Fenster) */
  function oeffnen(extra) {
    var ov = document.getElementById('jpOv');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'jpOv'; ov.hidden = true; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Joum-Apps');
      ov.innerHTML = '<div class="jp-sh"><div class="jp-top"><h2>Joum-Apps</h2><button class="jp-b" data-jpclose="1" style="margin:0">Schließen</button></div><div id="jpBody"></div></div>';
      ov.addEventListener('click', function (e) { if (e.target === ov) ov.hidden = true; });
      document.body.appendChild(ov);
    }
    zeichnen(document.getElementById('jpBody'), extra);
    ov.hidden = false;
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { var ov = document.getElementById('jpOv'); if (ov) ov.hidden = true; } });

  window.JOUM = {
    me: ME, get: function () { return P; }, set: setzen, merge: mischen,
    einkauf: einkaufDazu, link: link, url: url, code: code, importCode: codeEinlesen,
    on: function (fn) { subs.push(fn); }, html: html, render: zeichnen, open: oeffnen, refresh: neuZeichnen, esc: esc
  };
})();

/* JoumHome: Joum-Apps oben im Fenster „Funktionen“ (vier Kreise) */
(function () {
  if (typeof openFuncs !== 'function') return;
  var orig = openFuncs;
  openFuncs = function () {
    orig.apply(this, arguments);
    var sh = document.getElementById('sheet'); if (!sh) return;
    var kopf = sh.querySelector('.spread'); var box = document.createElement('div'); box.id = 'jpHome';
    if (kopf) kopf.insertAdjacentElement('afterend', box); else sh.prepend(box);
    JOUM.render(box);
  };
})();
