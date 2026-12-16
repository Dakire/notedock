// 0.2.10 — ajout rapide depuis la zone de notification : menu, raccourcis affichés, mise à jour après changement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createTray } = require('../../src/main/tray.js');
const { createHotkeys } = require('../../src/main/hotkeys.js');

/** Faux Tray / Menu : garde le dernier modèle de menu. */
function fakeTray() {
  const state = { menus: [], handlers: {} };
  class Tray {
    constructor() { state.tray = this; }
    setToolTip(t) { state.tip = t; }
    on(ev, fn) { state.handlers[ev] = fn; }
    setContextMenu(m) { state.menus.push(m); }
  }
  const Menu = { buildFromTemplate: t => t };
  const nativeImage = { createFromPath: () => ({ resize: () => ({}) }) };
  return { state, Tray, Menu, nativeImage };
}
const item = (menu, label) => menu.find(i => i.label === label);

test('zone de notification : nouvelle note, nouvelle tâche, capture rapide ; raccourcis actifs affichés sans être enregistrés', () => {
  const { state, Tray, Menu, nativeImage } = fakeTray();
  const calls = [];
  let keys = { show: 'CommandOrControl+Alt+N', quick: 'CommandOrControl+Alt+Q' };
  const wm = { settings: { dock: 'right' }, toggle: () => calls.push('toggle'), patch: p => calls.push(p) };
  const t = createTray({ Tray, Menu, nativeImage, iconPath: 'x', wm, onQuit: () => calls.push('quit'), onQuick: k => calls.push(['quick', k]), getHotkeys: () => keys });
  let menu = state.menus.at(-1);
  assert.deepEqual(menu.filter(i => i.label).map(i => i.label), ['Afficher / masquer', 'Nouvelle note', 'Nouvelle tâche', 'Capture rapide', 'Docker à gauche', 'Docker à droite', 'Fenêtre flottante', 'Quitter NoteDock']);
  item(menu, 'Nouvelle note').click(); item(menu, 'Nouvelle tâche').click(); item(menu, 'Capture rapide').click();
  assert.deepEqual(calls, [['quick', 'note'], ['quick', 'task'], ['quick', null]]);
  assert.equal(item(menu, 'Capture rapide').accelerator, 'CommandOrControl+Alt+Q');
  assert.equal(item(menu, 'Capture rapide').registerAccelerator, false);
  assert.equal(item(menu, 'Afficher / masquer').accelerator, 'CommandOrControl+Alt+N');
  assert.equal(item(menu, 'Nouvelle note').accelerator, undefined);
  assert.equal(item(menu, 'Docker à droite').checked, true);
  // raccourci désactivé : plus affiché après refresh
  keys = { show: 'CommandOrControl+Alt+N' };
  t.refresh();
  menu = state.menus.at(-1);
  assert.equal(item(menu, 'Capture rapide').accelerator, undefined);
  assert.equal('registerAccelerator' in item(menu, 'Capture rapide'), false);
  // sans getHotkeys / onQuick (appel ancien) : menu construit quand même
  const f2 = fakeTray();
  createTray({ Tray: f2.Tray, Menu: f2.Menu, nativeImage: f2.nativeImage, iconPath: 'x', wm, onQuit() {} });
  assert.doesNotThrow(() => item(f2.state.menus.at(-1), 'Nouvelle note').click());
});

test('raccourcis globaux : active() renvoie les raccourcis réellement pris ; onChange après chaque application', () => {
  const reg = new Map(), taken = new Set(['CommandOrControl+Alt+T']);
  const globalShortcut = {
    register: (a, fn) => { if (taken.has(a) || reg.has(a)) return false; reg.set(a, fn); return true; },
    unregister: a => { reg.delete(a); }
  };
  let changes = 0;
  const h = createHotkeys({ globalShortcut, logger: { warn() {} }, actions: { show() {}, quick() {} }, onChange: () => { changes++; } });
  h.apply({ show: 'Ctrl+Alt+N', quick: 'Ctrl+Alt+Q' });
  assert.deepEqual(h.active(), { show: 'CommandOrControl+Alt+N', quick: 'CommandOrControl+Alt+Q' });
  h.apply({ show: 'Ctrl+Alt+T', quick: 'Alt+Shift+F' });
  assert.deepEqual(h.active(), { quick: 'Alt+Shift+F' }); // « show » refusé par le système : rien d'affiché
  assert.equal(changes, 2);
  const copy = h.active(); copy.show = 'x';
  assert.equal(h.active().show, undefined); // copie : l'état interne ne bouge pas
  // une erreur du rappel n'empêche pas l'enregistrement
  const warned = [];
  const h2 = createHotkeys({ globalShortcut: { register: () => true, unregister() {} }, logger: { warn: (...a) => warned.push(a[0]) }, actions: { show() {}, quick() {} }, onChange: () => { throw new Error('menu'); } });
  assert.deepEqual(h2.apply({ show: 'Ctrl+Alt+N', quick: '' }), { show: 'ok', quick: 'off' });
  assert.equal(warned.length, 1);
});
