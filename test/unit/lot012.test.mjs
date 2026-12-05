import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN, instantiate, cleanTemplate, fill, fromNote, fromTask } from '../../src/renderer/js/core/templates.js';
import { dueReminders, snoozeAt, toLocalInput, fromLocalInput, setReminder } from '../../src/renderer/js/core/remindat.js';
import { setTaskStatus } from '../../src/renderer/js/core/repeat.js';
import { loadState, createSeed, SCHEMA_VERSION } from '../../src/renderer/js/core/schema.js';

test('modèles : date du jour, instanciation, nettoyage', () => {
  const d = new Date(2026, 11, 5);
  assert.equal(fill('Réunion {{date}}', d), 'Réunion 05/12/2026');
  const f = instantiate(BUILTIN.find(t => t.id === 'b-meeting'), d);
  assert.equal(f.title, 'Réunion 05/12/2026'); assert.deepEqual(f.tags, ['réunion']);
  assert.equal(instantiate(BUILTIN.find(t => t.id === 'b-weekly')).repeat.every, 'week');
  assert.equal(cleanTemplate({ kind: 'x', name: 'a' }), null);
  assert.equal(cleanTemplate({ kind: 'note', name: '  ' }), null);
  const c = cleanTemplate({ kind: 'note', name: 'N', color: 'rouge', tags: ['A', 'a', 3] });
  assert.equal(c.color, 'yellow'); assert.deepEqual(c.tags, ['a']);
  assert.equal(fromNote({ title: '', body: 'x', color: 'blue', tags: [] }).name, 'Modèle de note');
  assert.equal(fromTask({ title: 'T', desc: '- [ ] a', tags: [], prio: 2, repeat: null }).prio, 2);
});

test('rappels : échus, périmés, déjà notifiés, terminés', () => {
  const now = 10 * 86400000;
  const mk = (o) => ({ status: 'todo', archived: false, remindFired: false, ...o });
  const tasks = [mk({ id: 'a', remindAt: now - 1000 }), mk({ id: 'b', remindAt: now + 5000 }), mk({ id: 'c', remindAt: now - 2 * 86400000 }),
    mk({ id: 'd', remindAt: now - 10, remindFired: true }), mk({ id: 'e', remindAt: now - 10, status: 'done' }), mk({ id: 'f', remindAt: now - 10, archived: true }), mk({ id: 'g', remindAt: null })];
  const { fire, stale } = dueReminders(tasks, now);
  assert.deepEqual(fire.map(t => t.id), ['a']); assert.deepEqual(stale.map(t => t.id), ['c']);
});

test('rappels : report et champs locaux', () => {
  const now = new Date(2026, 11, 5, 14, 30).getTime();
  assert.equal(snoozeAt('10m', now), now + 600000); assert.equal(snoozeAt('1h', now), now + 3600000);
  assert.equal(new Date(snoozeAt('tomorrow', now)).getDate(), 6); assert.equal(new Date(snoozeAt('tomorrow', now)).getHours(), 9);
  assert.equal(toLocalInput(now), '2026-12-05T14:30'); assert.equal(fromLocalInput('2026-12-05T14:30'), now);
  assert.equal(fromLocalInput(''), null); assert.equal(fromLocalInput('nimporte quoi'), null);
  const t = { remindAt: 1, remindFired: true }; setReminder(t, now, 7);
  assert.deepEqual([t.remindAt, t.remindFired, t.updated], [now, false, 7]);
});

test('tâche récurrente : le rappel suit l’échéance', () => {
  const today = new Date(2026, 11, 5);
  const at = new Date(2026, 11, 5, 9, 0).getTime();
  const t = { status: 'todo', due: '2026-12-05', repeat: { every: 'week', n: 1 }, desc: '', remindAt: at, remindFired: true };
  setTaskStatus(t, 'done', 1, today);
  assert.equal(t.due, '2026-12-12'); assert.equal(t.remindFired, false);
  assert.equal(toLocalInput(t.remindAt), '2026-12-12T09:00');
});

test('schéma v5 : migration depuis v4', () => {
  assert.ok(SCHEMA_VERSION >= 5);
  const old = createSeed(); old.v = 4; delete old.templates; delete old.tasks[0].remindAt;
  const r = loadState(JSON.stringify(old)).state;
  assert.equal(r.v, SCHEMA_VERSION); assert.deepEqual(r.templates, []); assert.equal(r.tasks[0].remindAt, null); assert.equal(r.tasks[0].remindFired, false);
  const raw = { ...createSeed(), templates: [{ kind: 'task', name: 'Ok', body: 'b' }, { kind: 'zzz', name: 'bad' }, null] };
  assert.equal(loadState(JSON.stringify(raw)).state.templates.length, 1);
});
