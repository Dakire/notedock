'use strict';
const dockGeo = require('./dock');

const { CALLBACK_MSG: appBarMsg, ABN_POSCHANGED, ABN_FULLSCREENAPP } = require('./appbar');

const DOCKS = ['left', 'right', 'float'];
const MANUAL_MS = 600;   // un déplacement/redimensionnement est « manuel » s'il suit un will-move/will-resize récent
const LOOP_MAX = 10;     // repositionnements réels tolérés pendant LOOP_MS avec espace réservé…
const LOOP_MS = 3000;    // …au-delà : boucle avec Windows, on coupe la réservation
const FULLSCREEN_POLL_MS = 2000; // détection d'une application plein écran quand Windows ne nous la signale pas
const DRAG_MAX_MS = 5000; // geste à la souris sans fin signalée (resized / moved) : considéré terminé au bout de ce délai

// Tolérance : sous Windows à mise à l'échelle fractionnaire (175 %…), getBounds() d'une fenêtre sans cadre rend
// 1 à 2 px de plus que les bornes demandées. Une égalité stricte ne serait jamais vraie : chaque relayout
// repositionnerait la fenêtre (et alimenterait le coupe-circuit anti-boucle) pour rien.
const BOUNDS_SLACK = 3;
const near = (a, b) => Math.abs(a - b) <= BOUNDS_SLACK;
const sameBounds = (a, b) => near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height);

/**
 * Gère la fenêtre unique : docking gauche/droite, flottant, masquage auto, récupération après crash.
 * `settings` est l'état fenêtre courant ; `onPatch(p)` prévient le renderer d'un changement venu du main
 * (déplacement à la souris, menu de la zone de notification).
 */
function createWindowManager({ BrowserWindow, screen, logger, paths, initial, onPatch, appBar = null, platform = process.platform, now = Date.now, devTools = false, onFullscreenApp = () => {}, watchFullscreen = () => false }) {
  const st = { dock: 'left', width: 400, alwaysOnTop: true, autoHide: false, reserveSpace: false, ...initial };
  let win = null;
  let quitting = false, collapsed = false, programmatic = false;
  let floatBounds = null, geomTimer = null, progTimer = null, hideTimer = null, barTimer = null;
  let lastManual = -Infinity, fullscreenApp = false, fsTimer = null;
  // Glisser / redimensionnement en cours à la souris : on ne recolle qu'à la fin du geste. Réserver l'espace en plein
  // geste fait réarranger les fenêtres par Windows pendant qu'il applique encore la souris : la fenêtre fait des
  // allers-retours (puis le coupe-circuit anti-boucle coupe la réservation).
  let dragging = false, dragTimer = null;
  const crashes = [], barMoves = [];
  // Windows / macOS signalent les déplacements faits à la souris (will-move / will-resize) ; pas Linux.
  const tracksManual = platform === 'win32' || platform === 'darwin';
  const isManual = () => !tracksManual || now() - lastManual < MANUAL_MS;

  const area = b => screen.getDisplayMatching(b || win.getBounds()).workArea;

  /** Applique des bornes ; renvoie false (et ne fait rien) si elles sont déjà en place. */
  function setBounds(b) {
    if (sameBounds(win.getBounds(), b)) return false;
    programmatic = true;
    win.setBounds(b);
    clearTimeout(progTimer);
    progTimer = setTimeout(() => { programmatic = false; }, 300);
    return true;
  }

  /** Trop de repositionnements avec espace réservé = boucle avec Windows : on se replie sur le recouvrement. */
  function loopDetected() {
    const t = now();
    barMoves.push(t);
    while (barMoves.length && t - barMoves[0] > LOOP_MS) barMoves.shift();
    if (barMoves.length <= LOOP_MAX) return false;
    barMoves.length = 0;
    logger.warn('appbar : boucle de repositionnement détectée, réservation d’espace désactivée');
    return true;
  }

  const wantsReserve = () => !!(appBar && appBar.supported && st.reserveSpace && !st.autoHide && st.dock !== 'float' && win.isVisible());
  const releaseBar = () => { if (appBar) appBar.release(); };

  /** « Toujours au-dessus », sauf pendant une application plein écran (vidéo, jeu) : le panneau passe alors derrière. */
  const applyTopmost = () => win.setAlwaysOnTop(!!st.alwaysOnTop && !fullscreenApp, 'floating');
  function setFullscreenApp(on) {
    if (on === fullscreenApp) return;
    fullscreenApp = on;
    if (win && !win.isDestroyed()) applyTopmost();
    try { onFullscreenApp(on); } catch (e) { logger.warn('plein écran : rappel', e); }
  }
  /** Interrogation (Windows) : seulement quand c'est utile : panneau visible et toujours au-dessus, ou post-it ouverts. */
  function checkFullscreen() {
    if (!win || win.isDestroyed()) return;
    if (!(win.isVisible() && st.alwaysOnTop) && !watchFullscreen()) return;
    setFullscreenApp(appBar.fullscreenBusy());
  }

  function layout() {
    if (!win || win.isDestroyed() || dragging) return; // geste à la souris en cours : recollé à sa fin (endDrag)
    applyTopmost();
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
    const overlay = () => dockGeo.dockBounds({ dock: st.dock, width: st.width, area: area(), collapsed: strip });
    if (!reserved) { setBounds(overlay()); return; }
    if (setBounds(reserved) && loopDetected()) {
      st.reserveSpace = false;
      releaseBar();
      setBounds(overlay());
      onPatch({ reserveSpace: false });
    }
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
    if (programmatic || collapsed || dragging || !win || win.isDestroyed()) return;
    clearTimeout(geomTimer);
    geomTimer = setTimeout(() => {
      if (programmatic || collapsed || dragging || !win || win.isDestroyed()) return;
      const b = win.getBounds();
      if (st.dock === 'float') { floatBounds = b; return; }
      // Déplacement non manuel (Win+flèches, Windows qui réarrange après un changement de zone de travail…) :
      // on peut changer de bord, mais on ne reprend jamais la largeur imposée (demi-écran, etc.).
      const width = isManual() && !near(b.width, st.width) ? dockGeo.clampWidth(b.width, area(b)) : st.width;
      const next = { dock: dockGeo.sideFor(b, area(b)), width };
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
      frame: false, show: false, maximizable: false, fullscreenable: false, backgroundColor: '#16181d', title: 'NoteDock', icon: paths.icon,
      webPreferences: {
        preload: paths.preload, contextIsolation: true, nodeIntegration: false, sandbox: true,
        webSecurity: true, allowRunningInsecureContent: false, spellcheck: true, devTools: !!devTools
      }
    });
    win.setMenuBarVisibility(false);
    win.loadFile(paths.html);
    win.once('ready-to-show', () => { syncAutoHide(); layout(); win.show(); });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false; clearTimeout(dragTimer);
      lastManual = now();
      onGeometry();
    };
    const markManual = () => {
      lastManual = now();
      dragging = true; clearTimeout(geomTimer);
      clearTimeout(dragTimer); dragTimer = setTimeout(endDrag, DRAG_MAX_MS);
      if (dragTimer.unref) dragTimer.unref();
    };
    win.on('will-move', markManual);
    win.on('will-resize', markManual);
    win.on('resize', onGeometry);
    win.on('move', onGeometry);
    // Fin du geste (Windows, macOS : une seule fois, souris relâchée) : on recolle et on réserve avec la largeur finale.
    win.on('resized', endDrag);
    win.on('moved', endDrag);
    // Ancré, la fenêtre n'est jamais agrandie (Win+Haut, double-clic sur une zone de glisser…).
    win.on('maximize', () => { if (st.dock !== 'float') { win.unmaximize(); layout(); } });
    // Une fenêtre masquée ne doit pas garder d'espace réservé ; réaffichée, elle le reprend.
    win.on('hide', releaseBar);
    win.on('show', () => layout());
    if (appBar && appBar.supported && typeof win.hookWindowMessage === 'function') {
      try {
        win.hookWindowMessage(appBarMsg, (w, l) => {
          const code = w ? w.readUInt32LE(0) : ABN_POSCHANGED;
          if (code === ABN_FULLSCREENAPP) { setFullscreenApp(!!(l && l.some(b => b !== 0))); return; } // ouverte / fermée
          if (code !== ABN_POSCHANGED) return;
          // ABN_POSCHANGED : une autre barre a bougé -> on recalcule
          clearTimeout(barTimer); barTimer = setTimeout(() => { if (st.reserveSpace && !dragging) layout(); }, 120); // pendant un geste : recollé à la fin
        });
      } catch (e) { logger.warn('appbar : hook de message', e); }
      fsTimer = setInterval(checkFullscreen, FULLSCREEN_POLL_MS);
      if (fsTimer.unref) fsTimer.unref();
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
    create, show, toggle, apply, patch, layout, checkFullscreen,
    get win() { return win; },
    get settings() { return { ...st }; },
    get collapsed() { return collapsed; },
    get fullscreenApp() { return fullscreenApp; },
    setQuitting() { quitting = true; },
    dispose() { releaseBar(); clearTimeout(barTimer); clearInterval(fsTimer); clearInterval(hideTimer); clearTimeout(geomTimer); clearTimeout(progTimer); clearTimeout(dragTimer); }
  };
}

module.exports = { createWindowManager };
