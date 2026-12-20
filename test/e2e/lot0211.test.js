'use strict';
// 0.2.11 — rappels sur les notes (Electron réel) : réglage dans la fiche, badge, notification et report.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, readData, tmpDir, waitFor, openProp } = require('./helpers');

const note = (id, title, extra = {}) => ({ id, title, body: '', color: 'yellow', pinned: false, archived: false, tags: [], order: 0, created: 1, updated: 1, ...extra });

test('note : rappel « +1 h » dans la fiche, badge sur la carte, ✕ le retire', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 10, settings: {}, notes: [note('n1', 'Dentiste')], tasks: [], projects: [] }));
  const { app, page } = await launch(dir);
  try {
    await page.click('#list .note[data-id="n1"]');
    await openProp(page, 'remind');
    await page.locator('#sheet #sRemind').waitFor();
    const t0 = Date.now();
    await page.click('#sheet [data-rem="1h"]');
    await waitFor(() => { const n = readData(dir).notes[0]; return n.remindAt && Math.abs(n.remindAt - t0 - 3600000) < 120000; });
    assert.ok(readData(dir).v >= 11); // migrée (v11 ou plus récente)
    assert.notEqual(await page.locator('#sRemind').inputValue(), '');
    await page.locator('#sheet [data-panel-open="remind"].set').waitFor(); // la puce montre le rappel
    await page.keyboard.press('Escape'); // focus dans le panneau : Échap le referme d'abord
    assert.ok(await page.locator('#sheet [data-panel="remind"]').isHidden());
    assert.ok(await page.locator('#sheet .sheet').isVisible());
    await page.keyboard.press('Escape'); // puis ferme la fiche
    await page.locator('#list .note[data-id="n1"] .badge', { hasText: '⏰' }).waitFor();
    await page.click('#list .note[data-id="n1"]');
    await openProp(page, 'remind');
    await page.click('#sheet [data-rem="x"]');
    await waitFor(() => readData(dir).notes[0].remindAt === null);
    assert.equal(await page.locator('#sRemind').inputValue(), '');
    assert.equal(await page.locator('#sheet [data-panel-open="remind"].set').count(), 0); // puce revenue à « Rappel »
    await page.keyboard.press('Escape'); // referme le panneau
    await page.keyboard.press('Escape'); // puis la fiche
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#list .note[data-id="n1"] .badge', { hasText: '⏰' }).count(), 0);
  } finally { await closeApp(app); }
});

test('note : rappel échu → toast « ⏰ » et notification ; « Reporter 10 min » le reprogramme', async () => {
  const dir = tmpDir();
  const due = Date.now() - 60000;
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 10, settings: {}, tasks: [], projects: [], notes: [
    note('n1', 'Arroser les plantes', { remindAt: due, remindFired: false }),
    note('n2', 'Archivée', { archived: true, remindAt: due, remindFired: false })
  ] }));
  const { app, page } = await launch(dir);
  try {
    // notifications système capturées (pas d'affichage réel pendant les tests)
    await app.evaluate(({ Notification }) => { global.__notes = []; Notification.prototype.show = function () { global.__notes.push(this.title); }; });
    const t = page.locator('#toast', { hasText: '⏰ Arroser les plantes' });
    await t.waitFor({ timeout: 15000 });
    assert.ok(!(await t.textContent()).includes('(+1)'), 'la note archivée ne sonne pas');
    await waitFor(() => readData(dir).notes.find(n => n.id === 'n1').remindFired === true);
    const t0 = Date.now();
    await page.click('#toast [data-toast="snooze:10m"]');
    await waitFor(() => { const n = readData(dir).notes.find(x => x.id === 'n1'); return !n.remindFired && Math.abs(n.remindAt - t0 - 600000) < 60000; });
    assert.equal(readData(dir).notes.find(n => n.id === 'n2').remindFired, false); // archivée : inchangée
  } finally { await closeApp(app); }
});
