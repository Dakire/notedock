'use strict';
const { createHttp } = require('./http');

const BASE = 'https://tasks.googleapis.com/tasks/v1';
const ID = /^(@default|[\w-]{1,200})$/;
// Champs envoyés à Google : seulement ceux-ci, et seulement s'ils ont le bon type (chaîne, ou null pour effacer).
const BODY_KEYS = { title: 1024, notes: 8192, status: 20, due: 40, completed: 40 };

/** Client minimal de l'API Google Tasks (ré-essais 429/5xx, pagination, arguments validés). */
function createTasksApi({ fetch = globalThis.fetch, getToken, base = BASE, wait, retries }) {
  const id = v => { if (typeof v !== 'string' || !ID.test(v)) throw new Error('Identifiant invalide'); return v; };
  const clean = b => {
    if (!b || typeof b !== 'object') throw new Error('Corps invalide');
    const o = {};
    for (const [k, max] of Object.entries(BODY_KEYS)) {
      if (b[k] === null) o[k] = null;
      else if (typeof b[k] === 'string') o[k] = b[k].slice(0, max);
    }
    return o;
  };

  const call = createHttp({ fetch, getToken, base, wait, retries, label: 'Google Tasks' });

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
