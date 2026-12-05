import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshot, versions, restoreVersion, pruneHistory, trim, MAX_VERSIONS, MAX_TOTAL } from '../../src/renderer/js/core/history.js';
import { loadState, createSeed } from '../../src/renderer/js/core/schema.js';

const st = () => ({ notes: [{ id: 'n1', title: 'T', body: 'v2', updated: 1 }], trash: [], history: {} });

test('historique : instantanés sans doublon ni version vide, plafond par note', () => {
  const s = st();
  assert.equal(snapshot(s, 'n1', { title: '', body: '  ' }), false);
  assert.equal(snapshot(s, 'n1', { title: 'T', body: 'v1' }, 1), true);
  assert.equal(snapshot(s, 'n1', { title: 'T', body: 'v1' }, 2), false);
  for (let i = 0; i < 40; i++) snapshot(s, 'n1', { title: 'T', body: `x${i}` }, 10 + i);
  assert.equal(s.history.n1.length, MAX_VERSIONS);
  assert.equal(versions(s, 'n1')[0].body, 'x39'); // plus récent d'abord
  assert.equal(snapshot(s, '__proto__', { title: 'a', body: 'b' }), false);
});

test('historique : restauration réversible, plafond global, nettoyage', () => {
  const s = st();
  snapshot(s, 'n1', { title: 'T', body: 'v1' }, 5);
  assert.equal(restoreVersion(s, s.notes[0], 5, 99), true);
  assert.equal(s.notes[0].body, 'v1'); assert.equal(s.notes[0].updated, 99);
  assert.equal(versions(s, 'n1')[0].body, 'v2'); // l'état d'avant la restauration est gardé
  assert.equal(restoreVersion(s, s.notes[0], 123456), false);
  const big = { notes: [], trash: [], history: { a: [{ at: 1, title: '', body: 'x'.repeat(MAX_TOTAL) }], b: [{ at: 2, title: '', body: 'y'.repeat(10) }] } };
  trim(big);
  assert.equal(big.history.a, undefined); assert.equal(big.history.b.length, 1);
  const p = { notes: [{ id: 'n1' }], trash: [{ kind: 'note', item: { id: 'n2' } }], history: { n1: [1], n2: [1], n3: [1] } };
  assert.equal(pruneHistory(p), 1); assert.deepEqual(Object.keys(p.history).sort(), ['n1', 'n2']);
});

test('schéma v6 : migration et nettoyage de l’historique', () => {
  const raw = createSeed(); const id = raw.notes[0].id;
  raw.v = 5; raw.history = { [id]: [{ at: 5, title: 'a', body: 'b' }, { at: 'x', title: 3 }, null], fantome: [{ at: 1, title: '', body: 'z' }] };
  const r = loadState(JSON.stringify(raw)).state;
  assert.equal(r.v, 6); assert.equal(r.history[id].length, 1); assert.equal(r.history.fantome, undefined);
  delete raw.history; assert.deepEqual(loadState(JSON.stringify(raw)).state.history, {});
});
