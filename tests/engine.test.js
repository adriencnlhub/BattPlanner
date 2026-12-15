// Tests unitaires du moteur de calcul — lancer avec : npm test  (ou node --test tests/)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');
const DB = require('../js/data.js');

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('ktemp : points de la spécification', () => {
  close(E.kTemp(20, DB.tempCurve), 1.0);
  close(E.kTemp(15, DB.tempCurve), 1.0);
  close(E.kTemp(25, DB.tempCurve), 1.0);
  close(E.kTemp(0, DB.tempCurve), 0.8);
  close(E.kTemp(-10, DB.tempCurve), 0.6);
  close(E.kTemp(-5, DB.tempCurve), 0.7); // interpolation linéaire
});

test('Étape 1 : énergie utile d’une batterie', () => {
  const lp = E.byId(DB.batteries, 'lp-e6nh');
  // (2130 × 7,2 / 1000) × 0,90 × 1,0 × 0,92
  close(E.usableEnergy(lp, { soh: 90, etaConv: 0.92 }, 20, DB.tempCurve), 15.336 * 0.9 * 0.92);
  close(E.usableEnergy(lp, { soh: 100, etaConv: 1 }, 0, DB.tempCurve), 15.336 * 0.8);
});

test('Étape 2 cas A : énergie vidéo', () => {
  const cam = { pRec: 10, pView: 4, pIbis: 1, pSleep: 0.5 };
  const block = { mode: 'video', tRec: 2, tStandby: 1, tSleep: 2, res: '1080p', fps: 25, codec: '8bit-420', ibis: false };
  close(E.cameraEnergy(cam, block, DB), 10 * 2 + 4 * 1 + 0.5 * 2);
  const b4k = Object.assign({}, block, { res: '4K', fps: 50, ibis: true });
  close(E.cameraEnergy(cam, b4k, DB), (10 * 1.25 * 1.12 + 1) * 2 + (4 + 1) * 1 + 0.5 * 2);
});

test('Étape 2 cas B : énergie photo', () => {
  const cam = { eShot: 0.01, pView: 4, pIbis: 0, pSleep: 0 };
  const block = { mode: 'photo', shots: 500, tStandby: 2, tRec: 99 /* ignoré en photo */ };
  close(E.cameraEnergy(cam, block, DB), 500 * 0.01 + 4 * 2);
});

test('Étape 3 : nombre de batteries = formule de la spec (température unique)', () => {
  const project = {
    settings: { soh: 90, safety: 1.2, dod: 0.93, etaConv: 0.92 },
    rigs: [{ id: 'r1', name: 'Cam A', cameraId: 'canon-r5', accessories: [] }],
    blocks: [{ id: 'b1', name: 'Interview', mode: 'video', tRec: 2, tStandby: 1, tSleep: 0, tOff: 0, temp: 20,
      res: '4K', fps: 25, codec: '10bit-422', ibis: false, rigIds: ['r1'] }]
  };
  const r = E.computeProject(project, DB);
  const g = r.groups[0];
  const cam = E.byId(DB.cameras, 'canon-r5');
  const eNeed = cam.pRec * 1.25 * 1.05 * 2 + cam.pView * 1;
  close(g.eNeed, eNeed);
  const eU = 15.336 * 0.9 * 1 * 0.92;
  assert.equal(g.nNoCharge, Math.ceil(eNeed * 1.2 / (eU * 0.93)));
  assert.equal(g.nRecommended, g.nNoCharge); // pas de chargeur
  assert.ok(g.sim.ok, 'la simulation sans charge doit tenir avec Nbat');
});

test('Le froid augmente le nombre de batteries', () => {
  const base = {
    settings: { soh: 100, safety: 1.2, dod: 0.93, etaConv: 0.92 },
    rigs: [{ id: 'r1', name: 'Cam A', cameraId: 'sony-a7siii', accessories: [] }],
    blocks: [{ id: 'b1', name: 'Ext', mode: 'video', tRec: 4, tStandby: 2, tOff: 0, temp: 20, res: '4K', fps: 25, codec: '10bit-422', rigIds: ['r1'] }]
  };
  const warm = E.computeProject(base, DB).groups[0].nNoCharge;
  base.blocks[0].temp = -10;
  const cold = E.computeProject(base, DB).groups[0].nNoCharge;
  assert.ok(cold > warm, `${cold} > ${warm}`);
});

test('Accessoires sur V-Mount séparé : deux groupes, et contrôle de courant', () => {
  const project = {
    settings: { soh: 100, safety: 1.2, dod: 0.93, etaConv: 0.92 },
    rigs: [{ id: 'r1', name: 'Cam A', cameraId: 'sony-fx6', cameraBattery: 'vmount-mini-50', accessories: [
      { name: 'Moniteur', watts: 18, qty: 1, battery: 'vmount-mini-50' },
      { name: 'TX', watts: 6, qty: 1, battery: 'vmount-mini-50' },
      { name: 'Enregistreur', watts: 3, qty: 1, battery: 'np-f970' }
    ] }],
    blocks: [{ id: 'b1', name: 'Doc', mode: 'video', tRec: 3, tStandby: 1, tOff: 0, temp: 20, res: '4K', fps: 120, codec: 'raw', rigIds: ['r1'] }]
  };
  const r = E.computeProject(project, DB);
  assert.equal(r.groups.length, 2);
  const vm = r.groups.find(g => g.batteryId === 'vmount-mini-50');
  assert.ok(vm.hasCamera);
  // FX6 4K120 RAW ≈ 18×1,25×1,35×1,15 ≈ 34,9 W + 24 W d’accessoires ≈ 59 W → > 4 A, sous 10 A
  assert.ok(vm.peakW > 55 && vm.peakW < 65, String(vm.peakW));
  project.rigs[0].accessories.push({ name: 'Projecteur LED', watts: 90, qty: 1, battery: 'vmount-mini-50' });
  const r2 = E.computeProject(project, DB);
  assert.ok(r2.groups.find(g => g.batteryId === 'vmount-mini-50').overCurrent);
  assert.ok(r2.warnings.some(w => w.includes('limite de 10 A')));
});

test('Rotation sur secteur : un chargeur réduit le nombre de batteries', () => {
  const project = {
    settings: { soh: 90, safety: 1.2, dod: 0.93, etaConv: 0.92 },
    chargers: { 'lp-e6nh': { watts: 15, bays: 2 } },
    rigs: [{ id: 'r1', name: 'Cam A', cameraId: 'canon-r5', accessories: [] }],
    blocks: [{ id: 'b1', name: 'Studio', mode: 'video', tRec: 6, tStandby: 3, tOff: 0, temp: 20, mains: true,
      res: '4K', fps: 25, codec: '10bit-422', rigIds: ['r1'] }]
  };
  const g = E.computeProject(project, DB).groups[0];
  assert.ok(g.nNoCharge >= 5, String(g.nNoCharge));
  assert.ok(g.nWithCharge < g.nNoCharge, `${g.nWithCharge} < ${g.nNoCharge}`);
  assert.ok(g.sim.ok);
  // Sans secteur, le chargeur ne sert à rien
  project.blocks[0].mains = false;
  const g2 = E.computeProject(project, DB).groups[0];
  assert.equal(g2.nRecommended, g2.nNoCharge);
});

test('Simulation : pas de secteur, n batteries pleines = n équivalents', () => {
  const tl = [{ dur: 10, p: 10, T: 20, mains: false }];
  const opts = { usableAt: () => 20, chargeRate: 0, bays: 0, safety: 1 };
  assert.equal(E.simulate(tl, Object.assign({ n: 5 }, opts)).ok, true);   // 100 Wh demandés, 5×20
  assert.equal(E.simulate(tl, Object.assign({ n: 4 }, opts)).ok, false);
});

test('Calibration : consommation réelle plus forte → facteur > 1', () => {
  const project = {
    settings: { soh: 100, safety: 1.2, dod: 0.93, etaConv: 0.92 },
    rigs: [{ id: 'r1', name: 'Cam A', cameraId: 'canon-r5', accessories: [] }],
    blocks: [{ id: 'b1', name: 'Jour', mode: 'video', tRec: 1, tStandby: 1, tOff: 0, temp: 20, res: '4K', fps: 25, codec: '8bit-420', rigIds: ['r1'] }]
  };
  const r = E.computeProject(project, DB);
  const g = r.groups[0];
  const c = E.calibrate(g, [0, 0], 20, r.settings, DB, 1); // 2 batteries vidées
  assert.ok(c.consumedWh > g.eNeed);
  assert.ok(c.newFactor > 1);
});

test('Horloge et étiquettes', () => {
  assert.equal(E.clock('08:00', 1.5), '09h30');
  assert.equal(E.clock('22:00', 3), '01h00 (J+1)');
  assert.equal(E.batLabel(0), 'A');
  assert.equal(E.batLabel(25), 'Z');
  assert.equal(E.batLabel(26), 'AA');
});
