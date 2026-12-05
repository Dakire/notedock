'use strict';
const { createHttp } = require('./http');

const BASE = 'https://people.googleapis.com/v1';
const MASK = 'names,emailAddresses,phoneNumbers,organizations';
const first = (a, k) => (Array.isArray(a) && a[0] && typeof a[0][k] === 'string' ? a[0][k] : '');

/** Recherche dans les contacts Google de l'utilisateur (lecture seule). */
function createPeopleApi({ fetch = globalThis.fetch, getToken, base = BASE, wait, retries }) {
  const call = createHttp({ fetch, getToken, base, wait, retries, label: 'Google Contacts' });
  let warmed = false;
  return {
    async search(query) {
      const q = String(query ?? '').trim().slice(0, 100);
      if (!q) return [];
      // L'API de recherche demande un appel « d'échauffement » à vide avant la première vraie requête.
      if (!warmed) { await call('GET', '/people:searchContacts', { query: { query: '', readMask: MASK } }); warmed = true; }
      const j = await call('GET', '/people:searchContacts', { query: { query: q, readMask: MASK, pageSize: '10' } });
      return ((j && j.results) || []).map(r => r.person).filter(Boolean).map(p => ({
        id: String(p.resourceName || '').slice(0, 100),
        name: first(p.names, 'displayName'),
        email: first(p.emailAddresses, 'value'),
        phone: first(p.phoneNumbers, 'value'),
        org: first(p.organizations, 'name')
      })).filter(c => c.id && (c.name || c.email));
    }
  };
}

module.exports = { createPeopleApi };
