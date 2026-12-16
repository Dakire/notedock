'use strict';
// 0.2.10 — ajout rapide venu du processus principal (menu de la zone de notification, raccourci global).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, readData, tmpDir, waitFor } = require('./helpers');

const sendQuick = (app, payload) => app.evaluate(({ BrowserWindow }, p) => {
  const w = BrowserWindow.getAllWindows().find(x => x.webContents.getURL().endsWith('index.html'));
  w.webContents.send('quick', p);
}, payload);

test('ajout rapide : nouvelle note, nouvelle tâche, capture rapide ; valeur inattendue = champ d’ajout', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 10, settings: {}, notes: [], tasks: [], projects: [] }));
  const { app, page } = await launch(dir);
  try {
    await sendQuick(app, { kind: 'note' });
    await page.locator('#sheet .s-title').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.className), 's-title');
    await page.keyboard.type('Depuis la zone de notification'); // un élément laissé vide est supprimé à la fermeture
    await sendQuick(app, { kind: 'task' }); // la fiche ouverte est fermée (et enregistrée) d'abord
    await waitFor(() => readData(dir).tasks.length === 1 && readData(dir).notes[0]?.title === 'Depuis la zone de notification');
    assert.equal(await page.locator('#sheet .sheet').count(), 1);
    await page.locator('#sheet .s-title').fill('Tâche rapide');
    await sendQuick(app, { kind: '<img src=x onerror=alert(1)>' });
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.id === 'quick');
    await sendQuick(app, null);
    await page.waitForFunction(() => document.activeElement?.id === 'quick');
    // palette ouverte : refermée, puis nouvelle note
    await page.keyboard.press('Control+k');
    await sendQuick(app, { kind: 'note' });
    await page.locator('#sheet .s-title').waitFor();
    assert.equal(await page.evaluate(() => document.querySelector('#palette').hidden), true);
    await waitFor(() => readData(dir).notes.length === 2);
    assert.deepEqual(readData(dir).tasks.map(t => t.title), ['Tâche rapide']);
  } finally { await closeApp(app); }
});
