// 0.2.1 — fiabilité : un test par bug reproduit (écrit avant le correctif).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as store from '../../src/renderer/js/store.js';
import { createSeed } from '../../src/renderer/js/core/schema.js';
import { sheetGone } from '../../src/renderer/js/core/guards.js';
import { canDetach } from '../../src/renderer/js/core/stickies.js';
import { googleErrorText } from '../../src/renderer/js/core/gerrors.js';
import { mergeGoogleTasks, hashLocal } from '../../src/renderer/js/core/gsync.js';
import { mergeCalendar, eventBody } from '../../src/renderer/js/core/csync.js';
const require = createRequire(import.meta.url);
const { isTrustedSender } = require('../../src/main/security.js');
const { createCalendarApi } = require('../../src/main/google/calendar-api.js');
const { pathToFileURL } = require('url');
const path = require('path');
const os = require('os');

const sleep = ms => new Promise(r => setTimeout(r, ms));

test('store : un save qui REJETTE (IPC refusé) laisse les données à écrire ; le nouvel essai et flush les écrivent', async () => {
  const written = [];
  let fail = true;
  store.init({
    load: async () => ({ text: JSON.stringify(createSeed()), source: 'main' }),
    save: async text => { if (fail) throw new Error("Error invoking remote method 'data:save': Error: Expéditeur non autorisé"); written.push(text); return { ok: true }; }
  });
  await store.load();
  const statuses = [];
  store.onStatus(s => statuses.push(s.kind));
  store.mutate(st => { st.notes[0].title = 'Important'; });
  await sleep(350); // debounce 250 ms -> écriture refusée
  assert.ok(statuses.includes('error'));
  assert.equal(written.length, 0);
  fail = false;
  await store.retryNow();
  assert.equal(written.length, 1, 'avant le correctif : rien n’était réécrit (dirty perdu)');
  assert.match(written[0], /Important/);
  assert.equal(statuses.at(-1), 'saved');
  // flush n'a plus rien à écrire
  await store.flush();
  assert.equal(written.length, 1);
});

test('sécurité : expéditeur IPC reconnu sous Windows quelle que soit la casse du chemin (c:\\ / C:\\)', () => {
  const dir = path.join(os.tmpdir(), 'NoteDock', 'build', 'renderer');
  const url = pathToFileURL(path.join(dir, 'index.html')).href;
  const swapped = url.replace(/[a-z]/gi, c => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase())).replace(/^FILE:/, 'file:');
  assert.ok(isTrustedSender(swapped, dir, 'win32'), 'avant le correctif : toute l’IPC de la page était refusée');
  assert.ok(!isTrustedSender(swapped, dir, 'linux')); // chemins sensibles à la casse ailleurs
  const evil = pathToFileURL(path.join(dir + '-evil', 'index.html')).href;
  assert.ok(!isTrustedSender(evil.toUpperCase().replace(/^FILE:/, 'file:'), dir, 'win32')); // préfixe voisin toujours refusé
});

test('fiche ouverte sur un élément supprimé ailleurs : détectée (la fiche se ferme au lieu de planter)', () => {
  const st = createSeed();
  const n = st.notes[0], t = st.tasks[0], p = st.projects[0];
  assert.equal(sheetGone(st, { type: 'note', id: n.id }), false);
  assert.equal(sheetGone(st, { type: 'task', id: t.id }), false);
  assert.equal(sheetGone(st, { type: 'history', id: n.id }), false);
  assert.equal(sheetGone(st, { type: 'settings' }), false);
  assert.equal(sheetGone(st, { type: 'project' }), false); // création
  st.notes = []; st.tasks = []; st.projects = [];
  assert.equal(sheetGone(st, { type: 'note', id: n.id }), true);
  assert.equal(sheetGone(st, { type: 'history', id: n.id }), true);
  assert.equal(sheetGone(st, { type: 'task', id: t.id }), true);
  assert.equal(sheetGone(st, { type: 'project', id: p.id }), true);
  assert.equal(sheetGone(null, { type: 'note', id: 'x' }), false);
});

test('post-it : une note archivée ne se détache pas (son post-it se ferme)', () => {
  assert.ok(canDetach({ locked: false, archived: false }));
  assert.ok(!canDetach({ locked: false, archived: true }));
});

test('Google : messages d’erreur compréhensibles', () => {
  assert.match(googleErrorText('Google Tasks : connexion impossible (réseau)'), /Pas de connexion/);
  assert.match(googleErrorText('Google Tasks 403 : Request had insufficient authentication scopes.'), /Autorisation manquante/);
  assert.match(googleErrorText('Google Agenda 403 : Google Calendar API has not been used in project 1 before or it is disabled'), /API non activée/);
  assert.match(googleErrorText('invalid_grant'), /reconnectez-vous/);
  assert.match(googleErrorText('Google Drive 503 : backend'), /momentanément indisponible/);
  assert.match(googleErrorText('Google Tasks 429 : Rate Limit Exceeded'), /Limite/);
  assert.equal(googleErrorText('Autre chose'), 'Autre chose');
});

/* Création Google Tasks interrompue : la tâche existe chez Google, mais la réponse n'est jamais arrivée. */
test('Google Tasks : création interrompue -> reliée au passage suivant, ni double local ni double distant', async () => {
  const local = { id: 'tloc', title: 'Payer la facture', desc: '', project: null, status: 'todo', prio: 0, due: '2026-12-20', tags: [], order: 0, created: 1, updated: 1, completedAt: null, gid: null, glist: null, gupdated: null, ghash: null };
  const remote = [{ id: 'G1', title: 'Payer la facture', notes: '', status: 'needsAction', due: '2026-12-20T00:00:00.000Z', updated: '2026-12-16T10:00:00.000Z' }];
  const ops = [];
  const api = {
    lists: async () => [{ id: '@def', title: 'Mes tâches' }], defaultList: async () => ({ id: '@def' }),
    tasks: async () => remote.map(r => ({ ...r })),
    insert: async () => { ops.push('insert'); return { id: 'G2' }; },
    patch: async () => { ops.push('patch'); return {}; }, remove: async () => { ops.push('remove'); },
    insertList: async () => { throw new Error('non'); }, patchList: async () => { throw new Error('non'); }
  };
  const { work, stats } = await mergeGoogleTasks({ projects: [], tasks: [local], gknown: [] }, api, { now: 5 });
  assert.equal(work.tasks.length, 1, 'avant le correctif : la tâche Google était importée en double');
  assert.equal(work.tasks[0].gid, 'G1');
  assert.equal(work.tasks[0].ghash, hashLocal(work.tasks[0]));
  assert.deepEqual(ops, [], 'aucune nouvelle création chez Google');
  assert.equal(stats.relinked, 1);
});

test('Google Tasks : contenu différent = vraie tâche distincte (pas de liaison abusive)', async () => {
  const local = { id: 'tloc', title: 'Payer la facture', desc: 'détail local', project: null, status: 'todo', prio: 0, due: null, tags: [], order: 0, created: 1, updated: 1, completedAt: null, gid: null, glist: null, gupdated: null, ghash: null };
  const api = {
    lists: async () => [{ id: '@def', title: 'Mes tâches' }], defaultList: async () => ({ id: '@def' }),
    tasks: async () => [{ id: 'G1', title: 'Payer la facture', notes: '', status: 'needsAction', updated: '2026-12-16T10:00:00.000Z' }],
    insert: async () => ({ id: 'G2' }), patch: async () => ({}), remove: async () => {}, insertList: async () => ({}), patchList: async () => ({})
  };
  const { work } = await mergeGoogleTasks({ projects: [], tasks: [local], gknown: [] }, api, { now: 5 });
  assert.equal(work.tasks.length, 2);
  assert.deepEqual(work.tasks.map(t => t.gid).sort(), ['G1', 'G2']);
});

test('Google Agenda : création interrompue -> l’événement marqué de la tâche est retrouvé et mis à jour, pas recréé', async () => {
  const events = new Map([['EOLD', { nd: 't1' }]]); const calls = [];
  const api = {
    find: async id => { calls.push('find'); for (const [eid, e] of events) if (e.nd === id) return { id: eid }; return null; },
    insert: async ev => { calls.push('insert'); events.set('ENEW', { nd: ev.extendedProperties.private.nd }); return { id: 'ENEW' }; },
    patch: async () => { calls.push('patch'); }, remove: async id => { calls.push('remove'); events.delete(id); }
  };
  const t = { id: 't1', title: 'SSL', desc: '', due: '2026-12-31', status: 'todo', archived: false, calId: null, calHash: null };
  const r = await mergeCalendar({ tasks: [t], cknown: [] }, api);
  assert.deepEqual(calls, ['find', 'patch']);
  assert.equal(r.work.tasks[0].calId, 'EOLD'); assert.deepEqual(r.work.cknown, ['EOLD']);
  const r2 = await mergeCalendar({ tasks: [{ ...t, id: 't2' }], cknown: [] }, api); // rien à retrouver : création normale
  assert.equal(r2.work.tasks[0].calId, 'ENEW');
});

test('calendar-api : find interroge la propriété privée nd, ignore les annulés et les identifiants exotiques', async () => {
  const seen = [];
  const fetch = async url => { seen.push(url); return { status: 200, ok: true, json: async () => ({ items: [{ id: 'C1', status: 'cancelled' }, { id: 'E9', status: 'confirmed' }] }), headers: { get: () => null } }; };
  const api = createCalendarApi({ fetch, getToken: async () => 'tok' });
  assert.deepEqual(await api.find('abc123'), { id: 'E9' });
  assert.match(decodeURIComponent(seen[0]), /privateExtendedProperty=nd=abc123/);
  assert.equal(await api.find('../x'), null);
  assert.equal(seen.length, 1);
  assert.ok(eventBody({ id: 't', title: 'a', desc: '', due: '2026-01-01' }).extendedProperties.private.nd);
});
