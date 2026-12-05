'use strict';
const { createHttp } = require('./http');

const BASE = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const ID = /^[\w-]{1,1024}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Client minimal de Google Agenda (agenda principal) : créer, modifier, supprimer des événements « journée entière ». */
function createCalendarApi({ fetch = globalThis.fetch, getToken, base = BASE, wait, retries }) {
  const call = createHttp({ fetch, getToken, base, wait, retries, label: 'Google Agenda' });
  const id = v => { if (typeof v !== 'string' || !ID.test(v)) throw new Error('Identifiant invalide'); return v; };
  const day = d => { if (!d || typeof d.date !== 'string' || !DAY.test(d.date)) throw new Error('Date invalide'); return { date: d.date }; };
  const clean = e => {
    if (!e || typeof e !== 'object') throw new Error('Événement invalide');
    const nd = e.extendedProperties && e.extendedProperties.private && e.extendedProperties.private.nd;
    return {
      summary: String(e.summary ?? '').slice(0, 200), description: String(e.description ?? '').slice(0, 8000),
      start: day(e.start), end: day(e.end), transparency: 'transparent', reminders: { useDefault: false },
      ...(typeof nd === 'string' && ID.test(nd) ? { extendedProperties: { private: { nd } } } : {})
    };
  };
  return {
    insert: async e => call('POST', '', { body: clean(e) }),
    patch: async (eid, e) => call('PATCH', `/${id(eid)}`, { body: clean(e) }),
    async remove(eid) { await call('DELETE', `/${id(eid)}`); }
  };
}

const CAL_OPS = ['insert', 'patch', 'remove'];
module.exports = { createCalendarApi, CAL_OPS };
