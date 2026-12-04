'use strict';
// Lance node:test sur un dossier, quelle que soit la version de Node (le glob de `node --test` n'existe qu'à partir de Node 21).
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const [kind, ...extra] = process.argv.slice(2);
const dir = path.join(__dirname, '..', 'test', kind || 'unit');
const files = fs.readdirSync(dir).filter(f => /\.test\.m?js$/.test(f)).sort().map(f => path.join(dir, f));
if (!files.length) { console.error(`Aucun test dans ${dir}`); process.exit(1); }
const r = spawnSync(process.execPath, ['--test', ...extra, ...files], { stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
