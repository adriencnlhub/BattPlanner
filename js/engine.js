/*
 * Moteur de calcul — BattPlanner.
 *
 * Implémente les équations de la spécification :
 *   Étape 1 : Ebat_utile = (CmAh × Vnom / 1000) × ηSoH × ktemp × ηconv
 *   Étape 2 : Evidéo = Σ (Prec × trec + Pstandby × tstandby)
 *             Ephoto = Nphotos × eshot + Pvisée × tactif
 *   Étape 3 : Nbat = ⌈ (Ebesoin × S) / (Ebat_utile × DoDmax) ⌉
 *
 * Généralisation (choix documenté) : la température pouvant varier d'un bloc à
 * l'autre, Ebat_utile est calculée par bloc, et l'on somme des « équivalents
 * batterie » : Nbat = ⌈ S × Σ_bloc Ebesoin,bloc / (Ebat_utile(Tbloc) × DoDmax) ⌉.
 * Avec une température unique, on retrouve exactement la formule de la spec.
 *
 * Fonctionne dans le navigateur (window.BatteryEngine) et sous Node (require).
 */
(function (root) {
  'use strict';

  var EPS = 1e-9;

  // ------------------------------------------------------------------ Outils
  function byId(list, id) {
    for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function num(v, d) {
    var n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
    return isFinite(n) ? n : (d === undefined ? 0 : d);
  }
  function round(v, d) { var p = Math.pow(10, d || 0); return Math.round(v * p) / p; }

  /** Interpolation linéaire de ktemp sur la courbe [[T, k], ...] (bornée aux extrémités). */
  function kTemp(T, curve) {
    T = num(T, 20);
    if (!curve || !curve.length) return 1;
    if (T <= curve[0][0]) return curve[0][1];
    for (var i = 1; i < curve.length; i++) {
      var a = curve[i - 1], b = curve[i];
      if (T <= b[0]) return a[1] + (b[1] - a[1]) * (T - a[0]) / (b[0] - a[0]);
    }
    return curve[curve.length - 1][1];
  }

  /** Énergie nominale (étiquette) d'une batterie, en Wh. */
  function nominalWh(battery) { return num(battery.mAh) * num(battery.vNom) / 1000; }

  /**
   * Étape 1 — énergie utile d'une batterie (Wh), hors DoD.
   * settings : { soh (%), etaConv }
   */
  function usableEnergy(battery, settings, T, curve) {
    return nominalWh(battery) * (num(settings.soh, 100) / 100) * kTemp(T, curve) * num(settings.etaConv, 1);
  }

  /** Durée sous tension d'un bloc (h) : enregistrement/visée + veille. */
  function onHours(block) {
    var rec = block.mode === 'photo' ? 0 : num(block.tRec);
    return rec + num(block.tStandby) + num(block.tSleep);
  }
  function blockHours(block) { return onHours(block) + num(block.tOff); }

  /** Puissance d'enregistrement vidéo effective du boîtier pour un bloc (W). */
  function recPower(camera, block, db) {
    var p = num(camera.pRec) *
      (db.resolutionFactor[block.res] || 1) *
      (db.fpsFactor[String(block.fps)] || 1) *
      (db.codecFactor[block.codec] || 1);
    if (block.ibis) p += num(camera.pIbis);
    return p;
  }

  /** Puissance de visée (W) pour un bloc. */
  function viewPower(camera, block, db) {
    var p = num(camera.pView);
    if (block.ibis) p += num(camera.pIbis);
    if (block.mode === 'photo' && block.afc) p += num(db.photo.afcViewWatts);
    return p;
  }

  /** Coût d'un déclenchement photo (Wh) pour un bloc. */
  function shotEnergy(camera, block, db) {
    var e = num(camera.eShot);
    if (block.afc) e *= num(db.photo.afcShotFactor, 1);
    if (block.flash) e += num(db.photo.flashWhPerShot);
    if (block.review) e += num(db.photo.reviewWhPerShot);
    return e;
  }

  /**
   * Étape 2 — énergie consommée par le boîtier pendant un bloc (Wh),
   * calibration empirique incluse.
   */
  function cameraEnergy(camera, block, db, calib) {
    var f = num(calib, 1) || 1;
    var e;
    if (block.mode === 'photo') {
      e = num(block.shots) * shotEnergy(camera, block, db) + viewPower(camera, block, db) * num(block.tStandby);
    } else {
      e = recPower(camera, block, db) * num(block.tRec) + viewPower(camera, block, db) * num(block.tStandby);
    }
    e += num(camera.pSleep) * num(block.tSleep);
    return e * f;
  }

  /** Puissance de crête du boîtier pendant un bloc (W) — pour le contrôle de courant. */
  function cameraPeak(camera, block, db, calib) {
    var f = num(calib, 1) || 1;
    var p = block.mode === 'photo' ? viewPower(camera, block, db) : Math.max(recPower(camera, block, db), viewPower(camera, block, db));
    return p * f;
  }

  /** Énergie des accessoires d'un bloc (Wh) : allumés pendant enregistrement + visée (hypothèse). */
  function accessoryHours(block) {
    return (block.mode === 'photo' ? 0 : num(block.tRec)) + num(block.tStandby);
  }

  // ------------------------------------------------------ Simulation rotation
  /**
   * Simule l'utilisation de n batteries sur une frise temporelle, avec
   * recharge éventuelle sur secteur.
   *
   * timeline : [{ dur (h), p (W), T (°C), mains (bool), blockId }]
   * opts : { n, usableAt(T) → Wh utiles (DoD inclus), chargeRate (fraction/h, 0 = pas
   *          de charge), bays, safety, stepH }
   * L'état de charge (soc) est exprimé en fraction de l'énergie utile : 1 = pleine,
   * 0 = seuil de coupure (DoDmax atteint).
   */
  function simulate(timeline, opts) {
    var n = opts.n, step = opts.stepH || 1 / 60;
    var bats = [];
    for (var i = 0; i < n; i++) bats.push({ soc: 1, charging: false });
    var events = [];
    var cur = n > 0 ? 0 : -1;
    var t = 0, failed = false, failAt = null, deficitWh = 0;
    if (cur >= 0) events.push({ t: 0, type: 'start', bat: 0, soc: 1 });

    function pickNext() {
      var best = -1;
      for (var j = 0; j < bats.length; j++) {
        if (j === cur) continue;
        if (bats[j].soc > 0.02 && (best < 0 || bats[j].soc > bats[best].soc)) best = j;
      }
      return best;
    }

    function trySwap() {
      var nx = pickNext();
      if (nx < 0) return false;
      if (bats[nx].charging) { bats[nx].charging = false; events.push({ t: t, type: 'charge-stop', bat: nx, soc: bats[nx].soc }); }
      events.push({ t: t, type: 'swap', from: cur, bat: nx, soc: bats[nx].soc });
      cur = nx;
      return true;
    }

    for (var s = 0; s < timeline.length; s++) {
      var seg = timeline[s];
      var remaining = num(seg.dur);
      while (remaining > EPS) {
        var dt = Math.min(step, remaining);
        // Décharge de la batterie en service
        if (seg.p > 0) {
          var usable = opts.usableAt(seg.T);
          var need = seg.p * opts.safety * dt / Math.max(usable, EPS);
          while (need > 1e-7) {
            if (cur < 0) { deficitWh += need * usable; need = 0; break; }
            if (bats[cur].soc <= EPS && !trySwap()) {
              if (!failed) { failed = true; failAt = t; events.push({ t: t, type: 'fail', bat: cur }); }
              deficitWh += need * usable; need = 0; break;
            }
            var b = bats[cur];
            var take = Math.min(b.soc, need);
            b.soc -= take; need -= take;
            if (b.soc <= EPS) { b.soc = 0; trySwap(); }
          }
        }
        // Recharge sur secteur
        if (seg.mains && opts.chargeRate > 0 && opts.bays > 0) {
          var inBay = 0, k;
          for (k = 0; k < bats.length; k++) if (bats[k].charging) inBay++;
          // Remplir les baies libres : batteries les plus vides d'abord
          var cand = [];
          for (k = 0; k < bats.length; k++) if (k !== cur && !bats[k].charging && bats[k].soc < 1 - 1e-6) cand.push(k);
          cand.sort(function (x, y) { return bats[x].soc - bats[y].soc; });
          while (inBay < opts.bays && cand.length) {
            var c = cand.shift();
            bats[c].charging = true; inBay++;
            events.push({ t: t, type: 'charge-start', bat: c, soc: bats[c].soc });
          }
          for (k = 0; k < bats.length; k++) {
            if (!bats[k].charging) continue;
            bats[k].soc = Math.min(1, bats[k].soc + opts.chargeRate * dt);
            if (bats[k].soc >= 1 - 1e-9) {
              bats[k].soc = 1; bats[k].charging = false;
              events.push({ t: t + dt, type: 'charge-end', bat: k, soc: 1 });
            }
          }
        } else {
          // Hors secteur : les batteries restent dans le chargeur mais ne chargent pas
        }
        remaining -= dt; t += dt;
      }
    }
    return {
      ok: !failed,
      failAt: failAt,
      deficitWh: deficitWh,
      events: events,
      endSoc: bats.map(function (b) { return b.soc; })
    };
  }

  // ----------------------------------------------------------- Calcul projet
  /**
   * Calcule l'ensemble du projet.
   * project : { settings, chargers, rigs, blocks, calibration }
   * db      : base matérielle (cameras, batteries, accessories, coefficients)
   */
  function computeProject(project, db) {
    var st = project.settings || {};
    var settings = {
      soh: num(st.soh, 100),
      safety: num(st.safety, 1.2),
      dod: num(st.dod, 0.93),
      etaConv: num(st.etaConv, 0.92),
      chargeEff: num(st.chargeEff, 0.85),
      chargeTail: num(st.chargeTail, 1.15),
      vEndRatio: num(st.vEndRatio, 0.85)
    };
    var curve = db.tempCurve;
    var blocks = project.blocks || [];
    var rigs = project.rigs || [];
    var calib = project.calibration || {};
    var warnings = [];
    var groups = {};
    var order = [];

    function group(rig, batteryId) {
      var key = rig.id + '|' + batteryId;
      if (!groups[key]) {
        var battery = byId(db.batteries, batteryId);
        groups[key] = {
          key: key, rigId: rig.id, rigName: rig.name, batteryId: batteryId, battery: battery,
          loads: [], perBlock: {}, peakW: 0, hasCamera: false
        };
        order.push(key);
      }
      return groups[key];
    }

    // Constitution des groupes (rig × type de batterie) et de leurs charges
    rigs.forEach(function (rig) {
      var camera = byId(db.cameras, rig.cameraId);
      if (!camera) { warnings.push('Rig « ' + rig.name + ' » : boîtier introuvable.'); return; }
      var camBat = rig.cameraBattery || camera.battery;
      var g = group(rig, camBat);
      g.hasCamera = true;
      g.camera = camera;
      g.loads.push({ kind: 'camera', name: camera.name, qty: 1 });
      (rig.accessories || []).forEach(function (a) {
        var bid = a.battery || camBat;
        var ga = group(rig, bid);
        ga.loads.push({ kind: 'acc', name: a.name, qty: num(a.qty, 1), watts: num(a.watts) });
      });
    });

    // Énergie par bloc et par groupe
    order.forEach(function (key) {
      var g = groups[key];
      var rig = byId(rigs, g.rigId);
      if (!g.battery) { warnings.push('Rig « ' + g.rigName + ' » : batterie introuvable (' + g.batteryId + ').'); return; }
      var accW = 0;
      g.loads.forEach(function (l) { if (l.kind === 'acc') accW += l.watts * l.qty; });
      g.accWatts = accW;

      var totalE = 0, totalCamE = 0, totalAccE = 0, equiv = 0, onH = 0;
      blocks.forEach(function (bl) {
        var active = (bl.rigIds || []).indexOf(g.rigId) >= 0;
        var camE = 0, accE = 0, peak = 0;
        if (active) {
          if (g.hasCamera) {
            camE = cameraEnergy(g.camera, bl, db, calib[g.camera.id]);
            peak += cameraPeak(g.camera, bl, db, calib[g.camera.id]);
            if (bl.mode !== 'photo' && g.camera.maxRes && db.resolutionFactor[bl.res] > db.resolutionFactor[g.camera.maxRes]) {
              warnings.push('Bloc « ' + bl.name + ' » : ' + g.camera.name + ' ne filme pas en ' + bl.res + ' (max ' + g.camera.maxRes + ').');
            }
          }
          accE = accW * accessoryHours(bl);
          if (accW > 0) peak += accW;
        }
        var e = camE + accE;
        var eU = usableEnergy(g.battery, settings, bl.temp, curve);
        var eq = e > 0 ? e / (eU * settings.dod) : 0;
        g.perBlock[bl.id] = {
          active: active, energy: e, camEnergy: camE, accEnergy: accE,
          eUtile: eU, kTemp: kTemp(bl.temp, curve), equiv: eq, peakW: peak,
          on: active ? onHours(bl) : 0
        };
        totalE += e; totalCamE += camE; totalAccE += accE; equiv += eq;
        if (active) onH += onHours(bl);
        if (peak > g.peakW) g.peakW = peak;
      });

      g.eNeed = totalE;
      g.camEnergy = totalCamE;
      g.accEnergy = totalAccE;
      g.equivalents = equiv;
      g.onHours = onH;
      g.nominalWh = nominalWh(g.battery);
      g.eUtileRef = usableEnergy(g.battery, settings, 20, curve);
      // Étape 3
      g.nNoCharge = totalE > EPS ? Math.ceil(settings.safety * equiv - 1e-9) : 0;

      // Contrôle du courant de décharge
      var v = num(g.battery.vNom);
      g.currentNom = g.peakW / (settings.etaConv * v);
      g.currentEnd = g.peakW / (settings.etaConv * v * settings.vEndRatio);
      g.maxA = g.battery.maxA == null ? null : num(g.battery.maxA);
      g.overCurrent = g.maxA != null && g.currentEnd > g.maxA;
      g.nearCurrent = g.maxA != null && !g.overCurrent && g.currentEnd > 0.8 * g.maxA;
      if (g.overCurrent) {
        warnings.push(g.rigName + ' / ' + g.battery.name + ' : ' + round(g.peakW, 1) + ' W demandent jusqu’à ' +
          round(g.currentEnd, 1) + ' A en fin de décharge, au-delà de la limite de ' + g.maxA + ' A.');
      }

      // Frise temporelle pour la simulation de rotation
      var timeline = [];
      blocks.forEach(function (bl) {
        var pb = g.perBlock[bl.id];
        var on = pb.active ? onHours(bl) : 0;
        var off = blockHours(bl) - on;
        if (on > EPS) timeline.push({ dur: on, p: pb.energy / on, T: bl.temp, mains: !!bl.mains, blockId: bl.id });
        if (off > EPS) timeline.push({ dur: off, p: 0, T: bl.temp, mains: !!bl.mains, blockId: bl.id });
      });
      g.timeline = timeline;

      var ch = (project.chargers || {})[g.batteryId] || {};
      var chW = num(ch.watts), bays = Math.max(0, Math.floor(num(ch.bays)));
      var anyMains = blocks.some(function (bl) { return bl.mains; });
      var chargeRate = chW > 0 ? chW * settings.chargeEff / (g.nominalWh * settings.soh / 100 * settings.dod * settings.chargeTail) : 0;
      g.charger = { watts: chW, bays: bays, rate: chargeRate, hoursFull: chargeRate > 0 ? 1 / chargeRate : null, usable: chW > 0 && bays > 0 && anyMains };

      var simOpts = {
        usableAt: function (T) { return usableEnergy(g.battery, settings, T, curve) * settings.dod; },
        chargeRate: g.charger.usable ? chargeRate : 0,
        bays: bays,
        safety: settings.safety
      };
      if (g.nNoCharge === 0) {
        g.nWithCharge = 0; g.sim = null;
      } else if (g.charger.usable) {
        var best = g.nNoCharge, sim = null;
        for (var n = 1; n <= g.nNoCharge; n++) {
          simOpts.n = n;
          var r = simulate(timeline, simOpts);
          if (r.ok) { best = n; sim = r; break; }
        }
        if (!sim) { simOpts.n = best; sim = simulate(timeline, simOpts); }
        g.nWithCharge = best; g.sim = sim;
      } else {
        simOpts.n = g.nNoCharge; simOpts.chargeRate = 0;
        g.nWithCharge = g.nNoCharge;
        g.sim = simulate(timeline, simOpts);
      }
      g.nRecommended = Math.min(g.nNoCharge, g.nWithCharge);
    });

    var list = order.map(function (k) { return groups[k]; }).filter(function (g) { return g.battery; });

    // Synthèse par type de batterie (tous rigs confondus)
    var byBattery = {};
    list.forEach(function (g) {
      if (!byBattery[g.batteryId]) byBattery[g.batteryId] = { battery: g.battery, n: 0, nNoCharge: 0, eNeed: 0 };
      byBattery[g.batteryId].n += g.nRecommended;
      byBattery[g.batteryId].nNoCharge += g.nNoCharge;
      byBattery[g.batteryId].eNeed += g.eNeed;
    });

    var totalHours = blocks.reduce(function (s, b) { return s + blockHours(b); }, 0);
    return { settings: settings, groups: list, byBattery: byBattery, warnings: warnings, totalHours: totalHours };
  }

  // --------------------------------------------------- Calibration empirique
  /**
   * Calibration : à partir des pourcentages restants relevés en fin de journée
   * sur les batteries d'un groupe, calcule le nouveau facteur du boîtier.
   * remaining : tableau de % restants (une valeur par batterie utilisée)
   * Retourne { consumedWh, predictedWh, ratio, newFactor }.
   */
  function calibrate(group, remaining, temp, settings, db, oldFactor) {
    var usable = usableEnergy(group.battery, settings, temp, db.tempCurve) * settings.dod;
    var consumed = 0;
    remaining.forEach(function (r) { consumed += (1 - Math.min(100, Math.max(0, num(r))) / 100) * usable; });
    var predicted = group.eNeed;
    var camE = group.camEnergy;
    var accE = group.accEnergy;
    var f = camE > EPS ? (consumed - accE) / camE : null;
    var old = num(oldFactor, 1) || 1;
    var nf = f == null ? null : Math.min(3, Math.max(0.3, old * f));
    return { consumedWh: consumed, predictedWh: predicted, ratio: predicted > EPS ? consumed / predicted : null, newFactor: nf };
  }

  // ------------------------------------------------------------ Formatage
  function clock(startHHMM, hours) {
    var parts = String(startHHMM || '08:00').split(':');
    var m = Math.round((num(parts[0]) * 60 + num(parts[1]) + hours * 60));
    var day = Math.floor(m / 1440);
    m = ((m % 1440) + 1440) % 1440;
    var s = ('0' + Math.floor(m / 60)).slice(-2) + 'h' + ('0' + (m % 60)).slice(-2);
    return day > 0 ? s + ' (J+' + day + ')' : s;
  }
  function batLabel(i) {
    var s = '';
    i = i + 1;
    while (i > 0) { var r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }

  var API = {
    kTemp: kTemp,
    nominalWh: nominalWh,
    usableEnergy: usableEnergy,
    recPower: recPower,
    viewPower: viewPower,
    shotEnergy: shotEnergy,
    cameraEnergy: cameraEnergy,
    onHours: onHours,
    blockHours: blockHours,
    simulate: simulate,
    computeProject: computeProject,
    calibrate: calibrate,
    clock: clock,
    batLabel: batLabel,
    byId: byId,
    round: round
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.BatteryEngine = API;
})(typeof self !== 'undefined' ? self : this);
