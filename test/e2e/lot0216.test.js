'use strict';
// 0.2.16 — aperçu, listes, sous-tâches datées, Agenda, épingler (Electron réel).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, readData, tmpDir, waitFor } = require('./helpers');

const note = (id, title, body, extra = {}) => ({ id, title, body, color: 'yellow', pinned: false, archived: false, tags: [], order: 0, created: 1, updated: 1, ...extra });
const task = (id, title, extra = {}) => ({ id, title, desc: '', status: 'todo', prio: 0, due: null, tags: [], project: null, order: 0, created: 1, updated: 1, completedAt: null, ...extra });
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test('aperçu : Ctrl+E, case cochée depuis l’aperçu, clic pour revenir ; listes et citations sur la carte', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 12, settings: {}, tasks: [], projects: [], notes: [note('n', 'Essai', '1. **un**\n2. deux\n> cité\n- [ ] case')] }));
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab="notes"]');
    const card = page.locator('#list .note[data-id="n"] .body');
    assert.equal(await card.locator('.ol .num').first().textContent(), '1.');
    assert.equal(await card.locator('.quote').textContent(), 'cité');
    await page.click('#list .note[data-id="n"] h3');
    await page.locator('#sheet .s-body').focus();
    await page.keyboard.press('Control+e');
    const pv = page.locator('#sheet .s-preview');
    await pv.waitFor();
    assert.ok(await page.locator('#sheet .s-body').isHidden());
    assert.equal(await pv.locator('b').textContent(), 'un');
    assert.ok(await page.locator('#sheet [data-fmt="bold"]').isDisabled()); // pas de mise en forme dans l'aperçu
    await pv.locator('.ck').click();
    await waitFor(() => readData(dir).notes[0].body.endsWith('- [x] case'));
    assert.ok(await pv.isVisible()); // toujours en aperçu
    await pv.locator('.quote').click(); // clic ailleurs : retour à l'édition
    await page.locator('#sheet .s-body').waitFor();
    assert.ok(await pv.isHidden());
    // Entrée prolonge une liste numérotée
    await page.locator('#sheet .s-body').evaluate(el => { el.focus(); const i = el.value.indexOf('\n'); el.setSelectionRange(i, i); });
    await page.keyboard.press('Enter');
    assert.match(await page.locator('#sheet .s-body').inputValue(), /^1\. \*\*un\*\*\n2\. \n2\. deux/);
  } finally { await closeApp(app); }
});

test('sous-tâche @dem figée à la fermeture, badge sur la carte, visible dans « Aujourd’hui »/Agenda ; P épingle', async () => {
  const dir = tmpDir();
  const today = new Date(), tomorrow = new Date(Date.now() + 86400000);
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 12, settings: {}, notes: [], projects: [], tasks: [
    task('a', 'Première', { order: 0 }), task('b', 'Seconde', { order: 1, due: ymd(today) })
  ] }));
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab="tasks"]');
    await page.click('#list .task[data-id="a"] .ttitle');
    await page.locator('#sheet .s-body').fill('- [ ] relancer @dem');
    await page.keyboard.press('Control+Enter');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    await waitFor(() => readData(dir).tasks.find(t => t.id === 'a').desc === `- [ ] relancer @${ymd(tomorrow)}`);
    assert.match(await page.locator('#list .task[data-id="a"] .badge', { hasText: '↳' }).textContent(), /Demain/);
    // Agenda : « Aujourd'hui » (tâche b) puis « Demain » (sous-tâche de a)
    await page.click('#btnView'); await page.click('#btnView'); // liste -> Kanban -> Agenda
    await page.locator('#list .agi', { hasText: 'relancer' }).waitFor();
    const heads = await page.$$eval('#list .grp', els => els.map(e => e.firstChild.textContent.trim()));
    assert.deepEqual(heads, ['Aujourd’hui', 'Demain']);
    await page.locator('#list .agi', { hasText: 'relancer' }).click();
    await page.locator('#sheet .s-title').waitFor();
    assert.equal(await page.locator('#sheet .s-title').inputValue(), 'Première');
    await page.keyboard.press('Escape');
    await page.click('#btnView'); // Agenda -> liste
    // P sur la carte « Seconde » : épinglée, passe en tête
    await page.locator('#list .task[data-id="b"]').focus();
    await page.keyboard.press('p');
    await waitFor(() => readData(dir).tasks.find(t => t.id === 'b').pinned === true);
    await page.waitForFunction(() => document.querySelector('#list .task')?.dataset.id === 'b');
    assert.ok(await page.locator('#list .task[data-id="b"] .pinb').isVisible());
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.id), 'b');
  } finally { await closeApp(app); }
});
