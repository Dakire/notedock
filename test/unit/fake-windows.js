'use strict';
// Faux Windows pour les tests du panneau ancré (lot0218, lot0219) : écrans à mise à l'échelle, réservation AppBar en
// pixels physiques, fenêtre unique, et le comportement mesuré sur un vrai Windows 11 (voir lot0218.test.js).
const { createAppBar } = require('../../src/main/appbar');
const { createWindowManager } = require('../../src/main/window');

const logger = { warn() {}, error() {}, info() {} };
const wait = ms => new Promise(r => setTimeout(r, ms));
const WM_NCLBUTTONDOWN = 0x00A1, WM_EXITSIZEMOVE = 0x0232, HTLEFT = 10, HTRIGHT = 11, HTCAPTION = 2;
const u32 = n => { const b = Buffer.alloc(8); b.writeUInt32LE(n); return b; };

/**
 * Faux Windows : écrans (DIP + échelle), réservation AppBar en pixels physiques, fenêtre unique.
 * `displays` : [{ x, y, width, height, scale, taskbar }] en DIP ; `taskbar` = hauteur de barre des tâches en bas.
 */
/**
 * `posHook` : simule aussi WM_WINDOWPOSCHANGING (0.2.19) : chaque déplacement passe par le hook de la fenêtre, qui
 * peut le réécrire (readPos / writePos sur un objet { x, y, cx, cy, flags } en DIP, la comparaison seule compte).
 */
function fakeWindows(displays, { posHook = false } = {}) {
  const listeners = {};
  let bar = null; // { display, edge, rect (px) }
  const cursor = { x: 0, y: 0 }; // position du pointeur (DIP), réglable par les tests
  const px = (d, v) => Math.round(v * d.scale);
  const dip = (d, v) => Math.round(v / d.scale);
  const work = d => {
    const wa = { x: d.x, y: d.y, width: d.width, height: d.height - (d.taskbar || 0) };
    if (!bar || bar.display !== d) return wa;
    const w = dip(d, bar.rect.right - bar.rect.left);
    return bar.edge === 0 ? { ...wa, x: wa.x + w, width: wa.width - w } : { ...wa, width: wa.width - w };
  };
  const overlap = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const matching = b => displays.reduce((best, d) => (overlap(b, d) > overlap(b, best) ? d : best), displays[0]);
  const shape = d => ({ bounds: { x: d.x, y: d.y, width: d.width, height: d.height }, workArea: work(d), scaleFactor: d.scale });
  // Pixels physiques : chaque écran a son origine propre (x DIP * échelle), comme Electron pour un seul écran par fenêtre.
  const screen = {
    getDisplayMatching: b => shape(matching(b)),
    dipToScreenRect: (w, r) => { const d = matching(w.getBounds()); return { x: px(d, r.x), y: px(d, r.y), width: px(d, r.width), height: px(d, r.height) }; },
    screenToDipRect: (w, r) => { const d = matching(w.getBounds()); return { x: dip(d, r.x), y: dip(d, r.y), width: dip(d, r.width), height: dip(d, r.height) }; },
    on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    getCursorScreenPoint: () => ({ ...cursor }),
    getAllDisplays: () => displays.map(shape)
  };
  const emitScreen = ev => (listeners[ev] || []).forEach(fn => fn({}, {}, ['workArea']));
  let afterSet = () => {};
  const native = {
    sets: [],
    register: () => true,
    unregister: () => { bar = null; },
    notificationState: () => 5,
    ...(posHook ? { readPos: lp => ({ ...lp }), writePos: (lp, r) => Object.assign(lp, { x: r.x, y: r.y, cx: r.cx, cy: r.cy }) } : {}),
    queryPos: (_h, _e, rc) => ({ ...rc, bottom: rc.bottom }),
    setPos: (_h, edge, rc) => {
      native.sets.push({ edge, rc });
      const d = displays.find(x => px(x, x.x) <= rc.left && rc.left < px(x, x.x + x.width)) || displays[0];
      bar = { display: d, edge, rect: { ...rc } };
      afterSet();
      return { ...rc };
    }
  };
  return { screen, native, work, displays, emitScreen, cursor, posHook, onSet: fn => { afterSet = fn; } };
}

function harness(sys, initial) {
  const WM_WINDOWPOSCHANGING = 0x46;
  /** Déplacement soumis au hook WM_WINDOWPOSCHANGING (si simulé) : renvoie les bornes réellement appliquées. */
  const viaHook = b => {
    if (!sys.posHook || !hooks[WM_WINDOWPOSCHANGING]) return { ...b };
    const lp = { x: b.x, y: b.y, cx: b.width, cy: b.height, flags: 0 };
    hooks[WM_WINDOWPOSCHANGING](u32(0), lp);
    return { x: lp.x, y: lp.y, width: lp.cx, height: lp.cy };
  };
  const handlers = {}, hooks = {}, tops = [], pushes = [];
  let bounds = { x: 0, y: 0, width: 400, height: 700 }, topmost = false, sizing = null;
  class FakeBW {
    constructor(o = {}) { this.webContents = { on() {}, send() {} }; if (Number.isFinite(o.x)) bounds = { x: o.x, y: o.y, width: o.width, height: o.height }; }
    setMenuBarVisibility() {} loadFile() {} setMinimumSize() {} once() {} focus() {} show() {} hide() {}
    setAlwaysOnTop(v) { topmost = !!v; tops.push(!!v); }
    isAlwaysOnTop() { return topmost; }
    setBounds(b) { bounds = viaHook(b); } // SetWindowPos : WM_WINDOWPOSCHANGING envoyé pendant l'appel
    getBounds() { return { ...bounds }; }
    isVisible() { return true; } isDestroyed() { return false; } isFocused() { return true; }
    on(ev, fn) { handlers[ev] = fn; } hookWindowMessage(msg, fn) { hooks[msg] = fn; }
    getNativeWindowHandle() { return Buffer.from([9, 0, 0, 0, 0, 0, 0, 0]); }
  }
  const appBar = createAppBar({ native: sys.native, screen: sys.screen, logger });
  const patches = [];
  const wm = createWindowManager({ BrowserWindow: FakeBW, screen: sys.screen, logger, paths: {}, initial, onPatch: p => patches.push(p), appBar, platform: 'win32' });
  wm.create();
  // Comportement mesuré : après SETPOS, Windows sort la fenêtre de la bande réservée (≈ 100 ms), puis la zone de
  // travail change (display-metrics-changed, ≈ 90 ms plus tard).
  sys.onSet(() => {
    setTimeout(() => {
      const wa = sys.screen.getDisplayMatching(bounds).workArea;
      const inBand = bounds.x < wa.x || bounds.x + bounds.width > wa.x + wa.width;
      if (inBand && !sizing) { const nb = viaHook({ ...bounds, x: bounds.x < wa.x ? wa.x + 6 : wa.x + wa.width - bounds.width - 6 }); pushes.push(nb); const moved = nb.x !== bounds.x; bounds = nb; if (moved) { handlers.move(); handlers.resize(); } }
      setTimeout(() => sys.emitScreen('display-metrics-changed'), 30);
    }, 20);
  });

  /** Geste réel : clic sur la bordure, déplacements, relâchement. `dw` : variation de largeur en DIP (négatif = réduire). */
  async function drag(dw, { steps = 6, pause = 15, edge } = {}) {
    const st = wm.settings;
    const ht = edge || (st.dock === 'left' ? HTRIGHT : HTLEFT);
    if (hooks[WM_NCLBUTTONDOWN]) hooks[WM_NCLBUTTONDOWN](u32(ht), u32(0));
    if (hooks[0x0231]) hooks[0x0231](u32(0), u32(0)); // WM_ENTERSIZEMOVE
    const start = { ...bounds };
    sizing = { start, blocked: !topmost }; // Windows fige la contrainte au DÉBUT de la boucle
    for (let i = 1; i <= steps; i++) {
      handlers['will-resize']();
      // Bord droit d'un panneau à gauche (ou bord gauche d'un panneau à droite) : la largeur suit la souris…
      let width = start.width + Math.round(dw * i / steps);
      if (sizing.blocked && width < start.width) width = start.width; // …sauf réduction bloquée par Windows
      bounds = viaHook(st.dock === 'left' ? { ...start, width } : { ...start, x: start.x + start.width - width, width });
      handlers.resize();
      await wait(pause);
    }
    sizing = null;
    if (hooks[WM_EXITSIZEMOVE]) hooks[WM_EXITSIZEMOVE](u32(0), u32(0));
    handlers.resized();
  }
  return { wm, hooks, handlers, tops, patches, drag, pushes, get bounds() { return { ...bounds }; }, get topmost() { return topmost; } };
}

const ONE = scale => [{ x: 0, y: 0, width: Math.round(1920 / scale), height: Math.round(1080 / scale), scale, taskbar: 30 }];
const TWO = (s1, s2) => [{ x: 0, y: 0, width: Math.round(1920 / s1), height: Math.round(1080 / s1), scale: s1, taskbar: 30 },
  { x: Math.round(1920 / s1), y: 0, width: Math.round(2560 / s2), height: Math.round(1440 / s2), scale: s2, taskbar: 0 }];

async function settle(h) { h.wm.layout(); await wait(450); }

module.exports = { logger, wait, fakeWindows, harness, ONE, TWO, settle, u32, WM_NCLBUTTONDOWN, WM_EXITSIZEMOVE, HTLEFT, HTRIGHT, HTCAPTION };
