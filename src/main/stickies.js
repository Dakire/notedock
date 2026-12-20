'use strict';
const dockGeo = require('./dock');

/**
 * Post-it : une note détachée du panneau dans sa propre petite fenêtre (glisser une carte hors du panneau,
 * ou bouton de la fiche). La page principale reste l'UNIQUE propriétaire des données : un post-it ne fait que
 * relayer ses modifications (jamais d'écriture concurrente de data.json) et reçoit le contenu à jour.
 *
 * Sécurité : préchargement dédié et minimal ; l'identifiant de la note est déduit de l'expéditeur IPC
 * (fenêtre -> note), jamais lu dans le message.
 */
const SIZE = { width: 280, height: 260, minWidth: 200, minHeight: 150, maxWidth: 1200, maxHeight: 1200 };
const MAX_OPEN = 20;
const GEOM_MS = 400;

const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 64 && ![...id].some(c => c.charCodeAt(0) < 32);
const finite = b => !!b && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(b[k]));
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
/** Couleur de fond demandée par la page (« #rrggbb » seulement) : la fenêtre s'ouvre dans la couleur de la note. */
const cleanBg = c => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : null);
const FADE_MS = 180, FADE_STEP = 15;

function createStickies({ BrowserWindow, screen, logger, paths, onEvent, devTools = false }) {
  const open = new Map();      // noteId -> { win, top }
  const byContents = new Map(); // webContents.id -> noteId
  let quitting = false, suspended = false, cascade = 0;

  /** Bornes d'un post-it : celles mémorisées (ramenées à l'écran), sinon autour du point `at`. */
  function place(bounds, at) {
    if (finite(bounds)) {
      const b = { x: Math.round(bounds.x), y: Math.round(bounds.y), width: Math.round(clamp(bounds.width, SIZE.minWidth, SIZE.maxWidth)), height: Math.round(clamp(bounds.height, SIZE.minHeight, SIZE.maxHeight)) };
      return dockGeo.ensureVisible(b, screen.getDisplayMatching(b).workArea);
    }
    const p = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? at : screen.getCursorScreenPoint();
    const wa = screen.getDisplayNearestPoint(p).workArea;
    return dockGeo.ensureVisible({ x: Math.round(p.x - 40), y: Math.round(p.y - 14), width: SIZE.width, height: SIZE.height }, wa);
  }

  const applyTop = e => { if (!e.win.isDestroyed()) e.win.setAlwaysOnTop(e.top && !suspended, 'floating'); };

  /** Ouvre (ou met au premier plan) le post-it d'une note. Renvoie false si refusé. */
  /** Apparition en fondu (Windows, macOS ; sans effet ailleurs, où la page joue sa propre petite animation). */
  function fadeIn(win) {
    const t0 = Date.now();
    const timer = setInterval(() => {
      if (win.isDestroyed()) { clearInterval(timer); return; }
      const k = Math.min(1, (Date.now() - t0) / FADE_MS);
      win.setOpacity(1 - (1 - k) ** 3); // départ rapide, arrivée douce
      if (k >= 1) clearInterval(timer);
    }, FADE_STEP);
    win.once('closed', () => clearInterval(timer));
  }

  function show(id, { bounds = null, at = null, top = true, focus = true, bg = null, fade = false } = {}) {
    if (!validId(id)) return false;
    const cur = open.get(id);
    if (cur && !cur.win.isDestroyed()) { if (focus) { cur.win.show(); cur.win.focus(); } return true; }
    if (open.size >= MAX_OPEN) { logger.warn('post-it : limite de fenêtres atteinte'); return false; }
    const b = place(bounds, at);
    const win = new BrowserWindow({
      ...b, minWidth: SIZE.minWidth, minHeight: SIZE.minHeight, frame: false, show: false, skipTaskbar: true,
      maximizable: false, minimizable: false, fullscreenable: false, backgroundColor: cleanBg(bg) || '#4d4420', title: 'Post-it — NoteDock', icon: paths.icon,
      webPreferences: {
        preload: paths.preload, contextIsolation: true, nodeIntegration: false, sandbox: true,
        webSecurity: true, allowRunningInsecureContent: false, spellcheck: true, devTools: !!devTools
      }
    });
    const entry = { win, top: top !== false };
    const wcId = win.webContents.id;
    open.set(id, entry);
    byContents.set(wcId, id);
    applyTop(entry);
    win.setMenuBarVisibility(false);
    win.loadFile(paths.html);
    if (fade) win.setOpacity(0);
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return;
      if (focus) win.show(); else win.showInactive();
      if (fade) fadeIn(win);
    });

    let geomTimer = null;
    const geom = () => {
      clearTimeout(geomTimer);
      geomTimer = setTimeout(() => { if (!win.isDestroyed()) onEvent({ type: 'bounds', id, bounds: win.getBounds() }); }, GEOM_MS);
    };
    win.on('move', geom);
    win.on('resize', geom);
    win.on('closed', () => {
      clearTimeout(geomTimer);
      open.delete(id); byContents.delete(wcId);
      if (!quitting) onEvent({ type: 'closed', id }); // fermeture par l'utilisateur : le post-it n'est plus rouvert au démarrage
    });
    const crashes = [];
    win.webContents.on('render-process-gone', (_e, d) => {
      logger.error('post-it : render-process-gone', d && d.reason);
      const t = Date.now();
      crashes.push(t);
      while (crashes.length && t - crashes[0] > 60000) crashes.shift();
      if (win.isDestroyed()) return;
      if (crashes.length <= 2) win.reload(); else win.destroy(); // boucle de crash : on ferme ce post-it seulement
    });
    onEvent({ type: 'opened', id, bounds: b, top: entry.top });
    return true;
  }

  /** Point d'ouverture à côté du panneau (bouton de la fiche) ; décalé à chaque ouverture pour ne pas empiler. */
  function besidePanel(panel) {
    if (!finite(panel)) return null;
    const wa = screen.getDisplayMatching(panel).workArea;
    const off = (cascade++ % 6) * 26;
    const right = panel.x + panel.width + 16;
    const x = right + SIZE.width <= wa.x + wa.width ? right : panel.x - SIZE.width - 16;
    return { x: x + 40 + off, y: panel.y + 80 + off };
  }

  const idOf = sender => (sender ? byContents.get(sender.id) ?? null : null);
  const winOf = id => { const e = open.get(id); return e && !e.win.isDestroyed() ? e.win : null; };

  return {
    show, besidePanel, idOf,
    has: id => !!winOf(id),
    topOf: id => !!(open.get(id) && open.get(id).top),
    get count() { return open.size; },
    /** Contenu poussé par la page principale vers le post-it. */
    send(id, channel, payload) { const w = winOf(id); if (w) w.webContents.send(channel, payload); },
    close(id) { const w = winOf(id); if (w) w.close(); },
    setTop(id, top) {
      const e = open.get(id);
      if (!e || typeof top !== 'boolean') return;
      e.top = top; applyTop(e);
      e.win.webContents.send('sticky:top', top);
      onEvent({ type: 'top', id, top });
    },
    /** Application plein écran (vidéo, jeu) : les post-it passent derrière, puis reviennent. */
    setSuspended(on) { suspended = !!on; for (const e of open.values()) applyTop(e); },
    setQuitting() { quitting = true; },
    dispose() { quitting = true; for (const { win } of open.values()) if (!win.isDestroyed()) win.destroy(); open.clear(); byContents.clear(); }
  };
}

module.exports = { createStickies, SIZE, MAX_OPEN, validId, cleanBg };
