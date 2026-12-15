#!/usr/bin/env node
/*
 * Phase 1 — calcul en ligne de commande.
 *
 * Usage :
 *   node cli/calc.js                    → calcule le projet d'exemple
 *   node cli/calc.js mon-projet.json    → calcule un projet exporté depuis l'application
 *   node cli/calc.js --json projet.json → sortie JSON brute
 */
'use strict';
const fs = require('fs');
const path = require('path');
const E = require('../js/engine.js');
const BASE = require('../js/data.js');
const EXAMPLE = require('../js/example.js');

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const file = args.find(a => !a.startsWith('--'));
const project = file ? JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')) : EXAMPLE;

// Base matérielle = base par défaut + éléments personnalisés du projet
const custom = project.custom || {};
const db = Object.assign({}, BASE, {
  cameras: BASE.cameras.concat(custom.cameras || []),
  batteries: BASE.batteries.concat(custom.batteries || []),
  accessories: BASE.accessories.concat(custom.accessories || [])
});

const r = E.computeProject(project, db);
const f = (v, d = 1) => E.round(v, d).toLocaleString('fr-FR');

if (asJson) {
  console.log(JSON.stringify(r.groups.map(g => ({
    rig: g.rigName, batterie: g.battery.name, besoinWh: E.round(g.eNeed, 2), equivalents: E.round(g.equivalents, 3),
    nSansCharge: g.nNoCharge, nAvecCharge: g.nWithCharge, recommande: g.nRecommended,
    crêteW: E.round(g.peakW, 1), courantFinA: E.round(g.currentEnd, 2), maxA: g.maxA
  })), null, 2));
  process.exit(0);
}

console.log(`\n${project.name || 'Projet'} — ${f(r.totalHours, 2)} h de tournage\n`);
for (const g of r.groups) {
  console.log(`■ ${g.rigName} — ${g.battery.name} (${f(g.nominalWh)} Wh nominal, ${f(g.eUtileRef)} Wh utiles à 20 °C)`);
  console.log(`  Charges : ${g.loads.map(l => (l.qty > 1 ? l.qty + '× ' : '') + l.name).join(', ')}`);
  console.log(`  Besoin : ${f(g.eNeed)} Wh  →  ${f(g.equivalents, 2)} équivalent(s) batterie × S ${r.settings.safety}`);
  console.log(`  Batteries sans recharge : ${g.nNoCharge}`);
  if (g.charger.usable) console.log(`  Avec recharge (${g.charger.bays} baie(s) × ${g.charger.watts} W) : ${g.nWithCharge}`);
  console.log(`  ➜ À emporter : ${g.nRecommended}`);
  const lim = g.maxA == null ? '' : ` / max ${g.maxA} A`;
  console.log(`  Crête : ${f(g.peakW)} W, ${f(g.currentEnd, 2)} A en fin de décharge${lim}${g.overCurrent ? '  ⚠ DÉPASSEMENT' : ''}\n`);
}
if (r.warnings.length) {
  console.log('Alertes :');
  r.warnings.forEach(w => console.log('  ⚠ ' + w));
}
