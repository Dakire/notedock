'use strict';

const BASE = 'https://tasks.googleapis.com/tasks/v1';
const ID = /^(@default|[\w-]{1,200})$/;
const BODY_KEYS = ['title', 'notes', 'status', 'due', 'completed'];
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Client minimal de l'API Google Tasks (ré-essais 429/5xx, pagination, arguments validés). */
function createTasksApi({ fetch = globalThis.fetch, getToken, base = BASE, wait = sleep, retries = 4 }) {
  const id = v => { if (typeof v !== 'string' || !ID.test(v)) throw new Error('Identifiant invalide'); return v; };
  const clean = b => {
    if (!b || typeof b !== 'object') throw new Error('Corps invalide');
    const o = {};
    for (const k of BODY_KEYS) if (k in b) o[k] = b[k];
    return o;
  };

  async function call(method, pathname, { query, body } = {}) {
    const url = `${base}${pathname}${query ? `?${new URLSearchParams(query)}` : ''}`;
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        method,
        headers: { authorization: `Bearer ${await getToken()}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
      if (res.status === 204) return null;
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        const ra = Number(res.headers && res.headers.get && res.headers.get('retry-after'));
        await wait(Number.isFinite(ra) && ra > 0 ? Math.min(ra, 30) * 1000 : 500 * 2 ** attempt);
        continue;
      }
      let j = null;
      try { j = await res.json(); } catch { /* vide */ }
      if (!res.ok) throw new Error(`Google Tasks ${res.status} : ${(j && j.error && j.error.message) || 'erreur'}`);
      return j;
    }
  }

  async function paged(pathname, query) {
    const out = [];
    let token = null;
    do {
      const j = await call('GET', pathname, { query: { maxResults: '100', ...query, ...(token ? { pageToken: token } : {}) } });
      out.push(...((j && j.items) || []));
      token = j && j.nextPageToken;
    } while (token);
    return out;
  }

  const api = {
    lists: () => paged('/users/@me/lists'),
    defaultList: () => call('GET', '/users/@me/lists/@default'),
    tasks: l => paged(`/lists/${id(l)}/tasks`, { showCompleted: 'true', showHidden: 'true', showDeleted: 'true' }),
    insert: (l, b) => call('POST', `/lists/${id(l)}/tasks`, { body: clean(b) }),
    patch: (l, t, b) => call('PATCH', `/lists/${id(l)}/tasks/${id(t)}`, { body: clean(b) }),
    remove: (l, t) => call('DELETE', `/lists/${id(l)}/tasks/${id(t)}`),
    insertList: title => call('POST', '/users/@me/lists', { body: { title: String(title).slice(0, 1024) } }),
    patchList: (l, title) => call('PATCH', `/users/@me/lists/${id(l)}`, { body: { title: String(title).slice(0, 1024) } })
  };
  // Toute opération renvoie une promesse, y compris quand la validation des arguments échoue.
  return Object.fromEntries(Object.entries(api).map(([k, fn]) => [k, async (...a) => fn(...a)]));
}

const OPS = ['lists', 'defaultList', 'tasks', 'insert', 'patch', 'remove', 'insertList', 'patchList'];
module.exports = { createTasksApi, OPS };
