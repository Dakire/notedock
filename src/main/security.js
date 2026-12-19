'use strict';
const { pathToFileURL } = require('url');

/** N'autorise que http(s) et mailto: vers l'extérieur (jamais file:, javascript:, smb:, etc.). */
function isSafeExternalUrl(url) {
  if (typeof url !== 'string' || url.length > 2048) return false;
  try {
    const u = new URL(url);
    // mailto: ouvre seulement la messagerie ; une adresse sans « : » ni barre oblique (pas de mailto://hôte/…)
    if (u.protocol === 'mailto:') return /^[^\s:/\\]+@[^\s:/\\]+$/.test(decodeURIComponent(u.pathname));
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password;
  } catch { return false; }
}

/**
 * Une URL d'expéditeur IPC est de confiance si elle est dans le dossier du renderer packagé.
 * Sous Windows les chemins ne tiennent pas compte de la casse : lancée par `c:\…` au lieu de `C:\…`, l'app refusait
 * sinon TOUS les canaux de sa propre page (plus aucune sauvegarde). La comparaison y est donc insensible à la casse.
 */
function isTrustedSender(frameUrl, rendererDir, platform = process.platform) {
  if (typeof frameUrl !== 'string') return false;
  let base = pathToFileURL(rendererDir).href.replace(/\/?$/, '/'), url = frameUrl;
  if (platform === 'win32') { base = base.toLowerCase(); url = url.toLowerCase(); }
  return url.startsWith(base);
}

/**
 * Ceinture et bretelles en plus de la CSP : toute requête réseau issue d'une PAGE (webContentsId défini) est annulée.
 * Les requêtes du processus principal (mises à jour, Google) n'ont pas de webContentsId et restent possibles.
 */
function blockRendererNetwork(sess) {
  sess.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (details, cb) => cb({ cancel: !!details.webContentsId }));
}

/** Durcissement : aucune permission web, aucune navigation, aucun webview, ouverture externe filtrée. */
function hardenApp({ app, session, shell, logger }) {
  const openExternal = url => {
    if (isSafeExternalUrl(url)) shell.openExternal(url).catch(e => logger.warn('openExternal', e));
    else logger.warn('URL externe refusée', String(url).slice(0, 100));
  };
  app.on('web-contents-created', (_e, contents) => {
    contents.on('will-attach-webview', e => e.preventDefault());
    contents.on('will-navigate', e => e.preventDefault());
    contents.on('will-redirect', e => e.preventDefault());
    contents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  });
  const lock = s => {
    s.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    s.setPermissionCheckHandler(() => false);
    if (s.setDevicePermissionHandler) s.setDevicePermissionHandler(() => false);
    blockRendererNetwork(s);
  };
  app.whenReady().then(() => lock(session.defaultSession));
  return { openExternal };
}

module.exports = { isSafeExternalUrl, isTrustedSender, hardenApp, blockRendererNetwork };
