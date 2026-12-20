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
  // Version déjà téléchargée (prête). L'app reste ouverte des jours dans la zone de notification : on continue de
  // chercher, et une version plus récente remplace celle-ci (avant : plus aucune recherche une fois « prête »).
  let downloaded = null;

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
      const ready = () => set({ state: 'ready', version: downloaded });
      // Recherche discrète quand une version est déjà prête : le bouton « Redémarrer et installer » reste affiché.
      autoUpdater.on('checking-for-update', () => { if (!downloaded) set({ state: 'checking' }); });
      autoUpdater.on('update-available', i => {
        if (downloaded && i.version === downloaded) return; // déjà téléchargée (electron-updater la reprend du cache)
        downloaded = null; // une plus récente : l'ancienne n'est plus proposée (son installateur est remplacé)
        set({ state: 'downloading', version: i.version, percent: 0 });
      });
      autoUpdater.on('update-not-available', () => { if (downloaded) ready(); else set({ state: 'none' }); });
      autoUpdater.on('download-progress', p => { if (status.state === 'downloading') set({ state: 'downloading', version: status.version, percent: Math.round(p.percent) }); });
      autoUpdater.on('update-downloaded', i => { downloaded = i.version; ready(); });
      // Échec de la recherche (réseau…) avec une version prête : elle reste installable.
      autoUpdater.on('error', e => { logger.error('[updater]', e); if (downloaded) ready(); else set({ state: 'error', message: friendly(e) }); });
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
    if (['checking', 'downloading'].includes(status.state)) return status; // « prête » : on cherche quand même une plus récente
    if (!manual && !getAutoUpdate()) return status;
    try { await autoUpdater.checkForUpdates(); } catch (e) { /* l'événement 'error' a déjà mis à jour le statut */ logger.warn('[updater] check', e); }
    return status;
  }

  function install() {
    if (autoUpdater && status.state === 'ready' && downloaded) autoUpdater.quitAndInstall(false, true);
  }

  init();
  return { getStatus: () => status, check, install, reschedule: schedule, stop };
}

module.exports = { createUpdater };
