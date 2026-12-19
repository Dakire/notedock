'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStorage, MAX_BYTES } = require('../../src/main/storage');
const dock = require('../../src/main/dock');
const { isSafeExternalUrl, isTrustedSender, blockRendererNetwork } = require('../../src/main/security');
const { createUpdater } = require('../../src/main/updater');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notedock-'));
const day = n => Date.UTC(2026, 0, n);

test('storage: aller-retour et écriture atomique (pas de .tmp résiduel)', async () => {
  const dir = tmp(), s = createStorage(dir);
  assert.deepEqual(s.load(), { text: null, source: null, recovered: false });
  await s.save('{"a":1}');
  assert.equal(s.load().text, '{"a":1}');
  assert.ok(!fs.existsSync(path.join(dir, 'data.json.tmp')));
});
test('storage: écritures concurrentes sérialisées, la dernière gagne ; un échec ne bloque pas la suite', async () => {
  const dir = tmp(), s = createStorage(dir);
  const writes = Array.from({ length: 20 }, (_, i) => s.save(`{"i":${i}}`));
  await Promise.all(writes);
  assert.equal(s.load().text, '{"i":19}');
  await assert.rejects(s.save('{oops'));
  await s.save('{"i":20}');
  assert.equal(s.load().text, '{"i":20}');
});
test('storage: rename verrouillé (antivirus) -> ré-essais puis succès ; verrou durable -> erreur claire, ancien fichier intact', async () => {
  const dir = tmp();
  let fails = 3; const waits = [];
  const fsp = { ...fs.promises, rename: async (a, b) => { if (fails-- > 0) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return fs.promises.rename(a, b); } };
  const s = createStorage(dir, { fsp, sleep: async ms => { waits.push(ms); } });
  await s.save('{"v":1}');
  assert.equal(fs.readFileSync(s.file, 'utf8'), '{"v":1}');
  assert.equal(waits.length, 3);
  fails = 99;
  await assert.rejects(s.save('{"v":2}'), /verrouillé/);
  assert.equal(fs.readFileSync(s.file, 'utf8'), '{"v":1}');
  assert.ok(!fs.existsSync(s.file + '.tmp'));
});

test('storage: disque plein -> message clair, pas de .tmp orphelin ; taille comptée en octets', async () => {
  const dir = tmp();
  const fsp = { ...fs.promises, open: async (...a) => { const fh = await fs.promises.open(...a); return { writeFile: async () => { throw Object.assign(new Error('nospc'), { code: 'ENOSPC' }); }, sync: () => fh.sync(), close: () => fh.close() }; } };
  const s = createStorage(dir, { fsp });
  await assert.rejects(s.save('{"a":1}'), /Disque plein/);
  assert.ok(!fs.existsSync(path.join(dir, 'data.json.tmp')));
  const big = JSON.stringify({ t: 'é'.repeat(Math.ceil(MAX_BYTES / 2) + 10) });
  assert.ok(big.length < MAX_BYTES);
  await assert.rejects(createStorage(tmp()).save(big), /volumineuses/);
});

test('storage: refuse les données invalides sans toucher au fichier', async () => {
  const dir = tmp(), s = createStorage(dir);
  await s.save('{"ok":true}');
  for (const bad of ['{oops', '[]', '"str"', 'null', 42, undefined]) await assert.rejects(s.save(bad));
  assert.equal(s.load().text, '{"ok":true}');
});
test('storage: fichier corrompu -> mis de côté + restauration depuis la sauvegarde', async () => {
  const dir = tmp();
  let t = day(1);
  const s = createStorage(dir, { now: () => t });
  await s.save('{"v":1,"n":"A"}');
  t += 11 * 60 * 1000; await s.save('{"v":1,"n":"B"}'); // .bak = "A"
  fs.writeFileSync(path.join(dir, 'data.json'), '{"v":1,"n":"B", TRONQUÉ');
  const r = s.load();
  assert.equal(r.recovered, true);
  assert.match(r.source, /bak|daily/);
  assert.ok(JSON.parse(r.text).n === 'A');
  const aside = fs.readdirSync(dir).filter(f => f.startsWith('data.corrupt-'));
  assert.equal(aside.length, 1);
  assert.match(fs.readFileSync(path.join(dir, aside[0]), 'utf8'), /TRONQUÉ/); // jamais détruit
});
test('storage: sauvegardes quotidiennes, 14 conservées', async () => {
  const dir = tmp();
  let t = day(1);
  const s = createStorage(dir, { now: () => t });
  for (let i = 0; i < 30; i++) { await s.save(`{"i":${i}}`); t += 24 * 3600 * 1000; }
  const files = fs.readdirSync(path.join(dir, 'backups'));
  assert.equal(files.length, 14);
  assert.ok(files.includes('data-2026-01-30.json') || files.includes('data-2026-01-29.json'));
});
test('storage: tout corrompu et aucune sauvegarde -> null (pas de crash)', () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'data.json'), 'garbage');
  const r = createStorage(dir).load();
  assert.equal(r.text, null);
});

const area = { x: 0, y: 0, width: 1920, height: 1040 };
test('dock: collé à gauche / droite, pleine hauteur, largeur bornée', () => {
  assert.deepEqual(dock.dockBounds({ dock: 'left', width: 400, area }), { x: 0, y: 0, width: 400, height: 1040 });
  assert.deepEqual(dock.dockBounds({ dock: 'right', width: 400, area }), { x: 1520, y: 0, width: 400, height: 1040 });
  assert.equal(dock.dockBounds({ dock: 'left', width: 50, area }).width, 240);
  assert.equal(dock.dockBounds({ dock: 'left', width: 5000, area }).width, 900);
  assert.equal(dock.dockBounds({ dock: 'left', width: NaN, area }).width, 400);
});
test('dock: zone secondaire (x décalé) et languette de masquage auto', () => {
  const a2 = { x: 1920, y: 0, width: 1280, height: 1000 };
  assert.equal(dock.dockBounds({ dock: 'right', width: 400, area: a2 }).x, 1920 + 1280 - 400);
  const strip = dock.dockBounds({ dock: 'right', width: 400, area, collapsed: true });
  assert.deepEqual([strip.width, strip.x], [dock.EDGE, 1920 - dock.EDGE]);
});
test('dock: bord le plus proche et fenêtre flottante toujours visible', () => {
  assert.equal(dock.sideFor({ x: 100, y: 0, width: 400, height: 500 }, area), 'left');
  assert.equal(dock.sideFor({ x: 1300, y: 0, width: 400, height: 500 }, area), 'right');
  const b = dock.ensureVisible({ x: 5000, y: -300, width: 420, height: 680 }, area);
  assert.ok(b.x + b.width <= 1920 && b.y >= 0);
  assert.ok(dock.ensureVisible({ x: 0, y: 0, width: 4000, height: 4000 }, area).width <= 1920);
  const d = dock.floatDefault({ x: 0, y: 0, width: 800, height: 500 });
  assert.ok(d.height >= dock.MIN_HEIGHT && d.x + d.width <= 800);
});

test('sécurité: URLs externes', () => {
  assert.ok(isSafeExternalUrl('https://example.com/a?b=1'));
  assert.ok(isSafeExternalUrl('mailto:moi@example.com?subject=NoteDock'));
  for (const u of ['mailto:', 'mailto://evil.com/x', 'mailto:a b@c.d', 'mailto:%5C%5Chost%5Cshare@x']) assert.ok(!isSafeExternalUrl(u), u);
  for (const u of ['file:///etc/passwd', 'javascript:alert(1)', 'smb://x/y', 'https://u:p@evil.com', 'http://' + 'a'.repeat(3000), '', null, 5]) assert.ok(!isSafeExternalUrl(u), String(u));
});
test('sécurité: expéditeur IPC de confiance', () => {
  const dir = path.join(os.tmpdir(), 'x', 'build', 'renderer');
  const url = require('url').pathToFileURL(path.join(dir, 'index.html')).href;
  assert.ok(isTrustedSender(url, dir));
  assert.ok(!isTrustedSender(require('url').pathToFileURL(path.join(dir + '-evil', 'index.html')).href, dir)); // préfixe voisin
  assert.ok(!isTrustedSender('https://evil.com/', dir));
  assert.ok(!isTrustedSender(undefined, dir));
});

test('updater: désactivé en dev, en portable et par variable ; jamais d\'exception', () => {
  const log = { info() {}, warn() {}, error() {} };
  const mk = (app, env) => createUpdater({ app, logger: log, send() {}, getAutoUpdate: () => true, env, load: () => { throw new Error('ne doit pas charger'); } });
  assert.equal(mk({ isPackaged: false }, {}).getStatus().state, 'disabled');
  assert.equal(mk({ isPackaged: true }, { PORTABLE_EXECUTABLE_FILE: 'x' }).getStatus().state, 'disabled');
  assert.equal(mk({ isPackaged: true }, { NOTEDOCK_NO_UPDATE: '1' }).getStatus().state, 'disabled');
  // paquet installé mais module absent : dégradé proprement
  assert.equal(mk({ isPackaged: true }, {}).getStatus().state, 'disabled');
});
test('updater: cycle complet avec un autoUpdater simulé', async () => {
  const EventEmitter = require('events');
  const fake = Object.assign(new EventEmitter(), { checkForUpdates: async () => { fake.emit('checking-for-update'); fake.emit('update-available', { version: '0.0.2' }); fake.emit('download-progress', { percent: 50.4 }); fake.emit('update-downloaded', { version: '0.0.2' }); }, quitAndInstall: () => { fake.installed = true; } });
  const seen = [];
  const u = createUpdater({ app: { isPackaged: true }, logger: { info() {}, warn() {}, error() {} }, send: s => seen.push(s.state), getAutoUpdate: () => false, env: {}, load: () => ({ autoUpdater: fake }) });
  await u.check(true);
  assert.deepEqual(seen, ['checking', 'downloading', 'downloading', 'ready']);
  assert.equal(u.getStatus().version, '0.0.2');
  u.install(); assert.ok(fake.installed);
  fake.checkForUpdates = async () => { throw new Error('ENOTFOUND github.com'); };
  const u2 = createUpdater({ app: { isPackaged: true }, logger: { info() {}, warn() {}, error() {} }, send() {}, getAutoUpdate: () => false, env: {}, load: () => ({ autoUpdater: Object.assign(new EventEmitter(), { checkForUpdates: async () => { throw new Error('x'); } }) }) });
  await u2.check(true); u.stop(); u2.stop();
});

test('security: les requêtes réseau des pages sont annulées, celles du processus principal passent', () => {
  let handler = null;
  blockRendererNetwork({ webRequest: { onBeforeRequest: (_f, fn) => { handler = fn; } } });
  const run = d => { let r; handler(d, x => { r = x; }); return r; };
  assert.deepEqual(run({ url: 'https://evil.example/x', webContentsId: 3 }), { cancel: true });
  assert.deepEqual(run({ url: 'https://api.github.com/x' }), { cancel: false });
  assert.deepEqual(run({ url: 'https://x', webContentsId: 0 }), { cancel: false });
});

test('ipc: settings:sync, dock:changed et app:flushed refusent un expéditeur étranger', () => {
  const { registerIpc } = require('../../src/main/ipc');
  const { pathToFileURL } = require('url');
  const rendererDir = path.join(tmp(), 'renderer');
  const on = {}, warned = [];
  const ipcMain = { on: (ch, fn) => { on[ch] = fn; }, handle() {} };
  const got = { sync: [], dock: 0, flushed: 0 };
  registerIpc({
    ipcMain, rendererDir, logger: { warn: (...a) => warned.push(a[1]), error() {}, info() {} },
    onSettingsSync: s => got.sync.push(s), onDockChanged: () => { got.dock++; }, onFlushed: () => { got.flushed++; },
    wm: {}, storage: {}, attachments: {}, updater: {}, app: {}, shell: {}, dialog: {}, Notification: {},
    getWindow: () => mainWin
  });
  const mainWin = { webContents: { id: 1 }, isDestroyed: () => false };
  const pageUrl = pathToFileURL(path.join(rendererDir, 'index.html')).href;
  const good = { sender: mainWin.webContents, senderFrame: { url: pageUrl } };
  const evil = { sender: mainWin.webContents, senderFrame: { url: 'https://evil.example/' } };
  // Notre propre page, mais dans une AUTRE fenêtre (un post-it) : refusée aussi.
  const otherWindow = { sender: { id: 2 }, senderFrame: { url: pathToFileURL(path.join(rendererDir, 'sticky.html')).href } };
  on['settings:sync'](evil, { autoUpdate: false }); on['dock:changed'](evil); on['app:flushed'](evil);
  on['settings:sync'](otherWindow, { autoUpdate: false });
  assert.deepEqual(got, { sync: [], dock: 0, flushed: 0 });
  assert.deepEqual(warned, ['settings:sync', 'dock:changed', 'app:flushed', 'settings:sync']);
  on['settings:sync'](good, { autoUpdate: false }); on['settings:sync'](good, 'pas un objet'); on['dock:changed'](good); on['app:flushed'](good);
  assert.deepEqual(got, { sync: [{ autoUpdate: false }], dock: 1, flushed: 1 });
});
