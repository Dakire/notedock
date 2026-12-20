'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { createStickies, MAX_OPEN, validId, cleanBg } = require('../../src/main/stickies');
const { registerIpc, cleanStickyNote, serial } = require('../../src/main/ipc');

const logger = { warn() {}, error() {}, info() {} };
const WA = { x: 0, y: 0, width: 1920, height: 1040 };
const screen = {
  getDisplayMatching: () => ({ workArea: WA }),
  getDisplayNearestPoint: () => ({ workArea: WA }),
  getCursorScreenPoint: () => ({ x: 900, y: 500 })
};

/** Faux BrowserWindow : garde les options, les événements et les messages envoyés. */
function fakeBW() {
  const made = [];
  let nextId = 10;
  class FakeBW {
    constructor(opts) {
      this.opts = opts; this.handlers = {}; this.sent = []; this.top = []; this.destroyed = false; this.bounds = { x: opts.x, y: opts.y, width: opts.width, height: opts.height };
      const self = this;
      this.webContents = { id: nextId++, on() {}, send: (ch, p) => self.sent.push([ch, p]) };
      made.push(this);
    }
    setAlwaysOnTop(v) { this.top.push(v); } setOpacity(v) { this.opacity = v; } setMenuBarVisibility() {} loadFile(f) { this.file = f; } once() {}
    on(ev, fn) { this.handlers[ev] = fn; } getBounds() { return this.bounds; }
    isDestroyed() { return this.destroyed; } show() {} showInactive() {} focus() {}
    close() { this.destroyed = true; (this.handlers.closed || (() => {}))(); }
    destroy() { this.close(); }
  }
  return { FakeBW, made };
}

function harness() {
  const { FakeBW, made } = fakeBW();
  const events = [];
  const st = createStickies({ BrowserWindow: FakeBW, screen, logger, paths: { html: 'sticky.html', preload: 'sticky-preload.js' }, onEvent: e => events.push(e) });
  return { st, made, events };
}

test('post-it: identifiants acceptés / refusés', () => {
  assert.ok(validId('abc123'));
  assert.ok(!validId(''));
  assert.ok(!validId('x'.repeat(65)));
  assert.ok(!validId('a\nb'));
  assert.ok(!validId(42));
});

test('post-it: fenêtre isolée (sandbox, sans Node), un seul post-it par note, bornes ramenées à l’écran', () => {
  const { st, made, events } = harness();
  assert.ok(st.show('n1', { at: { x: 1910, y: 1030 } }));
  assert.equal(made.length, 1);
  const w = made[0];
  assert.equal(w.opts.webPreferences.sandbox, true);
  assert.equal(w.opts.webPreferences.contextIsolation, true);
  assert.equal(w.opts.webPreferences.nodeIntegration, false);
  assert.equal(w.opts.webPreferences.preload, 'sticky-preload.js');
  assert.equal(w.file, 'sticky.html');
  assert.ok(w.opts.x + w.opts.width <= WA.width && w.opts.y + w.opts.height <= WA.height, 'dans la zone de travail');
  assert.deepEqual(events.map(e => e.type), ['opened']);
  assert.ok(st.show('n1')); // déjà ouvert : mis au premier plan, pas de seconde fenêtre
  assert.equal(made.length, 1);
  assert.equal(st.idOf(w.webContents), 'n1');
  assert.equal(st.idOf({ id: 999 }), null);
  assert.equal(st.idOf(null), null);
  assert.ok(!st.show('a\u0000b'));
});

test('lot0223 post-it: couleur de fond validée (#rrggbb seulement), fenêtre transparente au départ si fondu', () => {
  assert.equal(cleanBg('#A1b2C3'), '#A1b2C3');
  for (const bad of ['red', '#abc', '#abcdefg', 'url(x)', '#12345g', '', null, 42, ' #abcdef']) assert.equal(cleanBg(bad), null, String(bad));
  const { st, made } = harness();
  st.show('n1', { bg: '#112233', fade: true });
  assert.equal(made[0].opts.backgroundColor, '#112233');
  assert.equal(made[0].opacity, 0, 'invisible jusqu’au fondu');
  st.show('n2', { bg: 'javascript:alert(1)' });
  assert.equal(made[1].opts.backgroundColor, '#4d4420', 'couleur invalide : fond par défaut');
  assert.equal(made[1].opacity, undefined, 'sans fondu : opacité non touchée');
});

test('post-it: bornes mémorisées réutilisées (et bornées), position hors écran corrigée', () => {
  const { st, made } = harness();
  st.show('n1', { bounds: { x: 5000, y: -300, width: 99999, height: 10 } });
  const o = made[0].opts;
  assert.ok(o.width <= 1200 && o.height >= 150);
  assert.ok(o.x >= 0 && o.x + o.width <= WA.width && o.y >= 0);
});

test('post-it: fermeture par l’utilisateur signalée, mais pas à la sortie de l’application', () => {
  const { st, made, events } = harness();
  st.show('a'); st.show('b');
  st.close('a');
  assert.deepEqual(events.filter(e => e.type === 'closed').map(e => e.id), ['a']);
  assert.ok(!st.has('a') && st.has('b'));
  st.setQuitting();
  made[1].close();
  assert.equal(events.filter(e => e.type === 'closed').length, 1);
  assert.equal(st.count, 0);
});

test('post-it: premier plan par post-it, suspendu pendant une application plein écran', () => {
  const { st, made, events } = harness();
  st.show('a'); st.show('b', { top: false });
  assert.deepEqual([made[0].top.at(-1), made[1].top.at(-1)], [true, false]);
  st.setSuspended(true);
  assert.deepEqual([made[0].top.at(-1), made[1].top.at(-1)], [false, false]);
  st.setSuspended(false);
  assert.equal(made[0].top.at(-1), true);
  st.setTop('a', false);
  assert.equal(made[0].top.at(-1), false);
  assert.deepEqual(made[0].sent.at(-1), ['sticky:top', false]);
  assert.deepEqual(events.at(-1), { type: 'top', id: 'a', top: false });
  assert.equal(st.topOf('a'), false);
});

test('post-it: nombre de fenêtres limité', () => {
  const { st } = harness();
  for (let i = 0; i < MAX_OPEN; i++) assert.ok(st.show(`n${i}`));
  assert.ok(!st.show('encore-une'));
});

test('post-it: ouverture à côté du panneau (à droite s’il y a la place, sinon à gauche)', () => {
  const { st } = harness();
  const left = st.besidePanel({ x: 0, y: 0, width: 400, height: 1040 });
  assert.ok(left.x > 400);
  const right = st.besidePanel({ x: 1520, y: 0, width: 400, height: 1040 });
  assert.ok(right.x < 1520);
  assert.equal(st.besidePanel(null), null);
});

test('ipc post-it: contenu poussé nettoyé champ par champ', () => {
  assert.equal(cleanStickyNote(null), null);
  const n = cleanStickyNote({ title: 'T'.repeat(400), body: 42, color: 'rouge', theme: 'light', accent: 'blue', fontSize: 'xl', extra: '<script>' });
  assert.deepEqual(n, { title: 'T'.repeat(300), body: '', color: 'yellow', theme: 'light', accent: 'blue', fontSize: 'md' });
});

test('ipc post-it: la note visée vient de la fenêtre émettrice, jamais du message ; expéditeurs étrangers refusés', () => {
  const rendererDir = path.join(__dirname, 'fake-renderer');
  const url = f => pathToFileURL(path.join(rendererDir, f)).href;
  const on = {}, warned = [], toMain = [], shown = [];
  const mainWin = { webContents: { id: 1, send: (ch, ev) => toMain.push([ch, ev]) }, isDestroyed: () => false, isVisible: () => true, getBounds: () => ({ x: 0, y: 0, width: 400, height: 1040 }) };
  const sticky = { webContents: { id: 7 } };
  const stickies = {
    idOf: s => (s && s.id === 7 ? 'note-7' : null), topOf: () => true, sent: [],
    send(id, ch, p) { this.sent.push([id, ch, p]); }, show: (id, o) => { shown.push([id, o]); return true; },
    besidePanel: () => ({ x: 450, y: 80 }), close() {}, setTop() {}
  };
  registerIpc({
    ipcMain: { on: (ch, fn) => { on[ch] = fn; }, handle() {} }, rendererDir, logger: { warn: (...a) => warned.push(a[1]), error() {}, info() {} },
    wm: { show() {} }, storage: {}, attachments: {}, updater: {}, app: {}, shell: {}, dialog: {}, Notification: {},
    getWindow: () => mainWin, stickies, screen: { getCursorScreenPoint: () => cursor }
  });
  let cursor = { x: 100, y: 100 };
  const fromSticky = { sender: sticky.webContents, senderFrame: { url: url('sticky.html') } };
  const fromMain = { sender: mainWin.webContents, senderFrame: { url: url('index.html') } };
  const foreign = { sender: { id: 99 }, senderFrame: { url: url('sticky.html') } };
  const web = { sender: sticky.webContents, senderFrame: { url: 'https://evil.example/' } };

  on['sticky:edit'](fromSticky, { title: 'T', body: 'B', id: 'autre-note' });
  assert.deepEqual(toMain.at(-1), ['stickies:event', { type: 'edit', id: 'note-7', title: 'T', body: 'B' }]);
  on['sticky:edit'](fromSticky, { title: 'T', body: 'x'.repeat(100001) }); // trop long : ignoré
  on['sticky:edit'](fromSticky, { title: 3, body: '' });
  on['sticky:color'](fromSticky, 'javascript:');
  assert.equal(toMain.length, 1);
  on['sticky:edit'](foreign, { title: 'X', body: 'Y' });
  on['sticky:edit'](web, { title: 'X', body: 'Y' });
  on['sticky:edit'](fromMain, { title: 'X', body: 'Y' }); // la page principale n'est pas un post-it
  assert.equal(toMain.length, 1);
  assert.deepEqual(warned, ['sticky:edit', 'sticky:edit', 'sticky:edit']);

  on['sticky:ready'](fromSticky);
  assert.deepEqual(stickies.sent.at(-1), ['note-7', 'sticky:top', true]);
  assert.deepEqual(toMain.at(-1)[1], { type: 'need', id: 'note-7' });

  // Canaux de la page principale : refusés depuis un post-it.
  on['stickies:open'](fromSticky, 'n1');
  assert.equal(shown.length, 0);
  // Dépôt d'une carte : rien si le curseur est encore dans le panneau, post-it au curseur sinon.
  on['stickies:drop'](fromMain, 'n1');
  assert.equal(shown.length, 0);
  cursor = { x: 900, y: 300 };
  on['stickies:drop'](fromMain, 'n1');
  assert.deepEqual(shown.at(-1), ['n1', { at: { x: 900, y: 300 }, bg: undefined, fade: false }]);
  // Couleur et fondu transmis (la couleur est validée par stickies.show) ; fade n'est vrai que s'il vaut true.
  on['stickies:drop'](fromMain, 'n1', { bg: '#aabbcc', fade: true });
  assert.deepEqual(shown.at(-1), ['n1', { at: { x: 900, y: 300 }, bg: '#aabbcc', fade: true }]);
  on['stickies:drop'](fromMain, 'n1', { fade: 'yes' });
  assert.equal(shown.at(-1)[1].fade, false);
  on['stickies:open'](fromMain, 'n2', { beside: true });
  assert.deepEqual(shown.at(-1)[1].at, { x: 450, y: 80 });
});

test('ipc: les opérations lourdes (chiffrement) passent une à la fois', async () => {
  const run = serial();
  let active = 0, peak = 0;
  const job = () => run(async () => { active++; peak = Math.max(peak, active); await new Promise(r => setTimeout(r, 5)); active--; });
  const failing = run(async () => { throw new Error('x'); });
  await Promise.all([job(), job(), job(), failing.catch(() => {})]);
  assert.equal(peak, 1);
  await assert.doesNotReject(job()); // un échec ne bloque pas la suite
});
