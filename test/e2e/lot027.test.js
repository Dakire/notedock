'use strict';
// 0.2.7 — fichiers déposés sur le panneau (Electron réel) : calque, notes .md/.txt, Keep (.json, .zip), sauvegarde NoteDock.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { writeZip } = require('../../src/main/zip');
const { closeApp, launch, readData, tmpDir, waitFor, expectCount, openSettings, settingsCat } = require('./helpers');

const seed = (dir, notes = []) => fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ v: 10, settings: {}, notes, tasks: [], projects: [] }));
const note = (id, title) => ({ id, title, body: '', color: 'yellow', pinned: false, archived: false, tags: [], order: 0, created: 1, updated: 1 });

/** Dépôt synthétique de fichiers [{ name, text } | { name, bytes }] sur la liste ; renvoie la visibilité du calque au survol. */
const dropFiles = (page, files, target = '#list') => page.evaluate(([fs2, sel]) => {
  const dt = new DataTransfer();
  for (const f of fs2) dt.items.add(new File([f.bytes ? new Uint8Array(f.bytes) : f.text], f.name));
  const el = document.querySelector(sel);
  const fire = type => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
  fire('dragenter'); fire('dragover');
  const fd = () => document.querySelector('#filedrop');
  const shown = !!fd() && !fd().hidden;
  fire('drop');
  return { shown, hiddenAfter: !fd() || fd().hidden };
}, [files, target]);

test('dépôt de .md / .txt / Keep .json : une note par fichier, résumé, fichier inconnu ignoré, un seul Annuler', async () => {
  const dir = tmpDir();
  seed(dir, [note('n0', 'Déjà là')]);
  const { app, page } = await launch(dir);
  try {
    const r = await dropFiles(page, [
      { name: 'courses.md', text: '# Courses\n\n- [ ] lait' },
      { name: 'idée.txt', text: 'Une idée' },
      { name: 'keep.json', text: JSON.stringify({ title: 'De Keep', textContent: 'contenu keep', isTrashed: false }) },
      { name: 'programme.exe', text: 'MZ' }
    ]);
    assert.deepEqual(r, { shown: true, hiddenAfter: true });
    await page.locator('#toast', { hasText: '2 notes créées · 1 note Keep importée · 1 fichier ignoré' }).waitFor();
    await waitFor(() => readData(dir).notes.length === 4);
    const titles = readData(dir).notes.map(n => n.title).sort();
    assert.deepEqual(titles, ['Courses', 'De Keep', 'Déjà là', 'idée']);
    assert.equal(readData(dir).notes.find(n => n.title === 'Courses').body, '- [ ] lait');
    await page.click('#toast [data-sa=undo]');
    await waitFor(() => readData(dir).notes.length === 1);
  } finally { await closeApp(app); }
});

test('dépôt d’une archive Keep (.zip) puis d’une sauvegarde NoteDock (.zip avec pièce jointe) : confirmation et remplacement', async () => {
  const dir = tmpDir();
  seed(dir, [note('n0', 'Ancienne')]);
  const { app, page } = await launch(dir);
  const dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  try {
    const keepZip = writeZip([{ name: 'Takeout/Keep/x.json', data: JSON.stringify({ title: 'Zip Keep', textContent: 'y' }) }]);
    await dropFiles(page, [{ name: 'takeout.zip', bytes: [...keepZip] }]);
    await page.locator('#toast', { hasText: '1 note Keep importée' }).waitFor();
    await page.locator('.note', { hasText: 'Zip Keep' }).waitFor();
    const content = Buffer.from('pj');
    const id = require('crypto').createHash('sha256').update(content).digest('hex');
    const data = { v: 10, settings: { theme: 'light' }, notes: [{ ...note('b1', 'Restaurée'), files: [{ id, name: 'pj.txt', size: 2, ext: 'txt' }] }], tasks: [], projects: [] };
    const bz = writeZip([{ name: 'data.json', data: JSON.stringify(data) }, { name: `attachments/${id}.txt`, data: content }]);
    await dropFiles(page, [{ name: 'notedock.zip', bytes: [...bz] }, { name: 'en-trop.md', text: 'x' }]);
    await page.locator('#toast', { hasText: 'Sauvegarde importée : 1 note, 0 tâche' }).waitFor();
    assert.match(dialogs[0], /notedock\.zip/); assert.match(dialogs[0], /1 pièce jointe/); assert.match(dialogs[0], /1 autre fichier ignoré/);
    await waitFor(() => readData(dir).notes.map(n => n.title).join() === 'Restaurée');
    assert.notEqual(readData(dir).settings.theme, 'light', 'réglages actuels gardés');
    assert.ok(fs.existsSync(path.join(dir, 'attachments', `${id}.txt`)));
  } finally { await closeApp(app); }
});

test('fiche ouverte : pas de calque ni d’import ; « Importer des fichiers… » (clavier) passe par le sélecteur', async () => {
  const dir = tmpDir();
  seed(dir, [note('n0', 'Une note')]);
  const { app, page } = await launch(dir);
  try {
    await openSettings(page);
    const r = await dropFiles(page, [{ name: 'a.md', text: 'x' }], '#sheet');
    assert.equal(r.shown, false);
    await new Promise(res => setTimeout(res, 300));
    assert.equal(readData(dir).notes.length, 1);
    // Équivalent clavier : bouton des paramètres, sélecteur de fichiers du système
    const f = path.join(tmpDir(), 'depuis-le-selecteur.md');
    fs.writeFileSync(f, 'Contenu');
    await settingsCat(page, 'data');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-sa2=import-files]')]);
    await chooser.setFiles(f);
    await page.locator('#toast', { hasText: '1 note créée' }).waitFor();
    await expectCount(page, '.note', 2);
    await waitFor(() => readData(dir).notes.some(n => n.title === 'depuis-le-selecteur'));
  } finally { await closeApp(app); }
});
