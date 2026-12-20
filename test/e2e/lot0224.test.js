'use strict';
// Lot 0.2.24 : Kanban une colonne à la fois en panneau étroit, icônes de la palette, menu du bouton « + »,
// texte de la carte glissée (accepté par un champ de texte).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, readData, tmpDir, waitFor, expectCount } = require('./helpers');

const note = (id, title, body, extra = {}) => ({ id, title, body, color: 'yellow', pinned: false, archived: false, tags: [], order: 1, created: 1, updated: 1, ...extra });
const task = (id, title, status, order, desc = '') => ({ id, title, desc, project: null, status, prio: 0, due: null, tags: [], order, created: 1, updated: 1, completedAt: null, archived: false });
const seed = (dir, notes, tasks = []) => fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 10, settings: {}, notes, tasks, projects: [] }));
const TASKS = [task('t1', 'Appeler Paul', 'todo', 1, 'avant midi'), task('t2', 'Rapport', 'todo', 2), task('t3', 'Devis', 'doing', 1), task('t4', 'Facture', 'done', 1)];

test('Kanban étroit : une colonne à la fois, onglets avec compteurs, dépôt sur un onglet, survol qui ouvre la colonne', async () => {
  const dir = tmpDir(); seed(dir, [], TASKS);
  const { app, page } = await launch(dir);
  try {
    await page.click('[data-tab=tasks]');
    await expectCount(page, '.task', 1, 'Appeler Paul');
    await page.click('[data-act=view]');
    await page.locator('.bseg').waitFor();
    const visibleCols = () => page.evaluate(() => [...document.querySelectorAll('.board .col')].filter(c => c.offsetParent).map(c => c.dataset.col));
    assert.deepEqual(await visibleCols(), ['todo']);
    assert.deepEqual(await page.locator('.bseg [data-col-tab]').allTextContents(), ['À faire 2', 'En cours 1', 'Terminé 1']);
    assert.equal(await page.getAttribute('.bseg [data-col=todo]', 'aria-selected'), 'true');
    await page.click('.bseg [data-col=doing]');
    await waitFor(async () => JSON.stringify(await visibleCols()) === '["doing"]');
    assert.ok(await page.locator('.task', { hasText: 'Devis' }).isVisible());
    await page.click('.bseg [data-col=todo]');
    await waitFor(async () => JSON.stringify(await visibleCols()) === '["todo"]');

    // Carte lâchée sur l'onglet « Terminé » : la tâche prend ce statut.
    await page.evaluate(() => {
      const dt = new DataTransfer(), fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
      const card = document.querySelector('.task[data-id=t2]'), tab = document.querySelector('.bseg [data-col=done]');
      fire(card, 'dragstart'); fire(tab, 'dragover'); fire(tab, 'drop'); fire(card, 'dragend');
    });
    await waitFor(() => { try { return readData(dir).tasks.find(t => t.id === 't2').status === 'done'; } catch { return false; } });
    await page.locator('.bseg [data-col=done]', { hasText: 'Terminé 2' }).waitFor();

    // Onglet survolé pendant le glisser : sa colonne s'affiche, pour déposer à une place précise.
    const shown = await page.evaluate(() => new Promise(res => {
      const dt = new DataTransfer(), fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
      const card = document.querySelector('.task[data-id=t1]'), tab = document.querySelector('.bseg [data-col=doing]');
      fire(card, 'dragstart'); fire(tab, 'dragover');
      setTimeout(() => { const r = document.querySelector('.board .col.cur').dataset.col; fire(card, 'dragend'); res(r); }, 700);
    }));
    assert.equal(shown, 'doing');

    // Panneau large : toutes les colonnes, pas d'onglets.
    await page.evaluate(() => { const l = document.getElementById('list'); l.style.flex = 'none'; l.style.width = '900px'; });
    await waitFor(async () => (await visibleCols()).length === 3);
    assert.equal(await page.locator('.bseg').isVisible(), false);
  } finally { await closeApp(app); }
});

test('palette Ctrl+K : une icône par ligne (commandes, notes et tâches)', async () => {
  const dir = tmpDir(); seed(dir, [note('n1', 'Recette crêpes', 'farine')], TASKS);
  const { app, page } = await launch(dir);
  try {
    await expectCount(page, '.note', 1, 'Recette crêpes');
    await page.keyboard.press('Control+k');
    await page.locator('#palList [role=option]').first().waitFor();
    const count = () => page.evaluate(() => { const o = [...document.querySelectorAll('#palList [role=option]')]; return [o.length, o.filter(x => x.querySelector('.pi svg')).length]; });
    let [n, withIcon] = await count();
    assert.ok(n > 10); assert.equal(withIcon, n);
    await page.keyboard.type('crêpes');
    await page.locator('#palList [role=option]', { hasText: 'Recette crêpes' }).waitFor();
    [n, withIcon] = await count();
    assert.equal(withIcon, n);
  } finally { await closeApp(app); }
});

test('bouton « + » : clic inchangé, flèche et clic droit ouvrent le menu (clavier, Échap, clic à côté)', async () => {
  const dir = tmpDir(); seed(dir, [], []);
  const { app, page } = await launch(dir);
  try {
    assert.equal(await page.locator('#btnTpl').count(), 0, 'bouton modèles fusionné dans le menu');
    // Flèche : menu, focus sur le premier choix ; ↓ puis Entrée = nouvelle tâche.
    await page.click('#btnAddMenu');
    await page.locator('#addMenu').waitFor();
    assert.equal(await page.getAttribute('#btnAddMenu', 'aria-expanded'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.am), 'note');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.am), 'task');
    await page.keyboard.press('Enter');
    await page.locator('#sheet .hchk').waitFor(); // fiche d'une tâche (case ronde)
    assert.equal(await page.locator('#addMenu').isVisible(), false);
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await waitFor(async () => await page.locator('#sheet').isHidden());

    // Échap : menu fermé, focus rendu à la flèche ; la fiche n'est pas ouverte.
    await page.click('#btnAddMenu');
    await page.locator('#addMenu').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#addMenu').isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btnAddMenu');
    // Clic droit sur « + » ; clic à côté ferme.
    await page.click('#btnAdd', { button: 'right' });
    await page.locator('#addMenu').waitFor();
    await page.mouse.click(150, 400);
    assert.equal(await page.locator('#addMenu').isVisible(), false);
    // Depuis un modèle : la liste des modèles.
    await page.click('#btnAddMenu');
    await page.click('#addMenu [data-am=tpl]');
    await page.locator('.contact', { hasText: 'Compte rendu de réunion' }).waitFor();
  } finally { await closeApp(app); }
});

test('carte glissée : son texte voyage avec elle (champ de texte), jamais le contenu d’une note verrouillée', async () => {
  const dir = tmpDir();
  seed(dir, [note('n1', 'Courses', '- [ ] lait\n- [ ] pain', { order: 1 }), note('n2', 'Coffre', 'nd1:AAAA', { locked: true, order: 2 })], [task('t1', 'Appeler Paul', 'todo', 1, 'avant midi')]);
  const { app, page } = await launch(dir);
  try {
    await expectCount(page, '.note', 1, 'Courses');
    // Curseur hors du panneau : sans dépôt accepté, ce serait un post-it.
    await app.evaluate(({ BrowserWindow, screen }) => {
      const b = BrowserWindow.getAllWindows()[0].getBounds(), wa = screen.getDisplayMatching(b).workArea;
      const p = { x: b.x + b.width + 120 <= wa.x + wa.width ? b.x + b.width + 120 : b.x - 200, y: b.y + 200 };
      screen.getCursorScreenPoint = () => p;
    });
    const textOf = sel => page.evaluate(s => {
      const dt = new DataTransfer(), card = document.querySelector(s);
      // effectAllowed n'est modifiable que pendant un vrai glisser : la valeur demandée est relevée au passage.
      let allowed = null;
      Object.defineProperty(dt, 'effectAllowed', { configurable: true, get: () => allowed, set: v => { allowed = v; } });
      card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      const r = { text: dt.getData('text/plain'), allowed };
      Object.defineProperty(dt, 'dropEffect', { configurable: true, get: () => 'copy', set() {} }); // champ de texte : copie acceptée
      card.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
      return r;
    }, sel);
    const n1 = await textOf('.note[data-id=n1]');
    assert.equal(n1.text, 'Courses\n- [ ] lait\n- [ ] pain');
    assert.equal(n1.allowed, 'copyMove');
    assert.equal((await textOf('.note[data-id=n2]')).text, 'Coffre');
    // Déposée dans un champ de texte (copie acceptée) : pas de post-it.
    await new Promise(r => setTimeout(r, 400));
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(w => w.webContents.getURL().endsWith('sticky.html')).length), 0);
    await page.click('[data-tab=tasks]');
    await expectCount(page, '.task', 1, 'Appeler Paul');
    assert.equal((await textOf('.task[data-id=t1]')).text, 'Appeler Paul\navant midi');
  } finally { await closeApp(app); }
});
