'use strict';
// 0.2.3 — paramètres par catégories (Electron réel).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, readData, tmpDir, waitFor, openSettings, settingsCat } = require('./helpers');

test('paramètres : catégories au clavier, recherche (Ctrl+F, Échap), rétablir avec confirmation, catégorie mémorisée', async () => {
  const dir = tmpDir();
  let r = await launch(dir);
  try {
    const { page } = r;
    page.on('dialog', d => d.accept());
    await page.keyboard.press('Control+,');
    await page.locator('.snav').waitFor(); // panneau étroit : on arrive sur la liste des catégories
    // Catégories : flèches dans la liste (onglets verticaux)
    await page.focus('[data-scat=general]');
    await page.keyboard.press('ArrowDown');
    await page.locator('[data-scat=appearance][aria-selected=true]').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.scat), 'appearance');
    assert.equal(await page.locator('#setPanel .scat-title').first().innerText(), 'Apparence');
    await page.keyboard.press('Enter'); // ouvre la catégorie ; le bouton de retour prend le focus
    await page.locator('#setPanel').waitFor();
    assert.ok(await page.evaluate(() => document.activeElement.hasAttribute('data-sback')));
    // Le tri des tâches n'est plus dans Apparence
    assert.equal(await page.locator('#setPanel [data-setting^="taskSort"]').count(), 0);
    // Aperçu en direct + valeurs par défaut indiquées
    assert.equal(await page.locator('#setPanel .spreview').count(), 1);
    // valeur par défaut et bouton « Rétablir » : seulement pour ce qui a été modifié
    assert.doesNotMatch(await page.locator('#setPanel').innerText(), /Par défaut : Système/);
    assert.equal(await page.locator('[data-sreset=appearance]').count(), 0);
    await page.click('[data-setting="theme:dark"]');
    await page.locator('#setPanel', { hasText: 'Par défaut : Système' }).waitFor();
    await page.locator('[data-sreset=appearance]').waitFor();

    // Recherche : Ctrl+F dans les paramètres
    await page.keyboard.press('Control+f');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'setQ');
    await page.keyboard.type('echeance');
    await page.locator('#setPanel [data-toggle=reminders]').waitFor();
    assert.equal(await page.locator('#setPanel [data-setting^="theme"]').count(), 0);
    await page.fill('#setQ', 'zzzz introuvable');
    await page.locator('#setPanel', { hasText: 'Aucun réglage ne correspond' }).waitFor();
    await page.keyboard.press('Escape'); // vide la recherche sans fermer
    assert.equal(await page.inputValue('#setQ'), '');
    assert.equal(await page.locator('#sheet').isHidden(), false);

    // Rétablir les valeurs par défaut (avec confirmation)
    await page.click('[data-sreset=appearance]');
    await waitFor(() => page.evaluate(() => document.documentElement.dataset.theme !== 'dark' || !window.matchMedia('(prefers-color-scheme: dark)').matches));
    await waitFor(() => { try { return readData(dir).settings.theme === 'system'; } catch { return false; } });

    await settingsCat(page, 'data');
    await page.keyboard.press('Escape');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
  } finally { await closeApp(r.app); }
  r = await launch(dir);
  try {
    await openSettings(r.page);
    await r.page.locator('[data-scat=data][aria-selected=true]').waitFor(); // catégorie mémorisée
    await settingsCat(r.page, 'data');
    await r.page.locator('[data-sa2=import-keep]').waitFor();
  } finally { await closeApp(r.app); }
});

test('paramètres à la largeur minimale (300 px) : liste des catégories puis détail, rien ne déborde', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 9, settings: { width: 300, dock: 'left' }, notes: [], tasks: [], projects: [] }));
  const { app, page } = await launch(dir);
  try {
    await openSettings(page);
    assert.equal(await page.locator('.snav').getAttribute('aria-orientation'), 'vertical');
    for (const cat of ['general', 'appearance', 'window', 'items', 'reminders', 'google', 'data', 'shortcuts', 'about']) {
      await settingsCat(page, cat);
      await page.locator(`[data-scat=${cat}][aria-selected=true]`).waitFor({ state: 'attached' });
      const over = await page.evaluate(() => { const p = document.getElementById('setPanel'); return p.scrollWidth - p.clientWidth; });
      assert.ok(over <= 1, `${cat} déborde de ${over} px`);
      const sheetOver = await page.evaluate(() => { const s = document.querySelector('#sheet .sheet'); return s.scrollWidth - s.clientWidth; });
      assert.ok(sheetOver <= 1, `${cat} : la fiche déborde de ${sheetOver} px`);
      if (cat === 'shortcuts') assert.match(await page.locator('#setPanel').innerText(), /Ctrl\+Z/); // générés depuis la table unique
    }
    await page.click('[data-sback]');
    await page.focus('[data-scat=about]');
    await page.keyboard.press('ArrowLeft');
    await page.locator('[data-scat=shortcuts][aria-selected=true]').waitFor();
  } finally { await closeApp(app); }
});
