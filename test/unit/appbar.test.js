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
    calls, quns: 5, // QUNS_ACCEPTS_NOTIFICATIONS : rien en plein écran
    notificationState() { return this.quns; },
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
function harness(initial, native, { platform = 'win32', now = Date.now, frame = 0 } = {}) {
  const bounds = [], tops = [], hooks = {};
  let visible = true;
  const handlers = {};
  class FakeBW {
    constructor() { this.webContents = { on() {}, send() {} }; }
    setMenuBarVisibility() {} loadFile() {} setAlwaysOnTop(v) { tops.push(v); } setMinimumSize() {}
    setBounds(b) { bounds.push({ ...b, width: b.width + frame, height: b.height + frame }); } getBounds() { return bounds.at(-1) || { x: 0, y: 0, width: 400, height: 700 }; }
    isVisible() { return visible; } isDestroyed() { return false; } isFocused() { return true; }
    show() { visible = true; (handlers.show || (() => {}))(); } hide() { visible = false; (handlers.hide || (() => {}))(); } focus() {}
    on(ev, fn) { handlers[ev] = fn; } once() {} hookWindowMessage(msg, fn) { hooks[msg] = fn; }
    getNativeWindowHandle() { return Buffer.from([7, 0, 0, 0, 0, 0, 0, 0]); }
  }
  const appBar = createAppBar({ native, screen, logger });
  const patches = [];
  const wm = createWindowManager({ BrowserWindow: FakeBW, screen, logger, paths: {}, initial, onPatch: p => patches.push(p), appBar, platform, now });
  wm.create();
  // `external(b)` : Windows déplace la fenêtre lui-même (Win+flèches, réarrangement après changement de zone de travail).
  const external = b => { bounds.push(b); handlers.move(); };
  // Geste à la souris complet : will-move, déplacement, puis « moved » (souris relâchée).
  const manual = b => { handlers['will-move'](); bounds.push(b); handlers.move(); handlers.moved(); };
  return { wm, bounds, native, patches, external, manual, tops, hooks, handlers, hide: () => handlers.hide(), show: () => { visible = true; handlers.show(); } };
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

test('appbar: position inchangée -> pas de nouveau ABM_SETPOS (sinon Windows réarrange en boucle)', () => {
  const native = fakeNative();
  const bar = createAppBar({ native, screen, logger });
  const a = bar.reserve(fakeWin(), { dock: 'right', width: 400 });
  const b = bar.reserve(fakeWin(), { dock: 'right', width: 400 });
  assert.deepEqual(a, b);
  assert.equal(native.calls.filter(c => c[0] === 'set').length, 1);
  bar.reserve(fakeWin(), { dock: 'right', width: 500 });
  assert.equal(native.calls.filter(c => c[0] === 'set').length, 2);
  bar.release();
  bar.reserve(fakeWin(), { dock: 'right', width: 500 }); // après retrait : nouvelle réservation complète
  assert.equal(native.calls.filter(c => c[0] === 'set').length, 3);
});

const wait = ms => new Promise(r => setTimeout(r, ms));

test('fenêtre: Win+flèche (déplacement non manuel) ne reprend pas la largeur demi-écran, seulement le bord', async () => {
  const h = harness({ dock: 'right', width: 400, reserveSpace: true }, fakeNative());
  h.wm.layout();
  await wait(350); // fin de la fenêtre « programmatic »
  h.external({ x: 0, y: 0, width: 440, height: 690 }); // Win+Gauche : moitié gauche de la zone de travail
  await wait(300);
  assert.equal(h.wm.settings.dock, 'left');
  assert.equal(h.wm.settings.width, 400);
  assert.deepEqual(h.patches.at(-1), { dock: 'left', width: 400 });
  assert.equal(h.native.calls.at(-1)[1], 0); // ABE_LEFT
  h.wm.dispose();
});

test('fenêtre: redimensionnement à la souris (will-move) -> la largeur est reprise', async () => {
  const h = harness({ dock: 'left', width: 400 }, fakeNative());
  h.wm.layout();
  await wait(350);
  h.manual({ x: 0, y: 0, width: 520, height: 690 });
  await wait(300);
  assert.equal(h.wm.settings.width, 520);
  h.wm.dispose();
});

test('fenêtre: espace réservé, redimensionnement en cours -> rien n\'est recollé ni réservé avant la fin du geste', async () => {
  const native = fakeNative();
  const h = harness({ dock: 'left', width: 400, reserveSpace: true }, native);
  h.wm.layout();
  await wait(350);
  const sets = () => native.calls.filter(c => c[0] === 'set').length, n = sets(), nb = h.bounds.length;
  for (const w of [450, 500, 560, 620]) { // la souris tire le bord, avec des pauses plus longues que l'anti-rebond
    h.handlers['will-resize']();
    h.bounds.push({ x: 0, y: 0, width: w, height: 690 });
    h.handlers.resize();
    await wait(260);
    h.wm.layout(); // ABN_POSCHANGED / changement d'affichage en plein geste
  }
  assert.equal(sets(), n, 'aucun ABM_SETPOS pendant le geste');
  assert.equal(h.bounds.length, nb + 4, 'la fenêtre n\'est pas repositionnée pendant le geste');
  h.handlers.resized(); // souris relâchée
  await wait(300);
  assert.equal(h.wm.settings.width, 620);
  assert.equal(sets(), n + 1, 'une seule réservation, avec la largeur finale');
  assert.equal(h.wm.settings.dock, 'left');
  assert.equal(h.wm.settings.reserveSpace, true);
  h.wm.dispose();
});

test('fenêtre: Linux (pas de will-move) -> comportement inchangé, tout déplacement est manuel', async () => {
  const h = harness({ dock: 'left', width: 400 }, fakeNative(), { platform: 'linux' });
  h.wm.layout();
  await wait(350);
  h.external({ x: 0, y: 0, width: 520, height: 690 });
  await wait(300);
  assert.equal(h.wm.settings.width, 520);
  h.wm.dispose();
});

test('fenêtre: boucle de repositionnement avec Windows -> réservation coupée, repli sur recouvrement', () => {
  let t = 0;
  const native = fakeNative();
  const h = harness({ dock: 'left', width: 400, reserveSpace: true }, native, { now: () => t });
  for (let i = 0; i < 30 && h.wm.settings.reserveSpace; i++) {
    t += 50;
    h.bounds.push({ x: 0, y: 0, width: 640, height: 690 }); // Windows remet la fenêtre ailleurs…
    h.wm.layout(); // …et on la repositionne
  }
  assert.equal(h.wm.settings.reserveSpace, false);
  assert.deepEqual(h.patches.at(-1), { reserveSpace: false });
  assert.equal(native.calls.at(-1)[0], 'remove');
  assert.deepEqual(h.bounds.at(-1), { x: 0, y: 0, width: 400, height: 690 });
  h.wm.dispose();
});

test('fenêtre: 175 % (getBounds rend 2 px de plus) -> pas de repositionnement répété ni de dérive de largeur', async () => {
  const h = harness({ dock: 'left', width: 400, reserveSpace: true }, fakeNative(), { frame: 2 });
  h.wm.layout();
  const n = h.bounds.length;
  for (let i = 0; i < 20; i++) h.wm.layout(); // ABN_POSCHANGED, display-metrics-changed…
  assert.equal(h.bounds.length, n);
  assert.equal(h.wm.settings.reserveSpace, true); // le coupe-circuit ne s'est pas déclenché
  await wait(350);
  h.manual({ ...h.bounds.at(-1), x: 0 }); // glisser sans redimensionner
  await wait(300);
  assert.equal(h.wm.settings.width, 400);
  h.wm.dispose();
});

test('plein écran : ABN_FULLSCREENAPP fait passer le panneau derrière, puis le remet au-dessus', () => {
  const h = harness({ dock: 'left', width: 400, reserveSpace: true, alwaysOnTop: true }, fakeNative());
  h.wm.layout();
  const msg = h.hooks[0x0401], u32 = n => { const b = Buffer.alloc(8); b.writeUInt32LE(n); return b; };
  msg(u32(2), u32(1));
  assert.equal(h.tops.at(-1), false);
  assert.ok(h.wm.fullscreenApp);
  h.wm.layout(); // un relayout ne doit pas le remettre au-dessus pendant le plein écran
  assert.equal(h.tops.at(-1), false);
  msg(u32(2), u32(0));
  assert.equal(h.tops.at(-1), true);
  h.wm.dispose();
});

test('plein écran : détection par interrogation (sans réservation) ; rien si « toujours au-dessus » est désactivé', () => {
  const native = fakeNative();
  const h = harness({ dock: 'left', width: 400, alwaysOnTop: true }, native);
  h.wm.layout();
  native.quns = 3; h.wm.checkFullscreen(); // QUNS_RUNNING_D3D_FULL_SCREEN (jeu)
  assert.equal(h.tops.at(-1), false);
  native.quns = 5; h.wm.checkFullscreen();
  assert.equal(h.tops.at(-1), true);
  h.wm.apply({ alwaysOnTop: false });
  const n = h.tops.length;
  native.quns = 2; h.wm.checkFullscreen();
  assert.equal(h.tops.length, n); // aucune interrogation utile : le panneau n'est pas au-dessus
  native.notificationState = () => { throw new Error('koffi'); };
  h.wm.apply({ alwaysOnTop: true });
  h.wm.checkFullscreen();
  assert.equal(h.tops.at(-1), true); // erreur native -> on ne change rien
  h.wm.dispose();
});
