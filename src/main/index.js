'use strict';
const path = require('path');
const { app, BrowserWindow, Menu, Tray, Notification, nativeImage, globalShortcut, screen, ipcMain, dialog, shell, session, safeStorage, powerMonitor } = require('electron');
const { createLogger } = require('./logger');
const { createStorage } = require('./storage');
const { createWindowManager } = require('./window');
const { createStickies } = require('./stickies');
const { createTray } = require('./tray');
const i18n = require('./i18n');
const { createAppBar } = require('./appbar');
const { loadNative } = require('./appbar-win32');
const { createGoogleAuth } = require('./google/oauth');
const { createTasksApi, OPS: GOOGLE_OPS } = require('./google/tasks-api');
const { createAttachments } = require('./attachments');
const { createPeopleApi } = require('./google/people-api');
const { createDriveApi, DRIVE_OPS } = require('./google/drive-api');
const { createCalendarApi, CAL_OPS } = require('./google/calendar-api');
const { createUpdater } = require('./updater');
const { registerIpc } = require('./ipc');
const { createHotkeys } = require('./hotkeys');
const { hardenApp } = require('./security');

// --- Configuration d'environnement (tests / CI) : à faire AVANT le verrou d'instance ---
if (process.env.NOTEDOCK_DATA_DIR) app.setPath('userData', process.env.NOTEDOCK_DATA_DIR);
// Réservé au développement et aux tests : sans effet dans l'application installée.
if (process.env.NOTEDOCK_NO_SANDBOX && !app.isPackaged) app.commandLine.appendSwitch('no-sandbox');
app.setName('NoteDock');
// Identifiant Windows (barre des tâches, notifications) : celui de l'app installée (= appId). En développement et en
// test, un autre : Electron crée sinon un raccourci « Electron.lnk » portant l'identifiant de l'app installée, et
// Windows affiche alors par moments l'icône d'Electron pour NoteDock.
if (process.platform === 'win32') app.setAppUserModelId(app.isPackaged ? 'dev.notedock.app' : 'dev.notedock.app.dev');

const userData = app.getPath('userData');
const logger = createLogger(path.join(userData, 'logs'), { echo: !!process.env.NOTEDOCK_LOG_STDERR });
process.on('uncaughtException', e => logger.error('uncaughtException', e));
process.on('unhandledRejection', e => logger.error('unhandledRejection', e));

if (!app.requestSingleInstanceLock()) {
  logger.info('seconde instance : arrêt');
  app.quit();
} else {
  boot();
}

function boot() {
  const root = path.join(__dirname, '..', '..');
  const rendererDir = path.join(root, 'build', 'renderer');
  const iconPath = path.join(root, 'assets', 'icon.png');
  const storage = createStorage(userData, { logger });
  const { openExternal } = hardenApp({ app, session, shell, logger });

  // Réglages fenêtre lus avant la création pour éviter tout "saut" au démarrage.
  // Une seule lecture au démarrage (elle peut déclencher une restauration) : le renderer reçoit ce même résultat.
  let initialLoad = null, saved = {};
  try { initialLoad = storage.load(); if (initialLoad.text) saved = JSON.parse(initialLoad.text).settings || {}; } catch (e) { logger.warn('lecture initiale', e); }
  const takeInitialLoad = () => { const r = initialLoad; initialLoad = null; return r; };

  const send = (ch, payload) => { const w = wm.win; if (w && !w.isDestroyed()) w.webContents.send(ch, payload); };
  const devTools = !app.isPackaged && !!process.env.NOTEDOCK_DEVTOOLS;
  const stickies = createStickies({
    BrowserWindow, screen, logger, devTools,
    paths: { html: path.join(rendererDir, 'sticky.html'), preload: path.join(__dirname, '..', 'preload', 'sticky.js'), icon: iconPath },
    onEvent: ev => send('stickies:event', ev)
  });
  const wm = createWindowManager({
    BrowserWindow, screen, logger,
    paths: { html: path.join(rendererDir, 'index.html'), preload: path.join(__dirname, '..', 'preload', 'index.js'), icon: iconPath },
    initial: { dock: saved.dock, width: saved.width, alwaysOnTop: saved.alwaysOnTop, autoHide: saved.autoHide, reserveSpace: saved.reserveSpace === true, displayAt: saved.displayAt || null },
    appBar: createAppBar({ native: loadNative(logger), screen, logger }),
    devTools,
    onFullscreenApp: on => stickies.setSuspended(on),
    watchFullscreen: () => stickies.count > 0,
    onPatch: p => { send('settings:patch', p); if (trayCtl) trayCtl.refresh(); }
  });
  let trayCtl = null;
  let autoUpdate = saved.autoUpdate !== false;
  // langue : celle des réglages ; fichier existant sans langue = français ; profil neuf = langue du système, lue une fois
  // l'application prête (la page confirme ensuite par settings:sync)
  const freshProfile = !saved.lang && !(initialLoad && initialLoad.text);
  i18n.setLang(saved.lang || 'fr');
  const updater = createUpdater({ app, logger, send: s => send('update:status', s), getAutoUpdate: () => autoUpdate });

  /* ---- Fermeture : on laisse le renderer écrire ses dernières modifications ---- */
  let flushing = false, flushed = false, flushTimer = null, flushWaiter = null;
  const finishFlush = () => { clearTimeout(flushTimer); flushed = true; app.quit(); };
  app.on('before-quit', e => {
    wm.setQuitting();
    stickies.setQuitting(); // les post-it fermés par la sortie seront rouverts au prochain démarrage
    if (flushed || flushing || !wm.win || wm.win.isDestroyed()) return;
    e.preventDefault();
    flushing = true;
    send('app:flush');
    flushTimer = setTimeout(() => { logger.warn('flush renderer : délai dépassé'); finishFlush(); }, 2500);
  });
  const requestQuit = () => app.quit();
  const installUpdate = () => new Promise(resolve => {
    wm.setQuitting();
    stickies.setQuitting();
    if (flushed || !wm.win || wm.win.isDestroyed()) { updater.install(); return resolve(); }
    send('app:flush');
    const t = setTimeout(done, 2500);
    flushWaiter = done; // appelé par le canal 'app:flushed' (expéditeur vérifié dans ipc.js)
    function done() { clearTimeout(t); flushWaiter = null; if (flushed) return; flushed = true; updater.install(); resolve(); }
  });

  const gAuth = createGoogleAuth({ dir: userData, safeStorage, openExternal, logger });
  const getToken = opts => gAuth.getAccessToken(opts);
  const google = { auth: gAuth, tasks: createTasksApi({ getToken }), people: createPeopleApi({ getToken }), drive: createDriveApi({ getToken }), calendar: createCalendarApi({ getToken }), OPS: GOOGLE_OPS, DRIVE_OPS, CAL_OPS };

  // Ajout rapide : raccourci global (champ d'ajout) ou menu de la zone de notification (nouvelle note / tâche)
  const quick = (kind = null) => { wm.show(); send('quick', { kind: kind === 'note' || kind === 'task' ? kind : null }); };
  const hotkeys = createHotkeys({ globalShortcut, logger, actions: { show: () => wm.toggle(), quick: () => quick() }, onChange: () => { if (trayCtl) trayCtl.refresh(); } });

  registerIpc({
    attachments: createAttachments({ dir: userData, nativeImage, shell, logger }),
    Notification,
    ipcMain, dialog, shell, app, storage, wm, updater, logger, rendererDir, openExternal, takeInitialLoad,
    onFlushed: () => { if (flushWaiter) flushWaiter(); else if (flushing) finishFlush(); },
    onSettingsSync: s => {
      if (typeof s.autoUpdate === 'boolean') { autoUpdate = s.autoUpdate; updater.reschedule(); }
      if (typeof s.lang === 'string' && i18n.setLang(s.lang) && trayCtl) trayCtl.refresh(); // menu dans la nouvelle langue
    },
    onDockChanged: () => { if (trayCtl) trayCtl.refresh(); },
    requestQuit, installUpdate, getWindow: () => wm.win, google, stickies, screen, hotkeys
  });

  app.on('second-instance', () => wm.show());
  app.on('window-all-closed', () => { /* l'app reste dans la zone de notification */ });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); stickies.dispose(); wm.dispose(); updater.stop(); });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    const win = wm.create();
    // Mise en veille, extinction, fermeture de session : on écrit les dernières modifications sans attendre
    // (le système peut couper l'application sans passer par before-quit).
    const flushNow = why => { logger.info('écriture demandée :', why); send('app:flush'); };
    for (const ev of ['query-session-end', 'session-end']) win.on(ev, () => flushNow(ev));
    for (const ev of ['suspend', 'lock-screen', 'shutdown']) { try { powerMonitor.on(ev, () => flushNow(ev)); } catch { /* événement absent sur cette plateforme */ } }
    if (freshProfile) i18n.setLang(i18n.detect([app.getLocale(), ...(app.getPreferredSystemLanguages ? app.getPreferredSystemLanguages() : [])]));
    try { trayCtl = createTray({ Tray, Menu, nativeImage, iconPath, wm, screen, onQuit: requestQuit, onQuick: quick, getHotkeys: () => hotkeys.active() }); } catch (e) { logger.warn('zone de notification indisponible', e); }
    // « Écran suivant » n'apparaît dans le menu qu'avec plusieurs écrans
    for (const ev of ['display-added', 'display-removed']) screen.on(ev, () => { if (trayCtl) trayCtl.refresh(); });
    hotkeys.apply(hotkeys.fromSettings(saved)); // réglages lus au démarrage ; la page les change par 'shortcuts:set'
    logger.info(`NoteDock ${app.getVersion()} démarré (electron ${process.versions.electron}, ${process.platform})`);
  });
}
