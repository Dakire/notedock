'use strict';
/*
 * Textes à traduire : relève les clés de l'interface (renderer) et vérifie les dictionnaires.
 * - JS : t('…'), tk('…') et tn(n, '…', '…') avec des chaînes littérales (pas de gabarit `${}`) ;
 * - HTML (index.html, sticky.html) : attributs title, placeholder, aria-label, et texte des éléments data-i18n.
 * Usage : node scripts/i18n-keys.js [langue]  -> liste les clés manquantes (toutes les langues par défaut).
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'src', 'renderer');
const STR = String.raw`'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\x60(?:[^\x60\\$]|\\.|\$(?!\{))*\x60`;
const ONE = new RegExp(String.raw`(?<![\w.$])(?:t|tr|tk)\(\s*(${STR})`, 'g');
const PLURAL = new RegExp(String.raw`(?<![\w.$])tn\(\s*[^,()]+(?:\([^()]*\))?[^,()]*,\s*(${STR})\s*,\s*(${STR})`, 'g');
const unquote = lit => {
  const body = lit.slice(1, -1);
  if (lit[0] === '`') return body.replace(/\\(.)/g, '$1');
  return JSON.parse(`"${body.replace(/\\'/g, "'").replace(/(^|[^\\])"/g, '$1\\"')}"`);
};

function files(dir, ext) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'i18n') out.push(...files(p, ext)); } else if (ext.test(e.name)) out.push(p);
  }
  return out;
}

const decode = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** -> { keys: Map<clé, fichier>, plurals: Map<'un|autre', fichier> } */
function collect(dir = root) {
  const keys = new Map(), plurals = new Map();
  for (const f of files(path.join(dir, 'js'), /\.js$/)) {
    const src = fs.readFileSync(f, 'utf8'), rel = path.relative(dir, f);
    for (const m of src.matchAll(ONE)) keys.set(unquote(m[1]), rel);
    for (const m of src.matchAll(PLURAL)) plurals.set(`${unquote(m[1])}|${unquote(m[2])}`, rel);
  }
  for (const f of files(dir, /\.html$/)) {
    const src = fs.readFileSync(f, 'utf8'), rel = path.relative(dir, f);
    for (const m of src.matchAll(/\s(?:title|placeholder|aria-label)="([^"]+)"/g)) keys.set(decode(m[1]), rel);
    for (const m of src.matchAll(/<(\w+)[^>]*\sdata-i18n(?=[\s>])[^>]*>([^<]+)</g)) if (m[2].trim()) keys.set(decode(m[2].trim()), rel);
  }
  keys.delete('NoteDock');
  return { keys, plurals };
}

const placeholders = s => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');

/** Problèmes d'un dictionnaire : clés manquantes, en trop, accolades différentes, pluriels mal formés. */
function check(dict, { keys, plurals }, rulesFor) {
  const missing = [], extra = [], bad = [];
  for (const k of keys.keys()) {
    if (typeof dict[k] !== 'string' || !dict[k]) missing.push(k);
    else if (placeholders(dict[k]) !== placeholders(k)) bad.push(`${k} -> ${dict[k]}`);
  }
  for (const k of plurals.keys()) {
    const v = dict[k];
    if (!v || typeof v !== 'object') { missing.push(k); continue; }
    const [one, other] = k.split('|');
    const want = placeholders(other) || placeholders(one);
    for (const cat of rulesFor) {
      if (typeof v[cat] !== 'string' || !v[cat]) bad.push(`${k} : forme « ${cat} » absente`);
      else if (placeholders(v[cat]) && placeholders(v[cat]) !== want && placeholders(v[cat]) !== placeholders(one)) bad.push(`${k} [${cat}] -> ${v[cat]}`);
    }
  }
  for (const k of Object.keys(dict)) if (!keys.has(k) && !plurals.has(k)) extra.push(k);
  return { missing, extra, bad };
}

/** Formes de pluriel qu'une langue utilise (one, few, many, other…). */
function pluralCats(lang) {
  return new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
}

module.exports = { collect, check, pluralCats };

if (require.main === module) {
  (async () => {
    const found = collect();
    const langs = process.argv[2] ? [process.argv[2]] : ['en', 'es', 'de', 'pt', 'it', 'nl', 'pl', 'ru'];
    console.log(`${found.keys.size} textes, ${found.plurals.size} pluriels`);
    let bad = 0;
    for (const l of langs) {
      const dict = (await import(path.join(root, 'js', 'i18n', `${l}.js`).replace(/\\/g, '/').replace(/^([A-Za-z]):/, 'file:///$1:'))).default;
      const r = check(dict, found, pluralCats(l));
      bad += r.missing.length + r.bad.length;
      console.log(`\n[${l}] manquants : ${r.missing.length}, en trop : ${r.extra.length}, à corriger : ${r.bad.length}`);
      if (process.argv.includes('--list')) for (const k of [...r.missing, ...r.bad]) console.log(`  ${JSON.stringify(k)}`);
    }
    process.exit(bad ? 1 : 0);
  })();
}
