'use strict';
// 0.2.15 — texte enrichi et enregistrement des tâches (Electron réel).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, readData, tmpDir, waitFor } = require('./helpers');

const note = (id, title, body, extra = {}) => ({ id, title, body, color: 'yellow', pinned: false, archived: false, tags: [], order: 0, created: 1, updated: 1, ...extra });

test('texte enrichi : Ctrl+B / Ctrl+I, boutons couleur et surlignage, rendu sur la carte, Ctrl+Z natif', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 12, settings: {}, tasks: [], projects: [], notes: [note('n', 'Essai', 'un mot ici')] }));
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab="notes"]');
    await page.click('#list .note[data-id="n"]');
    const ta = page.locator('#sheet .s-body');
    await ta.waitFor();
    const select = (a, b) => ta.evaluate((el, [x, y]) => { el.focus(); el.setSelectionRange(x, y); }, [a, b]);
    await select(3, 6);
    await page.keyboard.press('Control+b');
    assert.equal(await ta.inputValue(), 'un **mot** ici');
    await page.keyboard.press('Control+i'); // la sélection est restée sur « mot »
    assert.equal(await ta.inputValue(), 'un ***mot*** ici');
    await page.keyboard.press('Control+z'); // annulation native du texte (pas l'annulation de liste)
    assert.equal(await ta.inputValue(), 'un **mot** ici');
    // couleur : bouton « A » puis rouge ; Échap referme la rangée sans fermer la fiche
    await select(0, 2);
    await page.click('#sheet [data-pal-open="color"]');
    await page.locator('#sheet [data-pal="color"]').waitFor();
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#sheet [data-pal="color"]').isHidden());
    assert.ok(await page.locator('#sheet .sheet').isVisible());
    await select(0, 2);
    await page.click('#sheet [data-pal-open="color"]');
    await page.click('#sheet [data-pal="color"] [data-c="rouge"]');
    assert.equal(await ta.inputValue(), '{rouge}un{/} **mot** ici');
    // surlignage vert (puis le bouton principal réutilise le vert)
    await select(await ta.inputValue().then(v => v.indexOf('ici')), (await ta.inputValue()).length);
    await page.click('#sheet [data-pal-open="highlight"]');
    await page.click('#sheet [data-pal="highlight"] [data-c="vert"]');
    assert.equal(await ta.inputValue(), '{rouge}un{/} **mot** =={vert}ici==');
    await waitFor(() => readData(dir).notes[0].body === '{rouge}un{/} **mot** =={vert}ici==');
    await page.click('#sheet [data-sa="save"]');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    const card = page.locator('#list .note[data-id="n"] .body');
    assert.equal(await card.locator('.tc-rouge').textContent(), 'un');
    assert.equal(await card.locator('b').textContent(), 'mot');
    assert.equal(await card.locator('mark.hl-vert').textContent(), 'ici');
    // couleur définie par la feuille de style (getComputedStyle est vide sous Xvfb : on vérifie la règle elle-même)
    const rule = await page.evaluate(() => [...document.styleSheets].flatMap(s => [...s.cssRules]).some(r => r.selectorText === '.tc-rouge' && /var\(--tc-rouge\)/.test(r.style.color)));
    assert.ok(rule, 'règle .tc-rouge présente');
  } finally { await closeApp(app); }
});

test('tâches : enregistrée sans échéance depuis « Aujourd’hui » (toast + Afficher) ; sans titre, la description est gardée', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 12, settings: {}, tasks: [], projects: [], notes: [] }));
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab="tasks"]');
    await page.click('[data-act=smart][data-v=today]');
    await page.click('#btnAdd');
    await page.locator('#sheet .s-title').fill('Sans date');
    // bouton Enregistrer
    await page.click('#sheet [data-sa="save"]');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    await waitFor(() => readData(dir).tasks.some(t => t.title === 'Sans date' && t.due === null));
    await page.locator('#toast', { hasText: 'masquée par le filtre' }).waitFor();
    await page.click('#toast [data-toast="show-task"]');
    await page.locator('#list .task .ttitle', { hasText: 'Sans date' }).waitFor();
    // sans titre mais avec une description : gardée, titre = première ligne
    await page.click('#btnAdd');
    await page.locator('#sheet .s-body').fill('- [ ] **Rappeler** le support\nautre ligne');
    await page.keyboard.press('Control+Enter');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    await waitFor(() => readData(dir).tasks.some(t => t.title === 'Rappeler le support'));
    // tout vide : Enregistrer explique au lieu de fermer
    await page.click('#btnAdd');
    await page.click('#sheet [data-sa="save"]');
    await page.locator('#toast', { hasText: 'Donne un titre' }).waitFor();
    assert.ok(await page.locator('#sheet .sheet').isVisible());
    await page.keyboard.press('Escape');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    await waitFor(() => readData(dir).tasks.length === 2); // la tâche vide est retirée à la fermeture
    // saisie rapide dans « Aujourd'hui » sans @auj : enregistrée, et le toast le dit
    await page.click('[data-act=smart][data-v=today]');
    await page.locator('#quick').fill('Rapide sans date');
    await page.keyboard.press('Enter');
    await page.locator('#toast', { hasText: 'masquée par le filtre' }).waitFor();
    await waitFor(() => readData(dir).tasks.some(t => t.title === 'Rapide sans date'));
    // ouvrir une tâche existante puis la fermer : pas de toast (ce n'est pas une nouvelle tâche)
    await page.click('#toast [data-toast="show-task"]');
    await page.locator('#list .task .ttitle', { hasText: 'Sans date' }).first().click();
    await page.locator('#sheet .s-title').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    assert.ok(await page.locator('#toast').isHidden());
  } finally { await closeApp(app); }
});
