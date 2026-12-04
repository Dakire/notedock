'use strict';
const { _electron: electron } = require('playwright-core');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'notedock-e2e-'));

/** Lance l'app avec un dossier de données isolé. */
async function launch(dataDir, env = {}) {
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [root, '--no-sandbox'],
    env: { ...process.env, NOTEDOCK_DATA_DIR: dataDir, NOTEDOCK_NO_SANDBOX: '1', NOTEDOCK_NO_UPDATE: '1', ...env }
  });
  const page = await app.firstWindow();
  await page.waitForSelector('html[data-ready="1"]');
  return { app, page };
}
const bounds = app => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
const workArea = app => app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
const readData = dir => JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
const waitFor = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout waitFor'); await new Promise(r => setTimeout(r, 50)); }
};

const count = (page, sel, text) => (text ? page.locator(sel, { hasText: text }) : page.locator(sel)).count();
/** Attend qu'un sélecteur ait exactement n occurrences (le rendu est groupé sur requestAnimationFrame). */
const expectCount = (page, sel, n, text) => waitFor(async () => (await count(page, sel, text)) === n);

module.exports = { expectCount, launch, bounds, workArea, readData, tmpDir, waitFor, root };
