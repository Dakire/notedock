// 0.2.2 — annuler / rétablir à plusieurs niveaux.
import test from 'node:test';
import assert from 'node:assert/strict';
import { capture, diff, apply, createHistory, UNDO_MAX } from '../../src/renderer/js/core/undo.js';
import { createSeed } from '../../src/renderer/js/core/schema.js';
import { toTrash } from '../../src/renderer/js/core/trash.js';
import * as store from '../../src/renderer/js/store.js';

const act = (st, fn) => { const cap = capture(st); fn(st); return diff(cap, st); };
const seed = () => {
  const st = createSeed();
  st.notes.push({ ...st.notes[0], id: 'n2', title: 'Deux', pinned: false, order: 1, fid: 'F2', fhash: 'h2' });
  st.notes[0].fid = 'F1';
  return st;
};

test('annuler une mise à la corbeille : note revenue (sans lien Drive), entrée de corbeille retirée ; rétablir refait', () => {
  const st = seed();
  const n = st.notes.find(x => x.id === 'n2');
  const ch = act(st, s => { toTrash(s, 'note', n); });
  assert.equal(st.notes.some(x => x.id === 'n2'), false); assert.equal(st.trash.length, 1);
  apply(st, ch, 'undo', { now: 99 });
  const back = st.notes.find(x => x.id === 'n2');
  assert.ok(back); assert.equal(back.title, 'Deux'); assert.equal(back.fid, null, 'ressuscitée sans lien : recréée chez Google plutôt que re-supprimée');
  assert.equal(back.updated, 99); assert.equal(st.trash.length, 0);
  apply(st, ch, 'redo');
  assert.equal(st.notes.some(x => x.id === 'n2'), false); assert.equal(st.trash.length, 1);
});

test('champ par champ : une synchro et les autres éléments modifiés entre-temps ne sont pas défaits', () => {
  const st = seed();
  const ch = act(st, s => { s.notes[1].archived = true; s.notes[1].updated = 5; });
  assert.equal(ch.length, 1); assert.deepEqual(Object.keys(ch[0].before), ['archived']);
  // Après l'action : la synchro relie la note, l'utilisateur retitre la note et modifie une autre note.
  st.notes[1].fid = 'F2bis'; st.notes[1].fhash = 'nouveau';
  st.notes[1].title = 'Retitrée';
  st.notes[0].title = 'Autre';
  apply(st, ch, 'undo');
  assert.equal(st.notes[1].archived, false);
  assert.equal(st.notes[1].fid, 'F2bis'); assert.equal(st.notes[1].fhash, 'nouveau');
  assert.equal(st.notes[1].title, 'Retitrée'); assert.equal(st.notes[0].title, 'Autre');
});

test('déplacement : l’ordre revient ; import complet : contenu précédent restauré, réglages intacts', () => {
  const st = seed();
  const ch = act(st, s => { s.notes[0].order = 5; s.notes[1].order = -1; });
  apply(st, ch, 'undo');
  assert.deepEqual(st.notes.map(n => n.order), [0, 1]);
  const before = JSON.stringify(st.notes);
  const imp = act(st, s => { s.notes = [{ ...s.notes[0], id: 'imp', title: 'Importée' }]; s.tasks = []; });
  apply(st, imp, 'undo');
  assert.equal(st.notes.length, 2); assert.equal(st.tasks.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(st.notes)).map(n => n.title), JSON.parse(before).map(n => n.title));
});

test('élément supprimé ailleurs avant l’annulation d’une modification : ignoré sans erreur', () => {
  const st = seed();
  const ch = act(st, s => { s.notes[1].pinned = true; });
  st.notes.splice(1, 1);
  assert.doesNotThrow(() => apply(st, ch, 'undo'));
  assert.equal(st.notes.length, 1);
});

test('pile : bornée à 50, rétablir vidé par une nouvelle action, oubli d’un élément (note verrouillée)', () => {
  const h = createHistory();
  for (let i = 0; i < UNDO_MAX + 5; i++) h.push(`a${i}`, [{ c: 'notes', key: `x${i}`, before: {}, after: {}, full: false }]);
  assert.equal(h.size.undo, UNDO_MAX);
  assert.equal(h.push('rien', []), null);
  h.popUndo(); assert.equal(h.size.redo, 1);
  h.push('nouvelle', [{ c: 'notes', key: 'y', before: {}, after: {}, full: false }]);
  assert.equal(h.size.redo, 0);
  h.push('corbeille', [{ c: 'trash', key: 'note:secret', before: null, after: {}, full: true }]);
  h.push('note', [{ c: 'notes', key: 'secret', before: {}, after: {}, full: false }]);
  const n = h.size.undo;
  h.forget('secret');
  assert.equal(h.size.undo, n - 2);
});

test('store : record / undo / redo ; le bouton d’un toast n’annule que SON action ; réglages jamais annulés', async () => {
  store.init({ load: async () => ({ text: JSON.stringify(seed()) }), save: async () => ({ ok: true }) });
  await store.load();
  const n = () => store.get().notes.find(x => x.id === 'n2');
  const e1 = store.record('Archiver', st => { st.notes[1].archived = true; });
  const e2 = store.record('Épingler', st => { st.notes[1].pinned = true; });
  assert.equal(store.undo(e1.id), null, 'e1 n’est plus la dernière action');
  assert.equal(n().pinned, true);
  assert.equal(store.undo().label, 'Épingler'); assert.equal(n().pinned, false);
  assert.equal(store.undo().label, 'Archiver'); assert.equal(n().archived, false);
  assert.equal(store.undo(), null);
  assert.equal(store.redo().label, 'Archiver'); assert.equal(n().archived, true);
  assert.equal(store.record('Rien', () => {}), null);
  const theme = store.get().settings.theme;
  store.record('Import', st => { st.settings.theme = 'light'; st.notes.length = 0; });
  store.undo();
  assert.equal(store.get().notes.length, 2);
  assert.equal(store.get().settings.theme, 'light', 'les réglages ne sont jamais annulés');
  assert.notEqual(theme, undefined);
  assert.ok(e2.id > e1.id);
  await store.flush();
});
