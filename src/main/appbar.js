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
 * Toute erreur -> `reserve()` renvoie null et l'appelant retombe sur le simple recouvrement.
 */
const ABE = { left: 0, right: 2 };
const CALLBACK_MSG = 0x0401; // WM_USER + 1
const ABN_POSCHANGED = 1;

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

function createAppBar({ native, screen, logger }) {
  let hwnd = null;
  const supported = !!native;

  function release() {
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
      const set = native.setPos(hwnd, edge, fitWidth(dock, queried, widthPx));
      if (!set) throw new Error('ABM_SETPOS a échoué');
      return screen.screenToDipRect(win, fromRect(set));
    } catch (e) {
      logger.warn('appbar : réservation impossible, repli sur recouvrement', e);
      release();
      return null;
    }
  }

  return { reserve, release, get supported() { return supported; }, get active() { return hwnd !== null; } };
}

module.exports = { createAppBar, edgeRect, fitWidth, ABE, CALLBACK_MSG, ABN_POSCHANGED };
