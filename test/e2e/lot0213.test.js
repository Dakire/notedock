'use strict';
// 0.2.13 — liens [[Titre]] et rétroliens (Electron réel).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, readData, tmpDir, waitFor } = require('./helpers');

const note = (id, title, body, extra = {}) => ({ id, title, body, color: 'yellow', pinned: false, archived: false, tags: [], order: 0, created: 1, updated: 1, ...extra });

test('liens : clic sur [[Budget]] d’une carte ouvre la note ; rétroliens dans la fiche ; lien absent = création annulable', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 11, settings: {}, tasks: [], projects: [], notes: [
    note('p', 'Projet', 'Voir [[Budget]] puis [[Planning]]', { order: 0 }),
    note('b', 'Budget', 'Chiffres', { order: 1 })
  ] }));
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab="notes"]');
    const link = page.locator('#list .note[data-id="p"] .wlink', { hasText: 'Budget' });
    await link.click();
    await page.locator('#sheet .s-title').waitFor();
    assert.equal(await page.locator('#sheet .s-title').inputValue(), 'Budget');
    // rétrolien : « Projet » pointe vers « Budget »
    const back = page.locator('#sheet .links', { hasText: 'Depuis' }).locator('.wlink', { hasText: 'Projet' });
    await back.click();
    await page.waitForFunction(() => document.querySelector('#sheet .s-title')?.value === 'Projet');
    // liens sortants de « Projet » : Budget (existe), Planning (absente)
    assert.equal(await page.locator('#sheet .links .wlink.missing').textContent(), 'Planning');
    await page.locator('#sheet .links .wlink.missing').click();
    await page.waitForFunction(() => document.querySelector('#sheet .s-title')?.value === 'Planning');
    await waitFor(() => readData(dir).notes.some(n => n.title === 'Planning'));
    await page.locator('#toast', { hasText: 'Note « Planning » créée' }).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    // Ctrl+Z retire la note créée
    await page.keyboard.press('Control+z');
    await waitFor(() => !readData(dir).notes.some(n => n.title === 'Planning'));
    // au clavier : Tab jusqu'au lien de la carte puis Entrée
    await page.locator('#list .note[data-id="p"]').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'wlink');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#sheet .s-title')?.value === 'Budget');
  } finally { await closeApp(app); }
});

test('cartes : un lien vers une note absente est marqué « à créer »', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 11, settings: {}, tasks: [], projects: [], notes: [
    note('p', 'Projet', '[[budget]] [[Absente]]'), note('b', 'Budget', '')
  ] }));
  const { app, page } = await launch(dir);
  try {
    const cls = await page.$$eval('#list .note[data-id="p"] .wlink', els => els.map(e => `${e.textContent}:${e.classList.contains('missing')}`));
    assert.deepEqual(cls, ['budget:false', 'Absente:true']);
    assert.match(await page.locator('#list .wlink.missing').getAttribute('title'), /Créer la note « Absente »/);
  } finally { await closeApp(app); }
});
