'use strict';

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Appels JSON authentifiés vers une API Google : ré-essais 429/5xx avec attente, erreurs lisibles. */
function createHttp({ fetch = globalThis.fetch, getToken, base, wait = sleep, retries = 4, label = 'Google' }) {
  return async function call(method, pathname, { query, body, rawBody, contentType, text = false } = {}) {
    const url = `${/^https?:/.test(pathname) ? '' : base}${pathname}${query ? `?${new URLSearchParams(query)}` : ''}`;
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        method,
        headers: { authorization: `Bearer ${await getToken()}`, ...(body ? { 'content-type': 'application/json' } : {}), ...(rawBody ? { 'content-type': contentType } : {}) },
        body: rawBody !== undefined ? rawBody : body ? JSON.stringify(body) : undefined
      });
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

module.exports = { createHttp };
