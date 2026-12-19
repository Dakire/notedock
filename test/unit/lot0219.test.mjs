// 0.2.19 : adresses e-mail cliquables (mailto:) ; pièces jointes d'un import .zip refusé retirées tout de suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBody } from '../../src/renderer/js/core/markdown.js';
import { sanitizeSettings } from '../../src/renderer/js/core/schema.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const { writeZip } = require('../../src/main/zip.js');
const { createAttachments } = require('../../src/main/attachments.js');
const { registerIpc } = require('../../src/main/ipc.js');

const link = a => `<a href="mailto:${a}" data-url="mailto:${a}">${a}</a>`;

test('lot0219 markdown : adresse e-mail -> lien mailto:, ponctuation et mise en forme laissées dehors', () => {
  assert.equal(renderBody('Écrire à moi@example.com.'), `<div>Écrire à ${link('moi@example.com')}.</div>`);
  assert.equal(renderBody('**marie.d@ex.org**'), `<div><b>${link('marie.d@ex.org')}</b></div>`);
  assert.equal(renderBody('<x@y.fr>'), `<div>&lt;${link('x@y.fr')}&gt;</div>`);
  // pas d'adresse : rien ne change
  assert.equal(renderBody('pas@mail'), '<div>pas@mail</div>');
  assert.equal(renderBody('`a@b.fr`'), '<div><code>a@b.fr</code></div>');
  // dans une adresse web : un seul lien, celui de l'adresse web
  const h = renderBody('https://a.fr/?x=b@c.fr');
  assert.equal((h.match(/<a /g) || []).length, 1);
  assert.ok(!h.includes('mailto:'));
  // date de sous-tâche intacte à côté
  assert.match(renderBody('- [ ] écrire à nom@dem.fr @2026-12-24'), /mailto:nom@dem\.fr.*📅 24 déc\./);
});

test('lot0219 import .zip refusé : pièces jointes nouvelles retirées tout de suite ; anciennes et citées gardées', async () => {
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nd219-'));
  const rendererDir = path.join(tmp(), 'renderer'), dir = tmp();
  const handlers = {}, mainWin = { webContents: { id: 1 }, isDestroyed: () => false };
  const attachments = createAttachments({ dir, nativeImage: {}, shell: {}, logger: null });
  registerIpc({
    ipcMain: { on() {}, handle: (ch, fn) => { handlers[ch] = fn; } }, rendererDir, logger: { warn() {}, error() {}, info() {} },
    wm: {}, updater: {}, app: {}, shell: {}, Notification: {}, dialog: {}, getWindow: () => mainWin, attachments,
    storage: { MAX_BYTES: 64 * 1024 * 1024, isValid: () => true }
  });
  const ev = { sender: mainWin.webContents, senderFrame: { url: pathToFileURL(path.join(rendererDir, 'index.html')).href } };
  const sha = b => crypto.createHash('sha256').update(b).digest('hex');
  const old = Buffer.from('déjà là'), fresh = Buffer.from('nouveau'), cited = Buffer.from('cité');
  attachments.add('ancien.txt', old); // présent avant l'import
  const zip = writeZip([{ name: 'data.json', data: '{"v":13,"notes":[]}' }, ...[old, fresh, cited].map(b => ({ name: `attachments/${sha(b)}.txt`, data: b }))]);
  const list = () => fs.readdirSync(path.join(dir, 'attachments')).sort();
  assert.equal(handlers['file:drop-zip'](ev, new Uint8Array(zip)).files, 3);
  assert.equal(list().length, 3);
  // refusé : l'état actuel cite `cited` (fichier manquant qu'apportait l'archive) -> gardé
  assert.equal(await handlers['attach:import-refused'](ev, [sha(cited)]), 1);
  assert.deepEqual(list(), [`${sha(old)}.txt`, `${sha(cited)}.txt`].sort());
  // second appel : plus rien à retirer ; liste invalide sans effet
  assert.equal(await handlers['attach:import-refused'](ev, 'x'), 0);
  // accepté : rien n'est retiré, même par un refus qui suivrait
  handlers['file:drop-zip'](ev, new Uint8Array(zip));
  assert.equal(await handlers['attach:import-kept'](ev), true);
  assert.equal(await handlers['attach:import-refused'](ev, []), 0);
  assert.equal(list().length, 3);
});

test('lot0219 liens : renommer une note réécrit les [[liens]] qui la visent (notes et tâches), sans toucher au reste', async () => {
  const { retitleLinks } = await import('../../src/renderer/js/core/links.js');
  const n = (id, title, body, extra = {}) => ({ id, title, body, locked: false, ...extra });
  const st = {
    notes: [
      n('a', 'Réunion lundi', 'corps'),
      n('b', 'Compte rendu', 'Voir [[reunion LUNDI]] et [[Autre]] ; encore [[Réunion lundi]].'),
      n('c', 'Coffre', 'nd1:chiffré [[Réunion lundi]]', { locked: true }),
      n('d', 'Sans lien', 'rien')
    ],
    tasks: [{ id: 't', desc: '- [ ] relire [[Réunion lundi]]' }, { id: 'u', desc: '' }]
  };
  const out = retitleLinks(st, 'a', 'Réunion lundi', 'Réunion mardi');
  assert.deepEqual(out, [
    { kind: 'note', id: 'b', text: 'Voir [[Réunion mardi]] et [[Autre]] ; encore [[Réunion mardi]].' },
    { kind: 'task', id: 't', text: '- [ ] relire [[Réunion mardi]]' }
  ]);
  // même clé (casse, accents), titre vide, ou autre note portant encore l'ancien titre : rien
  assert.deepEqual(retitleLinks(st, 'a', 'Réunion lundi', 'REUNION lundi'), []);
  assert.deepEqual(retitleLinks(st, 'a', 'Réunion lundi', '   '), []);
  assert.deepEqual(retitleLinks(st, 'a', '', 'X'), []);
  const twin = { ...st, notes: [...st.notes, n('e', 'réunion lundi', '')] };
  assert.deepEqual(retitleLinks(twin, 'a', 'Réunion lundi', 'Réunion mardi'), []);
  // crochets / retours à la ligne du nouveau titre neutralisés
  assert.equal(retitleLinks(st, 'a', 'Réunion lundi', 'Bilan [final]\n')[0].text, 'Voir [[Bilan  final]] et [[Autre]] ; encore [[Bilan  final]].');
});

test('lot0219 ménage des pièces jointes : celles que citent les sauvegardes gardées ne sont pas effacées', async () => {
  const { createStorage } = require('../../src/main/storage.js');
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nd219g-'));
  const dir = tmp(), rendererDir = path.join(tmp(), 'renderer');
  const storage = createStorage(dir, { logger: { warn() {}, error() {}, info() {} } });
  const attachments = createAttachments({ dir, nativeImage: {}, shell: {}, logger: null });
  const handlers = {}, mainWin = { webContents: { id: 1 }, isDestroyed: () => false };
  registerIpc({
    ipcMain: { on() {}, handle: (ch, fn) => { handlers[ch] = fn; } }, rendererDir, logger: { warn() {}, error() {}, info() {} },
    wm: {}, updater: {}, app: {}, shell: {}, Notification: {}, dialog: {}, getWindow: () => mainWin, attachments, storage
  });
  const ev = { sender: mainWin.webContents, senderFrame: { url: pathToFileURL(path.join(rendererDir, 'index.html')).href } };
  const inBackup = attachments.add('ancienne.txt', Buffer.from('dans une sauvegarde'));
  const orphan = attachments.add('orpheline.txt', Buffer.from('citée nulle part'));
  const current = attachments.add('actuelle.txt', Buffer.from('citée maintenant'));
  // sauvegarde quotidienne (compacte) et copie « avant restauration » (indentée) qui citent `inBackup`
  fs.mkdirSync(path.join(dir, 'backups'), { recursive: true });
  const st = { v: 13, notes: [{ id: 'n1', files: [{ id: inBackup.id, name: 'ancienne.txt' }] }], tasks: [] };
  fs.writeFileSync(path.join(dir, 'backups', 'data-2026-12-01.json'), JSON.stringify(st));
  fs.writeFileSync(path.join(dir, 'backups', 'avant-restauration-20261201-100000.json'), JSON.stringify(st, null, 2));
  assert.deepEqual(await storage.attachmentsInBackups(), [inBackup.id]);
  // vieillir les fichiers au-delà de la période de grâce
  const old = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  for (const f of fs.readdirSync(path.join(dir, 'attachments'))) fs.utimesSync(path.join(dir, 'attachments', f), old, old);
  assert.equal(await handlers['attach:gc'](ev, [current.id]), 1);
  const left = fs.readdirSync(path.join(dir, 'attachments')).map(f => f.split('.')[0]).sort();
  assert.deepEqual(left, [inBackup.id, current.id].sort());
  assert.ok(!left.includes(orphan.id));
  assert.equal(await handlers['attach:gc'](ev, 'pas une liste'), 0);
});

test('lot0219 agenda : rappel le jour de l’échéance -> événement de 30 min à cette heure ; passage journée entière <-> heure', async () => {
  const { eventBody, hashEvent, mergeCalendar } = await import('../../src/renderer/js/core/csync.js');
  const { createCalendarApi } = require('../../src/main/google/calendar-api.js');
  const at = new Date(2026, 11, 24, 9, 45).getTime(); // 24 déc. 2026, 9 h 45 (heure locale)
  const task = (o = {}) => ({ id: 't1', title: 'Appel', desc: '', due: '2026-12-24', status: 'todo', archived: false, calId: null, calHash: null, remindAt: null, ...o });
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const ev = eventBody(task({ remindAt: at }));
  assert.deepEqual(ev.start, { dateTime: '2026-12-24T09:45:00', timeZone: tz });
  assert.deepEqual(ev.end, { dateTime: '2026-12-24T10:15:00', timeZone: tz });
  // rappel un autre jour (ou aucun) : journée entière, empreinte identique à celle d'avant la 0.2.19
  assert.deepEqual(eventBody(task({ remindAt: at + 86400000 })).start, { date: '2026-12-24' });
  assert.equal(hashEvent(task()), JSON.stringify(['Appel', '', '2026-12-24']));
  // le processus principal valide l'heure et le fuseau ; jamais de mélange date / heure
  const sent = [];
  const api = createCalendarApi({ getToken: async () => 'tok', fetch: async (url, o) => { sent.push(JSON.parse(o.body || 'null')); return new Response(JSON.stringify({ id: 'E1' }), { status: 200, headers: { 'content-type': 'application/json' } }); }, retries: 0 });
  await api.insert(ev);
  assert.deepEqual(sent[0].start, ev.start);
  for (const bad of [{ ...ev, start: { dateTime: '2026-12-24 09:45', timeZone: tz } }, { ...ev, start: { dateTime: '2026-12-24T09:45:00', timeZone: 'x"/../' } }, { ...ev, end: { date: '2026-12-25' } }]) {
    await assert.rejects(api.insert(bad), /invalide/);
  }
  // journée entière -> heure précise : l'événement est retiré puis recréé (pas de modification qui garderait « date »)
  const calls = [], events = new Map(); let n = 0;
  const fake = { insert: async e => { calls.push('insert'); const id = `E${++n}`; events.set(id, e); return { id }; }, patch: async (id, e) => { calls.push('patch'); events.set(id, e); }, remove: async id => { calls.push('remove'); events.delete(id); } };
  let r = await mergeCalendar({ tasks: [task()], cknown: [] }, fake);
  r = await mergeCalendar({ tasks: [{ ...r.work.tasks[0], remindAt: at }], cknown: r.work.cknown }, fake);
  assert.deepEqual(calls, ['insert', 'remove', 'insert']);
  assert.equal(events.size, 1);
  assert.deepEqual([...events.values()][0].start.dateTime, '2026-12-24T09:45:00');
  // heure déplacée le même jour : simple modification
  r = await mergeCalendar({ tasks: [{ ...r.work.tasks[0], remindAt: at + 3600000 }], cknown: r.work.cknown }, fake);
  assert.deepEqual(calls.slice(3), ['patch']);
  // retour en journée entière : retiré puis recréé
  await mergeCalendar({ tasks: [{ ...r.work.tasks[0], remindAt: null }], cknown: r.work.cknown }, fake);
  assert.deepEqual(calls.slice(4), ['remove', 'insert']);
  assert.deepEqual([...events.values()][0].start, { date: '2026-12-24' });
});

test('lot0219 réglage displayAt : point plausible arrondi, sinon null (anciens fichiers : null)', () => {
  assert.equal(sanitizeSettings({}).displayAt, null);
  assert.deepEqual(sanitizeSettings({ displayAt: { x: 2240.4, y: 540 } }).displayAt, { x: 2240, y: 540 });
  for (const bad of [{ x: 'a', y: 1 }, { x: 1 }, [1, 2], 5, { x: Infinity, y: 0 }, { x: 1e9, y: 0 }]) assert.equal(sanitizeSettings({ displayAt: bad }).displayAt, null);
});
