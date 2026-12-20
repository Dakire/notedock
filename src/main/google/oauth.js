'use strict';
const { t: tr } = require('../i18n');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/tasks', 'https://www.googleapis.com/auth/contacts.readonly', 'https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/calendar.events'];
const TIMEOUT_MS = 30000;
const b64url = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// textes traduits dans la langue de l'interface (titre et message : constantes, sans donnée extérieure)
const PAGE = (title, msg) => `<!doctype html><meta charset="utf-8"><title>NoteDock</title><body style="font:16px system-ui;margin:12vh auto;max-width:28em;text-align:center"><h2>${tr(title)}</h2><p>${tr(msg)}</p>`;

/**
 * Connexion OAuth « application de bureau » (redirection loopback + PKCE) et jetons Google.
 * L'ID client / secret sont ceux que l'utilisateur crée dans sa propre console Google Cloud.
 * Les secrets sont chiffrés avec safeStorage (trousseau de l'OS) ; sans chiffrement disponible, ils restent en mémoire.
 */
function createGoogleAuth({ dir, fetch = globalThis.fetch, safeStorage, openExternal, logger, now = Date.now, urls = {}, timeoutMs = 5 * 60 * 1000, scopes = SCOPES }) {
  const U = { auth: AUTH_URL, token: TOKEN_URL, revoke: REVOKE_URL, ...urls };
  const file = path.join(dir, 'google.json');
  let clientId = '', secrets = { clientSecret: '', refreshToken: '', email: '', scope: '' };
  let access = null; // { token, expiry } uniquement en mémoire
  let pending = null;
  let refreshing = null; // un seul renouvellement de jeton à la fois (Tasks, Drive et Agenda tournent en parallèle)
  const canEncrypt = () => { try { return !!(safeStorage && safeStorage.isEncryptionAvailable()); } catch { return false; } };

  function load() {
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      clientId = typeof j.clientId === 'string' ? j.clientId : '';
      if (j.enc && canEncrypt()) secrets = { ...secrets, ...JSON.parse(safeStorage.decryptString(Buffer.from(j.enc, 'base64'))) };
    } catch { /* absent ou illisible : non configuré */ }
  }
  function persist() {
    const out = { v: 1, clientId };
    if (canEncrypt()) out.enc = safeStorage.encryptString(JSON.stringify(secrets)).toString('base64');
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(out), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }
  load();

  const status = () => ({
    configured: !!(clientId && secrets.clientSecret),
    connected: !!secrets.refreshToken,
    contacts: !!secrets.refreshToken && String(secrets.scope).includes('contacts.readonly'),
    drive: !!secrets.refreshToken && String(secrets.scope).includes('drive.file'),
    calendar: !!secrets.refreshToken && String(secrets.scope).includes('calendar.events'),
    persistent: canEncrypt(),
    email: secrets.email || ''
  });

  function setClient(id, secret) {
    const okId = typeof id === 'string' && /^[\w.-]{10,200}$/.test(id.trim());
    const okSecret = typeof secret === 'string' && /^[\w-]{8,200}$/.test(secret.trim());
    if (!okId || !okSecret) throw new Error('ID client ou secret client invalide');
    if (id.trim() !== clientId) { secrets.refreshToken = ''; secrets.email = ''; access = null; }
    clientId = id.trim(); secrets.clientSecret = secret.trim();
    persist();
    return status();
  }

  async function tokenRequest(params) {
    const res = await fetch(U.token, { method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() });
    let j = {};
    try { j = await res.json(); } catch { /* corps vide */ }
    if (!res.ok) {
      const e = new Error(j.error_description || j.error || `Erreur Google (${res.status})`);
      e.code = j.error; throw e;
    }
    return j;
  }

  const emailOf = idToken => {
    try { return JSON.parse(Buffer.from(String(idToken).split('.')[1], 'base64').toString('utf8')).email || ''; } catch { return ''; }
  };

  /** Ouvre le navigateur, attend le retour sur 127.0.0.1, échange le code. */
  function connect() {
    if (!status().configured) return Promise.reject(new Error('Renseignez d’abord l’ID client et le secret'));
    if (pending) return pending;
    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(24));
    pending = new Promise((resolve, reject) => {
      let done = false;
      const server = http.createServer();
      const finish = (err, val) => {
        if (done) return; done = true;
        clearTimeout(timer);
        // Fermeture en douceur : la page de réponse doit d'abord arriver au navigateur (sinon « connexion réinitialisée »).
        server.close();
        if (server.closeIdleConnections) server.closeIdleConnections();
        const force = setTimeout(() => { if (server.closeAllConnections) server.closeAllConnections(); }, 2000);
        if (force.unref) force.unref();
        pending = null;
        if (err) reject(err); else resolve(val);
      };
      const timer = setTimeout(() => finish(new Error('Connexion expirée (5 min) : réessayez')), timeoutMs);
      if (timer.unref) timer.unref();
      server.on('request', async (req, res) => {
        const u = new URL(req.url, 'http://127.0.0.1');
        if (req.method !== 'GET' || u.pathname !== '/callback') { res.writeHead(404).end(); return; }
        const reply = (code, title, msg) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(PAGE(title, msg)); };
        if (u.searchParams.get('state') !== state) { reply(400, 'Lien invalide', 'Cette demande ne correspond pas à une connexion en cours.'); return; }
        const err = u.searchParams.get('error'), code = u.searchParams.get('code');
        if (err || !code) { reply(400, 'Connexion refusée', 'Vous pouvez fermer cet onglet et réessayer depuis NoteDock.'); finish(new Error(err === 'access_denied' ? 'Autorisation refusée' : `Connexion Google impossible (${err || 'code manquant'})`)); return; }
        try {
          const t = await tokenRequest({ client_id: clientId, client_secret: secrets.clientSecret, code, code_verifier: verifier, redirect_uri: `http://127.0.0.1:${server.address().port}/callback`, grant_type: 'authorization_code' });
          if (!t.refresh_token) throw new Error('Google n’a pas fourni de jeton durable : retirez NoteDock de votre compte Google (myaccount.google.com/permissions) puis réessayez');
          secrets.refreshToken = t.refresh_token; secrets.email = emailOf(t.id_token); secrets.scope = String(t.scope || '');
          access = { token: t.access_token, expiry: now() + (t.expires_in || 3600) * 1000 };
          persist();
          reply(200, 'NoteDock est connecté ✓', 'Vous pouvez fermer cet onglet et revenir à l’application.');
          finish(null, status());
        } catch (e) {
          reply(500, 'Échec de la connexion', 'Retournez dans NoteDock pour voir le détail.');
          finish(e);
        }
      });
      server.on('error', e => finish(e));
      server.listen(0, '127.0.0.1', () => {
        const q = new URLSearchParams({
          client_id: clientId, redirect_uri: `http://127.0.0.1:${server.address().port}/callback`, response_type: 'code',
          scope: scopes.join(' '), code_challenge: challenge, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent'
        });
        try { openExternal(`${U.auth}?${q}`); } catch (e) { finish(e); }
      });
    });
    return pending;
  }

  /** Jeton d'accès valide. `refresh: true` : le jeton en cache a été refusé (401), on en demande un neuf. */
  async function getAccessToken({ refresh = false } = {}) {
    if (!secrets.refreshToken) throw new Error('Non connecté à Google');
    if (refresh) access = null;
    if (access && access.expiry - now() > 60000) return access.token;
    if (!refreshing) refreshing = renew().finally(() => { refreshing = null; });
    return refreshing;
  }
  async function renew() {
    try {
      const t = await tokenRequest({ client_id: clientId, client_secret: secrets.clientSecret, refresh_token: secrets.refreshToken, grant_type: 'refresh_token' });
      access = { token: t.access_token, expiry: now() + (t.expires_in || 3600) * 1000 };
      return access.token;
    } catch (e) {
      if (e.code === 'invalid_grant') { secrets.refreshToken = ''; secrets.email = ''; secrets.scope = ''; access = null; persist(); throw new Error('Accès Google révoqué : reconnectez-vous'); }
      if (e.name === 'TimeoutError' || e instanceof TypeError) throw new Error('Google injoignable (réseau) : nouvel essai plus tard');
      throw e;
    }
  }

  async function disconnect() {
    const rt = secrets.refreshToken;
    secrets.refreshToken = ''; secrets.email = ''; secrets.scope = ''; access = null;
    persist();
    if (rt) { try { await fetch(U.revoke, { method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: rt }).toString() }); /* jeton dans le corps : jamais dans une URL (journaux de proxy) */ } catch (e) { logger.warn('révocation Google', e); } }
    return status();
  }

  return { status, setClient, connect, disconnect, getAccessToken };
}

module.exports = { createGoogleAuth, SCOPES };
