'use strict';
const { pathToFileURL } = require('url');

/** N'autorise que http(s) vers l'extérieur (jamais file:, javascript:, smb:, etc.). */
function isSafeExternalUrl(url) {
  if (typeof url !== 'string' || url.length > 2048) return false;
  try {
    const u = new URL(url);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password;
  } catch { return false; }
}

/** Une URL d'expéditeur IPC est de confiance si elle est dans le dossier du renderer packagé. */
function isTrustedSender(frameUrl, rendererDir) {
  if (typeof frameUrl !== 'string') return false;
  const base = pathToFileURL(rendererDir).href.replace(/\/?$/, '/');
  return frameUrl.startsWith(base);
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
  };
  app.whenReady().then(() => lock(session.defaultSession));
  return { openExternal };
}

module.exports = { isSafeExternalUrl, isTrustedSender, hardenApp };
