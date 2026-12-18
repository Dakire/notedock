// 0.2.14 — raccourcis du panneau personnalisables : saisie, validité, conflits, réglage `keymap` (schéma v12).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHORTCUTS, shortcutFor, keysFor, editableShortcut, shortcutById, validAppCombo, comboFromEvent, shortcutConflict,
  cleanKeymap, setKeymap, comboMatches, hotkeyConflict
} from '../../src/renderer/js/core/keys.js';
import { loadState, SCHEMA_VERSION, DEFAULT_SETTINGS } from '../../src/renderer/js/core/schema.js';
import { resetPatch, defaultLabel } from '../../src/renderer/js/core/settingsmeta.js';
import { COMMANDS } from '../../src/renderer/js/core/commands.js';

const ev = (key, o = {}) => ({ key, code: o.code || '', ctrlKey: !!o.ctrl, altKey: !!o.alt, shiftKey: !!o.shift, metaKey: !!o.meta });

test('modifiables : tout sauf Entrée / Espace (ouvrir), Échap (fermer) et les globaux ; combinaisons en vigueur', () => {
  assert.equal(editableShortcut('palette'), true); assert.equal(editableShortcut('archive'), true); assert.equal(editableShortcut('close-save'), true);
  for (const id of ['open', 'close', 'toggle', 'capture', 'inconnu']) assert.equal(editableShortcut(id), false, id);
  const pal = shortcutById('palette');
  assert.deepEqual(keysFor(pal, {}), ['Ctrl+K']);
  assert.deepEqual(keysFor(pal, { palette: 'Ctrl+Maj+P' }), ['Ctrl+Maj+P']);
  assert.deepEqual(keysFor(pal, { palette: '' }), []);
  assert.deepEqual(keysFor(shortcutById('close'), { close: 'Ctrl+Q' }), ['Échap']); // fixe : réglage ignoré
  assert.deepEqual(keysFor(shortcutById('redo'), null), ['Ctrl+Maj+Z', 'Ctrl+Y']);
  // déclenchement : l'ancienne combinaison ne marche plus, la nouvelle oui
  const km = { palette: 'Ctrl+Maj+P', undo: '' };
  assert.equal(shortcutFor(ev('k', { ctrl: true, code: 'KeyK' }), km), null);
  assert.equal(shortcutFor(ev('P', { ctrl: true, shift: true, code: 'KeyP' }), km), 'palette');
  assert.equal(shortcutFor(ev('z', { ctrl: true, code: 'KeyZ' }), km), null); // désactivé
  assert.equal(shortcutFor(ev('k', { ctrl: true, code: 'KeyK' })), 'palette'); // sans réglage : origine
  // chaque commande de la palette qui affiche un raccourci correspond à un raccourci connu
  for (const c of COMMANDS) if (c.keys) assert.ok(shortcutById(c.id), c.id);
});

test('validité : Ctrl ou Alt dans le panneau ; touche seule possible sur une carte, sauf Entrée et flèches', () => {
  for (const c of ['Ctrl+K', 'Alt+P', 'Ctrl+Alt+Maj+F', 'F2', 'Ctrl+↑', 'Ctrl+Entrée', 'Ctrl+,', 'Alt+-']) assert.equal(validAppCombo(c, 'app'), true, c);
  for (const c of ['K', 'Maj+K', '↑', 'Entrée', '', 'Ctrl+', 'Ctrl+Échap', 'Shift+K', 'ctrl+k', 'Ctrl+Tab', 'Maj+Ctrl+K']) assert.equal(validAppCombo(c, 'app'), false, c);
  for (const c of ['A', 'Maj+A', '5', 'Alt+↑', 'Ctrl+Entrée']) assert.equal(validAppCombo(c, 'card'), true, c);
  for (const c of ['Entrée', '↑', '←']) assert.equal(validAppCombo(c, 'card'), false, c);
  assert.equal(validAppCombo(null, 'app'), false);
});

test('saisie : AZERTY (chiffres, lettres), AltGr, flèches, Entrée ; erreurs claires ; modificateur seul ignoré', () => {
  assert.equal(comboFromEvent(ev('Control', { ctrl: true }), 'app'), null);
  assert.deepEqual(comboFromEvent(ev('p', { ctrl: true, code: 'KeyP' }), 'app'), { combo: 'Ctrl+P' });
  assert.deepEqual(comboFromEvent(ev('a', { ctrl: true, code: 'KeyQ' }), 'app'), { combo: 'Ctrl+A' }); // AZERTY : la lettre affichée
  assert.deepEqual(comboFromEvent(ev('€', { ctrl: true, alt: true, code: 'KeyE' }), 'app'), { combo: 'Ctrl+Alt+E' }); // AltGr
  assert.deepEqual(comboFromEvent(ev('é', { ctrl: true, code: 'Digit2' }), 'app'), { combo: 'Ctrl+2' });
  assert.deepEqual(comboFromEvent(ev('ArrowUp', { alt: true }), 'card'), { combo: 'Alt+↑' });
  assert.deepEqual(comboFromEvent(ev('Enter', { ctrl: true }), 'sheet'), { combo: 'Ctrl+Entrée' });
  assert.deepEqual(comboFromEvent(ev('M', { shift: true, code: 'KeyM' }), 'card'), { combo: 'Maj+M' });
  assert.match(comboFromEvent(ev('k', { code: 'KeyK' }), 'app').error, /Ctrl ou Alt/);
  assert.match(comboFromEvent(ev('Enter'), 'card').error, /réservées/);
  assert.match(comboFromEvent(ev('Tab'), 'app').error, /non prise en charge/);
  // AltGr à l'usage : Ctrl+Alt+E déclenche le raccourci même si le clavier donne « € »
  assert.equal(comboMatches(ev('€', { ctrl: true, alt: true, code: 'KeyE' }), 'Ctrl+Alt+E'), true);
  // AZERTY : la touche physique Q (lettre A) ne déclenche pas Ctrl+Q
  assert.equal(comboMatches(ev('a', { ctrl: true, code: 'KeyQ' }), 'Ctrl+Q'), false);
});

test('conflits : réservé, global, même zone (le panneau recouvre cartes et fiches), raccourci désactivé libre', () => {
  const s = { ...DEFAULT_SETTINGS, keymap: {} };
  assert.match(shortcutConflict('palette', 'Ctrl+C', s), /réservé/);
  assert.match(shortcutConflict('palette', 'Ctrl+Alt+N', s), /global « Afficher \/ masquer NoteDock »/);
  assert.match(shortcutConflict('palette', 'Ctrl+F', s), /« Rechercher/);
  assert.match(shortcutConflict('archive', 'Ctrl+F', s), /« Rechercher/); // carte vs panneau
  assert.match(shortcutConflict('archive', 'X', s), /Sélectionner/); // carte vs carte
  assert.equal(shortcutConflict('archive', 'Ctrl+Entrée', s), ''); // carte vs fiche : jamais actifs ensemble
  assert.equal(shortcutConflict('palette', 'Ctrl+K', s), ''); // lui-même
  assert.equal(shortcutConflict('palette', 'Ctrl+F', { ...s, keymap: { search: '' } }), ''); // « Rechercher » désactivé
  assert.match(shortcutConflict('palette', 'Ctrl+J', { ...s, keymap: { search: 'Ctrl+J' } }), /Rechercher/); // personnalisé
  assert.equal(shortcutConflict('palette', '', s), '');
  // raccourci global : conflit avec un raccourci du panneau personnalisé
  assert.match(hotkeyConflict('Ctrl+Alt+J', 'hotkeyShow', { ...s, keymap: { palette: 'Ctrl+Alt+J' } }), /Palette/);
  assert.equal(hotkeyConflict('Ctrl+Alt+K', 'hotkeyShow', { ...s, keymap: {} }), '');
});

test('réglage keymap : nettoyage, retour à l’origine, rétablir la catégorie, schéma v12 depuis la v11', () => {
  assert.deepEqual(cleanKeymap({ palette: 'Ctrl+Maj+P', undo: '', close: 'Ctrl+Q', inconnu: 'Ctrl+J', search: 'K', archive: 'A', select: 42 }), { palette: 'Ctrl+Maj+P', undo: '', archive: 'A' });
  for (const v of [null, [], 'x', 3]) assert.deepEqual(cleanKeymap(v), {});
  assert.deepEqual(setKeymap({}, 'palette', 'Ctrl+J'), { palette: 'Ctrl+J' });
  assert.deepEqual(setKeymap({ palette: 'Ctrl+J' }, 'palette', 'Ctrl+K'), {}); // combinaison d'origine : plus de personnalisation
  assert.deepEqual(setKeymap({ palette: 'Ctrl+J' }, 'palette', null), {});
  assert.deepEqual(setKeymap({ redo: '' }, 'redo', 'Ctrl+Y'), { redo: 'Ctrl+Y' }); // redo avait deux combinaisons : Ctrl+Y seul est un choix
  const before = { palette: 'Ctrl+J' }; setKeymap(before, 'undo', '');
  assert.deepEqual(before, { palette: 'Ctrl+J' }); // pas de modification sur place
  assert.deepEqual(resetPatch({ ...DEFAULT_SETTINGS, keymap: { palette: 'Ctrl+J' } }, 'shortcuts'), { keymap: {} });
  assert.deepEqual(resetPatch({ ...DEFAULT_SETTINGS, keymap: {} }, 'shortcuts'), {});
  assert.equal(defaultLabel('keymap'), 'raccourcis d’origine');
  assert.ok(SCHEMA_VERSION >= 12);
  const r = loadState(JSON.stringify({ v: 11, settings: { theme: 'dark', hotkeyQuick: '' }, notes: [{ id: 'n', title: 't', body: '', remindAt: 5 }], tasks: [], projects: [] }));
  assert.equal(r.state.v, SCHEMA_VERSION);
  assert.deepEqual(r.state.settings.keymap, {});
  assert.equal(r.state.settings.theme, 'dark'); assert.equal(r.state.settings.hotkeyQuick, '');
  assert.equal(r.state.notes[0].remindAt, 5);
  const kept = loadState(JSON.stringify({ ...r.state, settings: { ...r.state.settings, keymap: { palette: 'Ctrl+J', search: 'J' } } }));
  assert.deepEqual(kept.state.settings.keymap, { palette: 'Ctrl+J' });
  assert.ok(SHORTCUTS.every(x => x.keys.length));
});
