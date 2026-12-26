'use strict';
// 0.2.4 — sauvegardes et restauration, export .zip avec pièces jointes, raccourcis globaux, assistant Google (Electron réel).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { closeApp, launch, readData, tmpDir, waitFor, openSettings } = require('./helpers');

const note = (id, title, files = []) => ({ id, title, body: '', color: 'yellow', pinned: false, archived: false, tags: [], order: 0, created: 1, updated: 1, files });
const seed = (dir, notes) => fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 10, settings: {}, notes, tasks: [], projects: [] }));

test('sauvegardes : liste dans Données, restauration avec copie de l’état actuel, annulable', async () => {
  const dir = tmpDir();
  seed(dir, [note('n1', 'Actuelle')]);
  fs.mkdirSync(path.join(dir, 'backups'));
  fs.writeFileSync(path.join(dir, 'backups', 'data-2026-01-05.json'), JSON.stringify({ v: 10, settings: {}, notes: [note('n0', 'Ancienne')], tasks: [], projects: [] }));
  const { app, page } = await launch(dir);
  try {
    page.on('dialog', d => d.accept());
    await openSettings(page, 'data');
    const restore = page.locator('[data-restore="data-2026-01-05.json"]');
    await restore.waitFor();
    // Panneau étroit (400 px) : au retour, la catégorie ouverte est visible dans la liste et a le focus
    await page.click('[data-sback]');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.scat), 'data');
    assert.ok(await page.evaluate(() => {
      const t = document.querySelector('.scat.on').getBoundingClientRect(), n = document.querySelector('.snav').getBoundingClientRect();
      return t.left >= n.left - 1 && t.right <= n.right + 1 && t.top >= n.top - 1 && t.bottom <= n.bottom + 1;
    }), 'catégorie « Données » visible');
    await page.click('[data-scat=data]');
    await restore.waitFor();
    const panel = await page.locator('#setPanel').innerText();
    assert.match(panel, /Dernier enregistrement/);
    assert.ok(panel.includes(path.join(dir, 'data.json')), 'emplacement affiché');
    await restore.click();
    await page.locator('.note', { hasText: 'Ancienne' }).waitFor();
    assert.equal(await page.locator('.note', { hasText: 'Actuelle' }).count(), 0);
    await waitFor(() => readData(dir).notes.some(n => n.title === 'Ancienne'));
    const pre = fs.readdirSync(path.join(dir, 'backups')).filter(f => f.startsWith('avant-restauration-'));
    assert.equal(pre.length, 1);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'backups', pre[0]), 'utf8')).notes[0].title, 'Actuelle');
    // Annuler : l'état d'avant revient
    await page.click('#toast [data-sa=undo]');
    await page.locator('.note', { hasText: 'Actuelle' }).waitFor();
    // La copie « avant restauration » apparaît dans la liste
    await openSettings(page, 'data');
    await page.locator(`[data-restore="${pre[0]}"]`).waitFor();
  } finally { await closeApp(app); }
});

test('export .zip avec pièces jointes puis import dans une installation vide : notes et fichiers retrouvés', async () => {
  const dir = tmpDir(), out = path.join(tmpDir(), 'export.zip');
  const content = Buffer.from('contenu de la pièce jointe');
  const id = crypto.createHash('sha256').update(content).digest('hex');
  fs.mkdirSync(path.join(dir, 'attachments'));
  fs.writeFileSync(path.join(dir, 'attachments', `${id}.txt`), content);
  seed(dir, [note('n1', 'Avec fichier', [{ id, name: 'doc.txt', size: content.length, ext: 'txt' }])]);
  let r = await launch(dir);
  try {
    const { app, page } = r;
    await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, out);
    await openSettings(page, 'data');
    await page.check('#expFiles');
    await page.locator('[data-sa2=export-json]', { hasText: '.zip' }).click();
    await page.locator('#toast', { hasText: '1 pièce jointe' }).waitFor();
    assert.ok(fs.statSync(out).size > content.length);
  } finally { await closeApp(r.app); }

  const dir2 = tmpDir();
  r = await launch(dir2);
  try {
    const { app, page } = r;
    page.on('dialog', d => d.accept());
    await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, out);
    await openSettings(page, 'data');
    await page.click('[data-sa2=import]');
    await page.locator('#toast', { hasText: '1 pièce jointe restaurée' }).waitFor();
    await page.locator('.note', { hasText: 'Avec fichier' }).waitFor();
    assert.deepEqual(fs.readFileSync(path.join(dir2, 'attachments', `${id}.txt`)), content);
  } finally { await closeApp(r.app); }
});

test('raccourcis globaux : saisie au clavier, refus d’une combinaison trop simple ou en conflit, désactivation, Échap', async () => {
  const dir = tmpDir();
  const { app, page } = await launch(dir);
  const registered = a => app.evaluate(({ globalShortcut }, x) => globalShortcut.isRegistered(x), a);
  try {
    assert.equal(await registered('CommandOrControl+Alt+Q'), true);
    await openSettings(page, 'shortcuts');
    await page.click('[data-hk=hotkeyQuick]');
    await page.locator('[data-hk=hotkeyQuick][aria-pressed=true]').waitFor();
    await waitFor(async () => !(await registered('CommandOrControl+Alt+Q'))); // suspendus pendant la saisie
    await page.keyboard.press('Control+k');
    await page.locator('#hs-hotkeyQuick', { hasText: 'au moins deux' }).waitFor();
    await page.keyboard.press('Control+Alt+n');
    await page.locator('#hs-hotkeyQuick', { hasText: 'Afficher / masquer' }).waitFor();
    await page.keyboard.press('Control+Alt+k');
    await page.locator('#toast', { hasText: 'Ctrl+Alt+K' }).waitFor();
    await waitFor(() => readData(dir).settings.hotkeyQuick === 'Ctrl+Alt+K');
    assert.equal(await registered('CommandOrControl+Alt+K'), true);
    assert.equal(await registered('CommandOrControl+Alt+Q'), false);
    assert.equal(await registered('CommandOrControl+Alt+N'), true);
    // Échap : saisie abandonnée, rien ne change, raccourcis rétablis
    await page.focus('[data-hk=hotkeyShow]'); await page.keyboard.press('Enter');
    await page.locator('[data-hk=hotkeyShow][aria-pressed=true]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('[data-hk=hotkeyShow][aria-pressed=false]').waitFor();
    assert.equal(await page.locator('#sheet').isHidden(), false, 'Échap ne ferme pas les paramètres pendant la saisie');
    await waitFor(() => registered('CommandOrControl+Alt+N'));
    // Désactiver
    await page.click('[data-hkoff=hotkeyShow]');
    await waitFor(() => readData(dir).settings.hotkeyShow === '');
    await waitFor(async () => !(await registered('CommandOrControl+Alt+N')));
    assert.match(await page.locator('#hs-hotkeyShow').innerText(), /Désactivé/);
  } finally { await closeApp(app); }
});

test('Google : assistant en étapes (étape courante annoncée, services listés une fois connecté)', async () => {
  const dir = tmpDir();
  const { app, page } = await launch(dir);
  try {
    await openSettings(page, 'google');
    const cur = () => page.locator('.gstep[aria-current=step] .gs-t').innerText();
    assert.equal(await cur(), 'Identifiants OAuth');
    assert.equal(await page.locator('.gstep').count(), 3);
    await page.fill('#gId', 'abc123456789.apps.googleusercontent.com'); await page.fill('#gSecret', 'GOCSPX-secretsecret');
    await page.click('[data-sa2=g-save]');
    await page.locator('[data-sa2=g-connect]').waitFor();
    assert.equal(await cur(), 'Connexion du compte');
    assert.equal(await page.locator('.gstep.done').count(), 1);
    assert.equal(await page.locator('.gsvc').count(), 0, 'services visibles seulement une fois connecté');
  } finally { await closeApp(app); }
});
