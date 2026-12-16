// 0.2.3 — paramètres par catégories, recherche, valeurs par défaut ; raccourcis depuis une table unique.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATS, CAT_KEYS, CHOICES, defaultLabel, resetPatch, matchSetting, validCat } from '../../src/renderer/js/core/settingsmeta.js';
import { SHORTCUTS, parseCombo, comboMatches, shortcutFor } from '../../src/renderer/js/core/keys.js';
import { DEFAULT_SETTINGS } from '../../src/renderer/js/core/schema.js';

const ev = (key, o = {}) => ({ key, code: o.code || '', ctrlKey: !!o.ctrl, altKey: !!o.alt, shiftKey: !!o.shift, metaKey: !!o.meta });

test('catégories : chaque réglage rétablissable existe, n’est rangé qu’une fois, et a un libellé par défaut', () => {
  const seen = new Set();
  for (const [cat, keys] of Object.entries(CAT_KEYS)) {
    assert.ok(CATS.some(c => c[0] === cat), cat);
    for (const k of keys) {
      assert.ok(k in DEFAULT_SETTINGS, k); assert.ok(!seen.has(k), `${k} rangé deux fois`); seen.add(k);
      assert.ok(defaultLabel(k).length > 0);
    }
  }
  for (const [k, list] of Object.entries(CHOICES)) assert.ok(list.some(([v]) => v === DEFAULT_SETTINGS[k]), `défaut de ${k} parmi les choix`);
  // Les réglages mal rangés autrefois sont à leur place.
  assert.ok(CAT_KEYS.items.includes('taskSort')); assert.ok(CAT_KEYS.reminders.includes('reminders'));
  assert.ok(!CAT_KEYS.appearance.includes('taskSort')); assert.ok(!CAT_KEYS.window.includes('reminders'));
  assert.equal(defaultLabel('theme'), 'Système'); assert.equal(defaultLabel('width'), '400 px'); assert.equal(defaultLabel('accent'), 'jaune');
  assert.equal(defaultLabel('autoHide'), 'désactivé');
});

test('rétablir : seuls les réglages modifiés de la catégorie, jamais ceux des autres', () => {
  const s = { ...DEFAULT_SETTINGS, theme: 'dark', density: 'compact', dock: 'right', reminders: false };
  assert.deepEqual(resetPatch(s, 'appearance'), { theme: 'system', density: 'comfortable' });
  assert.deepEqual(resetPatch(s, 'window'), { dock: 'left' });
  assert.deepEqual(resetPatch(DEFAULT_SETTINGS, 'appearance'), {});
  assert.deepEqual(resetPatch(s, 'about'), {});
});

test('recherche de réglage : insensible aux accents et à la casse, tous les mots requis', () => {
  assert.ok(matchSetting('Thème Système clair sombre', 'theme'));
  assert.ok(matchSetting('Rappel quotidien des échéances', 'ECHEANCE rappel'));
  assert.ok(!matchSetting('Rappel quotidien', 'rappel largeur'));
  assert.ok(matchSetting('n’importe quoi', ''));
  assert.equal(validCat('google'), 'google'); assert.equal(validCat('<img>'), CATS[0][0]); assert.equal(validCat(null), CATS[0][0]);
});

test('raccourcis : combinaisons, Maj distinguée sur les lettres, Ctrl+1 sur clavier AZERTY (touche physique)', () => {
  assert.deepEqual(parseCombo('Ctrl+Maj+Z'), { ctrl: true, alt: false, shift: true, key: 'z' });
  assert.deepEqual(parseCombo('Ctrl++'), { ctrl: true, alt: false, shift: false, key: '+' });
  assert.equal(parseCombo('Alt+↑').key, 'arrowup');
  assert.ok(comboMatches(ev('z', { ctrl: true }), 'Ctrl+Z'));
  assert.ok(!comboMatches(ev('Z', { ctrl: true, shift: true }), 'Ctrl+Z'));
  assert.ok(comboMatches(ev('Z', { ctrl: true, shift: true }), 'Ctrl+Maj+Z'));
  assert.ok(comboMatches(ev('z', { meta: true }), 'Ctrl+Z'), 'Cmd sous macOS');
  assert.ok(comboMatches(ev('&', { ctrl: true, code: 'Digit1' }), 'Ctrl+1'), 'AZERTY');
  assert.ok(!comboMatches(ev('n', { ctrl: true, alt: true }), 'Ctrl+N'));
  assert.equal(shortcutFor(ev('Escape')), 'close');
  assert.equal(shortcutFor(ev('Enter', { ctrl: true })), 'close-save');
  assert.equal(shortcutFor(ev('Enter')), 'open');
  assert.equal(shortcutFor(ev(',', { ctrl: true })), 'settings');
  assert.equal(shortcutFor(ev('y', { ctrl: true })), 'redo');
  assert.equal(shortcutFor(ev('n', { ctrl: true, alt: true })), null, 'les raccourcis globaux sont gérés par le processus principal');
});

test('raccourcis : table cohérente (identifiants uniques, combinaisons sans doublon dans un même contexte)', () => {
  const ids = SHORTCUTS.map(s => s.id);
  assert.equal(new Set(ids).size, ids.length);
  const combos = SHORTCUTS.filter(s => s.where !== 'global').flatMap(s => s.keys.map(k => JSON.stringify(parseCombo(k))));
  assert.equal(new Set(combos).size, combos.length, 'deux actions sur la même combinaison');
  for (const s of SHORTCUTS) for (const k of s.keys) assert.ok(parseCombo(k).key.length > 0);
});
