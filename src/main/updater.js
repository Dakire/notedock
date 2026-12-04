'use strict';

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const FIRST_CHECK_MS = 20 * 1000;

/**
 * Mises à jour automatiques (electron-updater, releases GitHub).
 *  - actif uniquement pour une app installée/packagée (pas en dev, pas en version portable) ;
 *  - ne plante jamais : toute erreur devient un statut lisible ;
 *  - téléchargement en arrière-plan, installation à la fermeture ou sur demande.
 * État exposé : { state: 'idle'|'disabled'|'checking'|'available'|'downloading'|'ready'|'none'|'error', version?, percent?, message? }
 */
function createUpdater({ app, logger, send, getAutoUpdate, env = process.env, load = () => require('electron-updater') }) {
  let status = { state: 'idle' };
  let autoUpdater = null;
  let timer = null, first = null;

  const set = s => { status = s; send(status); };
  const disabledReason = () => {
    if (env.NOTEDOCK_NO_UPDATE) return 'Désactivé par la configuration';
    if (!app.isPackaged) return 'Indisponible en mode développement';
    if (env.PORTABLE_EXECUTABLE_FILE) return 'Indisponible pour la version portable';
    return null;
  };

  function friendly(err) {
    const m = String((err && err.message) || err);
    if (/404|Not Found|Cannot find latest|No published versions/i.test(m)) return 'Aucune version publiée trouvée';
    if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|net::|network/i.test(m)) return 'Connexion impossible (réseau)';
    if (/signature|sha512|checksum/i.test(m)) return 'Vérification d’intégrité échouée';
    return 'Échec de la vérification';
  }

  function init() {
    const why = disabledReason();
    if (why) { status = { state: 'disabled', message: why }; return; }
    try {
      ({ autoUpdater } = load());
      autoUpdater.logger = { info: m => logger.info('[updater]', m), warn: m => logger.warn('[updater]', m), error: m => logger.error('[updater]', m), debug() {} };
      autoUpdater.autoDownload = true;
      autoUpdater.autoInstallOnAppQuit = true;
      autoUpdater.allowPrerelease = false;
      autoUpdater.on('checking-for-update', () => set({ state: 'checking' }));
      autoUpdater.on('update-available', i => set({ state: 'downloading', version: i.version, percent: 0 }));
      autoUpdater.on('update-not-available', () => set({ state: 'none' }));
      autoUpdater.on('download-progress', p => set({ state: 'downloading', version: status.version, percent: Math.round(p.percent) }));
      autoUpdater.on('update-downloaded', i => set({ state: 'ready', version: i.version }));
      autoUpdater.on('error', e => { logger.error('[updater]', e); set({ state: 'error', message: friendly(e) }); });
      schedule();
    } catch (e) {
      logger.error('[updater] init', e);
      status = { state: 'disabled', message: 'Module de mise à jour indisponible' };
    }
  }

  function schedule() {
    stop();
    if (!autoUpdater || !getAutoUpdate()) return;
    first = setTimeout(() => check(false), FIRST_CHECK_MS);
    timer = setInterval(() => check(false), CHECK_EVERY_MS);
    if (timer.unref) timer.unref();
  }
  function stop() { clearTimeout(first); clearInterval(timer); first = timer = null; }

  async function check(manual = true) {
    if (!autoUpdater) return status;
    if (['checking', 'downloading', 'ready'].includes(status.state)) return status;
    if (!manual && !getAutoUpdate()) return status;
    try { await autoUpdater.checkForUpdates(); } catch (e) { /* l'événement 'error' a déjà mis à jour le statut */ logger.warn('[updater] check', e); }
    return status;
  }

  function install() {
    if (autoUpdater && status.state === 'ready') autoUpdater.quitAndInstall(false, true);
  }

  init();
  return { getStatus: () => status, check, install, reschedule: schedule, stop };
}

module.exports = { createUpdater };
