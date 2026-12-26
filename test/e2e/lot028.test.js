'use strict';
// 0.2.8 — palette de commandes (Electron réel) : ouverture, clavier, focus rendu, ouverture d'une note, commande.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, readData, tmpDir, waitFor } = require('./helpers');

const note = (id, title, extra = {}) => ({ id, title, body: '', color: 'yellow', pinned: false, archived: false, tags: [], order: 0, created: 1, updated: 1, ...extra });
const seed = (dir, notes) => fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 10, settings: {}, notes, tasks: [], projects: [] }));
const state = page => page.evaluate(() => ({
  open: !!document.querySelector('#palette') && !document.querySelector('#palette').hidden,
  focus: document.activeElement?.id || document.activeElement?.className || '',
  active: document.querySelector('#palQ')?.getAttribute('aria-activedescendant') || '',
  sel: [...document.querySelectorAll('#palList [aria-selected=true]')].map(o => o.textContent)
}));

test('palette : Ctrl+K ouvre, flèches, Échap referme et rend le focus ; Ctrl+K referme', async () => {
  const dir = tmpDir();
  seed(dir, [note('n1', 'Alpha')]);
  const { app, page } = await launch(dir);
  try {
    await page.keyboard.press('Control+f');
    await page.keyboard.press('Control+k');
    let s = await state(page);
    assert.equal(s.open, true); assert.equal(s.focus, 'palQ'); assert.equal(s.active, 'pal-0');
    assert.equal(await page.locator('#palette .pal').getAttribute('role'), 'dialog');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
    assert.equal((await state(page)).active, 'pal-2');
    await page.keyboard.press('ArrowUp');
    assert.equal((await state(page)).active, 'pal-1');
    await page.keyboard.press('Control+End');
    const n = await page.locator('#palList [role=option]').count();
    assert.equal((await state(page)).active, `pal-${n - 1}`);
    await page.keyboard.press('ArrowDown'); // boucle
    assert.equal((await state(page)).active, 'pal-0');
    await page.keyboard.press('Tab'); // le focus reste dans la boîte
    assert.equal((await state(page)).focus, 'palQ');
    await page.keyboard.press('Escape');
    s = await state(page);
    assert.equal(s.open, false); assert.equal(s.focus, 'search');
    await page.keyboard.press('Control+k');
    assert.equal((await state(page)).open, true);
    await page.keyboard.press('Control+k');
    assert.equal((await state(page)).open, false);
    // survol réel à la souris : la ligne survolée devient active (un mousemove sans déplacement ne compte pas)
    await page.keyboard.press('Control+k');
    assert.equal((await state(page)).active, 'pal-0');
    const box = await page.locator('#pal-2').boundingBox();
    await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 3 });
    assert.equal((await state(page)).active, 'pal-2');
    // clic à côté
    await page.mouse.click(5, 5);
    assert.equal((await state(page)).open, false);
  } finally { await closeApp(app); }
});

test('palette : taper un titre puis Entrée ouvre la note (même une note archivée) ; aucun résultat', async () => {
  const dir = tmpDir();
  seed(dir, [note('n1', 'Liste de courses'), note('n2', 'Vieux projet', { archived: true })]);
  const { app, page } = await launch(dir);
  try {
    await page.keyboard.press('Control+k');
    await page.keyboard.type('courses');
    await page.keyboard.press('Enter'); // Entrée tout de suite : la frappe en attente est prise en compte
    await page.locator('#sheet .s-title').waitFor();
    assert.equal(await page.locator('#sheet .s-title').inputValue(), 'Liste de courses');
    assert.equal((await state(page)).open, false);
    await page.keyboard.press('Escape');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    await page.keyboard.press('Control+k');
    await page.keyboard.type('vieux');
    await page.locator('#palList [role=option]', { hasText: 'Vieux projet' }).waitFor();
    assert.match(await page.locator('#palList [role=option].on').textContent(), /Vieux projet.*archivée/);
    await page.keyboard.press('Enter');
    await page.locator('#sheet .s-title').waitFor();
    assert.equal(await page.locator('#sheet .s-title').inputValue(), 'Vieux projet');
    await page.keyboard.press('Escape');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    await page.keyboard.press('Control+k');
    await page.keyboard.type('zzzqqq');
    await page.locator('#palList .pal-empty').waitFor();
    assert.equal((await state(page)).active, '');
    await page.keyboard.press('Enter'); // rien à lancer : pas d'erreur
    assert.equal((await state(page)).open, true);
  } finally { await closeApp(app); }
});

test('palette : commandes « Thème sombre », « Nouvelle note », « Paramètres : Raccourcis »', async () => {
  const dir = tmpDir();
  seed(dir, []);
  const { app, page } = await launch(dir);
  try {
    await page.keyboard.press('Control+k');
    await page.keyboard.type('theme sombre');
    await page.keyboard.press('Enter');
    await waitFor(() => readData(dir).settings.theme === 'dark');
    await page.keyboard.press('Control+k');
    await page.keyboard.type('nouvelle note');
    await page.keyboard.press('Enter');
    await waitFor(() => readData(dir).notes.length === 1);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    await page.keyboard.type('raccourcis');
    await page.locator('#palList [role=option].on', { hasText: 'Paramètres : Raccourcis' }).waitFor();
    await page.keyboard.press('Enter');
    await page.locator('[data-scat="shortcuts"][aria-selected="true"], [data-scat="shortcuts"].on').first().waitFor({ state: 'attached' });
    await page.locator('#setPanel[aria-labelledby="tab-shortcuts"]').waitFor();
    assert.ok(await page.locator('#sheet').isVisible());
  } finally { await closeApp(app); }
});
