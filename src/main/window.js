'use strict';
const dockGeo = require('./dock');

const { CALLBACK_MSG: appBarMsg } = require('./appbar');

const DOCKS = ['left', 'right', 'float'];

/**
 * Gère la fenêtre unique : docking gauche/droite, flottant, masquage auto, récupération après crash.
 * `settings` est l'état fenêtre courant ; `onPatch(p)` prévient le renderer d'un changement venu du main
 * (déplacement à la souris, menu de la zone de notification).
 */
function createWindowManager({ BrowserWindow, screen, logger, paths, initial, onPatch, appBar = null }) {
  const st = { dock: 'left', width: 400, alwaysOnTop: true, autoHide: false, reserveSpace: false, ...initial };
  let win = null;
  let quitting = false, collapsed = false, programmatic = false;
  let floatBounds = null, geomTimer = null, progTimer = null, hideTimer = null, barTimer = null;
  const crashes = [];

  const area = b => screen.getDisplayMatching(b || win.getBounds()).workArea;

  function setBounds(b) {
    programmatic = true;
    win.setBounds(b);
    clearTimeout(progTimer);
    progTimer = setTimeout(() => { programmatic = false; }, 300);
  }

  const wantsReserve = () => !!(appBar && appBar.supported && st.reserveSpace && !st.autoHide && st.dock !== 'float' && win.isVisible());
  const releaseBar = () => { if (appBar) appBar.release(); };

  function layout() {
    if (!win || win.isDestroyed()) return;
    win.setAlwaysOnTop(!!st.alwaysOnTop, 'floating');
    const wa = area();
    if (st.dock === 'float') {
      collapsed = false;
      releaseBar();
      win.setMinimumSize(dockGeo.MIN_WIDTH, dockGeo.MIN_HEIGHT);
      setBounds(dockGeo.ensureVisible(floatBounds || dockGeo.floatDefault(wa), wa));
      return;
    }
    const strip = collapsed && st.autoHide;
    win.setMinimumSize(strip ? 1 : dockGeo.MIN_WIDTH, dockGeo.MIN_HEIGHT);
    // Réservation d'espace (Windows) : les autres fenêtres se redimensionnent. Sinon / en cas d'échec : recouvrement.
    const reserved = wantsReserve() ? appBar.reserve(win, { dock: st.dock, width: dockGeo.clampWidth(st.width, wa) }) : (releaseBar(), null);
    setBounds(reserved || dockGeo.dockBounds({ dock: st.dock, width: st.width, area: wa, collapsed: strip }));
  }

  function syncAutoHide() {
    clearInterval(hideTimer); hideTimer = null;
    if (!st.autoHide || st.dock === 'float') { collapsed = false; return; }
    hideTimer = setInterval(() => {
      if (!win || win.isDestroyed() || !win.isVisible()) return;
      const inside = dockGeo.pointInside(screen.getCursorScreenPoint(), win.getBounds());
      if (collapsed && inside) { collapsed = false; layout(); win.focus(); }
      else if (!collapsed && !inside && !win.isFocused()) { collapsed = true; layout(); }
    }, 150);
    if (hideTimer.unref) hideTimer.unref();
  }

  function rememberFloat() { if (win && st.dock === 'float' && !collapsed) floatBounds = win.getBounds(); }

  /** Appelé après un déplacement/redimensionnement manuel : re-colle et mémorise largeur/bord. */
  function onGeometry() {
    if (programmatic || collapsed || !win || win.isDestroyed()) return;
    clearTimeout(geomTimer);
    geomTimer = setTimeout(() => {
      if (programmatic || collapsed || !win || win.isDestroyed()) return;
      const b = win.getBounds();
      if (st.dock === 'float') { floatBounds = b; return; }
      const next = { dock: dockGeo.sideFor(b, area(b)), width: dockGeo.clampWidth(b.width, area(b)) };
      const changed = next.dock !== st.dock || next.width !== st.width;
      Object.assign(st, next);
      layout();
      if (changed) onPatch(next);
    }, 220);
  }

  /** Changement demandé par le renderer (réglages). Valide tout. */
  function apply(s) {
    if (!s || typeof s !== 'object') return;
    if (DOCKS.includes(s.dock) && s.dock !== st.dock) { rememberFloat(); st.dock = s.dock; }
    if (Number.isFinite(s.width)) st.width = dockGeo.clampWidth(s.width, area());
    if (typeof s.alwaysOnTop === 'boolean') st.alwaysOnTop = s.alwaysOnTop;
    if (typeof s.autoHide === 'boolean') st.autoHide = s.autoHide;
    if (typeof s.reserveSpace === 'boolean') st.reserveSpace = s.reserveSpace;
    syncAutoHide();
    layout();
  }

  /** Changement venu du main (menu tray) : applique puis prévient le renderer. */
  function patch(p) { apply(p); onPatch(p); }

  function show() {
    if (!win || win.isDestroyed()) return;
    collapsed = false; layout();
    win.show(); win.focus();
  }
  function toggle() {
    if (!win || win.isDestroyed()) return;
    if (win.isVisible() && !collapsed && win.isFocused()) win.hide(); else show();
  }

  function create() {
    win = new BrowserWindow({
      width: 400, height: 700, minWidth: dockGeo.MIN_WIDTH, minHeight: dockGeo.MIN_HEIGHT,
      frame: false, show: false, backgroundColor: '#16181d', title: 'NoteDock', icon: paths.icon,
      webPreferences: {
        preload: paths.preload, contextIsolation: true, nodeIntegration: false, sandbox: true,
        webSecurity: true, allowRunningInsecureContent: false, spellcheck: true, devTools: !!process.env.NOTEDOCK_DEVTOOLS
      }
    });
    win.setMenuBarVisibility(false);
    win.loadFile(paths.html);
    win.once('ready-to-show', () => { syncAutoHide(); layout(); win.show(); });
    win.on('resize', onGeometry);
    win.on('move', onGeometry);
    // Une fenêtre masquée ne doit pas garder d'espace réservé ; réaffichée, elle le reprend.
    win.on('hide', releaseBar);
    win.on('show', () => layout());
    if (appBar && appBar.supported && typeof win.hookWindowMessage === 'function') {
      try {
        win.hookWindowMessage(appBarMsg, w => { // ABN_POSCHANGED : une autre barre a bougé -> on recalcule
          if (w && w.readUInt32LE(0) !== 1) return;
          clearTimeout(barTimer); barTimer = setTimeout(() => { if (st.reserveSpace) layout(); }, 120);
        });
      } catch (e) { logger.warn('appbar : hook de message', e); }
    }
    win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } });

    win.webContents.on('console-message', (...args) => {
      const d = args[0] && args[0].level !== undefined ? args[0] : { level: args[1], message: args[2] };
      if (d.level === 'error' || d.level === 3) logger.error('[renderer]', d.message);
    });
    win.webContents.on('render-process-gone', (_e, details) => {
      logger.error('render-process-gone', details);
      const t = Date.now();
      crashes.push(t);
      while (crashes.length && t - crashes[0] > 60000) crashes.shift();
      if (crashes.length <= 3 && !win.isDestroyed()) win.reload(); // au-delà : boucle de crash, on s'arrête
    });
    win.on('unresponsive', () => logger.warn('fenêtre ne répond plus'));
    screen.on('display-metrics-changed', () => layout());
    screen.on('display-removed', () => layout());
    return win;
  }

  return {
    create, show, toggle, apply, patch, layout,
    get win() { return win; },
    get settings() { return { ...st }; },
    get collapsed() { return collapsed; },
    setQuitting() { quitting = true; },
    dispose() { releaseBar(); clearTimeout(barTimer); clearInterval(hideTimer); clearTimeout(geomTimer); clearTimeout(progTimer); }
  };
}

module.exports = { createWindowManager };
