'use strict';
// 0.2.5 — archivage par glisser-déposer sur les puces de filtre et touche E ; défilement automatique ; image de glisser.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, readData, tmpDir, waitFor, expectCount } = require('./helpers');

const note = (id, title, order, archived = false) => ({ id, title, body: '', color: 'yellow', pinned: false, archived, tags: [], order, created: 1, updated: 1 });
const task = (id, title, order, archived = false) => ({ id, title, desc: '', project: null, status: 'todo', prio: 0, due: null, tags: [], order, created: 1, updated: 1, completedAt: null, archived });
const seed = (dir, notes, tasks = []) => fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 10, settings: {}, notes, tasks, projects: [] }));

/** Glisser synthétique : dragstart sur la carte, dragover puis drop sur la cible, dragend. Renvoie l'état observé pendant le survol.
 *  Attend d'abord la carte et la cible : le rendu se fait à la frame suivante (requestAnimationFrame). */
const dragTo = async (page, cardSel, targetSel) => { await page.locator(cardSel).first().waitFor(); await page.locator(targetSel).first().waitFor(); return dragNow(page, cardSel, targetSel); };
const dragNow = (page, cardSel, targetSel) => page.evaluate(([c, t]) => {
  const dt = new DataTransfer();
  const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
  const card = document.querySelector(c), target = document.querySelector(t);
  let images = 0;
  const orig = DataTransfer.prototype.setDragImage;
  DataTransfer.prototype.setDragImage = function (...a) { images++; return orig.apply(this, a); };
  fire(card, 'dragstart');
  DataTransfer.prototype.setDragImage = orig;
  const accepted = !fire(target, 'dragover'); // preventDefault = dépôt accepté
  const highlighted = target.classList.contains('drop-on');
  fire(target, 'drop'); dt.dropEffect = 'move'; fire(card, 'dragend');
  return { accepted, highlighted, images };
}, [cardSel, targetSel]);

test('notes : glisser sur « Archive » archive (toast Annuler), glisser sur « Notes » désarchive ; la puce s’allume au survol', async () => {
  const dir = tmpDir();
  seed(dir, [note('n1', 'Première', 0), note('n2', 'Deuxième', 1), note('n3', 'Vieille', 0, true)]);
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab=notes]');
    await expectCount(page, '#list .note', 2);
    const r = await dragTo(page, '.note[data-id=n1]', '[data-drop="1"][data-drop-kind=note]');
    assert.deepEqual(r, { accepted: true, highlighted: true, images: 1 });
    await page.locator('#toast', { hasText: 'Note archivée' }).waitFor();
    await expectCount(page, '#list .note', 1);
    await waitFor(() => readData(dir).notes.find(n => n.id === 'n1').archived === true);
    assert.equal(await page.locator('.drop-on').count(), 0, 'surbrillance retirée');
    // Annuler
    await page.click('#toast [data-sa=undo]');
    await expectCount(page, '#list .note', 2);
    // Dans l'archive : glisser sur « Notes » désarchive
    await page.click('[data-act=archive][data-v="1"]');
    await expectCount(page, '#list .note', 1);
    const back = await dragTo(page, '.note[data-id=n3]', '[data-drop="0"][data-drop-kind=note]');
    assert.equal(back.accepted, true);
    await page.locator('#toast', { hasText: 'Note désarchivée' }).waitFor();
    await expectCount(page, '#list .note', 0);
    await waitFor(() => readData(dir).notes.find(n => n.id === 'n3').archived === false);
  } finally { await closeApp(app); }
});

test('tâches : glisser sur « Archivées » puis sur « Actives » ; une note n’est pas acceptée par une puce de tâches', async () => {
  const dir = tmpDir();
  seed(dir, [note('n1', 'Note', 0)], [task('t1', 'Tâche A', 0), task('t2', 'Tâche B', 1)]);
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab=tasks]');
    await expectCount(page, '#list .task', 2);
    await dragTo(page, '.task[data-id=t2]', '[data-drop="1"][data-drop-kind=task]');
    await page.locator('#toast', { hasText: 'Tâche archivée' }).waitFor();
    await expectCount(page, '#list .task', 1);
    await page.click('[data-act=smart][data-v=archived]');
    await expectCount(page, '#list .task', 1);
    await dragTo(page, '.task[data-id=t2]', '[data-drop="0"][data-drop-kind=task]');
    await page.locator('#toast', { hasText: 'Tâche désarchivée' }).waitFor();
    await waitFor(() => readData(dir).tasks.find(t => t.id === 't2').archived === false);
    // Une note glissée sur une puce de tâches : refusée
    await page.click('.tab[data-tab=all]');
    await page.locator('.note[data-id=n1]').waitFor();
    const refused = await page.evaluate(() => {
      const dt = new DataTransfer();
      document.querySelector('.note[data-id=n1]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      const chip = document.createElement('button'); chip.dataset.drop = '1'; chip.dataset.dropKind = 'task'; document.querySelector('#filters').append(chip);
      const ok = !chip.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      chip.remove(); document.querySelector('.note[data-id=n1]').dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      return ok;
    });
    assert.equal(refused, false);
  } finally { await closeApp(app); }
});

test('touche E : archive la carte sélectionnée, le focus passe à la voisine ; E dans l’archive désarchive ; E dans un champ = lettre', async () => {
  const dir = tmpDir();
  seed(dir, [note('n1', 'Un', 0), note('n2', 'Deux', 1), note('n3', 'Trois', 2)]);
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab=notes]');
    await expectCount(page, '#list .note', 3);
    await page.focus('.note[data-id=n2]');
    await page.keyboard.press('e');
    await expectCount(page, '#list .note', 2);
    await waitFor(() => page.evaluate(() => document.activeElement?.dataset.id === 'n3'));
    await page.locator('#toast', { hasText: 'Note archivée' }).waitFor();
    await page.click('[data-act=archive][data-v="1"]');
    await page.locator('.note[data-id=n2]').focus();
    await page.keyboard.press('e');
    await expectCount(page, '#list .note', 0);
    await waitFor(() => readData(dir).notes.every(n => !n.archived));
    // Dans la recherche, « e » s'écrit
    await page.keyboard.press('Control+f'); await page.keyboard.press('e');
    assert.equal(await page.inputValue('#search'), 'e');
  } finally { await closeApp(app); }
});

test('vue Archive : réorganiser des notes archivées est stable ; défilement automatique près du bord de la liste', async () => {
  const dir = tmpDir();
  const many = Array.from({ length: 60 }, (_, i) => note(`a${i}`, `Active ${i}`, 10 + i));
  seed(dir, [note('x', 'X', 0, true), note('y', 'Y', 1, true), note('z', 'Z', 2, true), ...many]);
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab=notes]');
    // Défilement automatique : survol près du bas de la liste
    const scrolled = await page.evaluate(() => {
      const list = document.querySelector('#list'), r = list.getBoundingClientRect();
      const dt = new DataTransfer(), card = document.querySelector('.note[data-id=a0]');
      card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      const t0 = list.scrollTop;
      for (let i = 0; i < 5; i++) list.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, clientY: r.bottom - 5 }));
      const t1 = list.scrollTop;
      card.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      return t1 > t0;
    });
    assert.ok(scrolled, 'la liste défile');
    const activeBefore = readData(dir).notes.filter(n => !n.archived).sort((a, b) => a.order - b.order).map(n => n.id);
    await page.click('[data-act=archive][data-v="1"]');
    await expectCount(page, '#list .note', 3);
    await page.evaluate(() => {
      const dt = new DataTransfer();
      const fire = (el, type, y) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientY: y }));
      const src = document.querySelector('.note[data-id=z]'), dst = document.querySelector('.note[data-id=x]');
      const y = dst.getBoundingClientRect().top + 2;
      fire(src, 'dragstart'); fire(dst, 'dragover', y); fire(dst, 'drop', y); dt.dropEffect = 'move'; fire(src, 'dragend');
    });
    await waitFor(async () => (await page.$$eval('#list .note', els => els.map(e => e.dataset.id).join())) === 'z,x,y');
    await waitFor(() => { const d = readData(dir).notes.filter(n => n.archived).sort((a, b) => a.order - b.order).map(n => n.id); return d.join() === 'z,x,y'; });
    assert.deepEqual(readData(dir).notes.filter(n => !n.archived).sort((a, b) => a.order - b.order).map(n => n.id), activeBefore);
  } finally { await closeApp(app); }
});
