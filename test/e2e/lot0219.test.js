'use strict';
// 0.2.19 — largeur minimale 240 px : barre du haut et bouton + entièrement visibles.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, tmpDir } = require('./helpers');

test('panneau à 240 px : largeur acceptée, boutons de la barre du haut et + dans le panneau', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 13, settings: { width: 240, dock: 'right', reserveSpace: false, alwaysOnTop: false }, projects: [], tasks: [], notes: [] }));
  const { app, page } = await launch(dir);
  try {
    const out = () => page.evaluate(() => ['#btnHide', '#btnSettings', '#btnPin', '#btnAdd'].filter(sel => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return !(r.width > 0 && r.left >= 0 && r.right <= document.documentElement.clientWidth);
    }));
    assert.ok(await page.evaluate(() => document.documentElement.clientWidth) < 260);
    assert.deepEqual(await out(), []);
    await page.click('.tab[data-tab="tasks"]');
    assert.deepEqual(await out(), []);
    // le curseur de largeur des paramètres descend à 240
    await page.click('#btnSettings');
    await page.click('[data-scat="window"]');
    assert.equal(await page.locator('#wRange').getAttribute('min'), '240');
  } finally {
    await closeApp(app);
  }
});

test('poignée de largeur : bord intérieur selon le côté, absente en flottant ; les boutons d’action restent cliquables', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 13, settings: { width: 400, dock: 'right', reserveSpace: false, alwaysOnTop: false }, projects: [], tasks: [], notes: [] }));
  const { app, page } = await launch(dir);
  try {
    const rect = () => page.locator('#grip').evaluate(el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, w: r.width, vw: document.documentElement.clientWidth }; });
    let r = await rect();
    assert.ok(r.w >= 4 && r.left === 0, `à droite : poignée au bord gauche ${JSON.stringify(r)}`);
    assert.equal(await page.locator('#grip').evaluate(el => getComputedStyle(el).cursor), 'ew-resize');
    // un attribut data-dock hors des boutons de position ferait de chaque clic un « changer de bord »
    assert.equal(await page.locator('[data-dock]').count(), 3);
    await page.click('.tab[data-tab="tasks"]');
    const before = await page.locator('#btnView').getAttribute('title');
    await page.click('#btnView');
    assert.notEqual(await page.locator('#btnView').getAttribute('title'), before, 'le bouton de vue doit agir');
    await page.click('#dockSeg [data-dock="left"]');
    await page.waitForTimeout(300);
    r = await rect();
    assert.ok(Math.abs(r.right - r.vw) < 1, `à gauche : poignée au bord droit ${JSON.stringify(r)}`);
    await page.click('#dockSeg [data-dock="float"]');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#grip').isVisible(), false);
  } finally {
    await closeApp(app);
  }
});
