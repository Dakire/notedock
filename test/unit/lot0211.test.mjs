// 0.2.11 — rappels sur les notes : schéma v11 (migration depuis la v10), échéances communes notes + tâches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadState, SCHEMA_VERSION } from '../../src/renderer/js/core/schema.js';
import { dueAllReminders, reminderName, setReminder } from '../../src/renderer/js/core/remindat.js';

test('schéma v11 : migration depuis la v10, rappels des notes ajoutés et nettoyés, rien d’autre ne change', () => {
  assert.ok(SCHEMA_VERSION >= 11);
  const v10 = { v: 10, settings: { theme: 'dark', hotkeyShow: 'Ctrl+Alt+M' }, tasks: [], projects: [], notes: [
    { id: 'a', title: 'Sans rappel', body: 'x', tags: ['t'] },
    { id: 'b', title: 'Avec', body: '', remindAt: 1765900000000, remindFired: true },
    { id: 'c', title: 'Invalide', body: '', remindAt: 'demain', remindFired: 'oui' },
    { id: 'd', title: 'Négatif', body: '', remindAt: -5 }
  ] };
  const r = loadState(JSON.stringify(v10));
  assert.equal(r.state.v, SCHEMA_VERSION);
  const by = Object.fromEntries(r.state.notes.map(n => [n.id, n]));
  assert.deepEqual([by.a.remindAt, by.a.remindFired], [null, false]);
  assert.deepEqual([by.b.remindAt, by.b.remindFired], [1765900000000, true]);
  assert.deepEqual([by.c.remindAt, by.c.remindFired], [null, false]);
  assert.equal(by.d.remindAt, null);
  assert.equal(by.a.body, 'x'); assert.deepEqual(by.a.tags, ['t']);
  assert.equal(r.state.settings.theme, 'dark'); assert.equal(r.state.settings.hotkeyShow, 'Ctrl+Alt+M');
  // une donnée v11 relue telle quelle reste stable
  const again = loadState(JSON.stringify(r.state));
  assert.deepEqual(again.state.notes, r.state.notes);
  assert.equal(loadState(JSON.stringify({ v: SCHEMA_VERSION + 1 })).newer, true); // version future : lecture seule
});

test('rappels échus : notes et tâches ensemble, triés ; note archivée muette ; périmés (> 24 h) à part', () => {
  const now = Date.UTC(2026, 11, 16, 12);
  const min = 60000;
  const state = {
    tasks: [
      { id: 't1', title: 'Appeler', status: 'todo', remindAt: now - 5 * min, remindFired: false },
      { id: 't2', title: 'Finie', status: 'done', remindAt: now - min, remindFired: false }
    ],
    notes: [
      { id: 'n1', title: '', body: '\n  Acheter du pain\nsuite', remindAt: now - 10 * min, remindFired: false },
      { id: 'n2', title: 'Archivée', body: '', archived: true, remindAt: now - min, remindFired: false },
      { id: 'n3', title: '', body: 'nd1:CHIFFRÉ', locked: true, remindAt: now - 2 * min, remindFired: false },
      { id: 'n4', title: 'Déjà vue', body: '', remindAt: now - min, remindFired: true },
      { id: 'n5', title: 'Futur', body: '', remindAt: now + min, remindFired: false },
      { id: 'n6', title: 'Vieille', body: '', remindAt: now - 2 * 86400000, remindFired: false }
    ]
  };
  const r = dueAllReminders(state, now);
  assert.deepEqual(r.fire.map(x => `${x.kind}:${x.id}:${x.name}`), ['note:n1:Acheter du pain', 'task:t1:Appeler', 'note:n3:Note verrouillée']);
  assert.deepEqual(r.stale.map(x => `${x.kind}:${x.id}`), ['note:n6']);
  assert.equal(reminderName({ title: '', body: '' }, 'note'), '(note sans titre)');
  assert.equal(reminderName({ title: '  ', body: '' }, 'task'), '(sans titre)');
  // report : même fonction pour une note
  const n = { id: 'x', remindAt: 1, remindFired: true };
  setReminder(n, now + min, now);
  assert.deepEqual([n.remindAt, n.remindFired, n.updated], [now + min, false, now]);
});
