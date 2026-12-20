'use strict';
// Lot 0.2.23 : animation du glisser-déposer d'une note hors du panneau (Electron réel).
// Image de glisser en mini post-it à la couleur de la note, bandeau d'indication, post-it ouvert à la couleur de la
// note avec un fondu, éclair sur la carte d'origine.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, tmpDir, waitFor, expectCount } = require('./helpers');

const note = (id, title, body, color, extra = {}) => ({ id, title, body, color, pinned: false, archived: false, tags: [], order: 1, created: 1, updated: 1, ...extra });
const task = id => ({ id, title: 'Tâche ' + id, desc: '', project: null, status: 'todo', prio: 0, due: null, tags: [], order: 1, created: 1, updated: 1, completedAt: null, archived: false });
const seed = (dir, notes, tasks = []) => fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 10, settings: {}, notes, tasks, projects: [] }));
const stickyWin = app => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find(x => x.webContents.getURL().endsWith('sticky.html'));
  return w ? { bg: w.getBackgroundColor().toLowerCase() } : null;
});

test('glisser une note : mini post-it coloré, bandeau « hors du panneau » puis « lâchez », post-it à la couleur de la note', async () => {
  const dir = tmpDir();
  seed(dir, [note('b1', 'Idée bleue', 'Penser à rappeler le garage demain matin', 'blue')]);
  const { app, page } = await launch(dir);
  try {
    await expectCount(page, '.note', 1, 'Idée bleue');
    // Image de glisser capturée, éclair de la carte enregistré.
    await page.evaluate(() => {
      window.__ghost = null; window.__flash = false;
      const orig = DataTransfer.prototype.setDragImage;
      DataTransfer.prototype.setDragImage = function (el, x, y) { window.__ghost = { cls: el.className, html: el.innerHTML, pg: el.querySelector('.pg')?.className || '' }; return orig.call(this, el, x, y); };
      new MutationObserver(() => { if (document.querySelector('#list .note.flash')) window.__flash = true; }).observe(document.getElementById('list'), { subtree: true, attributes: true, attributeFilter: ['class'] });
      window.__dt = new DataTransfer();
      window.__card = document.querySelector('.note');
      window.__card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: window.__dt }));
    });
    const g = await page.evaluate(() => window.__ghost);
    assert.match(g.cls, /\bpost\b/);
    assert.match(g.pg, /\bc-blue\b/);
    assert.match(g.html, /Idée bleue/);
    assert.match(g.html, /Penser à rappeler le garage/);

    // Bandeau d'indication après un court délai.
    const hint = page.locator('.draghint');
    await hint.waitFor();
    assert.equal(await hint.textContent(), 'Glissez hors du panneau pour créer un post-it');
    // Le curseur quitte la fenêtre : `drag` continue, plus de `dragover`.
    await page.evaluate(() => window.__card.dispatchEvent(new DragEvent('drag', { bubbles: true, dataTransfer: window.__dt })));
    await page.locator('.draghint.out').waitFor();
    assert.equal(await hint.textContent(), 'Lâchez pour créer le post-it');
    // Il revient dans le panneau.
    await page.evaluate(() => document.getElementById('list').dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: window.__dt })));
    await waitFor(async () => (await page.locator('.draghint.out').count()) === 0);
    assert.equal(await hint.textContent(), 'Glissez hors du panneau pour créer un post-it');

    // Lâchée hors du panneau : post-it à la couleur de la note, bandeau retiré, carte illuminée.
    await app.evaluate(({ BrowserWindow, screen }) => {
      const b = BrowserWindow.getAllWindows()[0].getBounds(), wa = screen.getDisplayMatching(b).workArea;
      const p = { x: b.x + b.width + 120 <= wa.x + wa.width ? b.x + b.width + 120 : b.x - 200, y: b.y + 200 };
      screen.getCursorScreenPoint = () => p;
    });
    const cbg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--c-blue').trim().toLowerCase());
    await page.evaluate(() => { window.__dt.dropEffect = 'none'; window.__card.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: window.__dt })); });
    assert.equal(await hint.count(), 0, 'bandeau retiré à la fin du glisser');
    await waitFor(async () => !!(await stickyWin(app)));
    assert.equal((await stickyWin(app)).bg, cbg, 'fond de la fenêtre = couleur de la note (pas d’éclair d’une autre couleur)');
    await waitFor(() => page.evaluate(() => window.__flash));
  } finally { await closeApp(app); }
});

test('pas de bandeau pour une tâche, ni une note verrouillée ; étiquette compacte conservée', async () => {
  const dir = tmpDir();
  seed(dir, [note('l1', 'Secret', 'nd1:AAAA', 'pink', { locked: true })], [task('t1')]);
  const { app, page } = await launch(dir);
  try {
    await expectCount(page, '.note', 1, 'Secret');
    const drag = sel => page.evaluate(s => {
      window.__ghost = null;
      const orig = DataTransfer.prototype.setDragImage;
      DataTransfer.prototype.setDragImage = function (el, x, y) { window.__ghost = el.className; DataTransfer.prototype.setDragImage = orig; return orig.call(this, el, x, y); };
      const dt = new DataTransfer(), c = document.querySelector(s);
      c.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      return new Promise(res => setTimeout(() => {
        const r = { hint: !!document.querySelector('.draghint'), ghost: window.__ghost };
        dt.dropEffect = 'move'; c.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
        res(r);
      }, 600));
    }, sel);
    const locked = await drag('.note');
    assert.equal(locked.hint, false, 'note verrouillée : pas de bandeau');
    await page.click('[data-tab=tasks]');
    await expectCount(page, '.task', 1, 'Tâche t1');
    const t = await drag('.task');
    assert.equal(t.hint, false, 'tâche : pas de bandeau');
    assert.equal(t.ghost, 'dragghost', 'tâche : étiquette compacte');
  } finally { await closeApp(app); }
});
