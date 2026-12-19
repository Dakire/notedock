'use strict';

/** Liaison réelle Win32 (SHAppBarMessage) via koffi. Renvoie null hors Windows ou si koffi est indisponible. */
function loadNative(logger) {
  if (process.platform !== 'win32') return null;
  try {
    const koffi = require('koffi');
    const RECT = koffi.struct('RECT', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
    const APPBARDATA = koffi.struct('APPBARDATA', {
      cbSize: 'uint32', hWnd: 'uintptr_t', uCallbackMessage: 'uint32', uEdge: 'uint32', rc: RECT, lParam: 'intptr_t'
    });
    const shell32 = koffi.load('shell32.dll');
    const SHAppBarMessage = shell32.func('uintptr_t __stdcall SHAppBarMessage(uint32_t dwMessage, _Inout_ APPBARDATA *pData)');
    const SHQueryUserNotificationState = shell32.func('int32 __stdcall SHQueryUserNotificationState(_Out_ int32 *pquns)');
    const ABM = { NEW: 0, REMOVE: 1, QUERYPOS: 2, SETPOS: 3 };
    const WINDOWPOS = koffi.struct('WINDOWPOS', { hwnd: 'uintptr_t', after: 'uintptr_t', x: 'int32', y: 'int32', cx: 'int32', cy: 'int32', flags: 'uint32' });
    // lParam d'un WM_WINDOWPOSCHANGING (tampon de hookWindowMessage) : adresse d'une WINDOWPOS que Windows lira APRÈS
    // le message ; la modifier change le déplacement appliqué.
    const posPtr = lp => koffi.decode(lp, 'void *');
    // Un HWND ne dépasse jamais 32 bits significatifs : un Number suffit (uintptr_t <-> Number côté koffi).
    const handle = buf => (buf.length >= 8 ? Number(buf.readBigUInt64LE(0)) : buf.readUInt32LE(0));
    const data = (hwnd, edge = 0, rc = { left: 0, top: 0, right: 0, bottom: 0 }, msg = 0) =>
      ({ cbSize: koffi.sizeof(APPBARDATA), hWnd: handle(hwnd), uCallbackMessage: msg, uEdge: edge, rc: { ...rc }, lParam: 0 });
    const call = (m, d) => { SHAppBarMessage(m, d); return d; };
    return {
      register: (hwnd, msg) => SHAppBarMessage(ABM.NEW, data(hwnd, 0, undefined, msg)) !== 0,
      unregister: hwnd => { SHAppBarMessage(ABM.REMOVE, data(hwnd)); },
      queryPos: (hwnd, edge, rc) => call(ABM.QUERYPOS, data(hwnd, edge, rc)).rc,
      setPos: (hwnd, edge, rc) => call(ABM.SETPOS, data(hwnd, edge, rc)).rc,
      readPos: lp => { const p = koffi.decode(posPtr(lp), WINDOWPOS); return { x: p.x, y: p.y, cx: p.cx, cy: p.cy, flags: p.flags }; },
      writePos: (lp, r) => { const ptr = posPtr(lp); for (const k of ['x', 'y', 'cx', 'cy']) koffi.encode(ptr, koffi.offsetof(WINDOWPOS, k), 'int32', r[k]); },
      /** État QUERY_USER_NOTIFICATION_STATE (0 si l'appel échoue). */
      notificationState: () => { const out = [0]; return SHQueryUserNotificationState(out) === 0 ? out[0] : 0; }
    };
  } catch (e) {
    logger.warn('appbar : koffi / shell32 indisponible', e);
    return null;
  }
}

module.exports = { loadNative };
