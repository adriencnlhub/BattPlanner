#!/usr/bin/env node
/*
 * Produit dist/battplanner.html : toute l'application dans un seul fichier
 * (CSS et JS intégrés). Pratique pour l'envoyer, l'ouvrir hors-ligne sans serveur
 * ou la publier sur un hébergeur qui n'accepte qu'un fichier.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let html = read('index.html');
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/, (_, href) => `<style>\n${read(href)}\n</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, src) => `<script>\n${read(src).replace(/<\/script/gi, '<\\/script')}\n</script>`);
// Sans serveur, le manifeste et l'icône externes ne servent pas
html = html.replace(/\s*<link rel="manifest"[^>]*>/, '');
const icon = 'data:image/svg+xml,' + encodeURIComponent(read('icons/icon.svg'));
html = html.replace(/href="icons\/icon.svg"/, `href="${icon}"`);

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist', 'battplanner.html');
fs.writeFileSync(out, html);
console.log('Écrit :', path.relative(root, out), `(${(html.length / 1024).toFixed(0)} Ko)`);
