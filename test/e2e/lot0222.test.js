// Lot 0.2.22 : fiche note / tâche à puces de propriétés, menu « ⋯ », saisie rapide visible.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { closeApp, launch, readData, tmpDir, waitFor, sheetAction, openProp } = require('./helpers');

const chip = (page, id) => page.locator(`#sheet [data-panel-open="${id}"]`);

test('tâche : titre puis texte, puces qui montrent la valeur, case ronde, panneaux et Échap', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('[data-tab=tasks]');
    await page.click('#btnAdd');
    await page.locator('#sheet .s-title').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('s-title')), true, 'le titre a le focus');
    await page.keyboard.type('Appeler Paul');
    // aucun panneau ouvert d'emblée : la fiche montre le titre, le texte et les puces
    assert.equal(await page.locator('#sheet .s-panel:visible').count(), 0);
    assert.match(await chip(page, 'due').textContent(), /Échéance/);
    // échéance et priorité par leurs panneaux ; la puce affiche la valeur
    await openProp(page, 'due'); await page.click('#sheet [data-due="1"]');
    await page.locator('#sheet [data-panel-open="due"].set', { hasText: 'Demain' }).waitFor();
    await openProp(page, 'prio'); await page.click('#sheet [data-set="prio:3"]');
    await page.locator('#sheet [data-panel-open="prio"].set', { hasText: 'Haute' }).waitFor();
    assert.equal(await page.locator('#sheet .s-panel:visible').count(), 1, 'un seul panneau ouvert à la fois');
    // Échap dans un panneau : le panneau se ferme, la fiche reste ouverte, le focus revient sur la puce
    await page.locator('#sheet [data-panel="prio"] button').first().focus();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#sheet .s-panel:visible').count(), 0);
    assert.ok(await page.locator('#sheet .sheet').isVisible());
    assert.equal(await page.evaluate(() => document.activeElement.dataset.panelOpen), 'prio');
    // tags : la puce suit la saisie
    await openProp(page, 'tags'); await page.fill('#sheet .s-tags', 'client, urgent');
    await page.locator('#sheet [data-panel-open="tags"]', { hasText: '#client #urgent' }).waitFor();
    await waitFor(() => { const t = readData(dir).tasks.find(x => x.title === 'Appeler Paul'); return t && t.prio === 3 && t.due && t.tags.join() === 'client,urgent'; });
    // case ronde de l'en-tête : terminée, puis rouverte
    await page.click('#sheet .hchk');
    await waitFor(() => readData(dir).tasks.find(x => x.title === 'Appeler Paul').status === 'done');
    assert.equal(await page.getAttribute('#sheet .hchk', 'aria-pressed'), 'true');
    await page.click('#sheet .hchk');
    await waitFor(() => readData(dir).tasks.find(x => x.title === 'Appeler Paul').status === 'todo');
  } finally { await closeApp(app); }
});

test('menu « ⋯ » : s’ouvre, se parcourt au clavier, Échap le ferme sans fermer la fiche ; couleur d’une note', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('[data-tab=notes]');
    await page.fill('#quick', 'Idée'); await page.press('#quick', 'Enter');
    await page.locator('.note', { hasText: 'Idée' }).click();
    assert.ok(await page.locator('#sheet .s-menu').isHidden());
    await page.click('#sheet [data-sa=more]');
    assert.equal(await page.getAttribute('#sheet [data-sa=more]', 'aria-expanded'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('role')), 'menuitem');
    const first = await page.evaluate(() => document.activeElement.dataset.sa);
    await page.keyboard.press('ArrowDown');
    assert.notEqual(await page.evaluate(() => document.activeElement.dataset.sa), first);
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#sheet .s-menu').isHidden());
    assert.ok(await page.locator('#sheet .sheet').isVisible(), 'la fiche reste ouverte');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.sa), 'more');
    // couleur choisie au pied de la fiche : appliquée, et le menu « ⋯ » déjà ouvert le reste pour comparer
    await page.click('#sheet [data-sa=more]');
    await page.click('#sheet .s-mcolors [data-color="green"]');
    await waitFor(() => readData(dir).notes.find(x => x.title === 'Idée').color === 'green');
    assert.ok(await page.locator('#sheet .sheet.c-green').isVisible());
    assert.ok(await page.locator('#sheet .s-menu').isVisible());
    // un clic ailleurs dans la fiche referme le menu
    await page.click('#sheet .s-title');
    assert.ok(await page.locator('#sheet .s-menu').isHidden());
    // action du menu : archiver
    await sheetAction(page, 'archive');
    await waitFor(() => readData(dir).notes.find(x => x.title === 'Idée').archived === true);
  } finally { await closeApp(app); }
});

test('saisie rapide visible : ce qui sera créé s’affiche en puces, puis disparaît', async () => {
  const dir = tmpDir(); const { app, page } = await launch(dir);
  try {
    await page.click('[data-tab=tasks]');
    assert.ok(await page.locator('#qhint').isHidden());
    await page.type('#quick', 'Appeler Paul');
    assert.ok(await page.locator('#qhint').isHidden(), 'rien de compris : rien d’affiché');
    await page.type('#quick', ' @dem !3 #perso');
    await page.locator('#qhint .qh', { hasText: 'Demain' }).waitFor();
    await page.locator('#qhint .qh.p3', { hasText: 'Haute' }).waitFor();
    await page.locator('#qhint .qh', { hasText: '#perso' }).waitFor();
    await page.press('#quick', 'Enter');
    assert.ok(await page.locator('#qhint').isHidden());
    await waitFor(() => { const t = readData(dir).tasks.find(x => x.title === 'Appeler Paul'); return t && t.prio === 3 && t.tags.includes('perso'); });
    // une note ne garde que ses tags : ni échéance ni priorité annoncées
    await page.click('[data-tab=notes]');
    await page.type('#quick', 'Idée @dem !2 #projet');
    await page.locator('#qhint .qh', { hasText: '#projet' }).waitFor();
    assert.equal(await page.locator('#qhint .qh', { hasText: 'Demain' }).count(), 0);
    // liste (préfixe l:) : type et nombre d'éléments
    await page.fill('#quick', '');
    await page.type('#quick', 'l: Courses: lait; pain; oeufs');
    await page.locator('#qhint .qh.kind', { hasText: 'Liste' }).waitFor();
    await page.locator('#qhint .qh', { hasText: '3 éléments' }).waitFor();
  } finally { await closeApp(app); }
});
