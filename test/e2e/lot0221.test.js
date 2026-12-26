'use strict';
// 0.2.21 — interface multilingue : un profil neuf prend la langue du système, des données existantes restent en français,
// et le changement de langue dans les paramètres s'applique tout de suite (sans rechargement ni perte de saisie).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { closeApp, launch, tmpDir, readData, waitFor, openSettings, settingsCat } = require('./helpers');

const tabText = (page, tab) => page.evaluate(t => document.querySelector(`.tab[data-tab="${t}"]`).firstChild.nodeValue.trim(), tab);

test('profil neuf dans la langue du système (anglais) : interface, note de bienvenue et réglage enregistré', async () => {
  const dir = tmpDir();
  const { app, page } = await launch(dir, {}, 'en-US');
  try {
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
    assert.equal(await tabText(page, 'tasks'), 'Tasks');
    assert.equal(await page.getAttribute('#search', 'placeholder'), 'Search…  (Ctrl+F)');
    await page.locator('#list', { hasText: 'Welcome 👋' }).waitFor();
    await waitFor(() => readData(dir).settings.lang === 'en');
  } finally { await closeApp(app); }
});

test('données existantes sans langue : restent en français même sur un système en anglais', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 13, settings: { theme: 'light' }, projects: [], tasks: [], notes: [] }));
  const { app, page } = await launch(dir, {}, 'en-US');
  try {
    assert.equal(await tabText(page, 'tasks'), 'Tâches');
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'fr');
  } finally { await closeApp(app); }
});

test('changement de langue dans Paramètres → Apparence : immédiat, enregistré, retour au français possible', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 13, settings: { theme: 'light' }, projects: [], tasks: [], notes: [] }));
  const { app, page } = await launch(dir);
  try {
    await openSettings(page);
    await settingsCat(page, 'appearance');
    await page.selectOption('#sLang', 'de');
    await waitFor(async () => (await tabText(page, 'tasks')) === 'Aufgaben');
    await waitFor(async () => (await page.locator('[data-scat=appearance] .sl').innerText()).trim() === 'Darstellung');
    assert.equal(await page.getAttribute('#search', 'placeholder'), 'Suchen…  (Ctrl+F)');
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'de');
    await waitFor(() => readData(dir).settings.lang === 'de');
    // le texte d'aide de la traduction automatique est affiché hors du français
    await page.locator('#setPanel', { hasText: 'Automatische Übersetzung' }).waitFor();
    await page.selectOption('#sLang', 'fr');
    await waitFor(async () => (await tabText(page, 'tasks')) === 'Tâches');
    assert.equal(await page.locator('#setPanel', { hasText: 'Automatische Übersetzung' }).count(), 0);
    await waitFor(() => readData(dir).settings.lang === 'fr');
  } finally { await closeApp(app); }
});

test('langue relue au démarrage : une interface réglée en russe redémarre en russe', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 13, settings: { lang: 'ru' }, projects: [], tasks: [], notes: [] }));
  const { app, page } = await launch(dir);
  try {
    assert.equal(await tabText(page, 'notes'), 'Заметки');
    assert.equal(await page.getAttribute('#search', 'aria-label'), 'Поиск');
  } finally { await closeApp(app); }
});
