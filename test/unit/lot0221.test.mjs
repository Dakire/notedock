// 0.2.21 : interface multilingue. Dictionnaires complets et sûrs, langue d'un profil neuf / existant, mots-clés de saisie
// et de recherche compris dans chaque langue, aides affichées utilisables telles quelles, processus principal traduit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { t, tn, setLang, getLang, detectLang, DICTS, LANG_IDS, locale } from '../../src/renderer/js/i18n/index.js';
import { loadState, createSeed } from '../../src/renderer/js/core/schema.js';
import { parseQuick } from '../../src/renderer/js/core/quick.js';
import { parseSearch, searchHelp } from '../../src/renderer/js/core/search.js';
import { stickyPayload } from '../../src/renderer/js/core/stickies.js';
import { errMsg, rawErrMsg } from '../../src/renderer/js/core/util.js';
import { MAIN_TEXTS } from '../../src/renderer/js/core/maintexts.js';
import { googleErrorText } from '../../src/renderer/js/core/gerrors.js';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { collect, check, pluralCats } = require('../../scripts/i18n-keys.js');
const mainI18n = require('../../src/main/i18n.js');
const { cleanStickyNote } = require('../../src/main/ipc.js');
const OTHERS = LANG_IDS.filter(l => l !== 'fr');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const load = o => loadState(JSON.stringify(o)).state;
const withLang = (l, fn) => { const before = getLang(); setLang(l); try { return fn(); } finally { setLang(before); } };

test('i18n : 9 langues, chaque dictionnaire couvre toutes les clés (accolades et formes de pluriel comprises)', () => {
  assert.deepEqual([...LANG_IDS].sort(), ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'ru']);
  const found = collect();
  assert.ok(found.keys.size > 700 && found.plurals.size > 40, 'relevé des clés vide ?');
  assert.ok(found.keys.has('Cette note n’est plus disponible.'), 'texte data-i18n de sticky.html relevé');
  assert.ok(!found.keys.has(''), 'aucune clé vide');
  for (const l of OTHERS) {
    const r = check(DICTS[l], found, pluralCats(l));
    assert.deepEqual(r, { missing: [], extra: [], bad: [] }, l);
  }
});

test('i18n : une traduction n’ajoute ni guillemet droit, ni balise, ni retour à la ligne absents du texte français', () => {
  const tags = s => (String(s).match(/<\/?\w+>/g) || []).join();
  for (const l of OTHERS) {
    for (const [k, v] of Object.entries(DICTS[l])) {
      for (const s of typeof v === 'string' ? [v] : Object.values(v)) {
        if (!k.includes('"')) assert.ok(!s.includes('"'), `${l} « ${s} » : guillemet droit (attribut HTML)`);
        assert.equal(tags(s), tags(typeof v === 'string' ? k : ''), `${l} « ${s} » : balises`);
        if (typeof v === 'string') assert.equal(s.includes('\n'), k.includes('\n'), `${l} « ${s} » : retours à la ligne`);
      }
    }
  }
});

test('i18n : aucun appel t()/tn()/tr()/tk() ne vise une variable locale du même nom (au lieu de la traduction)', () => {
  const req = createRequire(require.resolve('eslint'));
  const espree = req('espree'), scope = req('eslint-scope');
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
  const bad = [];
  for (const f of walk(path.join(root, 'src/renderer/js'))) {
    const src = fs.readFileSync(f, 'utf8');
    const ast = espree.parse(src, { ecmaVersion: 2023, sourceType: 'module', range: true, loc: true });
    for (const s of scope.analyze(ast, { ecmaVersion: 2023, sourceType: 'module' }).scopes) {
      for (const r of s.references) {
        const id = r.identifier;
        if (!['t', 'tn', 'tr', 'tk'].includes(id.name) || src[id.range[1]] !== '(') continue;
        const v = r.resolved;
        if (v && v.defs.some(d => d.type === 'ImportBinding')) continue;
        if (f.endsWith(path.join('i18n', 'index.js'))) continue; // définitions elles-mêmes
        bad.push(`${path.relative(root, f)}:${id.loc.start.line} ${id.name}(`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('i18n : pluriels selon la langue (anglais 1/2, russe 21 au singulier, polonais 5 au génitif), français par défaut', () => {
  withLang('fr', () => { assert.equal(tn(0, '{n} note', '{n} notes'), '0 note'); assert.equal(tn(2, '{n} note', '{n} notes'), '2 notes'); });
  withLang('en', () => { assert.equal(tn(1, '{n} note', '{n} notes'), '1 note'); assert.equal(tn(0, '{n} note', '{n} notes'), '0 notes'); });
  withLang('ru', () => {
    assert.equal(tn(21, '{n} note', '{n} notes'), '21 заметка');
    assert.equal(tn(3, '{n} note', '{n} notes'), '3 заметки');
    assert.equal(tn(5, '{n} note', '{n} notes'), '5 заметок');
  });
  withLang('pl', () => { assert.equal(tn(5, '{n} tâche', '{n} tâches'), '5 zadań'); assert.equal(tn(22, '{n} tâche', '{n} tâches'), '22 zadania'); });
  withLang('de', () => assert.equal(t('Par défaut : {valeur}', { valeur: 'x' }), 'Standard: x'));
  // clé inconnue : le texte français s'affiche (jamais une clé technique)
  withLang('en', () => assert.equal(t('Texte sans traduction {n}', { n: 3 }), 'Texte sans traduction 3'));
});

test('i18n : langue d’un profil — détectée (système), anglais à défaut ; fichier existant sans langue = français', () => {
  assert.equal(detectLang(['pt-BR', 'en-US']), 'pt');
  assert.equal(detectLang(['zh-CN', 'de_AT']), 'de');
  assert.equal(detectLang(['zh-CN', 'ja']), 'en');
  assert.equal(detectLang([]), 'en');
  // données existantes (0.2.20 et avant) : pas de langue -> français, rien ne change pour l'utilisateur
  const old = load({ v: 10, settings: { theme: 'dark' }, notes: [], tasks: [], projects: [] });
  assert.equal(old.settings.lang, 'fr');
  assert.equal(load({ v: 13, settings: { lang: 'ru' }, notes: [], tasks: [], projects: [] }).settings.lang, 'ru');
  assert.equal(load({ v: 13, settings: { lang: 'xx' }, notes: [], tasks: [], projects: [] }).settings.lang, 'fr');
  // profil neuf : graine dans la langue choisie
  const seed = withLang('es', () => createSeed(new Date(2026, 11, 20), 'es'));
  assert.equal(seed.settings.lang, 'es');
  assert.equal(seed.notes[0].title, 'Bienvenido 👋');
  assert.equal(seed.projects[0].name, 'Personal');
  assert.equal(load(seed).notes[0].title, 'Bienvenido 👋', 'graine valide');
  assert.equal(createSeed(new Date(), 'xx').settings.lang, 'fr');
});

test('i18n : formats régionaux — locale() suit la langue', () => {
  for (const l of LANG_IDS) {
    const loc = withLang(l, () => locale());
    assert.equal(loc.split('-')[0], l, `${l} -> ${loc}`);
    assert.doesNotThrow(() => new Intl.DateTimeFormat(loc));
  }
});

test('mots-clés : les échéances de la saisie rapide montrées par chaque langue sont comprises, et toujours les françaises', () => {
  const today = new Date(2026, 11, 20);
  for (const l of LANG_IDS) {
    const hint = withLang(l, () => t('Nouvelle tâche…  #tag !1-3 @auj @dem @+3'));
    const words = [...hint.matchAll(/@(\S+)/g)].map(m => m[1]).filter(w => w !== '+3');
    assert.equal(words.length, 2, `${l} : ${hint}`);
    assert.equal(parseQuick(`Rapport @${words[0]}`, today).due, '2026-12-20', `${l} @${words[0]}`);
    assert.equal(parseQuick(`Rapport @${words[1]}`, today).due, '2026-12-21', `${l} @${words[1]}`);
  }
  assert.equal(parseQuick('Appeler @dem', today).due, '2026-12-21');
  assert.equal(parseQuick('Позвонить @Завтра', today).due, '2026-12-21');
  assert.equal(parseQuick('Llamar @mañana', today).title, 'Llamar');
});

test('mots-clés : chaque valeur is:/due: de l’aide de recherche traduite est reconnue', () => {
  for (const l of LANG_IDS) {
    const help = withLang(l, () => searchHelp());
    const ops = [...help.matchAll(/\b(is|due):(\S+)/g)].map(m => [m[1], m[2]]);
    assert.equal(ops.length, 8, `${l} : ${help}`);
    for (const [op, val] of ops) {
      const p = parseSearch(`${op}:${val}`);
      if (op === 'is') assert.equal(p.is.length, 1, `${l} is:${val}`);
      else assert.ok(p.due, `${l} due:${val}`);
      assert.deepEqual(p.words, [], `${l} ${op}:${val} lu comme un mot`);
    }
  }
  // le français reste compris dans toutes les langues
  withLang('ru', () => assert.equal(parseSearch('is:terminée').is[0], 'done'));
});

test('post-it : la langue suit l’interface (contenu poussé), le processus principal ne garde qu’une langue connue', () => {
  const n = { title: 'T', body: 'B', color: 'blue' };
  assert.equal(stickyPayload(n, { theme: 'dark', accent: 'blue', fontSize: 'md', lang: 'de' }).lang, 'de');
  assert.ok(!('lang' in stickyPayload(n, { theme: 'dark', accent: 'blue', fontSize: 'md' })));
  assert.equal(cleanStickyNote({ title: 'a', body: 'b', color: 'blue', lang: 'pl' }).lang, 'pl');
  assert.ok(!('lang' in cleanStickyNote({ title: 'a', body: 'b', color: 'blue', lang: 'klingon' })));
});

test('processus principal : menu, boîtes de dialogue et page Google traduits ; seules des clés du dictionnaire sont utilisées', () => {
  assert.deepEqual([...mainI18n.LANGS].sort(), [...LANG_IDS].sort());
  for (const l of OTHERS) for (const k of mainI18n.KEYS) assert.ok(mainI18n.DICTS[l][k], `${l} : ${k}`);
  const used = f => [...read(f).matchAll(/\b(?:t|tr)\('([^']+)'\)/g)].map(m => m[1]);
  const oauth = [...read('src/main/google/oauth.js').matchAll(/reply\(\d+, '([^']+)', '([^']+)'\)/g)].flatMap(m => [m[1], m[2]]);
  const all = [...used('src/main/tray.js'), ...used('src/main/ipc.js'), ...oauth];
  assert.ok(all.length >= 17, `textes relevés : ${all.length}`);
  for (const k of all) assert.ok(mainI18n.KEYS.includes(k), `clé absente du dictionnaire principal : ${k}`);
  assert.equal(mainI18n.detect(['ru-RU']), 'ru');
  assert.equal(mainI18n.detect(['ko']), 'en');
  assert.equal(mainI18n.setLang('xx'), false);
  assert.equal(mainI18n.setLang('it'), true);
  assert.equal(mainI18n.t('Quitter NoteDock'), 'Esci da NoteDock');
  mainI18n.setLang('fr');
  assert.equal(mainI18n.t('Quitter NoteDock'), 'Quitter NoteDock');
});

test('processus principal : messages d’erreur et d’état traduits à l’affichage, reconnus tels quels', () => {
  const src = ['src/main/attachments.js', 'src/main/ipc.js', 'src/main/zip.js', 'src/main/storage.js', 'src/main/vault.js', 'src/main/updater.js',
    'src/main/google/oauth.js', 'src/main/google/calendar-api.js', 'src/main/google/drive-api.js', 'src/main/google/tasks-api.js'].map(read).join('\n');
  // chaque texte de la liste existe bien côté principal (liste tenue à jour)
  for (const m of MAIN_TEXTS) assert.ok(src.includes(`'${m}'`), `absent de src/main : ${m}`);
  // et chaque message fixe montré à l'utilisateur y figure (exceptions : messages internes, jamais affichés)
  const INTERNAL = new Set(['Expéditeur non autorisé', 'ABM_NEW refusé', 'ABM_QUERYPOS a échoué', 'ABM_SETPOS a échoué', 'réponse invalide', 'Sauvegarde inconnue']);
  const shown = [...src.matchAll(/new Error\('([^'$]+)'\)/g), ...read('src/main/updater.js').matchAll(/return '([^']+)';/g), ...read('src/main/updater.js').matchAll(/message: '([^']+)'/g)].map(m => m[1]);
  for (const m of shown) if (!INTERNAL.has(m)) assert.ok(MAIN_TEXTS.includes(m), `message du processus principal non traduit : ${m}`);
  const e = new Error("Error invoking remote method 'vault:open': Error: Mot de passe incorrect");
  withLang('en', () => {
    assert.equal(errMsg(e), 'Wrong password');
    assert.equal(rawErrMsg(e), 'Mot de passe incorrect');
    // le classement des erreurs Google lit le message d'origine (mots français), puis traduit
    assert.equal(googleErrorText('Google injoignable (réseau) : nouvel essai plus tard'), 'No connection to Google: retrying automatically');
    assert.equal(googleErrorText('Non connecté à Google'), 'Not connected to Google');
  });
  withLang('fr', () => assert.equal(errMsg(e), 'Mot de passe incorrect'));
});
