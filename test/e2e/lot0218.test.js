'use strict';
// 0.2.18 — panneau étroit (300 px, largeur minimale) : le bouton + de la barre du bas reste dans le panneau,
// et la molette fait défiler les bandes de puces dont la barre de défilement est masquée.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, tmpDir } = require('./helpers');

test('panneau à 300 px : bouton + visible dans Tout et Notes, molette sur la bande de puces', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 13, settings: { width: 300, dock: 'right', reserveSpace: false, alwaysOnTop: false }, projects: [], tasks: [], notes: [
    { id: 'n1', title: 'Note', body: '', color: 'blue', pinned: false, archived: false, order: 0, created: 1, updated: 1,
      tags: ['un-tag-assez-long', 'projet-client-important', 'facturation', 'divers'] }
  ] }));
  const { app, page } = await launch(dir);
  try {
    const inside = () => page.evaluate(() => {
      const r = document.querySelector('#btnAdd').getBoundingClientRect();
      return r.width > 0 && r.left >= 0 && r.right <= document.documentElement.clientWidth;
    });
    assert.ok(await page.evaluate(() => document.documentElement.clientWidth <= 300));
    for (const tab of ['all', 'notes']) {
      await page.click(`.tab[data-tab="${tab}"]`);
      await page.waitForTimeout(150);
      assert.ok(await inside(), `bouton + coupé dans l’onglet ${tab}`);
    }
    const strip = page.locator('.chips').filter({ hasText: 'projet-client-important' }).first();
    const [sw, cw] = await strip.evaluate(el => [el.scrollWidth, el.clientWidth]);
    assert.ok(sw > cw, 'la bande de puces devrait déborder à 300 px');
    await strip.hover();
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(200);
    assert.ok(await strip.evaluate(el => el.scrollLeft) > 0, 'la molette doit faire défiler la bande');
  } finally {
    await closeApp(app);
  }
});

test('contraste élevé Windows : l’onglet sélectionné garde un contour visible', async () => {
  const dir = tmpDir();
  const { app, page } = await launch(dir);
  try {
    const outline = () => page.locator('.tab.on').evaluate(el => getComputedStyle(el).outlineStyle);
    assert.equal(await outline(), 'none'); // apparence normale inchangée
    await page.emulateMedia({ forcedColors: 'active' });
    assert.equal(await outline(), 'solid');
  } finally {
    await closeApp(app);
  }
});
