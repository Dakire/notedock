'use strict';
// 0.2.6 — sélection multiple (Electron réel) : Ctrl/Maj+clic, touche X, barre d'actions, glisser de groupe, un seul Annuler.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, readData, tmpDir, waitFor, expectCount } = require('./helpers');

const note = (id, order, tags = []) => ({ id, title: `Note ${id}`, body: '', color: 'yellow', pinned: false, archived: false, tags, order, created: 1, updated: 1 });
const task = (id, order) => ({ id, title: `Tâche ${id}`, desc: '', project: null, status: 'todo', prio: 0, due: null, tags: ['vieux'], order, created: 1, updated: 1, completedAt: null, archived: false });
const seed = (dir, notes, tasks = []) => fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 10, settings: {}, notes, tasks, projects: [] }));
/**
 * Touche X sur une carte : le focus est vérifié juste avant la touche. Si un rendu remplace la carte entre-temps
 * (CI Linux, démarrage), la touche part dans le vide : on recommence, tant que la sélection attendue n'est pas affichée.
 */
async function xOn(page, sel, expected) {
  const bar = page.locator('#selbar', { hasText: expected });
  for (let i = 0; i < 10; i++) {
    if (await page.locator(`${sel}.sel`).count()) break; // déjà sélectionnée : ne pas la désélectionner par un second X
    await page.focus(sel);
    if (await page.evaluate(s => document.activeElement === document.querySelector(s), sel)) await page.keyboard.press('x');
    try { await bar.waitFor({ timeout: 1500 }); return; } catch { /* carte remplacée : nouvel essai */ }
  }
  await bar.waitFor(); // échec explicite
}
const order = (dir, kind = 'notes') => readData(dir)[kind].filter(x => !x.archived).sort((a, b) => a.order - b.order).map(x => x.id).join();

test('notes : Ctrl+clic, Maj+clic (plage), archiver la sélection en une action, Ctrl+Z annule tout', async () => {
  const dir = tmpDir();
  seed(dir, ['a', 'b', 'c', 'd', 'e'].map((id, i) => note(id, i)));
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab=notes]');
    await expectCount(page, '#list .note', 5);
    await page.click('.note[data-id=b]', { modifiers: ['Control'] });
    await page.locator('#selbar', { hasText: '1 note sélectionnée' }).waitFor();
    await page.click('.note[data-id=d]', { modifiers: ['Shift'] });
    await page.locator('#selbar', { hasText: '3 notes sélectionnées' }).waitFor();
    assert.deepEqual(await page.$$eval('#list .note.sel', els => els.map(e => e.dataset.id)), ['b', 'c', 'd']);
    // En mode sélection, un clic simple ajoute au lieu d'ouvrir
    await page.click('.note[data-id=a]');
    await page.locator('#selbar', { hasText: '4 notes' }).waitFor();
    assert.equal(await page.locator('#sheet').isHidden(), true);
    await page.click('.note[data-id=a]');
    await page.click('#selbar [data-bulk=archive]');
    await page.locator('#toast', { hasText: '3 notes archivées' }).waitFor();
    await expectCount(page, '#list .note', 2);
    assert.equal(await page.locator('#selbar').isHidden(), true, 'sélection vidée');
    await waitFor(() => readData(dir).notes.filter(n => n.archived).length === 3);
    await page.locator('#list .note').first().focus();
    await page.keyboard.press('Control+z');
    await expectCount(page, '#list .note', 5);
    await waitFor(() => readData(dir).notes.every(n => !n.archived));
  } finally { await closeApp(app); }
});

test('tâches au clavier (X) : tags en masse, suppression groupée vers la corbeille, Échap vide la sélection', async () => {
  const dir = tmpDir();
  seed(dir, [], ['t1', 't2', 't3'].map((id, i) => task(id, i)));
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab=tasks]');
    await expectCount(page, '#list .task', 3);
    // un rendu peut remplacer la carte focalisée avant la touche (CI Linux) : voir xOn
    await xOn(page, '.task[data-id=t1]', '1 tâche sélectionnée');
    await xOn(page, '.task[data-id=t3]', '2 tâches sélectionnées');
    assert.deepEqual(await page.$$eval('#list .task.sel', els => els.map(e => e.dataset.id).sort()), ['t1', 't3']);
    await page.click('#selbar [data-bulk=tags]');
    await page.locator('#selTag').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'selTag');
    await page.keyboard.type('urgent -vieux');
    await page.keyboard.press('Enter');
    await page.locator('#toast', { hasText: 'Tags modifiés : 2 tâches' }).waitFor();
    await waitFor(() => { const t = readData(dir).tasks; return t.find(x => x.id === 't1').tags.join() === 'urgent' && t.find(x => x.id === 't2').tags.join() === 'vieux'; });
    // La sélection reste pour enchaîner ; suppression groupée
    await page.click('#selbar [data-bulk=delete]');
    await page.locator('#toast', { hasText: '2 tâches mises à la corbeille' }).waitFor();
    await expectCount(page, '#list .task', 1);
    await waitFor(() => readData(dir).trash.length === 2);
    await page.click('#toast [data-sa=undo]');
    await expectCount(page, '#list .task', 3);
    // Échap
    await page.focus('.task[data-id=t2]'); await page.keyboard.press('x');
    await page.locator('#selbar:not([hidden])').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#selbar[hidden]').waitFor({ state: 'attached' });
    assert.equal(await page.locator('#list .sel').count(), 0);
  } finally { await closeApp(app); }
});

test('couleur en masse et glisser de groupe : avant une carte (ordre relatif conservé), puis sur la puce « Archive »', async () => {
  const dir = tmpDir();
  seed(dir, ['a', 'b', 'c', 'd', 'e'].map((id, i) => note(id, i)));
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab=notes]');
    await expectCount(page, '#list .note', 5);
    // Carte lâchée sur elle-même : elle ne part plus en fin de liste
    await page.evaluate(() => {
      const dt = new DataTransfer(), c = document.querySelector('.note[data-id=b]');
      const fire = type => c.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientY: c.getBoundingClientRect().top + 2 }));
      fire('dragstart'); fire('dragover'); fire('drop'); dt.dropEffect = 'move'; fire('dragend');
    });
    await new Promise(r => setTimeout(r, 400));
    assert.equal(order(dir), 'a,b,c,d,e');
    await page.click('.note[data-id=d]', { modifiers: ['Control'] });
    await page.click('.note[data-id=b]', { modifiers: ['Control'] });
    await page.click('#selbar [data-bulk="color:green"]');
    await page.locator('#toast', { hasText: 'Couleur changée : 2 notes' }).waitFor();
    await waitFor(() => readData(dir).notes.filter(n => n.color === 'green').map(n => n.id).sort().join() === 'b,d');
    // Glisser le groupe (b, d) avant « a »
    const ghost = await page.evaluate(() => {
      const dt = new DataTransfer();
      let text = '';
      const orig = DataTransfer.prototype.setDragImage;
      DataTransfer.prototype.setDragImage = function (el, ...r) { text = el.textContent; return orig.call(this, el, ...r); };
      const fire = (el, type, y) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientY: y }));
      const src = document.querySelector('.note[data-id=d]'), dst = document.querySelector('.note[data-id=a]');
      const y = dst.getBoundingClientRect().top + 2;
      fire(src, 'dragstart');
      DataTransfer.prototype.setDragImage = orig;
      fire(dst, 'dragover', y); fire(dst, 'drop', y); dt.dropEffect = 'move'; fire(src, 'dragend');
      return text;
    });
    assert.equal(ghost, '2 notes');
    await waitFor(() => order(dir) === 'b,d,a,c,e');
    // Toujours sélectionnées : glisser sur « Archive »
    await page.locator('#selbar', { hasText: '2 notes' }).waitFor();
    await page.evaluate(() => {
      const dt = new DataTransfer();
      const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
      const src = document.querySelector('.note[data-id=b]'), chip = document.querySelector('[data-drop="1"][data-drop-kind=note]');
      fire(src, 'dragstart'); fire(chip, 'dragover'); fire(chip, 'drop'); dt.dropEffect = 'move'; fire(src, 'dragend');
    });
    await page.locator('#toast', { hasText: '2 notes archivées' }).waitFor();
    await waitFor(() => order(dir) === 'a,c,e');
    assert.equal(await page.locator('#selbar').isHidden(), true);
  } finally { await closeApp(app); }
});
