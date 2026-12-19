'use strict';
// 0.2.19 : poignée visible du bord intérieur du panneau ancré. La largeur suit le curseur (DIP lu par le processus
// principal) ; la réservation d'espace n'est recalée qu'au relâchement ; un geste abandonné se termine seul.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { wait, fakeWindows, harness, ONE, TWO, settle } = require('./fake-windows');

/** Geste avec la poignée : curseur posé sur le bord intérieur, puis déplacé de `dw` (largeur) en quelques pas. */
async function gripDrag(h, sys, dw, { steps = 5, end = true } = {}) {
  const b = h.bounds, left = h.wm.settings.dock === 'left';
  const edge = left ? b.x + b.width : b.x;
  Object.assign(sys.cursor, { x: edge, y: b.y + 300 });
  h.wm.grip('start');
  for (let i = 1; i <= steps; i++) {
    sys.cursor.x = edge + (left ? 1 : -1) * Math.round(dw * i / steps);
    h.wm.grip('move');
    await wait(10);
  }
  if (end) h.wm.grip('end');
}

for (const scale of [1, 1.25, 1.75]) {
  for (const dock of ['left', 'right']) {
    test(`lot0219 poignée : ${dock}, ${scale * 100} %, avec réservation : réduire puis agrandir, largeur gardée`, async () => {
      const sys = fakeWindows(ONE(scale));
      const h = harness(sys, { dock, width: 500, reserveSpace: true, alwaysOnTop: false });
      await settle(h);
      const sets = sys.native.sets.length;
      await gripDrag(h, sys, -150, { end: false });
      assert.equal(h.bounds.width, 350, 'la fenêtre suit le curseur pendant le geste');
      assert.equal(sys.native.sets.length, sets, 'pas de réservation pendant le geste');
      h.wm.grip('end');
      await wait(450);
      assert.equal(h.wm.settings.width, 350);
      assert.deepEqual(h.patches.at(-1), { width: 350 });
      assert.equal(h.bounds.width, 350);
      assert.ok(sys.native.sets.length > sets, 'réservation recalée au relâchement');
      const wa = sys.screen.getDisplayMatching(h.bounds).workArea, d = sys.screen.getDisplayMatching(h.bounds).bounds;
      assert.equal(wa.width, d.width - 350, 'bande réservée = nouvelle largeur');
      await gripDrag(h, sys, 120);
      await wait(450);
      assert.equal(h.wm.settings.width, 470);
      assert.equal(h.topmost, false, 'jamais laissé au premier plan');
    });
  }
}

test('lot0219 poignée : deux écrans, panneau à gauche du second ; bornes min/max respectées', async () => {
  const sys = fakeWindows(TWO(1, 1.25));
  const h = harness(sys, { dock: 'left', width: 420, reserveSpace: true, alwaysOnTop: false });
  h.wm.win.setBounds({ x: sys.displays[1].x + 100, y: 0, width: 420, height: 700 });
  await settle(h);
  await gripDrag(h, sys, -1000);
  await wait(450);
  assert.equal(h.wm.settings.width, 240, 'plancher 240 px');
  assert.equal(h.bounds.x, sys.displays[1].x, 'toujours collé au bord gauche du second écran');
  await gripDrag(h, sys, 5000);
  await wait(450);
  assert.equal(h.wm.settings.width, 900, 'plafond 900 px');
});

test('lot0219 poignée : messages hors d’ordre ou panneau flottant -> ignorés', async () => {
  const sys = fakeWindows(ONE(1));
  const h = harness(sys, { dock: 'right', width: 400, reserveSpace: false, alwaysOnTop: false });
  await settle(h);
  // « move » / « end » sans « start » (message isolé ou hors d'ordre) : ignorés
  sys.cursor.x = 0;
  h.wm.grip('move'); h.wm.grip('end'); h.wm.grip('n’importe quoi');
  assert.equal(h.wm.settings.width, 400);
  assert.deepEqual(h.patches, []);
  // flottant : la poignée n'agit pas
  h.wm.apply({ dock: 'float' });
  await settle(h);
  const fb = h.bounds;
  sys.cursor.x = 10;
  h.wm.grip('start'); h.wm.grip('move'); h.wm.grip('end');
  assert.deepEqual(h.bounds, fb);
});

/** Relevé des bornes toutes les 5 ms pendant `ms` (le saut réel durait ≈ 170 ms). */
async function sample(h, ms) {
  const seen = [];
  for (let t = 0; t < ms; t += 5) { seen.push(h.bounds.x); await wait(5); }
  return seen;
}

for (const dock of ['left', 'right']) {
  test(`lot0219 saut après SETPOS (${dock}) : la poussée de Windows est annulée, le panneau ne quitte jamais le bord`, async () => {
    const sys = fakeWindows(ONE(1.75), { posHook: true });
    const h = harness(sys, { dock, width: 500, reserveSpace: true, alwaysOnTop: false });
    await settle(h);
    const edgeX = () => (dock === 'left' ? 0 : sys.displays[0].width - h.wm.settings.width);
    h.wm.apply({ width: 350 }); // curseur des paramètres
    const xs = await sample(h, 400);
    assert.ok(h.pushes.length > 0, 'Windows a bien tenté de pousser la fenêtre');
    assert.deepEqual([...new Set(xs)], [edgeX()], `x pendant le recalage : ${[...new Set(xs)]}`);
    assert.equal(h.bounds.width, 350);
  });
}

test('lot0219 saut après SETPOS : témoin sans le hook (ancien comportement) -> la fenêtre sort du bord', async () => {
  const sys = fakeWindows(ONE(1.75)); // pas de readPos / writePos
  const h = harness(sys, { dock: 'left', width: 500, reserveSpace: true, alwaysOnTop: false });
  await settle(h);
  h.wm.apply({ width: 350 });
  const xs = await sample(h, 400);
  assert.ok(xs.some(x => x > 0), 'le témoin doit montrer le saut');
});

test('lot0219 saut après SETPOS : geste de l’utilisateur et déplacement tardif jamais bloqués', async () => {
  const sys = fakeWindows(ONE(1), { posHook: true });
  const h = harness(sys, { dock: 'left', width: 500, reserveSpace: true, alwaysOnTop: false });
  await settle(h);
  // redimensionnement à la souris juste après un SETPOS : suit la souris
  h.wm.apply({ width: 480 });
  await h.drag(-100);
  await wait(450);
  assert.equal(h.wm.settings.width, 380);
  // longtemps après le dernier SETPOS (Win+flèche, autre outil) : laissé passer
  await wait(600);
  h.wm.win.setBounds({ x: 700, y: 0, width: 380, height: 700 });
  assert.equal(h.bounds.x, 700);
});
