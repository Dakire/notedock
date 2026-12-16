// 0.2.6 — sélection multiple : état, plages, déplacement de groupe, tags et couleur en masse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptySel, toggleSel, rangeSel, pruneSel, moveGroup, parseTagEdit, editTags, setColor } from '../../src/renderer/js/core/selection.js';
import { moveInSequence } from '../../src/renderer/js/core/order.js';
import { shortcutFor } from '../../src/renderer/js/core/keys.js';
import { capture, diff, apply } from '../../src/renderer/js/core/undo.js';

test('sélection : ajout, retrait, autre type remplace, vide -> état vide', () => {
  let s = toggleSel(emptySel(), 'note', 'a');
  s = toggleSel(s, 'note', 'b');
  assert.deepEqual(s, { kind: 'note', ids: ['a', 'b'], anchor: 'b' });
  s = toggleSel(s, 'note', 'a');
  assert.deepEqual(s.ids, ['b']);
  assert.deepEqual(toggleSel(s, 'task', 't'), { kind: 'task', ids: ['t'], anchor: 't' });
  assert.deepEqual(toggleSel(s, 'note', 'b'), emptySel());
});

test('sélection : plage (Maj+clic) depuis l’ancre, dans l’ordre affiché, sans doublon', () => {
  const order = ['a', 'b', 'c', 'd', 'e'];
  let s = toggleSel(emptySel(), 'note', 'b');
  s = rangeSel(s, 'note', order, 'd');
  assert.deepEqual(s.ids, ['b', 'c', 'd']);
  assert.equal(s.anchor, 'b');
  s = rangeSel(s, 'note', order, 'a'); // vers le haut, depuis la même ancre
  assert.deepEqual(s.ids.sort(), ['a', 'b', 'c', 'd']);
  // Sans ancre (ou ancre d'un autre type) : simple ajout
  assert.deepEqual(rangeSel(emptySel(), 'note', order, 'c').ids, ['c']);
  assert.deepEqual(rangeSel({ kind: 'task', ids: ['t'], anchor: 't' }, 'note', order, 'c'), { kind: 'note', ids: ['c'], anchor: 'c' });
});

test('sélection : éléments disparus retirés (même référence si rien ne change)', () => {
  const s = { kind: 'note', ids: ['a', 'b'], anchor: 'b' };
  assert.equal(pruneSel(s, new Set(['a', 'b', 'c'])), s);
  assert.deepEqual(pruneSel(s, new Set(['a'])), { kind: 'note', ids: ['a'], anchor: null });
  assert.deepEqual(pruneSel(s, new Set()), emptySel());
});

test('déplacement de groupe : ordre relatif conservé, avant / après / fin, cible membre du groupe = inchangé', () => {
  const seq = ['a', 'b', 'c', 'd', 'e', 'f'];
  assert.deepEqual(moveGroup(seq, ['e', 'b'], 'd', false), ['a', 'c', 'b', 'e', 'd', 'f']);
  assert.deepEqual(moveGroup(seq, ['a', 'c'], 'f', true), ['b', 'd', 'e', 'f', 'a', 'c']);
  assert.deepEqual(moveGroup(seq, ['b', 'd'], null), ['a', 'c', 'e', 'f', 'b', 'd']);
  assert.deepEqual(moveGroup(seq, ['b', 'd'], 'd'), seq);
  // Un seul élément : identique à l'ancien déplacement
  for (const [id, t, after] of [['a', 'd', false], ['f', 'a', true], ['c', null, false], ['c', 'zzz', true]]) assert.deepEqual(moveGroup(seq, [id], t, after), moveInSequence(seq, id, t, after));
});

test('tags en masse : saisie « a #b -c », ajout et retrait, limite, élément inchangé non compté ; annulable', () => {
  assert.deepEqual(parseTagEdit('Projet, #urgent  -vieux --x -'), { add: ['projet', 'urgent'], remove: ['vieux', 'x'] });
  assert.deepEqual(parseTagEdit(''), { add: [], remove: [] });
  const st = { notes: [{ id: 'a', tags: ['vieux', 'x'], updated: 1 }, { id: 'b', tags: ['urgent'], updated: 1 }, { id: 'c', tags: [], updated: 1 }], tasks: [], projects: [], templates: [], trash: [], history: [] };
  const cap = capture(st);
  const before = st.notes[0].tags;
  assert.equal(editTags(st.notes, ['a', 'b'], { add: ['urgent'], remove: ['vieux'] }, 9), 1, 'b avait déjà « urgent »');
  assert.deepEqual(st.notes[0].tags, ['x', 'urgent']);
  assert.equal(st.notes[1].updated, 1);
  assert.notEqual(st.notes[0].tags, before, 'tableau remplacé, pas modifié en place');
  assert.deepEqual(before, ['vieux', 'x']);
  assert.equal(st.notes[2].updated, 1);
  assert.equal(editTags(st.notes, ['b'], { add: ['urgent'], remove: [] }), 0);
  apply(st, diff(cap, st), 'undo');
  assert.deepEqual(st.notes.map(n => n.tags), [['vieux', 'x'], ['urgent'], []]);
  const many = [{ id: 'm', tags: Array.from({ length: 20 }, (_, i) => `t${i}`), updated: 1 }];
  editTags(many, ['m'], { add: ['nouveau'], remove: [] });
  assert.equal(many[0].tags.length, 20);
});

test('couleur en masse ; touche X = sélectionner la carte', () => {
  const notes = [{ id: 'a', color: 'yellow', updated: 1 }, { id: 'b', color: 'blue', updated: 1 }];
  assert.equal(setColor(notes, ['a', 'b'], 'blue', 5), 1);
  assert.deepEqual(notes.map(n => [n.color, n.updated]), [['blue', 5], ['blue', 1]]);
  const ev = key => ({ key, code: 'KeyX', ctrlKey: false, altKey: false, shiftKey: false, metaKey: false });
  assert.equal(shortcutFor(ev('x')), 'select');
});
