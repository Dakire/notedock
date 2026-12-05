'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createAppBar, edgeRect, fitWidth } = require('../../src/main/appbar');
const { createWindowManager } = require('../../src/main/window');

const logger = { warn() {}, error() {}, info() {} };

// Écran 1920x1080 à 150 % : 1280x720 DIP, 1920x1080 px physiques.
const SCALE = 1.5;
const screen = {
  getDisplayMatching: () => ({ bounds: { x: 0, y: 0, width: 1280, height: 720 }, workArea: { x: 0, y: 0, width: 1280, height: 690 } }),
  dipToScreenRect: (_w, r) => ({ x: Math.round(r.x * SCALE), y: Math.round(r.y * SCALE), width: Math.round(r.width * SCALE), height: Math.round(r.height * SCALE) }),
  screenToDipRect: (_w, r) => ({ x: Math.round(r.x / SCALE), y: Math.round(r.y / SCALE), width: Math.round(r.width / SCALE), height: Math.round(r.height / SCALE) }),
  on() {}, getCursorScreenPoint: () => ({ x: 0, y: 0 })
};
const fakeWin = () => ({ getNativeWindowHandle: () => Buffer.from([1, 0, 0, 0, 0, 0, 0, 0]), getBounds: () => ({ x: 0, y: 0, width: 400, height: 700 }) });

function fakeNative({ taskbarPx = 0, failOn = null } = {}) {
  const calls = [];
  return {
    calls,
    register: (...a) => { calls.push(['new', ...a]); return failOn !== 'new'; },
    unregister: h => { calls.push(['remove', h]); },
    queryPos: (h, edge, rc) => { calls.push(['query', edge, rc]); return failOn === 'query' ? null : { ...rc, bottom: rc.bottom - taskbarPx }; },
    setPos: (h, edge, rc) => { calls.push(['set', edge, rc]); return failOn === 'set' ? null : rc; }
  };
}

test('appbar: calcul du bord (gauche / droite) et largeur conservée après QUERYPOS', () => {
  const d = { left: 0, top: 0, right: 1920, bottom: 1080 };
  assert.deepEqual(edgeRect('left', d, 600), { left: 0, top: 0, right: 600, bottom: 1080 });
  assert.deepEqual(edgeRect('right', d, 600), { left: 1320, top: 0, right: 1920, bottom: 1080 });
  assert.deepEqual(fitWidth('left', { left: 0, top: 0, right: 100, bottom: 5 }, 600), { left: 0, top: 0, right: 600, bottom: 5 });
  assert.deepEqual(fitWidth('right', { left: 1900, top: 0, right: 1920, bottom: 5 }, 600), { left: 1320, top: 0, right: 1920, bottom: 5 });
});

test('appbar: réserve en pixels physiques (DPI 150 %) et renvoie un rectangle en DIP, ABM_NEW une seule fois', () => {
  const native = fakeNative({ taskbarPx: 60 });
  const bar = createAppBar({ native, screen, logger });
  const win = fakeWin();
  const r = bar.reserve(win, { dock: 'left', width: 400 });
  assert.deepEqual(r, { x: 0, y: 0, width: 400, height: 680 }); // (1080-60)/1.5
  assert.deepEqual(native.calls.map(c => c[0]), ['new', 'query', 'set']);
  assert.deepEqual(native.calls[1], ['query', 0, { left: 0, top: 0, right: 600, bottom: 1080 }]);
  bar.reserve(win, { dock: 'right', width: 500 });
  assert.equal(native.calls.filter(c => c[0] === 'new').length, 1);
  assert.equal(native.calls.at(-1)[1], 2); // ABE_RIGHT
  assert.equal(native.calls.at(-1)[2].right, 1920);
  assert.ok(bar.active);
  bar.release();
  assert.equal(native.calls.at(-1)[0], 'remove');
  assert.ok(!bar.active);
  bar.release(); // idempotent
  assert.equal(native.calls.filter(c => c[0] === 'remove').length, 1);
});

test('appbar: échec Win32 -> null (repli recouvrement) et aucune réservation laissée', () => {
  for (const failOn of ['new', 'query', 'set']) {
    const native = fakeNative({ failOn });
    const bar = createAppBar({ native, screen, logger });
    assert.equal(bar.reserve(fakeWin(), { dock: 'left', width: 400 }), null, failOn);
    assert.ok(!bar.active);
  }
  assert.equal(createAppBar({ native: null, screen, logger }).reserve(fakeWin(), { dock: 'left', width: 400 }), null);
});

/* ---- gestionnaire de fenêtre avec AppBar simulé ---- */
function harness(initial, native) {
  const bounds = [];
  let visible = true;
  const handlers = {};
  class FakeBW {
    constructor() { this.webContents = { on() {}, send() {} }; }
    setMenuBarVisibility() {} loadFile() {} setAlwaysOnTop() {} setMinimumSize() {}
    setBounds(b) { bounds.push(b); } getBounds() { return bounds.at(-1) || { x: 0, y: 0, width: 400, height: 700 }; }
    isVisible() { return visible; } isDestroyed() { return false; } isFocused() { return true; }
    show() { visible = true; (handlers.show || (() => {}))(); } hide() { visible = false; (handlers.hide || (() => {}))(); } focus() {}
    on(ev, fn) { handlers[ev] = fn; } once() {} hookWindowMessage() {}
    getNativeWindowHandle() { return Buffer.from([7, 0, 0, 0, 0, 0, 0, 0]); }
  }
  const appBar = createAppBar({ native, screen, logger });
  const wm = createWindowManager({ BrowserWindow: FakeBW, screen, logger, paths: {}, initial, onPatch() {}, appBar });
  wm.create();
  return { wm, bounds, native, hide: () => handlers.hide(), show: () => { visible = true; handlers.show(); } };
}

test('fenêtre: réservation activée -> bornes issues de l\'AppBar ; désactivée -> recouvrement et retrait', () => {
  const native = fakeNative({ taskbarPx: 60 });
  const h = harness({ dock: 'left', width: 400, reserveSpace: true }, native);
  h.wm.layout();
  assert.deepEqual(h.bounds.at(-1), { x: 0, y: 0, width: 400, height: 680 });
  h.wm.apply({ reserveSpace: false });
  assert.ok(native.calls.some(c => c[0] === 'remove'));
  assert.deepEqual(h.bounds.at(-1), { x: 0, y: 0, width: 400, height: 690 }); // workArea (recouvrement)
});

test('fenêtre: masquée, flottante ou en masquage auto -> aucun espace réservé', () => {
  const native = fakeNative();
  const h = harness({ dock: 'left', width: 400, reserveSpace: true }, native);
  h.wm.layout();
  const removed = () => native.calls.filter(c => c[0] === 'remove').length;
  h.hide(); assert.equal(removed(), 1);
  h.show(); assert.equal(native.calls.filter(c => c[0] === 'new').length, 2); // reprise à la réaffichage
  h.wm.apply({ dock: 'float' }); assert.equal(removed(), 2);
  h.wm.apply({ dock: 'right' }); assert.equal(native.calls.at(-1)[0], 'set');
  h.wm.apply({ autoHide: true }); assert.equal(removed(), 3);
  h.wm.dispose();
});
