'use strict';
const { _electron: electron } = require('playwright-core');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notedock-e2e-'));

/** Lance l'app avec un dossier de données isolé. Langue forcée en français (`--lang`) : un profil neuf prend sinon la langue
 *  du système, et les assertions portent sur les textes français (CI en anglais). `lang` pour tester une autre langue. */
async function launch(dataDir, env = {}, lang = 'fr-FR') {
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [root, '--no-sandbox', `--lang=${lang}`],
    env: { ...process.env, NOTEDOCK_DATA_DIR: dataDir, NOTEDOCK_NO_SANDBOX: '1', NOTEDOCK_NO_UPDATE: '1', ...env }
  });
  const page = await app.firstWindow();
  await page.waitForSelector('html[data-ready="1"]');
  return { app, page };
}
/** Fermeture normale, mais jamais bloquante : au-delà de 15 s on tue le processus. La minuterie est annulée dès la
 *  fermeture : sinon elle retenait chaque fichier de test 15 s de plus (les deux tiers de la durée des e2e en CI). */
const closeApp = app => {
  let timer;
  const late = new Promise(r => { timer = setTimeout(() => { try { app.process().kill('SIGKILL'); } catch { /* déjà terminé */ } r(); }, 15000); });
  return Promise.race([app.close(), late]).finally(() => clearTimeout(timer));
};
/** Remplace shell.openExternal pour ne JAMAIS lancer un vrai navigateur/xdg-open pendant les tests. */
const stubOpenExternal = app => app.evaluate(({ shell }) => { globalThis.__opened = []; shell.openExternal = async u => { globalThis.__opened.push(u); }; });
const openedUrls = app => app.evaluate(() => globalThis.__opened);
const bounds = app => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
const workArea = app => app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
const readData = dir => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
/** Réessaie jusqu'à ce que `fn` rende une valeur vraie. Une exception (ex. data.json pas encore écrit) = « pas encore » ;
 *  la dernière est renvoyée si le délai expire. */
const waitFor = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  let last = null;
  for (;;) {
    try { const v = await fn(); if (v) return v; last = null; } catch (e) { last = e; }
    if (Date.now() > end) throw last || new Error('timeout waitFor');
    await new Promise(r => setTimeout(r, 50));
  }
};

const count = (page, sel, text) => (text ? page.locator(sel, { hasText: text }) : page.locator(sel)).count();
/** Attend qu'un sélecteur ait exactement n occurrences (le rendu est groupé sur requestAnimationFrame). */
const expectCount = (page, sel, n, text) => waitFor(async () => (await count(page, sel, text)) === n);

/** Action du menu « ⋯ » de la fiche ouverte (le menu est ouvert s'il ne l'est pas). */
async function sheetAction(page, act) {
  const b = page.locator(`#sheet .s-menu [data-sa="${act}"]`);
  if (!(await b.isVisible())) await page.click('#sheet [data-sa=more]');
  await b.click();
}
/** Panneau d'une propriété de la fiche (échéance, rappel, contact…) : ouvert par sa puce s'il ne l'est pas. */
async function openProp(page, id) {
  if (!(await page.locator(`#sheet [data-panel="${id}"]`).isVisible())) await page.click(`#sheet [data-panel-open="${id}"]`);
}

/** Paramètres : par le menu « ⋯ » du panneau, puis (si demandée) la catégorie. */
async function openSettings(page, cat) {
  await page.click('#btnPanel');
  await page.click('#btnSettings');
  if (cat) await settingsCat(page, cat);
}
/** Catégorie des paramètres : panneau étroit, on repasse par la liste si une catégorie est déjà ouverte. */
async function settingsCat(page, cat) {
  const b = page.locator(`[data-scat="${cat}"]`);
  if (!(await b.isVisible())) await page.click('[data-sback]');
  await b.click();
  await page.locator(`#setPanel[aria-labelledby="tab-${cat}"]`).waitFor();
}
/** Position du panneau (menu « ⋯ », laissé fermé). */
async function setDock(page, dock) {
  await page.click('#btnPanel');
  await page.click(`[data-dock="${dock}"]`);
  if (await page.locator('#panelMenu').isVisible()) await page.click('#btnPanel');
}
/** Champ de recherche : ouvert par la loupe s'il est fermé, puis rempli. */
async function search(page, text) {
  if (!(await page.locator('#search').isVisible())) await page.click('#btnSearch');
  await page.fill('#search', text);
}

module.exports = { openSettings, settingsCat, setDock, search, sheetAction, openProp, closeApp, stubOpenExternal, openedUrls, expectCount, launch, bounds, workArea, readData, tmpDir, waitFor, root };
