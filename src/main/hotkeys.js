'use strict';

/**
 * Raccourcis globaux personnalisables (« Afficher / masquer » et « Capture rapide »).
 * Format stocké dans les réglages : « Ctrl+Alt+N » (modificateurs dans l'ordre Ctrl, Alt, Shift ; touche A-Z, 0-9,
 * F1-F12 ou Space) ; chaîne vide = désactivé. Même règle que `validHotkey` de js/core/keys.js (test commun).
 * Règle : au moins Ctrl ou Alt ; pour une lettre, un chiffre ou Espace, au moins DEUX modificateurs
 * (un raccourci global à un seul modificateur volerait Ctrl+N, Alt+F… à toutes les applications).
 */
const HOTKEY_RE = /^(Ctrl\+)?(Alt\+)?(Shift\+)?([A-Z0-9]|F[1-9]|F1[0-2]|Space)$/;
const DEFAULTS = Object.freeze({ show: 'Ctrl+Alt+N', quick: 'Ctrl+Alt+Q' });
const IDS = Object.keys(DEFAULTS);

function validHotkey(h) {
  if (h === '') return true;
  if (typeof h !== 'string' || h.length > 30) return false;
  const m = HOTKEY_RE.exec(h);
  if (!m || !(m[1] || m[2])) return false;
  const mods = [m[1], m[2], m[3]].filter(Boolean).length;
  return /^F\d/.test(m[4]) || mods >= 2;
}
const toAccelerator = h => h.replace(/^Ctrl\+/, 'CommandOrControl+');

/**
 * `apply({ show, quick })` -> { show: état, quick: état } ; état : 'ok' | 'off' (désactivé) | 'taken' (refusé par le
 * système : déjà pris par une autre application) | 'same' (identique à l'autre raccourci de NoteDock).
 * Les anciens raccourcis sont toujours libérés d'abord.
 */
function createHotkeys({ globalShortcut, logger, actions, onChange = () => {} }) {
  let current = {};
  function apply(next) {
    for (const accel of Object.values(current)) { try { globalShortcut.unregister(accel); } catch { /* déjà libéré */ } }
    current = {};
    const out = {};
    for (const id of IDS) {
      const h = next[id];
      if (!h) { out[id] = 'off'; continue; }
      if (IDS.some(o => o !== id && out[o] === 'ok' && next[o] === h)) { out[id] = 'same'; continue; }
      const accel = toAccelerator(h);
      let ok = false;
      try { ok = globalShortcut.register(accel, actions[id]); } catch (e) { logger.warn('raccourci', accel, e); }
      if (ok) current[id] = accel; else logger.warn('raccourci déjà utilisé', accel);
      out[id] = ok ? 'ok' : 'taken';
    }
    try { onChange(); } catch (e) { logger.warn('raccourcis : mise à jour du menu', e); }
    return out;
  }
  /** Raccourcis réellement enregistrés { show?, quick? } (accélérateurs Electron), pour l'affichage. */
  const active = () => ({ ...current });
  /** Valeurs lues dans les réglages (absentes ou invalides -> défaut). */
  const fromSettings = s => Object.fromEntries(IDS.map(id => {
    const v = s && s[id === 'show' ? 'hotkeyShow' : 'hotkeyQuick'];
    return [id, validHotkey(v) ? v : DEFAULTS[id]];
  }));
  return { apply, fromSettings, active };
}

module.exports = { createHotkeys, validHotkey, toAccelerator, HOTKEY_DEFAULTS: DEFAULTS, HOTKEY_IDS: IDS };
