'use strict';
// 0.2.19 — largeur minimale 240 px : barre du haut et bouton + entièrement visibles.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, tmpDir, openSettings, setDock, settingsCat } = require('./helpers');

test('panneau à 240 px : largeur acceptée, boutons de la barre du haut et + dans le panneau', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 13, settings: { width: 240, dock: 'right', reserveSpace: false, alwaysOnTop: false }, projects: [], tasks: [], notes: [] }));
  const { app, page } = await launch(dir);
  try {
    const BAR = ['#btnHide', '#btnSearch', '#btnPanel', '#btnAdd'];
    const out = (sels = BAR) => page.evaluate(sels => sels.filter(sel => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return !(r.width > 0 && r.left >= 0 && r.right <= document.documentElement.clientWidth);
    }), sels);
    assert.ok(await page.evaluate(() => document.documentElement.clientWidth) < 260);
    assert.deepEqual(await out(), []);
    await page.click('.tab[data-tab="tasks"]');
    assert.deepEqual(await out(), []);
    // menu « ⋯ » : entier dans la fenêtre lui aussi
    await page.click('#btnPanel');
    assert.deepEqual(await out(['#btnSettings', '#btnPin', '#dockSeg [data-dock=left]', '#dockSeg [data-dock=right]']), []);
    await page.keyboard.press('Escape');
    // le curseur de largeur des paramètres descend à 240
    await openSettings(page);
    await settingsCat(page, 'window');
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
    await page.locator('.tab[data-tab="tasks"][aria-selected=true]').waitFor(); // rendu terminé (CI plus lente)
    await page.click('[data-v=board]');
    // la vue doit changer ; on attend le rendu au lieu de le lire aussitôt (échouait sur la CI)
    await page.locator('[data-v=board][aria-pressed=true]').waitFor({ timeout: 5000 });
    await page.locator('.board').waitFor({ timeout: 5000 });
    await setDock(page, 'left');
    await page.waitForTimeout(300);
    r = await rect();
    assert.ok(Math.abs(r.right - r.vw) < 1, `à gauche : poignée au bord droit ${JSON.stringify(r)}`);
    await setDock(page, 'float');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#grip').isVisible(), false);
  } finally {
    await closeApp(app);
  }
});

test('liens [[ ]] : autocomplétion au clavier, puis renommer la note visée met les liens à jour (annulable)', async () => {
  const dir = tmpDir();
  const note = (id, title, body) => ({ id, title, body, color: 'yellow', pinned: false, archived: false, tags: [], order: 0, created: 1, updated: 1 });
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 13, settings: { dock: 'right', reserveSpace: false }, projects: [], tasks: [], notes: [
    note('a', 'Réunion lundi', 'ordre du jour'), note('b', 'Compte rendu', 'Voir '), note('c', 'Recettes', '')
  ] }));
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab="notes"]');
    await page.click('#list .note[data-id="b"]');
    const ta = page.locator('#sheet .s-body');
    await ta.press('End');
    await ta.pressSequentially('[[reu');
    const opts = page.locator('#sheet .lk-ac [role=option]');
    assert.deepEqual(await opts.allTextContents(), ['Réunion lundi']);
    assert.equal(await ta.getAttribute('aria-expanded'), 'true');
    await ta.press('Enter');
    assert.equal(await ta.inputValue(), 'Voir [[Réunion lundi]]');
    assert.equal(await page.locator('#sheet .lk-ac').isHidden(), true);
    // Échap ferme la liste sans fermer la fiche
    await ta.pressSequentially(' [[R');
    assert.equal(await opts.count(), 2);
    await ta.press('Escape');
    assert.equal(await page.locator('#sheet .s-body').count(), 1);
    await ta.press('Control+a'); await ta.pressSequentially('Voir [[Réunion lundi]]');
    await page.click('#sheet button[data-sa="close"]');
    // renommer la note visée
    await page.click('#list .note[data-id="a"]');
    await page.locator('#sheet .s-title').fill('Réunion mardi');
    await page.click('#sheet button[data-sa="close"]');
    await page.waitForTimeout(200);
    assert.match(await page.locator('#toast').textContent(), /Liens vers « Réunion lundi » mis à jour \(1 élément\)/);
    const body = () => page.locator('#list .note[data-id="b"]').textContent();
    assert.match(await body(), /Réunion mardi/);
    await page.click('#toast [data-sa="undo"]');
    await page.waitForTimeout(200);
    assert.match(await body(), /Réunion lundi/);
  } finally {
    await closeApp(app);
  }
});
