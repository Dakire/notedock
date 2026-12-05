import test from 'node:test';
import assert from 'node:assert/strict';
import { addRepeat, setTaskStatus, cleanRepeat, repeatLabel } from '../../src/renderer/js/core/repeat.js';
import { toTrash, purgeExpired, restore } from '../../src/renderer/js/core/trash.js';
import { loadState, createSeed, SCHEMA_VERSION } from '../../src/renderer/js/core/schema.js';
import { taskVisible, openTaskCount } from '../../src/renderer/js/core/filters.js';

test('récurrence : jours, semaines, fin de mois et années bissextiles', () => {
  assert.equal(addRepeat('2026-12-30', { every: 'day', n: 3 }), '2027-01-02');
  assert.equal(addRepeat('2026-12-05', { every: 'week', n: 2 }), '2026-12-19');
  assert.equal(addRepeat('2027-01-31', { every: 'month', n: 1 }), '2027-02-28');
  assert.equal(addRepeat('2028-01-31', { every: 'month', n: 1 }), '2028-02-29');
  assert.equal(addRepeat('2028-02-29', { every: 'year', n: 1 }), '2029-02-28');
  assert.equal(addRepeat('2026-11-15', { every: 'month', n: 3 }), '2027-02-15');
  assert.equal(addRepeat('pas une date', { every: 'day', n: 1 }), null);
  assert.equal(cleanRepeat({ every: 'siècle' }), null);
  assert.deepEqual(cleanRepeat({ every: 'day', n: 500 }), { every: 'day', n: 99 });
  assert.equal(repeatLabel({ every: 'month', n: 3 }), 'Tous les 3 mois');
});

test('récurrence : terminer reconduit sans arriéré, décoche les sous-tâches', () => {
  const today = new Date(2026, 11, 5);
  const t = { status: 'todo', due: '2026-11-01', repeat: { every: 'week', n: 1 }, desc: '- [x] a\n- [ ] b', completedAt: null };
  const next = setTaskStatus(t, 'done', 1000, today);
  assert.equal(next, '2026-12-06'); // la prochaine occurrence est dans le futur, pas 5 semaines d'arriéré
  assert.equal(t.status, 'todo'); assert.equal(t.completedAt, null); assert.equal(t.desc, '- [ ] a\n- [ ] b');
  const u = { status: 'todo', due: null, repeat: null, desc: '' };
  assert.equal(setTaskStatus(u, 'done', 5, today), null);
  assert.equal(u.status, 'done'); assert.equal(u.completedAt, 5);
  const v = { status: 'todo', due: null, repeat: { every: 'day', n: 1 }, desc: '' };
  assert.equal(setTaskStatus(v, 'done', 5, today), '2026-12-06'); // sans échéance : à partir d'aujourd'hui
});

const mk = () => { const s = createSeed(); s.settings.trashDays = 30; return s; };

test('corbeille : envoi, liens Google retirés, restauration, expiration', () => {
  const s = mk(); const n = { ...s.notes[0], fid: 'F1', fname: 'x.md', fmd5: 'a', fhash: 'b' };
  s.notes[0] = n;
  assert.equal(toTrash(s, 'note', n, 1000), true);
  assert.equal(s.notes.length, 0); assert.equal(s.trash.length, 1); assert.equal(s.trash[0].item.fid, null);
  assert.equal(purgeExpired(s, 1000 + 29 * 86400000), 0);
  assert.equal(restore(s, 0, 5), 'note'); assert.equal(s.notes.length, 1); assert.equal(s.trash.length, 0);
  toTrash(s, 'task', s.tasks[0], 1000);
  assert.equal(purgeExpired(s, 1000 + 31 * 86400000), 1); assert.equal(s.trash.length, 0);
});

test('corbeille désactivée (0 jour) : suppression définitive ; projet disparu : boîte de réception', () => {
  const s = mk(); s.settings.trashDays = 0;
  assert.equal(toTrash(s, 'task', s.tasks[0]), false); assert.equal(s.trash.length, 0);
  const s2 = mk(); const t = s2.tasks[0]; toTrash(s2, 'task', t, 1); s2.projects = [];
  restore(s2, 0); assert.equal(s2.tasks[0].project, null);
});

test('schéma v4 : migration depuis v3, corbeille nettoyée, tâches archivées/récurrentes', () => {
  assert.ok(SCHEMA_VERSION >= 4);
  const old = createSeed(); old.v = 3; delete old.trash;
  const r = loadState(JSON.stringify(old));
  assert.equal(r.state.v, SCHEMA_VERSION); assert.deepEqual(r.state.trash, []); assert.equal(r.state.settings.trashDays, 30);
  const raw = { ...createSeed(), trash: [{ kind: 'note', at: 5, item: { id: 'zz', title: 'T', body: 'b', color: 'bleu?' } }, { kind: 'bad', item: {} }, null] };
  const k = loadState(JSON.stringify(raw)).state;
  assert.equal(k.trash.length, 1); assert.equal(k.trash[0].item.color, 'yellow'); assert.equal(k.trash[0].at, 5);
});

test('tâches archivées : visibles seulement dans « Archivées », hors décompte', () => {
  const s = mk(); const t = s.tasks[0]; t.archived = true;
  const base = { project: 'all', q: '', tag: null, view: 'list' };
  assert.equal(taskVisible(t, { ...base, smart: 'open' }), false);
  assert.equal(taskVisible(t, { ...base, smart: 'archived' }), true);
  assert.equal(taskVisible(t, { ...base, view: 'board', smart: 'open' }), false);
  assert.equal(taskVisible({ ...t, archived: false }, { ...base, smart: 'archived' }), false);
  assert.equal(openTaskCount(s), 0);
});
