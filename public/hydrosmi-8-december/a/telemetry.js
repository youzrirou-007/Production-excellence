/* Télémétrie du dossier HYDROSMI — enregistre ce que font les visiteurs (aperçus, pages lues, téléchargements, durée).
   Écrit par paquets dans Firestore (collection « dossier_telemetry »), lisible par le super-administrateur seul.
   Aucune adresse IP, aucun nom. « ?moi=1 » marque cet appareil comme interne (masqué des rapports par défaut). */
(function () {
  'use strict';
  var CFG = { key: 'AIzaSyC905LLaoalVsGqCGKTHrXhfZw7PKjYDNI', project: 'production-hydromines', db: 'ai-studio-hydromines-a6fcbecb-aa8d-4505-8468-eee95f33de8d', dossier: 'hydrosmi-8-december' };
  var URL_COMMIT = 'https://firestore.googleapis.com/v1/projects/' + CFG.project + '/databases/' + CFG.db + '/documents:commit?key=' + CFG.key;
  var DOC_BASE = 'projects/' + CFG.project + '/databases/' + CFG.db + '/documents/dossier_telemetry/';

  function rid(n) { var a = 'abcdefghijklmnopqrstuvwxyz0123456789', s = ''; for (var i = 0; i < n; i++) s += a[Math.floor(Math.random() * a.length)]; return s; }
  function store(kind, k, make) {
    try { var s = window[kind], v = s.getItem(k); if (!v) { v = make(); s.setItem(k, v); } return v; } catch (e) { return make(); }
  }
  var qs = new URLSearchParams(location.search);
  try { if (qs.get('moi') === '1') localStorage.setItem('hs_internal', '1'); if (qs.get('moi') === '0') localStorage.removeItem('hs_internal'); } catch (e) {}
  var internal = false; try { internal = localStorage.getItem('hs_internal') === '1'; } catch (e) {}

  var did = store('localStorage', 'hs_did', function () { return 'd-' + rid(14); });
  var sid = store('sessionStorage', 'hs_sid', function () { return 's-' + Date.now().toString(36) + '-' + rid(8); });
  var page = /voir\.html$/.test(location.pathname) ? 'voir' : 'index';
  var docId = page === 'voir' ? (qs.get('d') || '').slice(0, 40) : '';

  function device() {
    var ua = navigator.userAgent || '', touch = (navigator.maxTouchPoints || 0) > 0;
    var ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && touch);
    var type = ipad || /Tablet/i.test(ua) ? 'tablette' : (/Mobi|iPhone|iPod|Android/i.test(ua) ? 'téléphone' : 'ordinateur');
    var m, os = 'Autre';
    if (/Windows/.test(ua)) os = 'Windows';
    else if (ipad) os = 'iPadOS';
    else if (/iPhone|iPod/.test(ua)) os = (m = ua.match(/OS (\d+)_/)) ? 'iOS ' + m[1] : 'iOS';
    else if ((m = ua.match(/Android ([\d.]+)/))) os = 'Android ' + m[1].split('.')[0];
    else if (/Mac OS X/.test(ua)) os = 'macOS';
    else if (/CrOS/.test(ua)) os = 'ChromeOS';
    else if (/Linux/.test(ua)) os = 'Linux';
    var br = 'Autre';
    if (/EdgA?\/|Edg\//.test(ua)) br = 'Edge';
    else if (/OPR\//.test(ua)) br = 'Opera';
    else if (/SamsungBrowser/.test(ua)) br = 'Samsung Internet';
    else if (/GSA\//.test(ua)) br = 'Application Google';
    else if (/FxiOS|Firefox\//.test(ua)) br = 'Firefox';
    else if (/CriOS|Chrome\//.test(ua)) br = 'Chrome';
    else if (/Safari\//.test(ua)) br = 'Safari';
    var tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    return {
      type: type, os: os, browser: br, lang: (navigator.language || '').slice(0, 20), tz: tz.slice(0, 60),
      sw: (screen.width || 0) | 0, sh: (screen.height || 0) | 0, vw: (window.innerWidth || 0) | 0, vh: (window.innerHeight || 0) | 0,
      dpr: Math.round((window.devicePixelRatio || 1) * 100) | 0, touch: touch, ua: ua.slice(0, 300)
    };
  }

  /* ---------- encodage Firestore REST ---------- */
  function enc(v) {
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return { integerValue: String(Math.round(v)) };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
    if (v && typeof v === 'object') { var f = {}; for (var k in v) if (v.hasOwnProperty(k)) f[k] = enc(v[k]); return { mapValue: { fields: f } }; }
    return { stringValue: String(v == null ? '' : v) };
  }

  var Q = [], seq = 0, load = rid(5), dev = device(), ref = (document.referrer || '').slice(0, 300);
  var P = []; // paquets envoyés mais pas encore confirmés : { name, body }
  try { P = JSON.parse(localStorage.getItem('hs_pending') || '[]') || []; } catch (e) { P = []; }
  function save() { try { localStorage.setItem('hs_pending', JSON.stringify(P.slice(-40))); } catch (e) {} }
  function log(k, d, n) {
    Q.push({ t: Date.now(), k: String(k).slice(0, 20), d: String(d == null ? '' : d).slice(0, 160), n: Math.round(+n || 0) });
    if (Q.length >= 60) flush(false);
  }
  function batch(events) {
    seq++;
    var data = { v: 1, dossier: CFG.dossier, sid: sid, did: did, internal: internal, page: page, doc: docId, seq: seq, dev: dev, ref: ref, events: events, clientAt: Date.now() };
    var f = {}; for (var k in data) f[k] = enc(data[k]);
    // Nom fixe : un paquet renvoyé deux fois est refusé par Firestore (existe déjà), donc jamais compté deux fois.
    var name = DOC_BASE + sid + '-' + page + '-' + load + '-' + seq;
    return { name: name, body: JSON.stringify({ writes: [{ update: { name: name, fields: f },
      currentDocument: { exists: false }, updateTransforms: [{ fieldPath: 'receivedAt', setToServerValue: 'REQUEST_TIME' }] }] }) };
  }
  function send(b, keep) {
    try {
      fetch(URL_COMMIT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: b.body, keepalive: !!keep, mode: 'cors', credentials: 'omit' })
        .then(function (r) {
          // Reçu, déjà reçu (409) ou refusé définitivement (400/403) : on ne le garde plus. Sinon on réessaiera.
          if (r.ok || r.status === 409 || r.status === 400 || r.status === 403) { P = P.filter(function (x) { return x.name !== b.name; }); save(); }
        }).catch(function () {});
    } catch (e) {}
  }
  function flush(keep) {
    while (Q.length) { var b = batch(Q.splice(0, 60)); P.push(b); send(b, keep); }
    save();
  }
  // Paquets restés en attente d'une page précédente ou d'une visite précédente
  P.slice().forEach(function (b) { send(b, false); });
  window.HT = { log: log, flush: flush };

  /* ---------- événements ---------- */
  log('enter', page === 'voir' ? docId : 'accueil', 0);
  setInterval(function () { if (document.visibilityState === 'visible') log('ping', '', 0); }, 15000);
  setInterval(function () { if (Q.length) flush(false); }, 20000);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { log('hide', '', 0); flush(true); } else log('show', '', 0);
  });
  window.addEventListener('pagehide', function () { log('leave', '', 0); flush(true); });

  // Clics sur les liens : aperçu, téléchargement, navigation
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null; if (!a) return;
    var h = a.getAttribute('href') || '', m;
    if ((m = h.match(/voir\.html\?d=([\w-]+)/))) log('open', m[1], 0);
    else if ((m = h.match(/\/f\/([^?#]+)/))) log('download', decodeURIComponent(m[1]), 0);
    else log('click', ((a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60) + ' → ' + h).slice(0, 160), 0);
  }, true);

  // Accueil : profondeur de défilement (25, 50, 75, 100 %)
  if (page === 'index') {
    var best = 0, tick = 0;
    window.addEventListener('scroll', function () {
      if (tick) return; tick = 1;
      setTimeout(function () {
        tick = 0;
        var h = document.documentElement.scrollHeight - window.innerHeight;
        var p = h > 0 ? Math.min(100, Math.round(window.scrollY / h * 100)) : 100;
        [25, 50, 75, 100].forEach(function (s) { if (p >= s && best < s) { best = s; log('scroll', '', s); } });
      }, 250);
    }, { passive: true });
  }
})();
