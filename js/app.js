/*
 * Interface — BattPlanner.
 * JavaScript sans dépendance ni étape de build : fonctionne en ouvrant
 * index.html, sur GitHub Pages, ou hors-ligne (service worker).
 */
(function () {
  'use strict';

  var E = window.BatteryEngine;
  var BASE = window.BATTERY_DB;
  var EXAMPLE = window.BATTERY_EXAMPLE;
  var STORE_KEY = 'batterie-stock:projet';
  var TAB_KEY = 'batterie-stock:onglet';

  var project = load();
  var db = mergedDb();
  var result = null;
  var tab = safeGet(TAB_KEY) || 'shoot';
  var calibInput = { group: '', temp: 15, remaining: '' };
  var main = document.getElementById('main');
  var EMBEDDED = (function () { try { return window.self !== window.top; } catch (e) { return true; } })();

  // --------------------------------------------------------------- Stockage
  function safeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function safeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* stockage indisponible */ } }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function load() {
    var raw = safeGet(STORE_KEY);
    if (raw) { try { return normalize(JSON.parse(raw)); } catch (e) { /* projet corrompu */ } }
    return normalize(clone(EXAMPLE));
  }
  function normalize(p) {
    var ex = EXAMPLE;
    p.settings = Object.assign({}, ex.settings, p.settings || {});
    p.chargers = p.chargers || {};
    p.rigs = p.rigs || [];
    p.blocks = p.blocks || [];
    p.calibration = p.calibration || {};
    p.custom = Object.assign({ cameras: [], batteries: [], accessories: [] }, p.custom || {});
    p.name = p.name || 'Mon tournage';
    p.format = 'batterie-stock-projet'; p.version = 1;
    return p;
  }
  var saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { safeSet(STORE_KEY, JSON.stringify(project)); }, 200);
  }
  function mergedDb() {
    return Object.assign({}, BASE, {
      cameras: BASE.cameras.concat(project.custom.cameras),
      batteries: BASE.batteries.concat(project.custom.batteries),
      accessories: BASE.accessories.concat(project.custom.accessories)
    });
  }
  function uid(prefix) { return prefix + '-' + Math.random().toString(36).slice(2, 8); }

  // --------------------------------------------------------------- Helpers
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fr(v, d) {
    if (v == null || !isFinite(v)) return '—';
    return Number(E.round(v, d == null ? 1 : d)).toLocaleString('fr-FR');
  }
  function hours(h) {
    var m = Math.round(h * 60);
    var hh = Math.floor(m / 60), mm = m % 60;
    return hh + ' h' + (mm ? ' ' + ('0' + mm).slice(-2) : '');
  }
  function getPath(path) {
    return path.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, project);
  }
  function setPath(path, value) {
    var ks = path.split('.'), o = project;
    for (var i = 0; i < ks.length - 1; i++) {
      if (o[ks[i]] == null) o[ks[i]] = {};
      o = o[ks[i]];
    }
    o[ks[ks.length - 1]] = value;
  }
  function opt(value, label, selected) {
    return '<option value="' + esc(value) + '"' + (String(value) === String(selected) ? ' selected' : '') + '>' + esc(label) + '</option>';
  }
  function field(label, inner, hint, cls) {
    return '<label class="field ' + (cls || '') + '"><span>' + label + (hint ? ' <i class="hint" title="' + esc(hint) + '">?</i>' : '') + '</span>' + inner + '</label>';
  }
  function numInput(path, attrs) {
    var v = getPath(path);
    return '<input type="number" inputmode="decimal" step="' + ((attrs && attrs.step) || 'any') + '"' +
      (attrs && attrs.min != null ? ' min="' + attrs.min + '"' : '') +
      (attrs && attrs.max != null ? ' max="' + attrs.max + '"' : '') +
      ' data-k="' + path + '" data-t="num" value="' + esc(v == null ? '' : v) + '">';
  }
  function textInput(path, ph) {
    return '<input type="text" data-k="' + path + '" data-t="text" value="' + esc(getPath(path)) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>';
  }
  function check(path, label, rerender) {
    return '<label class="check"><input type="checkbox" data-k="' + path + '" data-t="bool"' + (rerender ? ' data-r="1"' : '') + (getPath(path) ? ' checked' : '') + '> ' + label + '</label>';
  }
  function select(path, options, rerender) {
    var v = getPath(path);
    return '<select data-k="' + path + '" data-t="str"' + (rerender ? ' data-r="1"' : '') + '>' +
      options.map(function (o) { return opt(o[0], o[1], v); }).join('') + '</select>';
  }
  function batteryOptions() {
    return db.batteries.map(function (b) { return [b.id, b.name + ' — ' + fr(E.nominalWh(b), 0) + ' Wh']; });
  }
  function batName(id) { var b = E.byId(db.batteries, id); return b ? b.name : id; }
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }

  // ------------------------------------------------------------- Calcul
  function compute() { result = E.computeProject(project, db); }

  function renderSummary() {
    var el = document.getElementById('summary');
    var ids = Object.keys(result.byBattery);
    if (!ids.length) { el.innerHTML = '<span class="muted">Ajoutez un rig et un bloc de tournage</span>'; return; }
    var warn = result.warnings.length ? '<button class="pill warn" data-act="goto" data-tab="results" title="Voir les alertes">⚠ ' + result.warnings.length + '</button>' : '';
    el.innerHTML = ids.map(function (id) {
      var b = result.byBattery[id];
      return '<button class="pill" data-act="goto" data-tab="results"><b>' + b.n + '×</b> ' + esc(b.battery.name) + '</button>';
    }).join('') + warn;
  }

  // ------------------------------------------------------------ Onglets
  var VIEWS = {
    shoot: viewShoot,
    rigs: viewRigs,
    results: viewResults,
    rotation: viewRotation,
    calib: viewCalib,
    settings: viewSettings,
    db: viewDb
  };

  function render() {
    db = mergedDb();
    compute();
    document.getElementById('projectName').value = project.name;
    Array.prototype.forEach.call(document.querySelectorAll('#tabs [data-tab]'), function (b) {
      var on = b.getAttribute('data-tab') === tab;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.classList.toggle('active', on);
    });
    var y = window.scrollY;
    main.innerHTML = (VIEWS[tab] || viewShoot)();
    window.scrollTo(0, y);
    renderSummary();
  }

  /** Recalcule sans reconstruire les formulaires (préserve le focus). */
  function refresh() {
    compute();
    renderSummary();
    Array.prototype.forEach.call(main.querySelectorAll('[data-live]'), function (el) {
      var fn = LIVE[el.getAttribute('data-live')];
      if (fn) el.innerHTML = fn(el.getAttribute('data-arg'));
    });
    if (tab === 'results' || tab === 'rotation') main.innerHTML = VIEWS[tab]();
  }

  // ---------------------------------------------------- Onglet : Tournage
  function blockEnergyLine(blockId) {
    var parts = result.groups.filter(function (g) { return g.perBlock[blockId] && g.perBlock[blockId].active && g.perBlock[blockId].energy > 0; })
      .map(function (g) {
        var pb = g.perBlock[blockId];
        return '<span class="chip">' + esc(g.rigName) + ' · ' + esc(g.battery.name) + ' : <b>' + fr(pb.energy) + ' Wh</b> ≈ ' + fr(pb.equiv * result.settings.safety, 2) + ' batt.</span>';
      });
    return parts.length ? parts.join('') : '<span class="muted">Aucune consommation (aucun rig actif ?)</span>';
  }
  var LIVE = {
    blockEnergy: blockEnergyLine,
    timeline: function () { return timelineHtml(); },
    rigPower: function (i) { return rigPowerLine(+i); }
  };

  function timelineHtml() {
    var start = project.settings.startTime, t = 0;
    if (!project.blocks.length) return '';
    return '<ol class="timeline">' + project.blocks.map(function (bl) {
      var d = E.blockHours(bl), s = t; t += d;
      return '<li><b>' + E.clock(start, s) + ' → ' + E.clock(start, t) + '</b> ' + esc(bl.name) +
        (bl.mains ? ' <span class="tag ok">secteur</span>' : '') + (bl.temp < 10 ? ' <span class="tag cold">' + fr(bl.temp, 0) + ' °C</span>' : '') + '</li>';
    }).join('') + '</ol><p class="muted">Durée totale : ' + hours(t) + '</p>';
  }

  function viewShoot() {
    var html = '<section class="card intro"><h2>Feuille de service</h2>' +
      '<p>Découpez la journée en blocs successifs (scènes, demi-journées…). Pour chacun : durées sous tension, réglages vidéo ou photo, température et accès au secteur.</p>' +
      '<div class="row">' + field('Heure de début', '<input type="time" data-k="settings.startTime" data-t="text" value="' + esc(project.settings.startTime) + '">') + '</div>' +
      '<div data-live="timeline">' + timelineHtml() + '</div></section>';

    if (!project.rigs.length) {
      html += '<section class="card empty">Commencez par ajouter une caméra dans l’onglet <button class="link" data-act="goto" data-tab="rigs">Matériel</button>.</section>';
    }

    html += project.blocks.map(function (bl, i) {
      var p = 'blocks.' + i + '.';
      var video = bl.mode !== 'photo';
      var rigChecks = project.rigs.map(function (r) {
        var on = (bl.rigIds || []).indexOf(r.id) >= 0;
        return '<label class="check"><input type="checkbox" data-act="toggleRig" data-i="' + i + '" data-rig="' + esc(r.id) + '"' + (on ? ' checked' : '') + '> ' + esc(r.name) + '</label>';
      }).join('');
      var modeFields = video
        ? '<div class="grid">' +
          field('Enregistrement (h)', numInput(p + 'tRec', { min: 0, step: 0.25 }), 't_rec : temps de tournage effectif, moteur tournant') +
          field('Cadrage / réglages (h)', numInput(p + 'tStandby', { min: 0, step: 0.25 }), 't_standby : sous tension, écran ou viseur allumé, sans enregistrer') +
          field('Veille (h)', numInput(p + 'tSleep', { min: 0, step: 0.25 }), 'Boîtier allumé en veille, écran éteint (accessoires considérés éteints)') +
          field('Arrêt complet (h)', numInput(p + 'tOff', { min: 0, step: 0.25 }), 't_off : tout est éteint (pause, déplacement). Sert au planning et à la recharge.') +
          '</div><div class="grid">' +
          field('Résolution', select(p + 'res', Object.keys(db.resolutionFactor).map(function (k) { return [k, k]; }))) +
          field('Images / s', select(p + 'fps', Object.keys(db.fpsFactor).map(function (k) { return [k, k + ' fps']; }))) +
          field('Codec', select(p + 'codec', Object.keys(db.codecFactor).map(function (k) { return [k, db.codecLabels[k] || k]; }))) +
          '<div class="field checks">' + check(p + 'ibis', 'Stabilisation capteur (IBIS)') + '</div>' +
          '</div>'
        : '<div class="grid">' +
          field('Nombre de photos', numInput(p + 'shots', { min: 0, step: 10 }), 'N_photos : déclenchements prévus') +
          field('Visée / tri (h)', numInput(p + 'tStandby', { min: 0, step: 0.25 }), 't_actif : boîtier allumé pour viser, régler et trier') +
          field('Veille (h)', numInput(p + 'tSleep', { min: 0, step: 0.25 })) +
          field('Arrêt complet (h)', numInput(p + 'tOff', { min: 0, step: 0.25 })) +
          '</div><div class="checks-row">' +
          check(p + 'flash', 'Flash intégré') + check(p + 'afc', 'Autofocus continu (AF-C)') +
          check(p + 'review', 'Prévisualisation LCD après chaque photo') + check(p + 'ibis', 'IBIS') +
          '</div>';

      return '<section class="card block">' +
        '<div class="card-head"><span class="num">' + (i + 1) + '</span>' + textInput(p + 'name', 'Nom du bloc') +
        '<div class="tools">' +
        '<button class="icon" data-act="moveBlock" data-i="' + i + '" data-d="-1" title="Monter" aria-label="Monter"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button class="icon" data-act="moveBlock" data-i="' + i + '" data-d="1" title="Descendre" aria-label="Descendre"' + (i === project.blocks.length - 1 ? ' disabled' : '') + '>↓</button>' +
        '<button class="icon" data-act="dupBlock" data-i="' + i + '" title="Dupliquer" aria-label="Dupliquer">⧉</button>' +
        '<button class="icon danger" data-act="delBlock" data-i="' + i + '" title="Supprimer" aria-label="Supprimer">✕</button>' +
        '</div></div>' +
        '<div class="grid">' +
        field('Mode', select(p + 'mode', [['video', 'Vidéo'], ['photo', 'Photo']], true)) +
        field('Température (°C)', numInput(p + 'temp', { step: 1 }), 'T_amb : le froid réduit la capacité restituable (k_temp)') +
        '<div class="field checks">' + check(p + 'mains', 'Accès secteur (recharge possible)') + '</div>' +
        '</div>' +
        modeFields +
        '<div class="rigs-row"><span class="lbl">Caméras actives :</span> ' + (rigChecks || '<span class="muted">aucune</span>') + '</div>' +
        '<div class="energy" data-live="blockEnergy" data-arg="' + esc(bl.id) + '">' + blockEnergyLine(bl.id) + '</div>' +
        '</section>';
    }).join('');

    html += '<div class="add-row"><button class="primary" data-act="addBlock" data-mode="video">+ Bloc vidéo</button>' +
      '<button class="primary" data-act="addBlock" data-mode="photo">+ Bloc photo</button></div>';
    return html;
  }

  // ---------------------------------------------------- Onglet : Matériel
  function rigPowerLine(i) {
    var rig = project.rigs[i];
    if (!rig) return '';
    var gs = result.groups.filter(function (g) { return g.rigId === rig.id; });
    return gs.map(function (g) {
      var cls = g.overCurrent ? 'bad' : (g.nearCurrent ? 'warn' : '');
      return '<span class="chip ' + cls + '">' + esc(g.battery.name) + ' : crête ' + fr(g.peakW) + ' W · ' + fr(g.currentEnd, 1) + ' A' +
        (g.maxA != null ? ' / ' + g.maxA + ' A max' : '') + '</span>';
    }).join('');
  }

  function viewRigs() {
    var camOpts = db.cameras.map(function (c) { return [c.id, c.name + (c.custom ? ' (perso)' : '')]; });
    var accOpts = '<option value="">Choisir un accessoire…</option>' + groupBy(db.accessories, 'cat').map(function (g) {
      return '<optgroup label="' + esc(g.key) + '">' + g.items.map(function (a) { return opt(a.id, a.name + ' — ' + fr(a.watts) + ' W', ''); }).join('') + '</optgroup>';
    }).join('') + '<option value="__custom">Autre (personnalisé)…</option>';

    var html = '<section class="card intro"><h2>Rigs caméra</h2><p>Un rig = un boîtier + ses accessoires. Chaque élément peut être alimenté par la batterie du boîtier, une batterie centrale (V-Mount, Gold Mount…) ou sa propre batterie : le calcul se fait par type de batterie.</p></section>';
    html += project.rigs.map(function (rig, i) {
      var p = 'rigs.' + i + '.';
      var cam = E.byId(db.cameras, rig.cameraId);
      var accRows = (rig.accessories || []).map(function (a, j) {
        var q = p + 'accessories.' + j + '.';
        return '<tr><td>' + textInput(q + 'name') + '</td>' +
          '<td class="w-num">' + numInput(q + 'watts', { min: 0, step: 0.5 }) + '</td>' +
          '<td class="w-qty">' + numInput(q + 'qty', { min: 1, step: 1 }) + '</td>' +
          '<td>' + select(q + 'battery', batteryOptions(), true) + '</td>' +
          '<td><button class="icon danger" data-act="delAcc" data-i="' + i + '" data-j="' + j + '" aria-label="Retirer">✕</button></td></tr>';
      }).join('');
      return '<section class="card rig">' +
        '<div class="card-head">' + textInput(p + 'name', 'Nom du rig') +
        '<div class="tools"><button class="icon" data-act="dupRig" data-i="' + i + '" title="Dupliquer" aria-label="Dupliquer">⧉</button>' +
        '<button class="icon danger" data-act="delRig" data-i="' + i + '" title="Supprimer" aria-label="Supprimer">✕</button></div></div>' +
        '<div class="grid">' +
        field('Boîtier', select(p + 'cameraId', camOpts, true)) +
        field('Alimentation du boîtier', select(p + 'cameraBattery', batteryOptions(), true), 'Batterie interne, ou batterie externe via dummy battery (rendement η_conv)') +
        '</div>' +
        (cam ? '<p class="muted small">Profil : visée ' + fr(cam.pView) + ' W · enregistrement 1080p ' + fr(cam.pRec) + ' W · IBIS +' + fr(cam.pIbis) + ' W · ' + fr(cam.eShot * 1000, 0) + ' mWh/photo' +
          (project.calibration[cam.id] && project.calibration[cam.id] !== 1 ? ' · <b>calibré ×' + fr(project.calibration[cam.id], 2) + '</b>' : '') +
          (cam.estimate ? ' · <span class="tag">estimation</span>' : '') + '</p>' : '') +
        '<h3>Accessoires</h3>' +
        (accRows ? '<div class="table-wrap"><table class="acc"><thead><tr><th>Accessoire</th><th>W</th><th>Qté</th><th>Alimenté par</th><th></th></tr></thead><tbody>' + accRows + '</tbody></table></div>' : '<p class="muted">Aucun accessoire.</p>') +
        '<div class="row"><select class="acc-pick" data-act-change="addAcc" data-i="' + i + '">' + accOpts + '</select></div>' +
        '<div class="energy" data-live="rigPower" data-arg="' + i + '">' + rigPowerLine(i) + '</div>' +
        '</section>';
    }).join('');
    html += '<div class="add-row"><button class="primary" data-act="addRig">+ Ajouter un rig caméra</button></div>';
    return html;
  }

  function groupBy(list, key) {
    var out = [], idx = {};
    list.forEach(function (it) {
      var k = it[key] || 'Autres';
      if (!(k in idx)) { idx[k] = out.length; out.push({ key: k, items: [] }); }
      out[idx[k]].items.push(it);
    });
    return out;
  }

  // ---------------------------------------------------- Onglet : Résultats
  function viewResults() {
    var s = result.settings;
    var html = '';
    if (result.warnings.length) {
      html += '<section class="card alert"><h2>Alertes</h2><ul>' + result.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></section>';
    }
    if (!result.groups.length) return html + '<section class="card empty">Rien à calculer pour l’instant.</section>';

    html += '<section class="card"><h2>À emporter</h2><div class="totals">' + Object.keys(result.byBattery).map(function (id) {
      var b = result.byBattery[id];
      return '<div class="total"><div class="big">' + b.n + '</div><div>' + esc(b.battery.name) + '</div>' +
        '<div class="muted small">' + fr(b.eNeed) + ' Wh de besoin' + (b.n !== b.nNoCharge ? ' · ' + b.nNoCharge + ' sans recharge' : '') + '</div></div>';
    }).join('') + '</div>' +
      '<p class="muted small">Marge de sécurité S = ' + fr(s.safety, 2) + ' · DoD max = ' + fr(s.dod * 100, 0) + ' % · santé (SoH) = ' + fr(s.soh, 0) + ' % · η_conv = ' + fr(s.etaConv, 2) + ' — <button class="link" data-act="goto" data-tab="settings">modifier</button></p></section>';

    html += result.groups.map(function (g) {
      var rows = project.blocks.map(function (bl) {
        var pb = g.perBlock[bl.id];
        if (!pb || !pb.active || pb.energy <= 0) return '';
        return '<tr><td>' + esc(bl.name) + '</td><td>' + fr(pb.energy) + '</td><td>' + fr(bl.temp, 0) + ' °C · ' + fr(pb.kTemp, 2) + '</td><td>' + fr(pb.eUtile) + '</td><td>' + fr(pb.equiv, 2) + '</td></tr>';
      }).join('');
      var curCls = g.overCurrent ? 'bad' : (g.nearCurrent ? 'warn' : 'ok');
      return '<section class="card group">' +
        '<div class="group-head"><div class="big">' + g.nRecommended + '</div><div><h3>' + esc(g.battery.name) + '</h3><div class="muted">' + esc(g.rigName) + ' — ' +
        g.loads.map(function (l) { return (l.qty > 1 ? l.qty + '× ' : '') + esc(l.name); }).join(', ') + '</div></div></div>' +
        '<div class="kv">' +
        kv('Besoin énergétique', fr(g.eNeed) + ' Wh', 'E_besoin : boîtier ' + fr(g.camEnergy) + ' Wh + accessoires ' + fr(g.accEnergy) + ' Wh') +
        kv('Énergie utile / batterie (20 °C)', fr(g.eUtileRef) + ' Wh', 'Étiquette ' + fr(g.nominalWh) + ' Wh × SoH × k_temp × η_conv') +
        kv('Équivalents batterie', fr(g.equivalents, 2) + ' × S ' + fr(s.safety, 2) + ' = ' + fr(g.equivalents * s.safety, 2)) +
        kv('Sans recharge', g.nNoCharge + ' batterie' + (g.nNoCharge > 1 ? 's' : '')) +
        (g.charger.usable ? kv('Avec recharge (' + g.charger.bays + ' baie' + (g.charger.bays > 1 ? 's' : '') + ' × ' + fr(g.charger.watts) + ' W)', g.nWithCharge + ' batterie' + (g.nWithCharge > 1 ? 's' : ''), 'Charge complète ≈ ' + hours(g.charger.hoursFull)) : '') +
        kv('Crête de puissance', fr(g.peakW) + ' W') +
        '<div class="kv-row ' + curCls + '"><span>Courant de décharge</span><b>' + fr(g.currentNom, 1) + ' A → ' + fr(g.currentEnd, 1) + ' A en fin de décharge' + (g.maxA != null ? ' (max ' + g.maxA + ' A)' : '') + '</b></div>' +
        '</div>' +
        (rows ? '<div class="table-wrap"><table><thead><tr><th>Bloc</th><th>Wh</th><th>Temp. · k_temp</th><th>E utile (Wh)</th><th>Équiv.</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '') +
        '</section>';
    }).join('');

    html += '<section class="card note"><h3>Hypothèses du modèle</h3><ul class="small">' +
      '<li>Formules de la spécification : E_utile = C × V / 1000 × η_SoH × k_temp × η_conv ; N = ⌈ E_besoin × S / (E_utile × DoD_max) ⌉. Quand la température change d’un bloc à l’autre, E_utile est calculée par bloc et on additionne les « équivalents batterie ».</li>' +
      '<li>Consommations par défaut : estimations, pas des mesures. Mesurez au wattmètre ou utilisez l’onglet Calibration.</li>' +
      '<li>Vidéo : P_rec = P_rec(1080p) × facteur résolution × facteur fps × facteur codec (+ IBIS). Facteurs dans l’onglet Base matérielle.</li>' +
      '<li>Accessoires allumés pendant l’enregistrement et le cadrage, éteints en veille et à l’arrêt.</li>' +
      '<li>Courant : P / (η_conv × V) ; en fin de décharge la tension est prise à ' + fr(s.vEndRatio * 100, 0) + ' % de V_nom.</li>' +
      '</ul></section>';
    return html;
  }
  function kv(k, v, hint) {
    return '<div class="kv-row"><span>' + esc(k) + (hint ? ' <i class="hint" title="' + esc(hint) + '">?</i>' : '') + '</span><b>' + v + '</b></div>';
  }

  // ------------------------------------------------- Onglet : Rotation
  function rotationEvents(g) {
    if (!g.sim) return [];
    var start = project.settings.startTime;
    var L = E.batLabel;
    return g.sim.events.map(function (ev) {
      var at = E.clock(start, ev.t);
      switch (ev.type) {
        case 'start': return { t: at, txt: 'Démarrer sur la batterie ' + L(ev.bat), cls: '' };
        case 'swap': return { t: at, txt: 'Changer ' + L(ev.from) + ' → ' + L(ev.bat) + (ev.soc < 0.999 ? ' (chargée à ' + fr(ev.soc * 100, 0) + ' %)' : ''), cls: 'swap' };
        case 'charge-start': return { t: at, txt: 'Mettre ' + L(ev.bat) + ' en charge', cls: 'charge' };
        case 'charge-stop': return { t: at, txt: 'Retirer ' + L(ev.bat) + ' du chargeur (' + fr(ev.soc * 100, 0) + ' %)', cls: 'charge' };
        case 'charge-end': return { t: at, txt: L(ev.bat) + ' pleine', cls: 'charge' };
        case 'fail': return { t: at, txt: 'Plus de batterie disponible !', cls: 'bad' };
        default: return null;
      }
    }).filter(Boolean);
  }

  function packingList() {
    var items = [];
    Object.keys(result.byBattery).forEach(function (id) {
      var b = result.byBattery[id];
      if (b.n > 0) items.push(b.n + '× ' + b.battery.name + ' (chargées à 100 %)');
    });
    Object.keys(project.chargers).forEach(function (id) {
      var c = project.chargers[id];
      if (result.byBattery[id] && c && +c.bays > 0 && +c.watts > 0) items.push('Chargeur ' + batName(id) + ' — ' + c.bays + ' baie(s) × ' + c.watts + ' W');
    });
    project.rigs.forEach(function (r) {
      var cam = E.byId(db.cameras, r.cameraId);
      items.push(r.name + ' : ' + (cam ? cam.name : '?'));
      (r.accessories || []).forEach(function (a) { items.push(r.name + ' : ' + (a.qty > 1 ? a.qty + '× ' : '') + a.name); });
      if (r.cameraBattery && cam && r.cameraBattery !== cam.battery) items.push(r.name + ' : dummy battery / adaptateur ' + batName(r.cameraBattery));
    });
    if (project.blocks.some(function (b) { return b.mains; })) items.push('Multiprise / rallonge pour la recharge');
    return items;
  }

  function exportText() {
    var lines = ['# ' + project.name, ''];
    lines.push('## Liste de colisage', '');
    packingList().forEach(function (it) { lines.push('- [ ] ' + it); });
    lines.push('', '## Planning', '');
    var t = 0, st = project.settings.startTime;
    project.blocks.forEach(function (bl) {
      var d = E.blockHours(bl);
      lines.push('- ' + E.clock(st, t) + ' → ' + E.clock(st, t + d) + ' : ' + bl.name + ' (' + (bl.mode === 'photo' ? bl.shots + ' photos' : bl.res + ' ' + bl.fps + ' fps') + ', ' + bl.temp + ' °C' + (bl.mains ? ', secteur' : '') + ')');
      t += d;
    });
    result.groups.forEach(function (g) {
      lines.push('', '## Rotation — ' + g.rigName + ' / ' + g.battery.name + ' (' + g.nRecommended + ' batteries)', '');
      rotationEvents(g).forEach(function (e) { lines.push('- ' + e.t + ' : ' + e.txt); });
    });
    if (result.warnings.length) {
      lines.push('', '## Alertes', '');
      result.warnings.forEach(function (w) { lines.push('- ⚠ ' + w); });
    }
    lines.push('', '_Généré par BattPlanner — marge S = ' + result.settings.safety + ', SoH ' + result.settings.soh + ' %._');
    return lines.join('\n');
  }

  function viewRotation() {
    var html = '<section class="card"><div class="card-head"><h2>Liste de colisage</h2><div class="tools">' +
      '<button data-act="copyPlan">Copier</button><button data-act="downloadPlan">Télécharger (.md)</button><button data-act="print">Imprimer</button></div></div>' +
      '<ul class="checklist">' + packingList().map(function (it) { return '<li><label class="check"><input type="checkbox"> ' + esc(it) + '</label></li>'; }).join('') + '</ul></section>';
    html += '<section class="card"><h2>Planning</h2>' + timelineHtml() + '</section>';
    html += result.groups.map(function (g) {
      var ev = rotationEvents(g);
      var note = g.charger.usable
        ? 'Recharge simulée pendant les blocs avec accès secteur (' + g.charger.bays + ' baie(s) × ' + fr(g.charger.watts) + ' W, charge complète ≈ ' + hours(g.charger.hoursFull) + ').'
        : 'Sans recharge. Ajoutez un chargeur dans <button class="link" data-act="goto" data-tab="settings">Réglages</button> et cochez « Accès secteur » sur les blocs concernés.';
      return '<section class="card"><h3>' + esc(g.rigName) + ' — ' + esc(g.battery.name) + ' : ' + g.nRecommended + ' batterie' + (g.nRecommended > 1 ? 's' : '') + '</h3>' +
        '<p class="muted small">' + note + ' Les batteries sont nommées A, B, C… ; on change quand la batterie atteint le seuil de coupure (marge S incluse dans la consommation).</p>' +
        (ev.length ? '<ol class="events">' + ev.map(function (e) { return '<li class="' + e.cls + '"><b>' + e.t + '</b> ' + esc(e.txt) + '</li>'; }).join('') + '</ol>' : '<p class="muted">Aucune consommation.</p>') +
        '</section>';
    }).join('');
    return html;
  }

  // ------------------------------------------------ Onglet : Calibration
  function viewCalib() {
    var gs = result.groups.filter(function (g) { return g.hasCamera && g.eNeed > 0; });
    if (!gs.length) return '<section class="card empty">La calibration demande au moins un rig actif dans un bloc.</section>';
    if (!E.byId(gs.map(function (g) { return { id: g.key }; }), calibInput.group)) calibInput.group = gs[0].key;
    var g = gs.filter(function (x) { return x.key === calibInput.group; })[0];
    var html = '<section class="card intro"><h2>Calibration empirique</h2>' +
      '<p>Après une journée tournée selon ce plan, relevez le pourcentage restant affiché sur chaque batterie utilisée (0 pour une batterie vidée). L’outil compare l’énergie réellement consommée à la prévision et ajuste le profil du boîtier.</p>' +
      '<div class="grid">' +
      '<label class="field"><span>Boîtier / batterie</span><select data-calib="group">' + gs.map(function (x) { return opt(x.key, x.rigName + ' — ' + x.camera.name + ' (' + x.battery.name + ')', calibInput.group); }).join('') + '</select></label>' +
      '<label class="field"><span>Température moyenne (°C)</span><input type="number" data-calib="temp" value="' + esc(calibInput.temp) + '"></label>' +
      '<label class="field wide"><span>% restant par batterie utilisée</span><input type="text" data-calib="remaining" placeholder="ex. 0, 0, 35" value="' + esc(calibInput.remaining) + '"></label>' +
      '</div><div data-live="calibOut">' + calibOut(g) + '</div></section>';

    var cams = Object.keys(project.calibration).filter(function (k) { return project.calibration[k] !== 1; });
    html += '<section class="card"><h3>Facteurs de calibration actuels</h3>' + (cams.length ? '<ul>' + cams.map(function (id) {
      var c = E.byId(db.cameras, id);
      return '<li>' + esc(c ? c.name : id) + ' : ×' + fr(project.calibration[id], 2) + ' <button class="link" data-act="resetCalib" data-id="' + esc(id) + '">réinitialiser</button></li>';
    }).join('') + '</ul>' : '<p class="muted">Aucun boîtier calibré.</p>') + '</section>';
    return html;
  }
  function parseRemaining() {
    return String(calibInput.remaining).split(/[;\s]+|,(?=\s)|,(?!\d)/).map(function (s) { return s.trim(); }).filter(Boolean)
      .map(function (s) { return parseFloat(s.replace(',', '.').replace('%', '')); }).filter(function (n) { return isFinite(n); });
  }
  function calibOut(g) {
    var rem = parseRemaining();
    if (!rem.length) return '<p class="muted">Saisissez les pourcentages restants pour voir le résultat.</p>';
    var c = E.calibrate(g, rem, calibInput.temp, result.settings, db, project.calibration[g.camera.id]);
    var dir = c.ratio > 1.05 ? 'plus' : (c.ratio < 0.95 ? 'moins' : null);
    return '<div class="kv">' +
      kv('Énergie consommée (mesure)', fr(c.consumedWh) + ' Wh') +
      kv('Énergie prévue (sans marge)', fr(c.predictedWh) + ' Wh') +
      kv('Écart', c.ratio == null ? '—' : (c.ratio >= 1 ? '+' : '') + fr((c.ratio - 1) * 100, 0) + ' %') +
      kv('Nouveau facteur ' + g.camera.name, c.newFactor == null ? '—' : '×' + fr(c.newFactor, 2)) +
      '</div>' +
      (dir ? '<p>Le boîtier a consommé <b>' + dir + '</b> que prévu.</p>' : '<p>Prévision cohérente avec la mesure.</p>') +
      (c.newFactor != null ? '<button class="primary" data-act="applyCalib" data-id="' + esc(g.camera.id) + '" data-f="' + c.newFactor + '">Appliquer au profil ' + esc(g.camera.name) + '</button>' : '');
  }
  LIVE.calibOut = function () {
    var g = result.groups.filter(function (x) { return x.key === calibInput.group; })[0];
    return g ? calibOut(g) : '';
  };

  // --------------------------------------------------- Onglet : Réglages
  function viewSettings() {
    var used = {};
    result.groups.forEach(function (g) { used[g.batteryId] = true; });
    var html = '<section class="card"><h2>Paramètres du calcul</h2><div class="grid">' +
      field('Santé des batteries SoH (%)', numInput('settings.soh', { min: 50, max: 100, step: 1 }), '100 % = neuves ; 75 % = parc vieillissant') +
      field('Marge de sécurité S', numInput('settings.safety', { min: 1, max: 2, step: 0.05 }), 'Typiquement 1,15 à 1,25') +
      field('Profondeur de décharge max (DoD)', numInput('settings.dod', { min: 0.5, max: 1, step: 0.01 }), 'Le boîtier coupe vers 5–8 % restants → 0,92 à 0,95') +
      field('Rendement de conversion η_conv', numInput('settings.etaConv', { min: 0.5, max: 1, step: 0.01 }), 'Pertes câbles, dummy battery, régulateurs : 0,88 à 0,95') +
      '</div><h3>Recharge</h3><div class="grid">' +
      field('Rendement de charge', numInput('settings.chargeEff', { min: 0.5, max: 1, step: 0.01 }), 'Hypothèse : 85 % de l’énergie du chargeur arrive dans la batterie') +
      field('Allongement fin de charge', numInput('settings.chargeTail', { min: 1, max: 2, step: 0.05 }), 'Hypothèse : la phase à tension constante allonge la charge d’environ 15 %') +
      field('Tension fin de décharge (× V_nom)', numInput('settings.vEndRatio', { min: 0.6, max: 1, step: 0.01 }), 'Pour le contrôle de courant : la tension baisse en fin de décharge, le courant augmente') +
      '</div></section>';

    var ids = Object.keys(used);
    html += '<section class="card"><h2>Chargeurs</h2><p class="muted small">Utilisés pendant les blocs cochés « Accès secteur ». Laissez 0 baie s’il n’y a pas de chargeur.</p>' +
      (ids.length ? '<div class="table-wrap"><table><thead><tr><th>Batterie</th><th>Puissance par baie (W)</th><th>Baies simultanées</th><th>Charge complète</th></tr></thead><tbody>' +
        ids.map(function (id) {
          if (!project.chargers[id]) project.chargers[id] = { watts: 0, bays: 0 };
          var g = result.groups.filter(function (x) { return x.batteryId === id; })[0];
          return '<tr><td>' + esc(batName(id)) + '</td><td class="w-num">' + numInput('chargers.' + id + '.watts', { min: 0, step: 1 }) + '</td><td class="w-qty">' + numInput('chargers.' + id + '.bays', { min: 0, step: 1 }) + '</td>' +
            '<td>' + (g && g.charger.hoursFull ? hours(g.charger.hoursFull) : '—') + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="muted">Aucune batterie utilisée.</p>') + '</section>';
    return html;
  }

  // --------------------------------------------- Onglet : Base matérielle
  var dbForm = { kind: 'cameras', item: null };
  var KINDS = {
    cameras: { label: 'Boîtiers', fields: [['name', 'Nom', 'text'], ['battery', 'Batterie par défaut', 'battery'], ['pSleep', 'Veille (W)', 'num'], ['pView', 'Visée (W)', 'num'], ['pRec', 'Enreg. 1080p (W)', 'num'], ['pIbis', 'IBIS (W)', 'num'], ['eShot', 'Photo (Wh/décl.)', 'num'], ['maxRes', 'Résolution max', 'res']] },
    batteries: { label: 'Batteries', fields: [['name', 'Nom', 'text'], ['mAh', 'Capacité (mAh)', 'num'], ['vNom', 'Tension nominale (V)', 'num'], ['maxA', 'Courant max (A, vide = inconnu)', 'num']] },
    accessories: { label: 'Accessoires', fields: [['name', 'Nom', 'text'], ['cat', 'Catégorie', 'text'], ['watts', 'Consommation (W)', 'num']] }
  };
  function cell(item, f) {
    var v = item[f[0]];
    if (f[2] === 'battery') return esc(batName(v));
    if (f[2] === 'num') return v == null || v === '' ? '—' : fr(v, 3);
    return esc(v);
  }
  function viewDb() {
    var k = dbForm.kind, K = KINDS[k];
    var html = '<section class="card"><div class="segmented">' + Object.keys(KINDS).map(function (x) {
      return '<button data-act="dbKind" data-kind="' + x + '" class="' + (x === k ? 'active' : '') + '">' + KINDS[x].label + '</button>';
    }).join('') + '</div>' +
      '<p class="muted small">Les éléments fournis sont des estimations (phase 2 de la spec : à remplacer par des mesures). Dupliquez-en un pour l’ajuster ; vos éléments sont enregistrés avec le projet et inclus dans l’export.</p>' +
      '<div class="table-wrap"><table><thead><tr>' + K.fields.map(function (f) { return '<th>' + esc(f[1]) + '</th>'; }).join('') + (k === 'batteries' ? '<th>Wh</th>' : '') + '<th></th></tr></thead><tbody>' +
      db[k].map(function (it) {
        return '<tr' + (it.custom ? ' class="custom"' : '') + '>' + K.fields.map(function (f) { return '<td>' + cell(it, f) + '</td>'; }).join('') +
          (k === 'batteries' ? '<td>' + fr(E.nominalWh(it)) + '</td>' : '') +
          '<td class="nowrap"><button class="icon" data-act="dbDup" data-id="' + esc(it.id) + '" title="Dupliquer / modifier" aria-label="Dupliquer">⧉</button>' +
          (it.custom ? '<button class="icon danger" data-act="dbDel" data-id="' + esc(it.id) + '" title="Supprimer" aria-label="Supprimer">✕</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div></section>';

    var it = dbForm.item || {};
    html += '<section class="card"><h3>' + (it.id ? 'Modifier' : 'Ajouter') + ' — ' + K.label.toLowerCase() + '</h3><form id="dbForm" class="grid">' +
      K.fields.map(function (f) {
        var v = it[f[0]] == null ? '' : it[f[0]];
        var input;
        if (f[2] === 'battery') input = '<select name="' + f[0] + '">' + db.batteries.map(function (b) { return opt(b.id, b.name, v); }).join('') + '</select>';
        else if (f[2] === 'res') input = '<select name="' + f[0] + '">' + Object.keys(db.resolutionFactor).map(function (r) { return opt(r, r, v || '4K'); }).join('') + '</select>';
        else input = '<input name="' + f[0] + '" type="' + (f[2] === 'num' ? 'number' : 'text') + '" step="any" value="' + esc(v) + '"' + (f[0] === 'name' ? ' required' : '') + '>';
        return '<label class="field"><span>' + esc(f[1]) + '</span>' + input + '</label>';
      }).join('') +
      '<div class="field actions"><button type="submit" class="primary">' + (it.id ? 'Enregistrer' : 'Ajouter') + '</button>' + (it.id || it.name ? '<button type="button" data-act="dbCancel">Annuler</button>' : '') + '</div></form></section>';

    html += '<section class="card"><h3>Coefficients vidéo</h3><p class="muted small">Multiplicateurs appliqués à la consommation d’enregistrement 1080p (estimations).</p><div class="factor-grid">' +
      factorTable('Résolution', db.resolutionFactor) + factorTable('Images / s', db.fpsFactor) + factorTable('Codec', db.codecFactor, db.codecLabels) +
      '</div><h3>Coefficient thermique k_temp</h3><div class="factor-grid">' +
      '<table><tbody>' + db.tempCurve.map(function (p) { return '<tr><td>' + p[0] + ' °C</td><td>' + fr(p[1], 2) + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<p class="muted small">Points de la spec : 15–25 °C → 1,0 ; 0 °C → 0,80 ; −10 °C → 0,60. Les points à −20 °C et 40 °C sont des hypothèses. Interpolation linéaire entre les points.</p></div></section>';
    return html;
  }
  function factorTable(title, obj, labels) {
    return '<table><thead><tr><th colspan="2">' + esc(title) + '</th></tr></thead><tbody>' + Object.keys(obj).map(function (k) {
      return '<tr><td>' + esc((labels && labels[k]) || k) + '</td><td>×' + fr(obj[k], 2) + '</td></tr>';
    }).join('') + '</tbody></table>';
  }

  // ---------------------------------------------------------- Actions
  function newBlock(mode) {
    return {
      id: uid('blk'), name: mode === 'photo' ? 'Séance photo' : 'Nouveau bloc', mode: mode,
      tRec: mode === 'photo' ? 0 : 1, tStandby: 0.5, tSleep: 0, tOff: 0, temp: 20, mains: false,
      res: '4K', fps: 25, codec: '10bit-422', ibis: false, shots: mode === 'photo' ? 200 : 0,
      flash: false, afc: false, review: false,
      rigIds: project.rigs.map(function (r) { return r.id; })
    };
  }

  var ACTIONS = {
    goto: function (el) { tab = el.getAttribute('data-tab'); safeSet(TAB_KEY, tab); render(); window.scrollTo(0, 0); },
    addBlock: function (el) { project.blocks.push(newBlock(el.getAttribute('data-mode'))); },
    delBlock: function (el) {
      var i = +el.getAttribute('data-i');
      return ask('Supprimer « ' + project.blocks[i].name + ' » ?', function () { project.blocks.splice(i, 1); });
    },
    dupBlock: function (el) {
      var i = +el.getAttribute('data-i');
      var b = clone(project.blocks[i]); b.id = uid('blk'); b.name += ' (copie)';
      project.blocks.splice(i + 1, 0, b);
    },
    moveBlock: function (el) {
      var i = +el.getAttribute('data-i'), j = i + (+el.getAttribute('data-d'));
      if (j < 0 || j >= project.blocks.length) return false;
      var b = project.blocks.splice(i, 1)[0]; project.blocks.splice(j, 0, b);
    },
    toggleRig: function (el) {
      var b = project.blocks[+el.getAttribute('data-i')], id = el.getAttribute('data-rig');
      b.rigIds = (b.rigIds || []).filter(function (x) { return x !== id; });
      if (el.checked) b.rigIds.push(id);
      return 'refresh';
    },
    addRig: function () {
      var cam = db.cameras[0];
      var rig = { id: uid('rig'), name: 'Cam ' + String.fromCharCode(65 + project.rigs.length), cameraId: cam.id, cameraBattery: cam.battery, accessories: [] };
      project.rigs.push(rig);
      project.blocks.forEach(function (b) { (b.rigIds = b.rigIds || []).push(rig.id); });
    },
    dupRig: function (el) {
      var r = clone(project.rigs[+el.getAttribute('data-i')]);
      r.id = uid('rig'); r.name = 'Cam ' + String.fromCharCode(65 + project.rigs.length);
      project.rigs.push(r);
      project.blocks.forEach(function (b) { (b.rigIds = b.rigIds || []).push(r.id); });
    },
    delRig: function (el) {
      var i = +el.getAttribute('data-i'), r = project.rigs[i];
      return ask('Supprimer « ' + r.name + ' » ?', function () {
        project.rigs.splice(i, 1);
        project.blocks.forEach(function (b) { b.rigIds = (b.rigIds || []).filter(function (x) { return x !== r.id; }); });
      });
    },
    delAcc: function (el) { project.rigs[+el.getAttribute('data-i')].accessories.splice(+el.getAttribute('data-j'), 1); },
    resetCalib: function (el) { delete project.calibration[el.getAttribute('data-id')]; toast('Calibration réinitialisée'); },
    applyCalib: function (el) {
      project.calibration[el.getAttribute('data-id')] = +el.getAttribute('data-f');
      calibInput.remaining = '';
      toast('Profil du boîtier ajusté');
    },
    copyPlan: function () {
      var txt = exportText();
      copyText(txt, 'Feuille de route');
      return false;
    },
    downloadPlan: function () { download(slug(project.name) + '-feuille-de-route.md', exportText(), 'text/markdown'); return false; },
    print: function () {
      if (EMBEDDED) { toast('Impression indisponible ici : utilisez « Copier » ou ouvrez l’app en plein écran'); return false; }
      window.print(); return false;
    },
    newProject: function () {
      return ask('Créer un projet vide ? Le projet actuel sera remplacé (exportez-le d’abord si besoin).', function () {
        var keepCustom = project.custom;
        project = normalize({ name: 'Nouveau tournage', rigs: [], blocks: [], custom: keepCustom });
        ACTIONS.addRig();
        project.blocks.push(newBlock('video'));
        tab = 'shoot';
      });
    },
    loadExample: function () {
      return ask('Charger le projet d’exemple ? Le projet actuel sera remplacé.', function () { project = normalize(clone(EXAMPLE)); tab = 'shoot'; });
    },
    exportProject: function () { download(slug(project.name) + '.json', JSON.stringify(project, null, 2), 'application/json'); return false; },
    dbKind: function (el) { dbForm = { kind: el.getAttribute('data-kind'), item: null }; },
    dbDup: function (el) {
      var src = E.byId(db[dbForm.kind], el.getAttribute('data-id'));
      var it = clone(src);
      if (!src.custom) { delete it.id; it.name += ' (perso)'; }
      dbForm.item = it;
      setTimeout(function () { var f = document.getElementById('dbForm'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 0);
    },
    dbDel: function (el) {
      var id = el.getAttribute('data-id');
      var list = project.custom[dbForm.kind];
      var it = E.byId(list, id);
      if (!it) return false;
      return ask('Supprimer « ' + it.name + ' » ?', function () { project.custom[dbForm.kind] = list.filter(function (x) { return x.id !== id; }); });
    },
    dbCancel: function () { dbForm.item = null; }
  };

  // Boîte de dialogue intégrée (confirm/alert sont bloqués dans certains cadres, ex. artefact Claude)
  var modal = document.getElementById('modal');
  var modalAction = null;
  function openModal(msg, text, okLabel, onOk) {
    document.getElementById('modalText').textContent = msg;
    var area = document.getElementById('modalArea');
    area.hidden = text == null; area.value = text == null ? '' : text;
    document.getElementById('modalOk').textContent = okLabel;
    modalAction = onOk;
    modal.hidden = false;
    (text == null ? document.getElementById('modalOk') : area).focus();
  }
  function closeModal() { modal.hidden = true; modalAction = null; }
  function ask(msg, then) {
    openModal(msg, null, 'Confirmer', function () { then(); save(); render(); });
    return false;
  }
  document.getElementById('modalOk').addEventListener('click', function () { var f = modalAction; closeModal(); if (f) f(); });
  document.getElementById('modalCancel').addEventListener('click', closeModal);
  modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) closeModal(); });

  /** Copie dans le presse-papiers ; sinon affiche le texte à copier à la main. */
  function copyText(txt, label) {
    function manual() {
      openModal(label + ' — sélectionnez puis copiez le texte :', txt, 'Fermer', null);
      var a = document.getElementById('modalArea'); a.select();
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { toast(label + ' copié(e) dans le presse-papiers'); }, manual);
      else manual();
    } catch (e) { manual(); }
  }

  function slug(s) { return String(s || 'projet').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'projet'; }
  function download(name, text, type) {
    if (EMBEDDED) { copyText(text, name); return; } // téléchargements bloqués dans un cadre
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ---------------------------------------------------------- Événements
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el || el.tagName === 'SELECT') return;
    var fn = ACTIONS[el.getAttribute('data-act')];
    if (!fn) return;
    if (el.tagName !== 'INPUT') e.preventDefault();
    var r = fn(el);
    if (r === false) return;
    save();
    if (r === 'refresh') refresh(); else render();
  });

  function onInput(e) {
    var el = e.target;
    if (el.hasAttribute('data-calib')) {
      var k = el.getAttribute('data-calib');
      calibInput[k] = k === 'temp' ? parseFloat(el.value) : el.value;
      if (k === 'group') render(); else refresh();
      return;
    }
    var path = el.getAttribute('data-k');
    if (!path) return;
    var t = el.getAttribute('data-t'), v;
    if (t === 'num') {
      if (el.value === '' && e.type === 'input') return; // saisie en cours
      v = parseFloat(String(el.value).replace(',', '.'));
      if (!isFinite(v)) v = 0;
    } else if (t === 'bool') v = el.checked;
    else if (t === 'str' && /\.fps$/.test(path)) v = +el.value;
    else v = el.value;
    setPath(path, v);
    // Changer de boîtier → proposer sa batterie d'origine
    var m = /^rigs\.(\d+)\.cameraId$/.exec(path);
    if (m) { var cam = E.byId(db.cameras, v); if (cam) project.rigs[+m[1]].cameraBattery = cam.battery; }
    save();
    if (el.hasAttribute('data-r') || el.tagName === 'SELECT' && e.type === 'change') render(); else refresh();
  }
  document.addEventListener('input', function (e) { if (e.target.tagName !== 'SELECT' && e.target.type !== 'checkbox') onInput(e); });
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el.getAttribute('data-act-change') === 'addAcc') {
      var rig = project.rigs[+el.getAttribute('data-i')];
      var cam = E.byId(db.cameras, rig.cameraId);
      var def = rig.cameraBattery || (cam && cam.battery);
      if (el.value === '__custom') rig.accessories.push({ name: 'Accessoire', watts: 5, qty: 1, battery: def });
      else {
        var a = E.byId(db.accessories, el.value);
        if (a) rig.accessories.push({ accId: a.id, name: a.name, watts: a.watts, qty: 1, battery: def });
      }
      save(); render(); return;
    }
    if (el.id === 'importFile') { importFile(el); return; }
    if (el.tagName === 'SELECT' || el.type === 'checkbox' || el.getAttribute('data-t') === 'num') onInput(e);
  });
  document.addEventListener('submit', function (e) {
    if (e.target.id !== 'dbForm') return;
    e.preventDefault();
    var K = KINDS[dbForm.kind], fd = new FormData(e.target), it = dbForm.item && dbForm.item.custom ? dbForm.item : { id: uid('u'), custom: true };
    K.fields.forEach(function (f) {
      var v = fd.get(f[0]);
      if (f[2] === 'num') v = v === '' || v == null ? (f[0] === 'maxA' ? null : 0) : parseFloat(v);
      it[f[0]] = v;
    });
    it.custom = true;
    var list = project.custom[dbForm.kind];
    var idx = -1;
    list.forEach(function (x, i) { if (x.id === it.id) idx = i; });
    if (idx >= 0) list[idx] = it; else list.push(it);
    dbForm.item = null;
    save(); render(); toast('« ' + it.name + ' » enregistré');
  });

  function importFile(input) {
    var f = input.files && input.files[0];
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      try {
        var p = JSON.parse(rd.result);
        if (!p || !Array.isArray(p.blocks) || !Array.isArray(p.rigs)) throw new Error('format');
        project = normalize(p); tab = 'shoot';
        save(); render(); toast('Projet importé');
      } catch (err) { toast('Fichier invalide : ce n’est pas un projet exporté par l’application'); }
      input.value = '';
    };
    rd.readAsText(f);
  }

  // Onglets
  document.getElementById('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tab]');
    if (!b) return;
    tab = b.getAttribute('data-tab'); safeSet(TAB_KEY, tab); render();
  });

  // Hors-ligne (uniquement servi en http/https, pas en file://)
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(function () { /* facultatif */ });
  }

  render();
})();
