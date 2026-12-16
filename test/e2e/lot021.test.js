'use strict';
// 0.2.1 — fiabilité (Electron réel).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, expectCount, launch, readData, tmpDir, waitFor } = require('./helpers');

const errorsOf = page => { const errs = []; page.on('pageerror', e => errs.push(e.message)); return errs; };
const stickyPages = app => app.windows().filter(w => w.url().endsWith('sticky.html'));

test('lecture seule : Ctrl+N et « + » n’ouvrent aucune fiche fantôme et ne lèvent aucune exception', async () => {
  const dir = tmpDir();
  const future = JSON.stringify({ v: 999, notes: [] });
  fs.writeFileSync(path.join(dir, 'data.json'), future);
  const { app, page } = await launch(dir);
  const errs = errorsOf(page);
  try {
    await page.click('[data-tab=notes]');
    await page.keyboard.press('Control+n');
    await page.click('[data-tab=tasks]');
    await page.click('#btnAdd');
    await new Promise(r => setTimeout(r, 400));
    assert.equal(await page.locator('#sheet').isHidden(), true);
    assert.deepEqual(errs, []);
  } finally { await closeApp(app); }
  assert.equal(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), future);
});

test('glisser-déposer : un rendu pendant le glisser est différé (la fin du glisser arrive toujours) ; glisser bloqué -> remis à zéro au clic', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('[data-tab=notes]');
    for (const t of ['Alpha', 'Bravo']) { await page.fill('#quick', t); await page.press('#quick', 'Enter'); }
    await expectCount(page, '.note', 3);
    await page.evaluate(() => {
      const card = [...document.querySelectorAll('.note')].find(c => c.textContent.includes('Alpha'));
      window.__card = card;
      card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }));
    });
    // Une modification arrive pendant le glisser (comme une synchro) : la liste n'est pas remplacée.
    await page.fill('#quick', 'Charlie'); await page.press('#quick', 'Enter');
    await new Promise(r => setTimeout(r, 300));
    assert.equal(await page.evaluate(() => window.__card.isConnected), true, 'la carte glissée garde son nœud');
    assert.equal(await page.locator('.note', { hasText: 'Charlie' }).count(), 0, 'rendu différé');
    await page.evaluate(() => {
      const dt = new DataTransfer(); dt.dropEffect = 'move';
      window.__card.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    await expectCount(page, '.note', 1, 'Charlie'); // rendu rattrapé à la fin du glisser
    assert.equal(await page.locator('.dragging').count(), 0);

    // Glisser dont la fin n'arrive jamais : le premier clic remet tout en ordre.
    await page.evaluate(() => {
      const card = document.querySelector('.note');
      card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }));
    });
    await page.fill('#quick', 'Delta'); await page.press('#quick', 'Enter');
    await new Promise(r => setTimeout(r, 200));
    assert.equal(await page.locator('.note', { hasText: 'Delta' }).count(), 0);
    await page.mouse.click(5, 5);
    await expectCount(page, '.note', 1, 'Delta');
    assert.equal(await page.locator('.dragging').count(), 0);
  } finally { await closeApp(app); }
});

test('fiche ouverte sur une note qui disparaît (annulation d’un import) : la fiche se ferme proprement', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  const errs = errorsOf(page);
  try {
    const kdir = tmpDir(), f = path.join(kdir, 'a.json');
    fs.writeFileSync(f, JSON.stringify({ title: 'Importée', textContent: 'texte', userEditedTimestampUsec: 1700000000000000 }));
    await app.evaluate(({ dialog }, files) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: files }); }, [f]);
    await page.click('#btnSettings'); await page.click('[data-scat=data]');
    await page.click('[data-sa2=import-keep]');
    await page.locator('#toast', { hasText: 'importée' }).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.note', { hasText: 'Importée' }).click();
    await page.locator('.sheet .s-title').waitFor();
    await page.click('#toast [data-sa=undo]'); // la note disparaît pendant que sa fiche est ouverte
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    await expectCount(page, '.note', 0, 'Importée'); // rendu à la frame suivante
    await new Promise(r => setTimeout(r, 300)); // et la note ne réapparaît pas (fermeture de la fiche)
    assert.equal(await page.locator('.note', { hasText: 'Importée' }).count(), 0);
    assert.deepEqual(errs, []);
  } finally { await closeApp(app); }
});

test('post-it : archiver la note ferme son post-it', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.fill('#quick', 'n: À archiver'); await page.press('#quick', 'Enter');
    await page.locator('.note', { hasText: 'À archiver' }).click();
    await page.click('.sheet [data-sa=sticky]');
    await waitFor(() => stickyPages(app).length === 1);
    await page.locator('.note', { hasText: 'À archiver' }).click();
    await page.click('.sheet [data-sa=archive]');
    await waitFor(() => stickyPages(app).length === 0);
    await waitFor(() => { try { const d = readData(dir); return d.settings.stickies.length === 0 && d.notes.find(n => n.title === 'À archiver').archived; } catch { return false; } });
  } finally { await closeApp(app); }
});
