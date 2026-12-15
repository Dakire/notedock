'use strict';
const fs = require('fs');
const path = require('path');
const { isTrustedSender } = require('./security');
const { readZip } = require('./zip');
const vault = require('./vault');
const dockGeo = require('./dock');

const KEEP_ZIP_MAX = 1024 * 1024 * 1024; // archive Takeout lue en mémoire : au-delà, importer les .json extraits
const NOTE_COLORS = ['yellow', 'blue', 'green', 'pink', 'purple', 'gray'];
const TITLE_MAX = 300, BODY_MAX = 100000;

/** Exécute les tâches lourdes une à une (scrypt réserve jusqu'à 128 Mo : jamais plusieurs en parallèle). */
function serial() {
  let q = Promise.resolve();
  return fn => { const run = q.then(fn); q = run.catch(() => {}); return run; };
}

/**
 * Enregistre tous les canaux IPC. Les canaux de la page principale sont refusés s'ils ne viennent pas de NOTRE page
 * ET de la fenêtre principale (un post-it, même chargé depuis notre dossier, n'y a pas accès).
 */
function registerIpc({ attachments, Notification, ipcMain, dialog, shell, app, storage, wm, updater, logger, rendererDir, openExternal, takeInitialLoad, onFlushed, requestQuit, installUpdate, getWindow, google, stickies = null, screen = null, onSettingsSync = () => {}, onDockChanged = () => {} }) {
  const ourPage = ev => !!(ev.senderFrame && isTrustedSender(ev.senderFrame.url, rendererDir));
  const mainWindow = ev => { const w = getWindow && getWindow(); return !!(w && !w.isDestroyed() && ev.sender === w.webContents); };
  const trusted = ev => ourPage(ev) && mainWindow(ev);
  const heavy = serial();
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
        if ((await fs.promises.stat(f)).size > attachments.MAX_FILE) throw new Error('Fichier trop volumineux (10 Mo maximum)');
        added.push(attachments.add(path.basename(f), await fs.promises.readFile(f)));
      } catch (e) { errors.push(`${path.basename(f)} : ${e.message}`); }
    }
    return { added, errors };
  });
  handle('attach:thumb', (_e, id) => attachments.thumb(id));
  handle('attach:image', (_e, id) => attachments.image(id));
  handle('attach:open', (_e, id) => attachments.open(id));
  handle('attach:reveal', (_e, id) => attachments.reveal(id));
  handle('attach:gc', (_e, ids) => attachments.gc(ids));
  handle('vault:encrypt', (_e, pw, text) => heavy(() => vault.encrypt(pw, text)));
  handle('vault:decrypt', (_e, pw, blob) => heavy(() => vault.decrypt(pw, blob)));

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
    await fs.promises.writeFile(r.filePath, content);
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
    if ((await fs.promises.stat(r.filePaths[0])).size > storage.MAX_BYTES) throw new Error('Fichier trop volumineux');
    return fs.promises.readFile(r.filePaths[0], 'utf8');
  });

  handle('update:status', () => updater.getStatus());
  handle('update:check', () => updater.check(true));
  handle('update:install', () => installUpdate());
  on('update:reschedule', () => updater.reschedule());

  if (stickies) registerStickyIpc({ ipcMain, on, ourPage, stickies, screen, wm, logger, getWindow });
}

/** Valide le contenu poussé par la page principale vers un post-it (copie champ par champ, rien d'autre ne passe). */
function cleanStickyNote(p) {
  if (!p || typeof p !== 'object') return null;
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  return {
    title: str(p.title, TITLE_MAX), body: str(p.body, BODY_MAX),
    color: NOTE_COLORS.includes(p.color) ? p.color : 'yellow',
    theme: p.theme === 'light' ? 'light' : 'dark',
    accent: NOTE_COLORS.includes(p.accent) ? p.accent : 'yellow',
    fontSize: ['sm', 'md', 'lg'].includes(p.fontSize) ? p.fontSize : 'md'
  };
}

/**
 * Post-it. Page principale -> main : stickies:open / drop / push / close (expéditeur = fenêtre principale).
 * Post-it -> main : sticky:* ; la note visée est celle de la fenêtre émettrice, jamais un identifiant du message.
 */
function registerStickyIpc({ ipcMain, on, ourPage, stickies, screen, wm, logger, getWindow }) {
  on('stickies:open', (_e, id, opts) => {
    const o = opts && typeof opts === 'object' ? opts : {};
    const w = getWindow();
    const at = o.beside && w && !w.isDestroyed() && w.isVisible() ? stickies.besidePanel(w.getBounds()) : null;
    stickies.show(id, { bounds: o.bounds || null, top: o.top !== false, focus: o.focus !== false, at });
  });
  // Fin d'un glisser-déposer d'une carte note sans cible : on ouvre le post-it seulement si le curseur est HORS du panneau.
  on('stickies:drop', (_e, id) => {
    const w = getWindow();
    if (!screen || !w || w.isDestroyed()) return;
    const p = screen.getCursorScreenPoint();
    if (w.isVisible() && dockGeo.pointInside(p, w.getBounds())) return;
    stickies.show(id, { at: p });
  });
  on('stickies:push', (_e, id, payload) => { const n = cleanStickyNote(payload); if (n) stickies.send(id, 'sticky:note', n); });
  on('stickies:close', (_e, id) => stickies.close(id));

  const fromSticky = (ch, fn) => ipcMain.on(ch, (ev, ...a) => {
    const id = ourPage(ev) ? stickies.idOf(ev.sender) : null;
    if (id === null) { logger.warn('IPC refusé', ch); return; }
    fn(id, ...a);
  });
  const emit = ev => { const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('stickies:event', ev); };
  fromSticky('sticky:ready', id => { stickies.send(id, 'sticky:top', stickies.topOf(id)); emit({ type: 'need', id }); });
  fromSticky('sticky:edit', (id, p) => {
    if (!p || typeof p.title !== 'string' || typeof p.body !== 'string' || p.title.length > TITLE_MAX || p.body.length > BODY_MAX) return;
    emit({ type: 'edit', id, title: p.title, body: p.body });
  });
  fromSticky('sticky:done', id => emit({ type: 'done', id }));
  fromSticky('sticky:color', (id, c) => { if (NOTE_COLORS.includes(c)) emit({ type: 'color', id, color: c }); });
  fromSticky('sticky:top', (id, top) => stickies.setTop(id, !!top));
  fromSticky('sticky:close', id => stickies.close(id));
  fromSticky('sticky:open-main', id => { wm.show(); emit({ type: 'focus', id }); });
}

module.exports = { registerIpc, cleanStickyNote, serial };
