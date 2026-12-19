// 0.2.19 : adresses e-mail cliquables (mailto:) ; pièces jointes d'un import .zip refusé retirées tout de suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBody } from '../../src/renderer/js/core/markdown.js';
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
