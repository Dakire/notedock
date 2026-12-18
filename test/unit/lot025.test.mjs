// 0.2.5 — archivage par glisser-déposer et touche E ; ordre stable dans la vue Archive.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setArchived, archiveLabels } from '../../src/renderer/js/core/archive.js';
import { moveInSequence, assignOrder } from '../../src/renderer/js/core/order.js';
import { compareNotes, visibleNotes } from '../../src/renderer/js/core/filters.js';
import { shortcutFor, SHORTCUTS } from '../../src/renderer/js/core/keys.js';

const note = (id, order, archived = false) => ({ id, order, archived, pinned: false, updated: 1, title: id, body: '', tags: [] });
const ids = (arr, archived) => arr.filter(n => n.archived === archived).sort(compareNotes).map(n => n.id);

test('archiver : en tête de l’archive, ordre relatif conservé, autres éléments inchangés', () => {
  const arr = [note('a', 0), note('b', 1), note('c', 2), note('d', 3), note('x', 0, true), note('y', 1, true)];
  assert.equal(setArchived(arr, ['c', 'a'], true, 42), 2);
  assert.deepEqual(ids(arr, true), ['a', 'c', 'x', 'y']);
  assert.deepEqual(ids(arr, false), ['b', 'd']);
  assert.equal(arr.find(n => n.id === 'a').updated, 42);
  assert.equal(arr.find(n => n.id === 'b').updated, 1, 'non touché');
  // Désarchiver : en tête des notes actives
  assert.equal(setArchived(arr, ['y'], false), 1);
  assert.deepEqual(ids(arr, false), ['y', 'b', 'd']);
  // Déjà dans l'état voulu, ou inconnu : rien ne change
  assert.equal(setArchived(arr, ['b', 'zzz'], false), 0);
  assert.equal(setArchived([], ['a'], true), 0);
  // Archive vide : ordre de départ 0 et en dessous
  const solo = [note('a', 5)];
  setArchived(solo, ['a'], true);
  assert.equal(solo[0].archived, true);
});

test('libellés d’archivage (singulier, pluriel, note, tâche)', () => {
  assert.deepEqual(archiveLabels('note', 1, true), { action: 'Archiver la note', done: 'Note archivée' });
  assert.deepEqual(archiveLabels('task', 1, false), { action: 'Désarchiver la tâche', done: 'Tâche désarchivée' });
  assert.deepEqual(archiveLabels('task', 3, true), { action: 'Archiver 3 tâches', done: '3 tâches archivées' });
});

test('vue Archive : déplacer une note archivée ne change ni l’ordre des notes actives ni sa position après un nouveau rendu', () => {
  const arr = [note('a', 0), note('x', 1, true), note('b', 2), note('y', 3, true), note('z', 4, true), note('c', 5)];
  const before = ids(arr, false);
  const seq = [...arr].sort(compareNotes).map(n => n.id);
  assignOrder(arr, moveInSequence(seq, 'z', 'x', false)); // z avant x, dans l'archive
  const ui = { archive: true, q: '', tag: null };
  assert.deepEqual(visibleNotes({ notes: arr }, ui).map(n => n.id), ['z', 'x', 'y']);
  assert.deepEqual(ids(arr, false), before);
  // Deuxième rendu (tri stable : ordres tous distincts)
  assert.deepEqual(visibleNotes({ notes: arr }, ui).map(n => n.id), ['z', 'x', 'y']);
  assert.equal(new Set(arr.map(n => n.order)).size, arr.length);
});

test('touche E : archiver la carte (sans modificateur, pas avec Maj ni Ctrl)', () => {
  const ev = (key, o = {}) => ({ key, code: 'KeyE', ctrlKey: !!o.ctrl, altKey: !!o.alt, shiftKey: !!o.shift, metaKey: false });
  assert.equal(shortcutFor(ev('e')), 'archive');
  assert.equal(shortcutFor(ev('E', { shift: true })), null);
  assert.notEqual(shortcutFor(ev('e', { ctrl: true })), 'archive'); // Ctrl+E : aperçu de la fiche (0.2.16), jamais archiver
  assert.equal(SHORTCUTS.find(s => s.id === 'archive').where, 'card');
});
