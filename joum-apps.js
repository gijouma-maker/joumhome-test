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
  try { var tsN = location.hostname.match(/^[^.]+\.(.+\.ts\.net)$/); if (tsN) { DEF_APPS.live = 'https://joumlive.' + tsN[1] + '/'; DEF_APPS.home = 'https://joumhome.' + tsN[1] + '/'; DEF_APPS.j4d = 'https://joumhome.' + tsN[1] + '/j4d/'; } } catch (e) {} // eigener Server: feste Namen je App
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
