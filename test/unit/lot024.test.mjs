// 0.2.4 — sauvegardes (liste, restauration), export .zip avec pièces jointes, raccourcis globaux personnalisables.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { validHotkey, hotkeyFromEvent, hotkeyConflict, hotkeyLabel, HOTKEY_DEFAULTS } from '../../src/renderer/js/core/keys.js';
import { loadState, SCHEMA_VERSION, DEFAULT_SETTINGS } from '../../src/renderer/js/core/schema.js';
import { resetPatch, defaultLabel } from '../../src/renderer/js/core/settingsmeta.js';

const require = createRequire(import.meta.url);
const hk = require('../../src/main/hotkeys.js');
const { writeZip, readZip, crc32 } = require('../../src/main/zip.js');
const { createStorage } = require('../../src/main/storage.js');
const { createAttachments } = require('../../src/main/attachments.js');
const { registerIpc } = require('../../src/main/ipc.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nd24-'));
const ev = (key, o = {}) => ({ key, code: o.code || '', ctrlKey: !!o.ctrl, altKey: !!o.alt, shiftKey: !!o.shift, metaKey: !!o.meta });

/* ---------- Raccourcis globaux ---------- */
test('raccourcis globaux : même règle de validation côté page et côté processus principal', () => {
  const cases = {
    '': true, 'Ctrl+Alt+N': true, 'Ctrl+Shift+K': true, 'Alt+Shift+1': true, 'Ctrl+Alt+Space': true, 'Ctrl+F5': true, 'Alt+F12': true,
    'Ctrl+N': false, 'Alt+K': false, 'Shift+K': false, 'Shift+F5': false, F5: false, K: false, 'Ctrl+Alt+F13': false, 'Alt+Ctrl+N': false,
    'Ctrl+Alt+n': false, 'Ctrl+Alt+Delete': false, 'CommandOrControl+Alt+N': false, 'Ctrl+Alt+N+': false, 'Ctrl+Alt+NN': false
  };
  for (const [h, ok] of Object.entries(cases)) {
    assert.equal(validHotkey(h), ok, `page : ${h}`);
    assert.equal(hk.validHotkey(h), ok, `main : ${h}`);
  }
  for (const v of [null, undefined, 42, {}, ['Ctrl+Alt+N']]) { assert.equal(validHotkey(v), false); assert.equal(hk.validHotkey(v), false); }
  assert.deepEqual({ ...hk.HOTKEY_DEFAULTS }, { show: HOTKEY_DEFAULTS.hotkeyShow, quick: HOTKEY_DEFAULTS.hotkeyQuick });
  assert.equal(hk.toAccelerator('Ctrl+Alt+N'), 'CommandOrControl+Alt+N');
  assert.equal(hk.toAccelerator('Alt+Shift+K'), 'Alt+Shift+K');
});

test('raccourcis globaux : saisie au clavier (AltGr, AZERTY, pavé numérique, touches seules refusées)', () => {
  assert.equal(hotkeyFromEvent(ev('Control', { ctrl: true })), null);
  assert.equal(hotkeyFromEvent(ev('Shift', { ctrl: true, shift: true })), null);
  assert.deepEqual(hotkeyFromEvent(ev('k', { ctrl: true, alt: true, code: 'KeyK' })), { hotkey: 'Ctrl+Alt+K' });
  assert.deepEqual(hotkeyFromEvent(ev('€', { ctrl: true, alt: true, code: 'KeyE' })), { hotkey: 'Ctrl+Alt+E' }); // AltGr+E
  assert.deepEqual(hotkeyFromEvent(ev('&', { ctrl: true, shift: true, code: 'Digit1' })), { hotkey: 'Ctrl+Shift+1' }); // AZERTY
  assert.deepEqual(hotkeyFromEvent(ev('3', { alt: true, shift: true, code: 'Numpad3' })), { hotkey: 'Alt+Shift+3' });
  assert.deepEqual(hotkeyFromEvent(ev(' ', { ctrl: true, alt: true, code: 'Space' })), { hotkey: 'Ctrl+Alt+Space' });
  assert.deepEqual(hotkeyFromEvent(ev('F8', { ctrl: true, code: 'F8' })), { hotkey: 'Ctrl+F8' });
  assert.deepEqual(hotkeyFromEvent(ev('K', { meta: true, alt: true, code: 'KeyK' })), { hotkey: 'Ctrl+Alt+K' }); // Cmd = Ctrl
  assert.ok(hotkeyFromEvent(ev('k', { ctrl: true, code: 'KeyK' })).error, 'un seul modificateur');
  assert.ok(hotkeyFromEvent(ev('F8', { code: 'F8' })).error, 'F8 seul');
  assert.ok(hotkeyFromEvent(ev('Enter', { ctrl: true, alt: true, code: 'Enter' })).error, 'touche non prise en charge');
});

test('raccourcis globaux : conflits (l’autre raccourci global, un raccourci du panneau) et libellés', () => {
  const s = { ...DEFAULT_SETTINGS };
  assert.match(hotkeyConflict('Ctrl+Alt+Q', 'hotkeyShow', s), /Capture rapide/);
  assert.equal(hotkeyConflict('Ctrl+Alt+N', 'hotkeyShow', s), ''); // sa propre valeur
  assert.match(hotkeyConflict('Ctrl+Shift+Z', 'hotkeyQuick', s), /dans NoteDock.*Rétablir/);
  assert.equal(hotkeyConflict('Ctrl+Alt+K', 'hotkeyQuick', s), '');
  assert.equal(hotkeyConflict('', 'hotkeyQuick', { ...s, hotkeyShow: '' }), '');
  assert.equal(hotkeyLabel('Ctrl+Shift+Space'), 'Ctrl+Maj+Espace');
  assert.equal(hotkeyLabel(''), 'Désactivé');
  assert.equal(defaultLabel('hotkeyShow'), 'Ctrl+Alt+N');
  assert.deepEqual(resetPatch({ ...s, hotkeyShow: 'Ctrl+Alt+K', hotkeyQuick: '' }, 'shortcuts'), { hotkeyShow: 'Ctrl+Alt+N', hotkeyQuick: 'Ctrl+Alt+Q' });
});

test('raccourcis globaux : enregistrement (anciens libérés, désactivé, identique, refusé par le système)', () => {
  const reg = new Map(), taken = new Set(['CommandOrControl+Alt+T']), freed = [];
  const globalShortcut = {
    register: (a, fn) => { if (taken.has(a) || reg.has(a)) return false; reg.set(a, fn); return true; },
    unregister: a => { freed.push(a); reg.delete(a); }
  };
  const calls = [];
  const h = hk.createHotkeys({ globalShortcut, logger: { warn() {} }, actions: { show: () => calls.push('show'), quick: () => calls.push('quick') } });
  assert.deepEqual(h.apply({ show: 'Ctrl+Alt+N', quick: 'Ctrl+Alt+Q' }), { show: 'ok', quick: 'ok' });
  reg.get('CommandOrControl+Alt+N')(); reg.get('CommandOrControl+Alt+Q')();
  assert.deepEqual(calls, ['show', 'quick']);
  assert.deepEqual(h.apply({ show: 'Ctrl+Alt+T', quick: '' }), { show: 'taken', quick: 'off' });
  assert.deepEqual(freed.sort(), ['CommandOrControl+Alt+N', 'CommandOrControl+Alt+Q']);
  assert.equal(reg.size, 0);
  assert.deepEqual(h.apply({ show: 'Ctrl+Alt+K', quick: 'Ctrl+Alt+K' }), { show: 'ok', quick: 'same' });
  assert.deepEqual([...reg.keys()], ['CommandOrControl+Alt+K']);
  // Réglages lus au démarrage : valeurs invalides ou absentes -> défauts ; '' (désactivé) respecté.
  assert.deepEqual(h.fromSettings({ hotkeyShow: 'Ctrl+N', hotkeyQuick: '' }), { show: 'Ctrl+Alt+N', quick: '' });
  assert.deepEqual(h.fromSettings(undefined), { show: 'Ctrl+Alt+N', quick: 'Ctrl+Alt+Q' });
});

test('schéma v10 : migration depuis la v9, raccourcis ajoutés et nettoyés', () => {
  assert.ok(SCHEMA_VERSION >= 10);
  const v9 = { v: 9, settings: { theme: 'dark' }, notes: [], tasks: [], projects: [] };
  const r = loadState(JSON.stringify(v9));
  assert.equal(r.state.v, SCHEMA_VERSION); // migrations enchaînées jusqu'à la version courante
  assert.equal(r.state.settings.theme, 'dark');
  assert.equal(r.state.settings.hotkeyShow, 'Ctrl+Alt+N'); assert.equal(r.state.settings.hotkeyQuick, 'Ctrl+Alt+Q');
  const bad = loadState(JSON.stringify({ v: 10, settings: { hotkeyShow: 'Ctrl+N', hotkeyQuick: '' }, notes: [], tasks: [], projects: [] }));
  assert.equal(bad.state.settings.hotkeyShow, 'Ctrl+Alt+N');
  assert.equal(bad.state.settings.hotkeyQuick, '');
});

/* ---------- ZIP ---------- */
test('zip : écriture « stored » relue à l’identique, CRC-32 standard, noms dangereux et doublons refusés', () => {
  assert.equal(crc32(Buffer.from('123456789')).toString(16), 'cbf43926');
  const img = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const z = writeZip([{ name: 'data.json', data: '{"v":10}' }, { name: 'attachments/é.png', data: img }, { name: 'vide.txt', data: Buffer.alloc(0) }]);
  const back = readZip(z);
  assert.deepEqual(back.map(e => e.name), ['data.json', 'attachments/é.png', 'vide.txt']);
  assert.equal(back[0].data.toString(), '{"v":10}'); assert.deepEqual(back[1].data, img);
  for (const n of ['../x', 'a/../b', '/abs', 'C:x', 'a\\b', '', 'x'.repeat(201)]) assert.throws(() => writeZip([{ name: n, data: '1' }]), /invalide/, n);
  assert.throws(() => writeZip([{ name: 'a', data: '1' }, { name: 'a', data: '2' }]), /invalide/);
  assert.throws(() => writeZip([{ name: 'a', data: Buffer.alloc(100) }], { limits: { entries: 10, total: 50 } }), /trop volumineuse/);
  assert.throws(() => writeZip(new Array(3).fill(0).map((_, i) => ({ name: `f${i}`, data: '' })), { limits: { entries: 2, total: 1e6 } }), /Trop de fichiers/);
});

test('pièces jointes : seules celles demandées sont exportées, les manquantes comptées', async () => {
  const dir = tmp();
  const att = createAttachments({ dir, nativeImage: {}, shell: {}, logger: null });
  const a = att.add('a.txt', Buffer.from('alpha')), b = att.add('b.md', Buffer.from('beta'));
  fs.writeFileSync(path.join(dir, 'attachments', 'pas-un-id.txt'), 'x');
  const r = await att.collect([a.id, 'f'.repeat(64), '../../etc/passwd', 42, a.id]);
  assert.deepEqual(r.files.map(f => f.name), [`${a.id}.txt`]);
  assert.equal(r.files[0].data.toString(), 'alpha');
  assert.equal(r.missing, 1);
  assert.ok(b.id);
  assert.deepEqual(await att.collect('pas une liste'), { files: [], missing: 0 });
});

/* ---------- Sauvegardes ---------- */
test('sauvegardes : liste (quotidiennes, copie récente), restauration par nom validé, copie de l’état actuel d’abord', async () => {
  const dir = tmp();
  let t = Date.parse('2026-12-10T10:00:00Z');
  const st = createStorage(dir, { now: () => t });
  await st.save('{"v":10,"n":1}');
  t += 86400000; await st.save('{"v":10,"n":2}');
  t += 86400000; await st.save('{"v":10,"n":3}');
  const info = await st.info();
  assert.equal(info.file, path.join(dir, 'data.json'));
  assert.equal(info.size, fs.statSync(info.file).size);
  assert.ok(info.saved > 0);
  assert.deepEqual(info.items.filter(i => i.kind === 'daily').map(i => i.name).sort(), ['data-2026-12-11.json', 'data-2026-12-12.json']);
  assert.ok(info.items.some(i => i.kind === 'rolling' && i.name === 'data.json.bak'));
  // Noms hors motif : jamais lus (pas de chemin arbitraire).
  for (const n of ['../data.json', 'data.json', 'backups/data-2026-12-11.json', 'data-2026-12-11.json/../../x', '', null, 3]) await assert.rejects(st.readBackup(n), /inconnue/, String(n));
  await assert.rejects(st.readBackup('data-2020-01-01.json'), /introuvable/);
  const text = await st.readBackup('data-2026-12-11.json');
  assert.equal(JSON.parse(text).n, 1);
  const pre = (await st.info()).items.filter(i => i.kind === 'pre');
  assert.equal(pre.length, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'backups', pre[0].name), 'utf8')).n, 3, 'copie de l’état actuel');
  // Copie « avant restauration » elle-même restaurable ; on n'en garde que 5.
  for (let i = 0; i < 7; i++) { t += 1000; await st.readBackup('data-2026-12-11.json'); }
  assert.equal((await st.info()).items.filter(i => i.kind === 'pre').length, 5);
  // Sauvegarde corrompue : refusée, rien n'est copié.
  fs.writeFileSync(path.join(dir, 'backups', 'data-2026-12-01.json'), '{pas du json');
  await assert.rejects(st.readBackup('data-2026-12-01.json'), /illisible/);
});

/* ---------- IPC ---------- */
test('ipc : sauvegardes, export .zip et raccourcis refusés à un expéditeur étranger ; arguments validés', async () => {
  const rendererDir = path.join(tmp(), 'renderer');
  const handlers = {};
  const ipcMain = { on() {}, handle: (ch, fn) => { handlers[ch] = fn; } };
  const applied = [];
  const mainWin = { webContents: { id: 1 }, isDestroyed: () => false };
  let saved = null;
  const dialog = { showSaveDialog: async () => ({ canceled: false, filePath: saved }) };
  const dir = tmp();
  const attachments = createAttachments({ dir, nativeImage: {}, shell: {}, logger: null });
  const a = attachments.add('n.txt', Buffer.from('note'));
  registerIpc({
    ipcMain, rendererDir, logger: { warn() {}, error() {}, info() {} }, wm: {}, updater: {}, app: {}, shell: {}, Notification: {},
    storage: { MAX_BYTES: 1e6, isValid: t => { try { JSON.parse(t); return true; } catch { return false; } }, info: async () => ({ items: [] }), readBackup: async n => `lu:${n}` },
    attachments, dialog, getWindow: () => mainWin,
    hotkeys: { apply: h => { applied.push(h); return { show: 'ok', quick: 'off' }; } }
  });
  const good = { sender: mainWin.webContents, senderFrame: { url: pathToFileURL(path.join(rendererDir, 'index.html')).href } };
  const evil = { sender: mainWin.webContents, senderFrame: { url: 'https://evil.example/' } };
  for (const ch of ['backup:list', 'backup:restore', 'file:export-zip', 'shortcuts:set']) assert.throws(() => handlers[ch](evil, 'x'), /non autorisé/, ch);
  assert.deepEqual(await handlers['backup:list'](good), { items: [] });
  assert.equal(await handlers['backup:restore'](good, 'data.json.bak'), 'lu:data.json.bak');
  // Raccourcis : format strict, sinon rien n'atteint globalShortcut.
  for (const bad of [null, 'Ctrl+Alt+N', { show: 'Ctrl+N', quick: '' }, { show: 'Ctrl+Alt+N' }, { show: 'Ctrl+Alt+N', quick: 'Alt+F4; rm' }]) assert.throws(() => handlers['shortcuts:set'](good, bad), /invalide/);
  assert.equal(applied.length, 0);
  assert.deepEqual(handlers['shortcuts:set'](good, { show: 'Ctrl+Alt+K', quick: '', extra: 'ignoré' }), { show: 'ok', quick: 'off' });
  assert.deepEqual(applied, [{ show: 'Ctrl+Alt+K', quick: '' }]);
  // Export .zip : JSON validé, liste bornée ; l'archive contient data.json et la pièce jointe demandée.
  await assert.rejects(handlers['file:export-zip'](good, 'x.zip', '{pas du json', []), /invalide/);
  await assert.rejects(handlers['file:export-zip'](good, 'x.zip', '{}', 'pas une liste'), /invalide/);
  await assert.rejects(handlers['file:export-zip'](good, 'x.zip', '{}', new Array(50001).fill('a')), /invalide/);
  saved = path.join(tmp(), 'out.zip');
  assert.deepEqual(await handlers['file:export-zip'](good, 'x', '{"v":10}', [a.id, 'b'.repeat(64)]), { files: 1, missing: 1 });
  assert.deepEqual(readZip(fs.readFileSync(saved)).map(e => e.name), ['data.json', `attachments/${a.id}.txt`]);
});
