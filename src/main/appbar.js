'use strict';

/**
 * Réservation de l'espace écran (« AppBar » Windows) : les autres fenêtres se redimensionnent
 * et ne passent plus sous le panneau, comme Sticky Notes ou la barre des tâches.
 *
 * Le code ne dépend que d'une interface `native` injectable (réelle : appbar-win32.js ; tests : faux) :
 *   register(hwnd, callbackMsg) -> bool      ABM_NEW
 *   unregister(hwnd)                         ABM_REMOVE
 *   queryPos(hwnd, edge, rect) -> rect|null  ABM_QUERYPOS  (rect en pixels physiques {left,top,right,bottom})
 *   setPos(hwnd, edge, rect) -> rect|null    ABM_SETPOS
 *   notificationState() -> number            SHQueryUserNotificationState (facultatif)
 *   readPos(lParam) / writePos(lParam, rect)  WINDOWPOS d'un WM_WINDOWPOSCHANGING (facultatif, px physiques)
 * Toute erreur -> `reserve()` renvoie null et l'appelant retombe sur le simple recouvrement.
 */
const ABE = { left: 0, right: 2 };
const CALLBACK_MSG = 0x0401; // WM_USER + 1
const ABN_POSCHANGED = 1;
const ABN_FULLSCREENAPP = 2;
// QUNS_BUSY (application plein écran), QUNS_RUNNING_D3D_FULL_SCREEN (jeu), QUNS_PRESENTATION_MODE
const FULLSCREEN_STATES = new Set([2, 3, 4]);

/** Rectangle pixels physiques de la bande à réserver sur le bord d'un écran. */
function edgeRect(dock, displayPx, widthPx) {
  return dock === 'left'
    ? { left: displayPx.left, top: displayPx.top, right: displayPx.left + widthPx, bottom: displayPx.bottom }
    : { left: displayPx.right - widthPx, top: displayPx.top, right: displayPx.right, bottom: displayPx.bottom };
}

/** Après QUERYPOS le système a pu rogner la bande (autre barre sur le même bord) : on garde notre largeur. */
function fitWidth(dock, rc, widthPx) {
  return dock === 'left' ? { ...rc, right: rc.left + widthPx } : { ...rc, left: rc.right - widthPx };
}

const toRect = r => ({ left: r.x, top: r.y, right: r.x + r.width, bottom: r.y + r.height });
const fromRect = r => ({ x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top });

const sameRect = (a, b) => !!a && !!b && a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;

function createAppBar({ native, screen, logger, now = Date.now }) {
  let hwnd = null;
  let lastSetAt = -Infinity; // instant du dernier ABM_SETPOS envoyé
  let last = null; // dernière position appliquée { edge, rect } (pixels physiques)
  const supported = !!native;

  function release() {
    last = null;
    if (hwnd === null) return;
    try { native.unregister(hwnd); } catch (e) { logger.warn('appbar : retrait', e); }
    hwnd = null;
  }

  /**
   * Réserve `width` (DIP) sur le bord `dock` de l'écran de la fenêtre.
   * Renvoie le rectangle final en DIP, ou null (non supporté / échec).
   */
  function reserve(win, { dock, width }) {
    if (!supported || !(dock in ABE)) { release(); return null; }
    try {
      const handle = win.getNativeWindowHandle();
      const display = screen.getDisplayMatching(win.getBounds());
      const displayPx = toRect(screen.dipToScreenRect(win, display.bounds));
      const widthPx = screen.dipToScreenRect(win, { x: 0, y: 0, width, height: 1 }).width;
      if (hwnd === null) {
        if (!native.register(handle, CALLBACK_MSG)) throw new Error('ABM_NEW refusé');
        hwnd = handle;
      }
      const edge = ABE[dock];
      const queried = native.queryPos(hwnd, edge, edgeRect(dock, displayPx, widthPx));
      if (!queried) throw new Error('ABM_QUERYPOS a échoué');
      const wanted = fitWidth(dock, queried, widthPx);
      // Position inchangée : pas de nouveau SETPOS. Chaque SETPOS recalcule la zone de travail et fait
      // réarranger les fenêtres par Windows (dont la nôtre) : le répéter à l'identique entretient une boucle.
      if (last && last.edge === edge && sameRect(last.wanted, wanted)) return screen.screenToDipRect(win, fromRect(last.rect));
      const set = native.setPos(hwnd, edge, wanted);
      if (!set) throw new Error('ABM_SETPOS a échoué');
      lastSetAt = now();
      last = { edge, wanted, rect: { ...set } };
      return screen.screenToDipRect(win, fromRect(set));
    } catch (e) {
      logger.warn('appbar : réservation impossible, repli sur recouvrement', e);
      release();
      return null;
    }
  }

  /** Une application plein écran (vidéo, jeu, présentation) est-elle au premier plan ? Faux si on ne sait pas. */
  function fullscreenBusy() {
    if (!supported || typeof native.notificationState !== 'function') return false;
    try { return FULLSCREEN_STATES.has(native.notificationState()); } catch { return false; }
  }

  /** WINDOWPOS d'un WM_WINDOWPOSCHANGING (null si indisponible ou illisible). */
  function readPos(lp) {
    if (!supported || typeof native.readPos !== 'function' || !lp) return null;
    try { return native.readPos(lp); } catch (e) { logger.warn('appbar : lecture WINDOWPOS', e); return null; }
  }
  function writePos(lp, r) {
    try { native.writePos(lp, r); return true; } catch (e) { logger.warn('appbar : écriture WINDOWPOS', e); return false; }
  }

  return { reserve, release, fullscreenBusy, readPos, writePos, get lastSetAt() { return lastSetAt; }, get supported() { return supported; }, get active() { return hwnd !== null; } };
}

module.exports = { createAppBar, edgeRect, fitWidth, ABE, CALLBACK_MSG, ABN_POSCHANGED, ABN_FULLSCREENAPP };
