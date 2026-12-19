'use strict';
const { createHttp } = require('./http');

const BASE = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const ID = /^[\w-]{1,1024}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/; // heure locale, fuseau dans timeZone
const ZONE = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,2}$/; // nom IANA (Europe/Paris, America/Argentina/Salta, UTC)

/** Client minimal de Google Agenda (agenda principal) : créer, modifier, supprimer des événements « journée entière » ou à heure précise. */
function createCalendarApi({ fetch = globalThis.fetch, getToken, base = BASE, wait, retries }) {
  const call = createHttp({ fetch, getToken, base, wait, retries, label: 'Google Agenda' });
  const id = v => { if (typeof v !== 'string' || !ID.test(v)) throw new Error('Identifiant invalide'); return v; };
  const day = d => { if (!d || typeof d.date !== 'string' || !DAY.test(d.date)) throw new Error('Date invalide'); return { date: d.date }; };
  const at = d => {
    if (!d || typeof d.dateTime !== 'string' || !DATETIME.test(d.dateTime) || typeof d.timeZone !== 'string' || d.timeZone.length > 64 || !ZONE.test(d.timeZone)) throw new Error('Heure invalide');
    return { dateTime: d.dateTime, timeZone: d.timeZone };
  };
  // Début et fin du même genre : journée entière (date) ou heure précise (dateTime + fuseau).
  const when = e => (e.start && 'dateTime' in e.start ? { start: at(e.start), end: at(e.end) } : { start: day(e.start), end: day(e.end) });
  const clean = e => {
    if (!e || typeof e !== 'object') throw new Error('Événement invalide');
    const nd = e.extendedProperties && e.extendedProperties.private && e.extendedProperties.private.nd;
    return {
      summary: String(e.summary ?? '').slice(0, 200), description: String(e.description ?? '').slice(0, 8000),
      ...when(e), transparency: 'transparent', reminders: { useDefault: false },
      ...(typeof nd === 'string' && ID.test(nd) ? { extendedProperties: { private: { nd } } } : {})
    };
  };
  return {
    /** Événement déjà créé pour cette tâche (marqué `nd`), s'il existe : une création interrompue ne fait pas de doublon. */
    async find(taskId) {
      if (typeof taskId !== 'string' || !ID.test(taskId)) return null; // identifiant exotique (ancien import) : pas de recherche
      const r = await call('GET', '', { query: { privateExtendedProperty: `nd=${taskId}`, maxResults: '1', showDeleted: 'false' } });
      const e = r && Array.isArray(r.items) ? r.items.find(x => x && typeof x.id === 'string' && ID.test(x.id) && x.status !== 'cancelled') : null;
      return e ? { id: e.id } : null;
    },
    insert: async e => call('POST', '', { body: clean(e) }),
    patch: async (eid, e) => call('PATCH', `/${id(eid)}`, { body: clean(e) }),
    async remove(eid) { await call('DELETE', `/${id(eid)}`); }
  };
}

const CAL_OPS = ['find', 'insert', 'patch', 'remove'];
module.exports = { createCalendarApi, CAL_OPS };
