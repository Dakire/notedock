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
