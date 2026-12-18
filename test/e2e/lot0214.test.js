'use strict';
// 0.2.14 — raccourcis du panneau personnalisables (Electron réel) : saisie, conflit, désactiver, rétablir.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, readData, tmpDir, waitFor } = require('./helpers');

const paletteShown = page => page.evaluate(() => !!document.querySelector('#palette') && !document.querySelector('#palette').hidden);

test('raccourcis : Palette passe à Ctrl+Maj+P ; conflit refusé ; désactiver puis rétablir', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 11, settings: {}, notes: [], tasks: [], projects: [] }));
  const { app, page } = await launch(dir);
  try {
    await page.keyboard.press('Control+,');
    await page.click('[data-scat="shortcuts"]');
    const btn = page.locator('[data-hk="kb:palette"]');
    assert.match(await btn.textContent(), /Ctrl\+K/);
    // conflit : Ctrl+F est déjà « Rechercher »
    await btn.click();
    await page.keyboard.press('Control+f');
    await page.locator('#setPanel .shelp[role=status]', { hasText: 'Déjà utilisé par « Rechercher' }).waitFor();
    // Ctrl+K pendant la saisie n'ouvre pas la palette : il est enregistré (= origine, donc pas de personnalisation)
    await page.keyboard.press('Escape'); // annule la saisie, la fiche reste ouverte
    assert.ok(await page.locator('#sheet').isVisible());
    await page.click('[data-hk="kb:palette"]');
    await page.keyboard.press('Control+Shift+P');
    await page.locator('#toast', { hasText: 'Raccourci enregistré : Ctrl+Maj+P' }).waitFor();
    await waitFor(() => readData(dir).settings.keymap?.palette === 'Ctrl+Maj+P');
    assert.ok(readData(dir).v >= 12); // v12 ou plus récent
    assert.match(await page.locator('[data-hk="kb:palette"]').textContent(), /Ctrl\+Maj\+P/);
    assert.ok(await page.locator('[data-kbreset="palette"]').isVisible());
    await page.keyboard.press('Escape'); // ferme les paramètres
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    await page.keyboard.press('Control+k');
    assert.equal(await paletteShown(page), false); // l'ancienne combinaison ne fait plus rien
    await page.keyboard.press('Control+Shift+P');
    assert.equal(await paletteShown(page), true);
    // la palette affiche le raccourci en vigueur
    await page.keyboard.type('param');
    await page.locator('#palList kbd', { hasText: 'Ctrl+,' }).waitFor();
    await page.keyboard.press('Escape');
    // désactiver « Rechercher », puis rétablir la palette
    await page.keyboard.press('Control+,');
    await page.click('[data-scat="shortcuts"]');
    await page.click('[data-kboff="search"]');
    await waitFor(() => readData(dir).settings.keymap?.search === '');
    await page.click('[data-kbreset="palette"]');
    await waitFor(() => !('palette' in (readData(dir).settings.keymap || {})));
    await page.keyboard.press('Escape');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    await page.keyboard.press('Control+f');
    assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'search'); // désactivé
    await page.keyboard.press('Control+k');
    assert.equal(await paletteShown(page), true);
    await page.keyboard.press('Escape');
    // « Rétablir » de la catégorie remet tout à l'origine
    await page.keyboard.press('Control+,');
    await page.click('[data-scat="shortcuts"]');
    page.once('dialog', d => d.accept()); // confirmation « Rétablir les valeurs par défaut »
    await page.click('[data-sreset="shortcuts"]');
    await waitFor(() => Object.keys(readData(dir).settings.keymap || {}).length === 0);
  } finally { await closeApp(app); }
});

test('raccourci de carte : Archiver passe à A (touche seule) ; Alt+↑ remplacé par Ctrl+↑', async () => {
  const dir = tmpDir();
  const note = (id, title, order) => ({ id, title, body: '', color: 'yellow', pinned: false, archived: false, tags: [], order, created: 1, updated: 1 });
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 12, settings: { keymap: { archive: 'A', 'move-up': 'Ctrl+↑' } }, tasks: [], projects: [],
    notes: [note('a', 'Une', 0), note('b', 'Deux', 1), note('c', 'Trois', 2)] }));
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab="notes"]');
    await page.locator('#list .note[data-id="c"]').focus();
    await page.keyboard.press('Alt+ArrowUp'); // ancienne combinaison : rien
    await page.waitForTimeout(300);
    assert.deepEqual(readData(dir).notes.sort((x, y) => x.order - y.order).map(n => n.id), ['a', 'b', 'c']);
    await page.keyboard.press('Control+ArrowUp');
    await waitFor(() => readData(dir).notes.sort((x, y) => x.order - y.order).map(n => n.id).join() === 'a,c,b');
    await page.locator('#list .note[data-id="c"]').focus();
    await page.keyboard.press('e'); // ancienne touche : rien
    await page.waitForTimeout(300);
    assert.equal(readData(dir).notes.find(n => n.id === 'c').archived, false);
    await page.keyboard.press('a');
    await waitFor(() => readData(dir).notes.find(n => n.id === 'c').archived === true);
  } finally { await closeApp(app); }
});
