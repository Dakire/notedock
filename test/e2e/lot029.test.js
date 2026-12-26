'use strict';
// 0.2.9 — recherche avancée (Electron réel) : opérateurs, surlignage, ouverture depuis un mot surligné.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, search: openSearch, launch, tmpDir } = require('./helpers');

const note = (id, title, extra = {}) => ({ id, title, body: '', color: 'yellow', pinned: false, archived: false, tags: [], order: 0, created: 1, updated: 1, ...extra });
const task = (id, title, extra = {}) => ({ id, title, desc: '', project: null, status: 'todo', prio: 0, due: null, tags: [], order: 0, created: 1, updated: 1, archived: false, ...extra });
const ids = (page, sel) => page.$$eval(sel, els => els.map(e => e.dataset.id).sort().join());
const search = async (page, q) => {
  await openSearch(page, q);
  await page.waitForTimeout(250); // délai de frappe (80 ms) + rendu
};

test('recherche : accents ignorés, is:archivée depuis la vue Notes, tag:, -mot, surlignage en <mark>', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 10, settings: {}, projects: [], tasks: [], notes: [
    note('n1', 'Été à la plage', { body: 'crème solaire', tags: ['vacances'] }),
    note('n2', 'Été studieux', { body: 'brouillon', tags: ['travail'] }),
    note('n3', 'Vieil été', { archived: true }),
    note('n4', 'Coffre été', { locked: true, body: 'nd1:AAAA' })
  ] }));
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab="notes"]');
    assert.match(await page.locator('#search').getAttribute('title'), /is:archivée.*due:<7j/);
    await search(page, 'ete');
    assert.equal(await ids(page, '#list .note'), 'n1,n2,n4');
    assert.equal(await page.locator('#list .note[data-id="n1"] h3 mark.hit').textContent(), 'Été');
    assert.equal(await page.locator('#list .note[data-id="n1"] h3').textContent(), 'Été à la plage'); // texte intact
    await search(page, 'ete -brouillon tag:vacances');
    assert.equal(await ids(page, '#list .note'), 'n1');
    await search(page, 'creme');
    assert.equal(await page.locator('#list .note[data-id="n1"] .body mark.hit').textContent(), 'crème');
    await search(page, 'is:archivée ete');
    assert.equal(await ids(page, '#list .note'), 'n3');
    // un clic sur le mot surligné ouvre la note
    await page.click('#list .note[data-id="n3"] mark.hit');
    await page.locator('#sheet .s-title').waitFor();
    assert.equal(await page.locator('#sheet .s-title').inputValue(), 'Vieil été');
    await page.keyboard.press('Escape');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
    await search(page, '');
    assert.equal(await page.locator('#list mark').count(), 0);
  } finally { await closeApp(app); }
});

test('recherche des tâches : due:retard, is:terminée hors de la période choisie, onglet Tout', async () => {
  const dir = tmpDir();
  const d = new Date(); d.setDate(d.getDate() - 2);
  const past = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 10, settings: {}, projects: [], notes: [note('n1', 'Rapport')], tasks: [
    task('t1', 'Rapport en retard', { due: past }),
    task('t2', 'Rapport sans date'),
    task('t3', 'Rapport rendu', { status: 'done' })
  ] }));
  const { app, page } = await launch(dir);
  try {
    await page.click('.tab[data-tab="tasks"]');
    await search(page, 'due:retard');
    assert.equal(await ids(page, '#list .task'), 't1');
    await search(page, 'rapport is:terminée');
    assert.equal(await ids(page, '#list .task'), 't3');
    assert.equal(await page.locator('#list .task[data-id="t3"] .ttitle mark.hit').textContent(), 'Rapport');
    await page.click('.tab[data-tab="all"]');
    await search(page, 'rapport');
    assert.equal(await ids(page, '#list .task'), 't1,t2');
    assert.equal(await ids(page, '#list .note'), 'n1');
    await search(page, 'rapport due:aucune');
    assert.equal(await ids(page, '#list .task'), 't2');
    assert.equal(await page.locator('#list .note').count(), 0); // une note n'a pas d'échéance
  } finally { await closeApp(app); }
});
