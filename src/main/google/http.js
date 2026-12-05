'use strict';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const TIMEOUT_MS = 30000;

/** Erreur réseau ou délai dépassé (par opposition à une réponse HTTP d'erreur). */
const isNetworkError = e => !!e && (e.name === 'TimeoutError' || e.name === 'AbortError' || e instanceof TypeError);

/**
 * Appels JSON authentifiés vers une API Google : délai maximal par requête, ré-essais 429/5xx et erreurs réseau
 * avec attente croissante, jeton renouvelé une fois sur 401, erreurs lisibles.
 * `getToken({ refresh })` : `refresh: true` demande un jeton neuf (le précédent a été refusé).
 * Une erreur réseau sur un POST n'est pas ré-essayée : la création a pu aboutir côté Google (risque de doublon).
 */
function createHttp({ fetch = globalThis.fetch, getToken, base, wait = sleep, retries = 4, label = 'Google', timeoutMs = TIMEOUT_MS }) {
  return async function call(method, pathname, { query, body, rawBody, contentType, text = false } = {}) {
    const url = `${/^https?:/.test(pathname) ? '' : base}${pathname}${query ? `?${new URLSearchParams(query)}` : ''}`;
    let refreshed = false;
    for (let attempt = 0; ; attempt++) {
      const token = await getToken(refreshed ? { refresh: true } : undefined);
      let res;
      try {
        res = await fetch(url, {
          method,
          signal: AbortSignal.timeout(timeoutMs),
          headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}), ...(rawBody ? { 'content-type': contentType } : {}) },
          body: rawBody !== undefined ? rawBody : body ? JSON.stringify(body) : undefined
        });
      } catch (e) {
        if (!isNetworkError(e)) throw e;
        if (method !== 'POST' && attempt < retries) { await wait(500 * 2 ** attempt); continue; }
        throw new Error(`${label} : ${e.name === 'TimeoutError' ? 'délai dépassé' : 'connexion impossible (réseau)'}`);
      }
      if (res.status === 401 && !refreshed) { refreshed = true; attempt--; continue; }
      if (res.status === 204) return null;
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        const ra = Number(res.headers && res.headers.get && res.headers.get('retry-after'));
        await wait(Number.isFinite(ra) && ra > 0 ? Math.min(ra, 30) * 1000 : 500 * 2 ** attempt);
        continue;
      }
      if (text && res.ok) return res.text();
      let j = null;
      try { j = await res.json(); } catch { /* vide */ }
      if (!res.ok) throw new Error(`${label} ${res.status} : ${(j && j.error && j.error.message) || 'erreur'}`);
      return j;
    }
  };
}

module.exports = { createHttp, TIMEOUT_MS };
