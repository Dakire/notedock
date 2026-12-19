'use strict';
// 0.2.18 : panneau ancré avec « Réserver l'espace » : on pouvait l'agrandir à la souris, pas le réduire.
// Séquence relevée sur un vrai Windows 11 (175 %, journal [dock] temporaire) puis rejouée ici avec un faux Windows :
//  - la zone de travail exclut la bande réservée (comme le vrai SystemParametersInfo) ;
//  - après chaque ABM_SETPOS, Windows sort lui-même la fenêtre de la bande, puis signale le changement d'affichage ;
//  - une boucle de redimensionnement démarrée sans « au-dessus » ne peut pas déplacer le bord vers l'intérieur
//    (la fenêtre reste à sa largeur de départ) : c'est le blocage observé, cause du bug.
// La vraie réservation Windows reste à valider à la main (TODO.md) ; ceci ne simule que ce qui a été mesuré.
const { test } = require('node:test');
const assert = require('node:assert/strict');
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
function fakeWindows(displays) {
  const listeners = {};
  let bar = null; // { display, edge, rect (px) }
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
    getCursorScreenPoint: () => ({ x: 0, y: 0 })
  };
  const emitScreen = ev => (listeners[ev] || []).forEach(fn => fn({}, {}, ['workArea']));
  let afterSet = () => {};
  const native = {
    sets: [],
    register: () => true,
    unregister: () => { bar = null; },
    notificationState: () => 5,
    queryPos: (_h, _e, rc) => ({ ...rc, bottom: rc.bottom }),
    setPos: (_h, edge, rc) => {
      native.sets.push({ edge, rc });
      const d = displays.find(x => px(x, x.x) <= rc.left && rc.left < px(x, x.x + x.width)) || displays[0];
      bar = { display: d, edge, rect: { ...rc } };
      afterSet();
      return { ...rc };
    }
  };
  return { screen, native, work, displays, emitScreen, onSet: fn => { afterSet = fn; } };
}

function harness(sys, initial) {
  const handlers = {}, hooks = {}, tops = [];
  let bounds = { x: 0, y: 0, width: 400, height: 700 }, topmost = false, sizing = null;
  class FakeBW {
    constructor() { this.webContents = { on() {}, send() {} }; }
    setMenuBarVisibility() {} loadFile() {} setMinimumSize() {} once() {} focus() {} show() {} hide() {}
    setAlwaysOnTop(v) { topmost = !!v; tops.push(!!v); }
    isAlwaysOnTop() { return topmost; }
    setBounds(b) { bounds = { ...b }; }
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
      if (inBand && !sizing) { bounds = { ...bounds, x: bounds.x < wa.x ? wa.x + 6 : wa.x + wa.width - bounds.width - 6 }; handlers.move(); handlers.resize(); }
      setTimeout(() => sys.emitScreen('display-metrics-changed'), 30);
    }, 20);
  });

  /** Geste réel : clic sur la bordure, déplacements, relâchement. `dw` : variation de largeur en DIP (négatif = réduire). */
  async function drag(dw, { steps = 6, pause = 15, edge } = {}) {
    const st = wm.settings;
    const ht = edge || (st.dock === 'left' ? HTRIGHT : HTLEFT);
    if (hooks[WM_NCLBUTTONDOWN]) hooks[WM_NCLBUTTONDOWN](u32(ht), u32(0));
    const start = { ...bounds };
    sizing = { start, blocked: !topmost }; // Windows fige la contrainte au DÉBUT de la boucle
    for (let i = 1; i <= steps; i++) {
      handlers['will-resize']();
      // Bord droit d'un panneau à gauche (ou bord gauche d'un panneau à droite) : la largeur suit la souris…
      let width = start.width + Math.round(dw * i / steps);
      if (sizing.blocked && width < start.width) width = start.width; // …sauf réduction bloquée par Windows
      bounds = st.dock === 'left' ? { ...start, width } : { ...start, x: start.x + start.width - width, width };
      handlers.resize();
      await wait(pause);
    }
    sizing = null;
    if (hooks[WM_EXITSIZEMOVE]) hooks[WM_EXITSIZEMOVE](u32(0), u32(0));
    handlers.resized();
  }
  return { wm, hooks, handlers, tops, patches, drag, get bounds() { return { ...bounds }; }, get topmost() { return topmost; } };
}

const ONE = scale => [{ x: 0, y: 0, width: Math.round(1920 / scale), height: Math.round(1080 / scale), scale, taskbar: 30 }];
const TWO = (s1, s2) => [{ x: 0, y: 0, width: Math.round(1920 / s1), height: Math.round(1080 / s1), scale: s1, taskbar: 30 },
  { x: Math.round(1920 / s1), y: 0, width: Math.round(2560 / s2), height: Math.round(1440 / s2), scale: s2, taskbar: 0 }];

async function settle(h) { h.wm.layout(); await wait(450); }

test('lot0218 : réservé + « au-dessus » désactivé : clic sur la bordure -> au-dessus pendant la boucle, réglage rétabli à la sortie', async () => {
  const sys = fakeWindows(ONE(1.75));
  const h = harness(sys, { dock: 'left', width: 400, reserveSpace: true, alwaysOnTop: false });
  await settle(h);
  assert.equal(h.topmost, false);
  h.hooks[WM_NCLBUTTONDOWN](u32(HTRIGHT), u32(0));
  assert.equal(h.topmost, true, 'au premier plan avant le début de la boucle');
  h.wm.layout(); // relayout intercalé pendant la boucle : ne retire pas le premier plan
  assert.equal(h.topmost, true);
  h.hooks[WM_EXITSIZEMOVE](u32(0), u32(0)); // simple clic, sans déplacement
  assert.equal(h.topmost, false, 'réglage de l’utilisateur rétabli');
  // Barre de titre, ou pas de réservation, ou déjà au-dessus : rien ne change
  const n = h.tops.length;
  h.hooks[WM_NCLBUTTONDOWN](u32(HTCAPTION), u32(0));
  assert.equal(h.tops.length, n);
  h.wm.apply({ reserveSpace: false });
  const m = h.tops.length;
  h.hooks[WM_NCLBUTTONDOWN](u32(HTRIGHT), u32(0));
  assert.equal(h.tops.slice(m).includes(true), false, 'sans réservation : rien');
  h.hooks[WM_EXITSIZEMOVE](u32(0), u32(0));
  h.wm.dispose();
});

for (const scale of [1, 1.25, 1.75]) {
  for (const dock of ['left', 'right']) {
    test(`lot0218 : ${dock}, ${scale * 100} %, réservé, « au-dessus » désactivé : réduire puis agrandir à la souris`, async () => {
      const sys = fakeWindows(ONE(scale));
      const h = harness(sys, { dock, width: 643, reserveSpace: true, alwaysOnTop: false });
      await settle(h);
      await h.drag(-150);
      await wait(450);
      assert.ok(Math.abs(h.wm.settings.width - 493) <= 2, `réduit : ${h.wm.settings.width}`);
      assert.ok(Math.abs(h.bounds.width - h.wm.settings.width) <= 2, 'fenêtre à la largeur gardée');
      const wa = sys.screen.getDisplayMatching(h.bounds).workArea, d = sys.screen.getDisplayMatching(h.bounds).bounds;
      assert.ok(Math.abs((dock === 'left' ? h.bounds.x : h.bounds.x + h.bounds.width) - (dock === 'left' ? d.x : d.x + d.width)) <= 1, `recollé au bord : ${JSON.stringify(h.bounds)} ${JSON.stringify(d)}`);
      assert.ok(Math.abs((dock === 'left' ? wa.x - d.x : d.x + d.width - (wa.x + wa.width)) - h.wm.settings.width) <= 2, 'espace réservé = nouvelle largeur');
      assert.equal(h.topmost, false);
      await h.drag(+100);
      await wait(450);
      assert.ok(Math.abs(h.wm.settings.width - 593) <= 2, `agrandi : ${h.wm.settings.width}`);
      assert.equal(h.wm.settings.reserveSpace, true, 'le coupe-circuit ne s’est pas déclenché');
      assert.equal(h.wm.settings.dock, dock);
      assert.deepEqual(h.patches.at(-1), { dock, width: h.wm.settings.width });
      h.wm.dispose();
    });
  }
}

test('lot0218 : deux écrans (100 % + 125 %), panneau à droite du premier puis à gauche du second', async () => {
  for (const [dock, onSecond] of [['right', false], ['left', true]]) {
    const sys = fakeWindows(TWO(1, 1.25));
    const h = harness(sys, { dock, width: 420, reserveSpace: true, alwaysOnTop: false });
    if (onSecond) h.wm.win.setBounds({ x: sys.displays[1].x + 100, y: 0, width: 420, height: 700 }); // fenêtre sur le second écran
    await settle(h);
    await h.drag(-120);
    await wait(450);
    assert.ok(Math.abs(h.wm.settings.width - 300) <= 2, `${dock} : ${h.wm.settings.width}`);
    assert.equal(h.wm.settings.dock, dock);
    const d = sys.screen.getDisplayMatching(h.bounds).bounds;
    assert.equal(d.x, sys.displays[onSecond ? 1 : 0].x, 'resté sur le même écran');
    h.wm.dispose();
  }
});

test('lot0218 : la largeur finale est gardée même si un relayout tombe juste après le relâchement (ABN_POSCHANGED)', async () => {
  const sys = fakeWindows(ONE(1));
  const h = harness(sys, { dock: 'left', width: 400, reserveSpace: true, alwaysOnTop: true });
  await settle(h);
  await h.drag(-80);
  h.wm.layout(); // message AppBar ou changement d'affichage dans les 220 ms qui suivent
  await wait(450);
  assert.equal(h.wm.settings.width, 320);
  assert.ok(Math.abs(h.bounds.width - 320) <= 2);
  h.wm.dispose();
});

test('lot0218 : geste très court juste après un recollage (fenêtre « programmatique ») : largeur gardée', async () => {
  const sys = fakeWindows(ONE(1));
  const h = harness(sys, { dock: 'right', width: 400, reserveSpace: true, alwaysOnTop: true });
  await settle(h);
  h.wm.apply({ width: 450 }); // recollage (setBounds) : fenêtre programmatique 300 ms
  await h.drag(-60, { steps: 2, pause: 5 }); // relâché avant la fin de ces 300 ms
  await wait(450);
  assert.equal(h.wm.settings.width, 390);
  h.wm.dispose();
});

test('lot0218 : sans réservation et en flottant, aucun passage au premier plan au redimensionnement', async () => {
  const sys = fakeWindows(ONE(1.25));
  for (const initial of [{ dock: 'left', width: 400, reserveSpace: false, alwaysOnTop: false }, { dock: 'float', width: 400, reserveSpace: true, alwaysOnTop: false }]) {
    const h = harness(sys, initial);
    await settle(h);
    const n = h.tops.length;
    h.hooks[WM_NCLBUTTONDOWN](u32(HTRIGHT), u32(0));
    h.hooks[WM_EXITSIZEMOVE](u32(0), u32(0));
    assert.equal(h.tops.slice(n).includes(true), false, JSON.stringify(initial));
    h.wm.dispose();
  }
});

/* ---- Données : un data.json qu'on ne peut pas lire n'est jamais pris pour un fichier corrompu ---- */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStorage } = require('../../src/main/storage');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notedock-lot0218-'));
const lockErr = code => Object.assign(new Error(`${code}: resource busy or locked`), { code });

/** Fait échouer fs.readFileSync / renameSync / copyFileSync sur data.json le temps de `fn`. */
function withLocks({ read = 0, rename = false, copy = false }, fn) {
  const orig = { readFileSync: fs.readFileSync, renameSync: fs.renameSync, copyFileSync: fs.copyFileSync };
  let reads = 0;
  const isData = p => path.basename(String(p)) === 'data.json';
  fs.readFileSync = function (p, ...a) { if (isData(p) && (read === Infinity || reads++ < read)) throw lockErr('EBUSY'); return orig.readFileSync.call(this, p, ...a); };
  fs.renameSync = function (p, ...a) { if (rename && isData(p)) throw lockErr('EPERM'); return orig.renameSync.call(this, p, ...a); };
  fs.copyFileSync = function (p, ...a) { if (copy && isData(p)) throw lockErr('EPERM'); return orig.copyFileSync.call(this, p, ...a); };
  try { return fn(); } finally { Object.assign(fs, orig); }
}

test('lot0218 stockage : verrou passager à la lecture (antivirus) -> relu après quelques essais, rien mis de côté', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), '{"v":13,"ok":1}');
  const r = withLocks({ read: 2 }, () => createStorage(dir).load());
  assert.deepEqual(r, { text: '{"v":13,"ok":1}', source: 'main', recovered: false });
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.startsWith('data.corrupt')), []);
});

test('lot0218 stockage : verrou durable à la lecture -> erreur claire ; data.json ni renommé ni remplacé par une sauvegarde', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), '{"v":13,"recent":1}');
  fs.writeFileSync(path.join(dir, 'data.json.bak'), '{"v":13,"old":1}');
  assert.throws(() => withLocks({ read: Infinity }, () => createStorage(dir).load()), /inaccessible \(EBUSY\)/);
  assert.equal(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), '{"v":13,"recent":1}');
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.startsWith('data.corrupt')), []);
});

test('lot0218 stockage : fichier corrompu qu’on ne peut pas renommer -> copié de côté, puis sauvegarde restaurée', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), '{corrompu');
  fs.writeFileSync(path.join(dir, 'data.json.bak'), '{"v":13,"bak":1}');
  const r = withLocks({ rename: true }, () => createStorage(dir).load());
  assert.equal(r.source, 'bak');
  const aside = fs.readdirSync(dir).filter(f => f.startsWith('data.corrupt'));
  assert.equal(aside.length, 1);
  assert.equal(fs.readFileSync(path.join(dir, aside[0]), 'utf8'), '{corrompu');
});

test('lot0218 stockage : fichier corrompu ni renommable ni copiable -> erreur (lecture seule), aucune restauration qui l’écraserait', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), '{corrompu');
  fs.writeFileSync(path.join(dir, 'data.json.bak'), '{"v":13,"bak":1}');
  assert.throws(() => withLocks({ rename: true, copy: true }, () => createStorage(dir).load()), /impossible à mettre de côté/);
  assert.equal(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), '{corrompu');
});

test('lot0218 stockage : premier enregistrement dans un format plus récent -> copie « avant migration » intacte, listée et restaurable', async () => {
  const dir = tmpDir();
  const old = '{"v":12,"settings":{},"notes":[{"id":"n1"}]}';
  fs.writeFileSync(path.join(dir, 'data.json'), old);
  let t = Date.UTC(2026, 11, 19, 10, 0, 0);
  const s = createStorage(dir, { now: () => t });
  assert.equal(s.load().text, old);
  await s.save('{"v":13,"settings":{},"notes":[{"id":"n1"}]}');
  t += 60000;
  await s.save('{"v":13,"settings":{},"notes":[]}'); // enregistrements suivants : pas de nouvelle copie
  const mig = fs.readdirSync(path.join(dir, 'backups')).filter(f => f.startsWith('avant-migration'));
  assert.deepEqual(mig, ['avant-migration-v12-20261219-100000.json']);
  assert.equal(fs.readFileSync(path.join(dir, 'backups', mig[0]), 'utf8'), old);
  const info = await s.info();
  assert.ok(info.items.some(i => i.kind === 'migration' && i.name === mig[0]));
  assert.equal(await s.readBackup(mig[0]), old);
  // Même format : jamais de copie ; nom hors motif : refusé
  const dir2 = tmpDir();
  fs.writeFileSync(path.join(dir2, 'data.json'), '{"v":13}');
  const s2 = createStorage(dir2);
  s2.load();
  await s2.save('{"v":13,"x":1}');
  assert.deepEqual(fs.readdirSync(path.join(dir2, 'backups')).filter(f => f.startsWith('avant-migration')), []);
  await assert.rejects(s.readBackup('avant-migration-v12-../../x.json'), /inconnue/);
});
