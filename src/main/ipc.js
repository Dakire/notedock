'use strict';
const fs = require('fs');
const path = require('path');
const { isTrustedSender } = require('./security');
const { readZip } = require('./zip');
const vault = require('./vault');

const KEEP_ZIP_MAX = 1024 * 1024 * 1024; // archive Takeout lue en mémoire : au-delà, importer les .json extraits

/** Enregistre tous les canaux IPC. Chaque message est refusé s'il ne vient pas de NOTRE page. */
function registerIpc({ attachments, Notification, ipcMain, dialog, shell, app, storage, wm, updater, logger, rendererDir, openExternal, takeInitialLoad, onFlushed, requestQuit, installUpdate, getWindow, google, onSettingsSync = () => {}, onDockChanged = () => {} }) {
  const trusted = ev => !!(ev.senderFrame && isTrustedSender(ev.senderFrame.url, rendererDir));
  const handle = (ch, fn) => ipcMain.handle(ch, (ev, ...a) => {
    if (!trusted(ev)) { logger.warn('IPC refusé', ch); throw new Error('Expéditeur non autorisé'); }
    return fn(ev, ...a);
  });
  const on = (ch, fn) => ipcMain.on(ch, (ev, ...a) => { if (trusted(ev)) fn(ev, ...a); else logger.warn('IPC refusé', ch); });
  const safeName = (n, fallback) => path.basename(String(n || fallback)).replace(/[^\w.\- ]+/g, '_').slice(0, 100) || fallback;

  handle('data:load', () => {
    try { return takeInitialLoad() || storage.load(); } catch (e) { logger.error('load', e); return { text: null, source: null, recovered: false, error: String(e.message) }; }
  });
  handle('data:save', async (_e, text) => {
    try { await storage.save(text); return { ok: true }; } catch (e) { logger.error('save', e); return { ok: false, error: String(e.message || e) }; }
  });
  handle('app:info', () => ({
    version: app.getVersion(), electron: process.versions.electron, platform: process.platform,
    packaged: app.isPackaged, dataDir: storage.dir, logFile: logger.file
  }));
  on('win:apply', (_e, s) => wm.apply(s));
  on('win:hide', () => { const w = getWindow(); if (w) w.hide(); });
  on('app:quit', () => requestQuit());
  on('app:flushed', () => onFlushed());
  on('settings:sync', (_e, s) => { if (s && typeof s === 'object') onSettingsSync(s); });
  on('dock:changed', () => onDockChanged());
  on('notify:show', (_e, title, body) => {
    if (typeof title !== 'string' || typeof body !== 'string' || !Notification.isSupported()) return;
    const n = new Notification({ title: title.slice(0, 120), body: body.slice(0, 400), silent: false });
    n.on('click', () => wm.show());
    n.show();
  });
  on('shell:open', (_e, url) => openExternal(url));
  on('shell:data', () => shell.showItemInFolder(storage.file));
  on('shell:logs', () => shell.showItemInFolder(logger.file));
  on('login:set', (_e, enabled) => {
    if (!app.isPackaged) return; // jamais en développement : on n'enregistre pas electron.exe au démarrage
    try { app.setLoginItemSettings({ openAtLogin: !!enabled }); } catch (e) { logger.warn('login item', e); }
  });

  // Pièces jointes : tout est validé côté main (taille, type, identifiant) ; la page ne manipule que des empreintes.
  handle('attach:add', (_e, name, bytes) => {
    if (typeof name !== 'string' || !(bytes instanceof Uint8Array) || bytes.length > attachments.MAX_FILE) throw new Error('Fichier invalide');
    return attachments.add(name, Buffer.from(bytes));
  });
  handle('attach:pick', async () => {
    const r = await dialog.showOpenDialog(getWindow(), { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Images et documents', extensions: attachments.ALLOWED }] });
    if (r.canceled) return { added: [], errors: [] };
    const added = [], errors = [];
    for (const f of r.filePaths.slice(0, 20)) {
      try {
        if (fs.statSync(f).size > attachments.MAX_FILE) throw new Error('Fichier trop volumineux (10 Mo maximum)');
        added.push(attachments.add(path.basename(f), fs.readFileSync(f)));
      } catch (e) { errors.push(`${path.basename(f)} : ${e.message}`); }
    }
    return { added, errors };
  });
  handle('attach:thumb', (_e, id) => attachments.thumb(id));
  handle('attach:image', (_e, id) => attachments.image(id));
  handle('attach:open', (_e, id) => attachments.open(id));
  handle('attach:reveal', (_e, id) => attachments.reveal(id));
  handle('attach:gc', (_e, ids) => attachments.gc(ids));
  handle('vault:encrypt', (_e, pw, text) => vault.encrypt(pw, text));
  handle('vault:decrypt', (_e, pw, blob) => vault.decrypt(pw, blob));

  if (google) {
    const { auth, tasks, people, drive, calendar, OPS, DRIVE_OPS, CAL_OPS } = google;
    handle('google:status', () => auth.status());
    handle('google:setClient', (_e, id, secret) => auth.setClient(id, secret));
    handle('google:connect', () => auth.connect());
    handle('google:disconnect', () => auth.disconnect());
    handle('google:contacts', (_e, q) => (typeof q === 'string' ? people.search(q) : []));
    handle('google:drive', (_e, op, args) => {
      if (!DRIVE_OPS.includes(op)) throw new Error('Opération inconnue');
      return drive[op](...(Array.isArray(args) ? args.slice(0, 3) : []));
    });
    handle('google:calendar', (_e, op, args) => {
      if (!CAL_OPS.includes(op)) throw new Error('Opération inconnue');
      return calendar[op](...(Array.isArray(args) ? args.slice(0, 2) : []));
    });
    handle('google:call', (_e, op, args) => {
      if (!OPS.includes(op)) throw new Error('Opération inconnue');
      return tasks[op](...(Array.isArray(args) ? args.slice(0, 3) : []));
    });
  }

  handle('file:export', async (_e, name, content) => {
    if (typeof content !== 'string' || content.length > storage.MAX_BYTES) throw new Error('Contenu invalide');
    const r = await dialog.showSaveDialog(getWindow(), { defaultPath: safeName(name, 'notedock.txt') });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, content);
    return true;
  });
  // Import Google Keep (Takeout) : .zip ou .json (un ou plusieurs). Renvoie les textes JSON ; l'analyse se fait côté renderer.
  handle('file:import-keep', async () => {
    const r = await dialog.showOpenDialog(getWindow(), {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Export Google Keep (Takeout)', extensions: ['zip', 'json'] }]
    });
    if (r.canceled || !r.filePaths.length) return null;
    const texts = [];
    let bytes = 0;
    // Lectures asynchrones : une grosse archive ne gèle pas l'interface pendant le chargement.
    for (const f of r.filePaths.slice(0, 5000)) {
      const { size } = await fs.promises.stat(f);
      if (/\.zip$/i.test(f)) {
        if (size > KEEP_ZIP_MAX) throw new Error('Archive trop volumineuse (1 Go maximum) : extrayez-la et importez les fichiers .json du dossier Keep');
        for (const e of readZip(await fs.promises.readFile(f), { filter: n => /(^|\/)Keep\/[^/]+\.json$/i.test(n) || /^[^/]+\.json$/i.test(n) })) { bytes += e.data.length; texts.push(e.data.toString('utf8')); }
      } else if (/\.json$/i.test(f) && size <= 5 * 1024 * 1024) { bytes += size; texts.push(await fs.promises.readFile(f, 'utf8')); }
      if (bytes > 200 * 1024 * 1024) throw new Error('Trop de données');
    }
    return texts;
  });
  handle('file:import', async () => {
    const r = await dialog.showOpenDialog(getWindow(), { properties: ['openFile'], filters: [{ name: 'Sauvegarde NoteDock', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    if (fs.statSync(r.filePaths[0]).size > storage.MAX_BYTES) throw new Error('Fichier trop volumineux');
    return fs.readFileSync(r.filePaths[0], 'utf8');
  });

  handle('update:status', () => updater.getStatus());
  handle('update:check', () => updater.check(true));
  handle('update:install', () => installUpdate());
  on('update:reschedule', () => updater.reschedule());
}

module.exports = { registerIpc };
