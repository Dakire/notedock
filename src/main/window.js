'use strict';
const dockGeo = require('./dock');

const { CALLBACK_MSG: appBarMsg, ABN_POSCHANGED, ABN_FULLSCREENAPP } = require('./appbar');

const DOCKS = ['left', 'right', 'float'];
const MANUAL_MS = 600;   // un déplacement/redimensionnement est « manuel » s'il suit un will-move/will-resize récent
const LOOP_MAX = 10;     // repositionnements réels tolérés pendant LOOP_MS avec espace réservé…
const LOOP_MS = 3000;    // …au-delà : boucle avec Windows, on coupe la réservation
const FULLSCREEN_POLL_MS = 2000; // détection d'une application plein écran quand Windows ne nous la signale pas
const DRAG_MAX_MS = 5000; // geste à la souris sans fin signalée (resized / moved) : considéré terminé au bout de ce délai
// Messages Win32 de la boucle de redimensionnement ; bordures qui changent la largeur (HTLEFT, HTRIGHT et les 4 coins).
const WM_NCLBUTTONDOWN = 0x00A1, WM_EXITSIZEMOVE = 0x0232, WM_ENTERSIZEMOVE = 0x0231, WM_WINDOWPOSCHANGING = 0x0046;
const SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2;
// Après chaque ABM_SETPOS, Windows 11 sort la fenêtre de la bande réservée (≈ 100 ms plus tard) avant qu'on ne la
// recolle : petit saut visible. Un déplacement qui n'est pas le nôtre dans ce délai est ramené à notre position.
const PUSH_MS = 500;
const SIZE_EDGES = new Set([10, 11, 13, 14, 16, 17]);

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
  let sizingTop = false; // passé « au-dessus » le temps d'un redimensionnement (voir WM_NCLBUTTONDOWN)
  let ownMove = false, ownPos = null, inSizeMove = false; // setBounds en cours ; dernière WINDOWPOS laissée passer (px) ; boucle souris
  const crashes = [], barMoves = [];
  // Windows / macOS signalent les déplacements faits à la souris (will-move / will-resize) ; pas Linux.
  const tracksManual = platform === 'win32' || platform === 'darwin';
  const isManual = () => !tracksManual || now() - lastManual < MANUAL_MS;

  const area = b => screen.getDisplayMatching(b || win.getBounds()).workArea;
  const allDisplays = () => (typeof screen.getAllDisplays === 'function' ? screen.getAllDisplays() : []);
  const centre = r => ({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) });
  const contains = (r, p) => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;
  /** Plusieurs écrans : retient celui du panneau (centre, DIP) pour le retrouver au prochain démarrage. */
  function rememberDisplay() {
    if (!win || win.isDestroyed() || allDisplays().length < 2) return;
    const c = centre(screen.getDisplayMatching(win.getBounds()).bounds), was = st.displayAt;
    if (was && was.x === c.x && was.y === c.y) return;
    st.displayAt = c;
    onPatch({ displayAt: c });
  }
  // Bande que NOUS réservons (DIP) et l'écran qui la porte. La zone de travail l'exclut déjà : pour borner la largeur
  // du panneau ou choisir son bord, il faut la lui rendre. Sinon, sur un petit écran (1366 px à 125 %, 1920 px à
  // 175 %…), un panneau large était ramené à la largeur RESTANTE, puis réservé plus étroit, la zone s'élargissait, et
  // ainsi de suite : allers-retours jusqu'au coupe-circuit.
  let band = null; // { width, displayX }
  const releaseBar = () => { band = null; if (appBar) appBar.release(); };
  /** Zone où le panneau peut se coller : la zone de travail, plus notre propre bande si elle est sur cet écran. */
  function dockArea(b) {
    const d = screen.getDisplayMatching(b || win.getBounds()), wa = d.workArea;
    if (!band || band.displayX !== d.bounds.x || st.dock === 'float') return wa;
    return st.dock === 'left' ? { ...wa, x: wa.x - band.width, width: wa.width + band.width } : { ...wa, width: wa.width + band.width };
  }

  /** Applique des bornes ; renvoie false (et ne fait rien) si elles sont déjà en place. */
  function setBounds(b) {
    if (sameBounds(win.getBounds(), b)) return false;
    programmatic = true;
    ownMove = true; // le WM_WINDOWPOSCHANGING envoyé pendant cet appel est le nôtre (voir hook)
    try { win.setBounds(b); } finally { ownMove = false; }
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

  /** « Toujours au-dessus », sauf pendant une application plein écran (vidéo, jeu) : le panneau passe alors derrière. */
  const applyTopmost = () => win.setAlwaysOnTop((!!st.alwaysOnTop || sizingTop) && !fullscreenApp, 'floating');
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
    const reserved = wantsReserve() ? appBar.reserve(win, { dock: st.dock, width: dockGeo.clampWidth(st.width, dockArea()) }) : (releaseBar(), null);
    const overlay = () => dockGeo.dockBounds({ dock: st.dock, width: st.width, area: area(), collapsed: strip });
    if (!reserved) { band = null; setBounds(overlay()); return; }
    band = { width: reserved.width, displayX: screen.getDisplayMatching(reserved).bounds.x };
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

  /** Lit la géométrie actuelle : mémorise largeur/bord (ou les bornes flottantes), puis re-colle. */
  function commitGeometry() {
    if (programmatic || collapsed || dragging || !win || win.isDestroyed()) return;
    const b = win.getBounds();
    rememberDisplay();
    if (st.dock === 'float') { floatBounds = b; return; }
    // Déplacement non manuel (Win+flèches, Windows qui réarrange après un changement de zone de travail…) :
    // on peut changer de bord, mais on ne reprend jamais la largeur imposée (demi-écran, etc.).
    const width = isManual() && !near(b.width, st.width) ? dockGeo.clampWidth(b.width, dockArea(b)) : st.width;
    const next = { dock: dockGeo.sideFor(b, dockArea(b)), width };
    const changed = next.dock !== st.dock || next.width !== st.width;
    Object.assign(st, next);
    layout();
    if (changed) onPatch(next);
  }

  /** Appelé après un déplacement/redimensionnement : re-colle et mémorise largeur/bord, après une courte accalmie. */
  function onGeometry() {
    if (programmatic || collapsed || dragging || !win || win.isDestroyed()) return;
    clearTimeout(geomTimer);
    geomTimer = setTimeout(commitGeometry, 220);
  }

  /**
   * Poignée visible du bord intérieur (renderer) : 'start' / 'move' / 'end'. La largeur vient de la position réelle du
   * curseur (DIP), pas de l'événement de la page (zoom, mise à l'échelle). Pendant le geste : bornes seules, sans
   * réserver (comme un glisser à la souris) ; au relâchement : largeur mémorisée, réservation recalée.
   */
  let gripping = false, gripTimer = null;
  function grip(phase) {
    if (!win || win.isDestroyed() || st.dock === 'float' || collapsed || !['start', 'move', 'end'].includes(phase)) return;
    if (phase !== 'start' && !gripping) return;
    const p = screen.getCursorScreenPoint(), b = win.getBounds(), a = dockArea(b);
    const w = dockGeo.clampWidth(st.dock === 'left' ? p.x - b.x : b.x + b.width - p.x, a);
    clearTimeout(gripTimer);
    if (phase === 'end') {
      gripping = false; dragging = false;
      const changed = w !== st.width;
      st.width = w;
      layout();
      if (changed) onPatch({ width: w });
      return;
    }
    gripping = true; dragging = true;
    // filet : page plantée ou relâchement perdu -> le geste se termine seul (sinon plus aucun recollage)
    gripTimer = setTimeout(() => grip('end'), 15000);
    setBounds(dockGeo.dockBounds({ dock: st.dock, width: w, area: a }));
  }

  /**
   * Envoie le panneau sur l'écran suivant (de gauche à droite, puis on revient au premier) en gardant son bord et sa
   * largeur. Renvoie false s'il n'y a qu'un écran.
   */
  function nextDisplay() {
    if (!win || win.isDestroyed()) return false;
    const all = allDisplays().slice().sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
    if (all.length < 2) return false;
    const cur = screen.getDisplayMatching(win.getBounds());
    const i = all.findIndex(d => d.bounds.x === cur.bounds.x && d.bounds.y === cur.bounds.y);
    const to = all[(i + 1) % all.length], wa = to.workArea;
    releaseBar(); // la bande de l'ancien écran est rendue avant de partir
    collapsed = false;
    if (st.dock === 'float') {
      const b = floatBounds || win.getBounds(), from = cur.workArea;
      floatBounds = dockGeo.ensureVisible({ ...b, x: wa.x + (b.x - from.x), y: wa.y + (b.y - from.y) }, wa);
      setBounds(floatBounds); // layout() lit l'écran de la fenêtre : elle doit déjà être sur le nouveau
    } else {
      setBounds(dockGeo.dockBounds({ dock: st.dock, width: dockGeo.clampWidth(st.width, wa), area: wa }));
    }
    layout();
    rememberDisplay();
    return true;
  }

  /** Changement demandé par le renderer (réglages). Valide tout. */
  function apply(s) {
    if (!s || typeof s !== 'object') return;
    if (DOCKS.includes(s.dock) && s.dock !== st.dock) { rememberFloat(); st.dock = s.dock; }
    if (Number.isFinite(s.width)) st.width = dockGeo.clampWidth(s.width, dockArea());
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
    // Écran retenu encore branché : la fenêtre y naît (le premier layout la colle ensuite au bon bord de CET écran).
    const at = st.displayAt && typeof st.displayAt === 'object' && Number.isFinite(st.displayAt.x) && Number.isFinite(st.displayAt.y) ? st.displayAt : null;
    const home = at && allDisplays().find(d => contains(d.bounds, at));
    const place = home ? { x: Math.round(home.workArea.x + (home.workArea.width - 400) / 2), y: Math.round(home.workArea.y + Math.max(0, (home.workArea.height - 700) / 2)) } : {};
    win = new BrowserWindow({
      width: 400, height: 700, ...place, minWidth: dockGeo.MIN_WIDTH, minHeight: dockGeo.MIN_HEIGHT,
      frame: false, show: false, maximizable: false, fullscreenable: false, backgroundColor: '#16181d', title: 'NoteDock', icon: paths.icon,
      webPreferences: {
        preload: paths.preload, contextIsolation: true, nodeIntegration: false, sandbox: true,
        webSecurity: true, allowRunningInsecureContent: false, spellcheck: true, devTools: !!devTools
      }
    });
    win.setMenuBarVisibility(false);
    win.loadFile(paths.html);
    win.once('ready-to-show', () => { syncAutoHide(); layout(); win.show(); });
    // Souris relâchée : la géométrie finale est enregistrée TOUT DE SUITE. Attendre l'anti-rebond laissait une fenêtre
    // de 220 ms où un relayout (ABN_POSCHANGED, changement d'affichage) réimposait l'ancienne largeur ; le
    // repositionnement « programmatique » qui s'ensuivait masquait alors la fin du geste (largeur perdue).
    const endDrag = () => {
      if (!dragging) return;
      dragging = false; clearTimeout(dragTimer); clearTimeout(geomTimer);
      lastManual = now();
      programmatic = false; clearTimeout(progTimer); // aucun setBounds n'a eu lieu pendant le geste (layout suspendu)
      commitGeometry();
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
        // Espace réservé + « Toujours au-dessus » désactivé : Windows refuse de RÉDUIRE le panneau à la souris (la
        // boucle de redimensionnement bloque le bord contre la zone de travail ; l'agrandir marche). Observé sur un
        // vrai Windows 11 ; une fenêtre au premier plan au DÉBUT de la boucle n'est pas bloquée (la passer au premier
        // plan pendant le geste est trop tard). On le fait donc au clic sur la bordure, et on rétablit le réglage à
        // la sortie de la boucle, même sans déplacement (simple clic).
        win.hookWindowMessage(WM_NCLBUTTONDOWN, w => {
          const ht = w ? w.readUInt32LE(0) : 0;
          if (!SIZE_EDGES.has(ht) || !wantsReserve() || st.alwaysOnTop || fullscreenApp) return;
          sizingTop = true;
          win.setAlwaysOnTop(true, 'floating');
        });
        win.hookWindowMessage(WM_ENTERSIZEMOVE, () => { inSizeMove = true; });
        win.hookWindowMessage(WM_EXITSIZEMOVE, () => { inSizeMove = false; if (sizingTop) { sizingTop = false; if (!win.isDestroyed()) applyTopmost(); } });
        win.hookWindowMessage(WM_WINDOWPOSCHANGING, (_w, l) => {
          const p = appBar.readPos(l);
          if (!p || (p.flags & (SWP_NOSIZE | SWP_NOMOVE)) === (SWP_NOSIZE | SWP_NOMOVE)) return;
          // Position demandée (les champs ignorés par Windows, NOMOVE / NOSIZE, gardent la valeur connue).
          const keepXY = p.flags & SWP_NOMOVE, keepWH = p.flags & SWP_NOSIZE;
          const next = { x: keepXY ? ownPos?.x : p.x, y: keepXY ? ownPos?.y : p.y, cx: keepWH ? ownPos?.cx : p.cx, cy: keepWH ? ownPos?.cy : p.cy };
          const pushed = !ownMove && ownPos && band && !inSizeMove && !dragging && st.dock !== 'float' && Date.now() - appBar.lastSetAt <= PUSH_MS
            && (next.x !== ownPos.x || next.y !== ownPos.y || next.cx !== ownPos.cx || next.cy !== ownPos.cy);
          // Poussée de Windows juste après un SETPOS, hors geste de l'utilisateur : ramenée à la dernière position.
          if (pushed) { appBar.writePos(l, ownPos); return; }
          // Tout déplacement laissé passer (le nôtre, la souris, Win+flèche…) devient la position de référence.
          if ([next.x, next.y, next.cx, next.cy].every(Number.isFinite)) ownPos = next;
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
    create, show, toggle, apply, patch, layout, checkFullscreen, grip, nextDisplay,
    get win() { return win; },
    get settings() { return { ...st }; },
    get collapsed() { return collapsed; },
    get fullscreenApp() { return fullscreenApp; },
    setQuitting() { quitting = true; },
    dispose() { releaseBar(); clearTimeout(barTimer); clearInterval(fsTimer); clearInterval(hideTimer); clearTimeout(geomTimer); clearTimeout(progTimer); clearTimeout(dragTimer); clearTimeout(gripTimer); }
  };
}

module.exports = { createWindowManager };
