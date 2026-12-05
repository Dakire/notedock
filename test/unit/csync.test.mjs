import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mergeCalendar, applyCalendar, eventBody, wantsEvent, hashEvent, runCalendarSync } from '../../src/renderer/js/core/csync.js';
const { createCalendarApi } = createRequire(import.meta.url)('../../src/main/google/calendar-api.js');

const task = (o = {}) => ({ id: 't1', title: 'Renouveler SSL', desc: 'détails', due: '2026-12-31', status: 'todo', archived: false, calId: null, calHash: null, ...o });
const fakeApi = () => {
  const events = new Map(); let n = 0; const calls = [];
  const gone = id => { const e = new Error('Google Agenda 410 : Resource has been deleted'); e.id = id; return e; };
  return { events, calls,
    insert: async ev => { calls.push('insert'); const id = `E${++n}`; events.set(id, ev); return { id }; },
    patch: async (id, ev) => { calls.push('patch'); if (!events.has(id)) throw gone(id); events.set(id, ev); },
    remove: async id => { calls.push('remove'); if (!events.has(id)) throw gone(id); events.delete(id); } };
};

test('agenda : événement journée entière, fin exclusive, disponible, sans notification', () => {
  const ev = eventBody(task({ due: '2026-12-31' }));
  assert.deepEqual(ev.start, { date: '2026-12-31' }); assert.deepEqual(ev.end, { date: '2027-01-01' });
  assert.equal(ev.transparency, 'transparent'); assert.equal(ev.reminders.useDefault, false); assert.equal(ev.extendedProperties.private.nd, 't1');
  assert.equal(wantsEvent(task()), true);
  for (const o of [{ due: null }, { status: 'done' }, { archived: true }]) assert.equal(wantsEvent(task(o)), false);
  assert.equal(wantsEvent(task(), false), false);
});

test('agenda : création, modification, retrait à la fin de la tâche, recréation si supprimé dans Agenda', async () => {
  const api = fakeApi();
  let r = await mergeCalendar({ tasks: [task()], cknown: [] }, api);
  assert.equal(r.stats.created, 1); const [t] = r.work.tasks; assert.equal(t.calId, 'E1'); assert.deepEqual(r.work.cknown, ['E1']);
  r = await mergeCalendar({ tasks: [t], cknown: r.work.cknown }, api); assert.deepEqual(api.calls, ['insert']); // rien à faire : aucun appel
  const moved = { ...t, due: '2027-01-05' };
  r = await mergeCalendar({ tasks: [moved], cknown: ['E1'] }, api); assert.equal(r.stats.updated, 1);
  assert.deepEqual(api.events.get('E1').start, { date: '2027-01-05' });
  api.events.delete('E1'); // l'utilisateur supprime l'événement dans Agenda
  r = await mergeCalendar({ tasks: [r.work.tasks[0]], cknown: ['E1'] }, api); assert.equal(r.stats.created, 0); // tâche inchangée : aucun appel, l'événement n'est pas relu
  r = await mergeCalendar({ tasks: [{ ...r.work.tasks[0], due: '2027-02-01' }], cknown: ['E1'] }, api); // la tâche change : le patch échoue (410) -> recréation assert.equal(r.work.tasks[0].calId, 'E2'); assert.deepEqual(r.work.cknown, ['E2']);
  const done = { ...r.work.tasks[0], status: 'done' };
  r = await mergeCalendar({ tasks: [done], cknown: ['E2'] }, api);
  assert.equal(api.events.size, 0); assert.equal(r.work.tasks[0].calId, null); assert.deepEqual(r.work.cknown, []);
});

test('agenda : tâche supprimée = événement orphelin retiré ; désactivation retire tout ; échec conservé pour le prochain passage', async () => {
  const api = fakeApi();
  let r = await mergeCalendar({ tasks: [task(), task({ id: 't2', title: 'B' })], cknown: [] }, api);
  const ids = r.work.cknown;
  r = await mergeCalendar({ tasks: [r.work.tasks[1]], cknown: ids }, api); // t1 disparue
  assert.equal(api.events.size, 1); assert.equal(r.work.cknown.length, 1);
  r = await mergeCalendar({ tasks: r.work.tasks, cknown: r.work.cknown }, api, { enabled: false });
  assert.equal(api.events.size, 0); assert.equal(r.work.tasks[0].calId, null);
  const bad = { ...fakeApi(), remove: async () => { throw new Error('Google Agenda 503 : indisponible'); } };
  const seeded = await mergeCalendar({ tasks: [task()], cknown: [] }, bad);
  const failed = await mergeCalendar({ tasks: [seeded.work.tasks[0]], cknown: seeded.work.cknown }, bad, { enabled: false });
  assert.equal(failed.stats.errors.length, 1); assert.ok(failed.work.tasks[0].calId); assert.equal(failed.work.cknown.length, 1);
});

test('agenda : application sur l’état vivant sans écraser les modifications', async () => {
  const live = { tasks: [task({ title: 'Modifié pendant la synchro' })], cknown: [] };
  const store = { get: () => live, mutate: fn => fn(live) };
  const api = fakeApi();
  await runCalendarSync(store, api);
  assert.equal(live.tasks[0].calId, 'E1'); assert.deepEqual(live.cknown, ['E1']); assert.equal(live.tasks[0].title, 'Modifié pendant la synchro');
  applyCalendar(live, { tasks: [{ id: 'inconnue', calId: 'X', calHash: 'h' }], cknown: ['E1', 'X'] }); // tâche disparue : ignorée
  assert.equal(live.tasks.length, 1); assert.equal(hashEvent(live.tasks[0]).includes('Modifié'), true);
});

test('calendar-api : requêtes, corps filtré, identifiants et dates validés', async () => {
  const seen = [];
  const fetch = async (url, o) => { seen.push({ url, method: o.method, body: o.body && JSON.parse(o.body) }); return { status: o.method === 'DELETE' ? 204 : 200, ok: true, json: async () => ({ id: 'EV1' }), headers: { get: () => null } }; };
  const api = createCalendarApi({ fetch, getToken: async () => 'tok' });
  const ev = { ...eventBody(task()), conferenceData: { evil: 1 }, attendees: [{ email: 'x@y.z' }] };
  assert.equal((await api.insert(ev)).id, 'EV1');
  await api.patch('EV1', ev); await api.remove('EV1');
  assert.equal(seen[0].url, 'https://www.googleapis.com/calendar/v3/calendars/primary/events'); assert.equal(seen[0].method, 'POST');
  assert.equal(seen[1].url.endsWith('/events/EV1'), true); assert.equal(seen[2].method, 'DELETE');
  assert.equal('attendees' in seen[0].body, false); assert.equal('conferenceData' in seen[0].body, false);
  await assert.rejects(() => api.remove('../calendars'), /invalide/);
  await assert.rejects(() => api.insert({ ...ev, start: { date: 'demain' } }), /invalide/);
  await assert.rejects(() => api.insert(null), /invalide/);
});
