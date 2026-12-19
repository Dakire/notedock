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

const { wait, fakeWindows, harness, ONE, TWO, settle, u32, WM_NCLBUTTONDOWN, WM_EXITSIZEMOVE, HTRIGHT, HTCAPTION } = require('./fake-windows');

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
