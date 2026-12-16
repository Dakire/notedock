// 0.2.7 — fichiers déposés sur le panneau : classement, conversion, archive lue par le processus principal.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { fileKind, jsonKind, noteFromText, dropSummary } from '../../src/renderer/js/core/dropfile.js';
import { LIMITS } from '../../src/renderer/js/core/schema.js';

const require = createRequire(import.meta.url);
const { writeZip } = require('../../src/main/zip.js');
const { createAttachments } = require('../../src/main/attachments.js');
const { registerIpc } = require('../../src/main/ipc.js');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nd27-'));

test('fichiers déposés : type d’après le nom ; contenu .json (sauvegarde, Keep, autre)', () => {
  assert.equal(fileKind('Notes.MD'), 'text'); assert.equal(fileKind('a.markdown'), 'text'); assert.equal(fileKind('a.txt'), 'text');
  assert.equal(fileKind('x.json'), 'json'); assert.equal(fileKind('Takeout.ZIP'), 'zip');
  for (const n of ['a.exe', 'a.pdf', 'sans-extension', '', null, 'md']) assert.equal(fileKind(n), null, String(n));
  assert.equal(jsonKind(JSON.stringify({ v: 10, notes: [], tasks: [] })), 'backup');
  assert.equal(jsonKind(JSON.stringify({ textContent: 'x', title: 'y' })), 'keep');
  assert.equal(jsonKind(JSON.stringify({ title: 'y', listContent: [] })), 'keep');
  assert.equal(jsonKind(JSON.stringify({ title: 'y', userEditedTimestampUsec: 1 })), 'keep');
  for (const t of ['{pas du json', '[]', 'null', '42', JSON.stringify({ title: 'seul' }), JSON.stringify({ v: '10', notes: [] })]) assert.equal(jsonKind(t), null, t);
});

test('note depuis un fichier texte : titre « # » ou nom du fichier, BOM et fins de ligne Windows, troncature signalée', () => {
  assert.deepEqual(noteFromText('courses.md', '\uFEFF# Liste\r\n\r\n- [ ] lait\r\n'), { title: 'Liste', body: '- [ ] lait\n', truncated: false });
  assert.deepEqual(noteFromText('Mon fichier.txt', 'texte\n# pas un titre'), { title: 'Mon fichier', body: 'texte\n# pas un titre', truncated: false });
  assert.deepEqual(noteFromText('a.b.md', ''), { title: 'a.b', body: '', truncated: false });
  const long = noteFromText('l.txt', 'x'.repeat(LIMITS.text + 5));
  assert.equal(long.body.length, LIMITS.text); assert.equal(long.truncated, true);
  assert.equal(noteFromText(`${'t'.repeat(400)}.md`, '').title.length, LIMITS.title);
});

test('résumé d’un dépôt', () => {
  assert.equal(dropSummary({ notes: 2, keep: 5, keepSkipped: 1, ignored: 1 }), '2 notes créées · 5 notes Keep importées · 1 déjà présente · 1 fichier ignoré');
  assert.equal(dropSummary({ notes: 1, truncated: 1 }), '1 note créée · 1 note tronquée (trop longue)');
  assert.equal(dropSummary({}), 'Rien à importer');
});

test('ipc file:drop-zip : octets seulement, taille bornée ; sauvegarde NoteDock (pièces jointes ajoutées) ou export Keep', async () => {
  const rendererDir = path.join(tmp(), 'renderer');
  const handlers = {};
  const mainWin = { webContents: { id: 1 }, isDestroyed: () => false };
  const attachments = createAttachments({ dir: tmp(), nativeImage: {}, shell: {}, logger: null });
  registerIpc({
    ipcMain: { on() {}, handle: (ch, fn) => { handlers[ch] = fn; } }, rendererDir, logger: { warn() {}, error() {}, info() {} },
    wm: {}, updater: {}, app: {}, shell: {}, Notification: {}, dialog: {}, getWindow: () => mainWin, attachments,
    storage: { MAX_BYTES: 64 * 1024 * 1024, isValid: () => true }
  });
  const good = { sender: mainWin.webContents, senderFrame: { url: pathToFileURL(path.join(rendererDir, 'index.html')).href } };
  const evil = { sender: mainWin.webContents, senderFrame: { url: 'https://evil.example/' } };
  const drop = b => handlers['file:drop-zip'](good, b);
  assert.throws(() => handlers['file:drop-zip'](evil, new Uint8Array(4)), /non autorisé/);
  for (const bad of ['C:\\Windows\\win.ini', null, [1, 2], new Uint8Array(0), { length: 5 }]) assert.throws(() => drop(bad), /volumineuse/, String(bad));
  // Sauvegarde : data.json + une pièce jointe valide + un fichier hors motif (ignoré)
  const content = Buffer.from('pièce');
  const id = require('crypto').createHash('sha256').update(content).digest('hex');
  const backup = writeZip([{ name: 'data.json', data: '{"v":10,"notes":[]}' }, { name: `attachments/${id}.txt`, data: content }, { name: 'attachments/../../evil.txt', data: 'x' }].filter(e => !e.name.includes('..')));
  const r = drop(new Uint8Array(backup));
  assert.deepEqual({ ...r, data: JSON.parse(r.data) }, { data: { v: 10, notes: [] }, keep: [], files: 1, failed: 0 });
  assert.equal((await attachments.collect([id])).files.length, 1);
  // Keep (Takeout) : les .json du dossier Keep
  const keep = writeZip([{ name: 'Takeout/Keep/a.json', data: '{"title":"A","textContent":"x"}' }, { name: 'Takeout/Keep/a.html', data: '<p>' }, { name: 'Takeout/autre/b.json', data: '{}' }]);
  assert.deepEqual(drop(new Uint8Array(keep)), { data: null, keep: ['{"title":"A","textContent":"x"}'], files: 0, failed: 0 });
  assert.deepEqual(drop(new Uint8Array(writeZip([{ name: 'rien.txt', data: 'x' }]))), { data: null, keep: [], files: 0, failed: 0 });
  assert.throws(() => drop(new Uint8Array([1, 2, 3, 4])), /ZIP/);
});
