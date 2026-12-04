'use strict';
// Vérifications statiques : syntaxe JS, fichiers référencés, JSON valide.
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
let fail = 0;
const ko = m => { console.error('✗', m); fail++; };

for (const f of ['main.js', 'preload.js', 'renderer/app.js', 'scripts/check.js']) {
  try { execFileSync(process.execPath, ['--check', path.join(root, f)], { stdio: 'pipe' }); console.log('✓ syntaxe', f); }
  catch (e) { ko(`${f}: ${e.stderr}`); }
}
const html = fs.readFileSync(path.join(root, 'renderer/index.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  if (!fs.existsSync(path.join(root, 'renderer', m[1]))) ko(`index.html référence ${m[1]} introuvable`);
}
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (!fs.existsSync(path.join(root, pkg.main))) ko('package.json: main introuvable');
if (!fs.existsSync(path.join(root, 'assets/icon.png'))) ko('assets/icon.png manquant');
// chaque id utilisé par app.js via $('#...') doit exister dans index.html (ou être créé dynamiquement)
const dynamic = new Set(['wv', 'wRange', 'sDue', 'sProj', 'pName', 'pDots']);
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
for (const m of app.matchAll(/\$\('#([A-Za-z]+)'\)/g)) {
  if (!dynamic.has(m[1]) && !html.includes(`id="${m[1]}"`)) ko(`app.js utilise #${m[1]} absent de index.html`);
}
if (fail) { console.error(`\n${fail} problème(s)`); process.exit(1); }
console.log('\nTout est OK');
