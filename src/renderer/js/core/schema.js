import { clamp, str, uid } from './util.js';
import { isYmd, ymd } from './dates.js';

/**
 * Format de données NoteDock.
 * - `v` = version du schéma. Toute évolution : incrémenter SCHEMA_VERSION et ajouter
 *   MIGRATIONS[ancienneVersion] = data => nouvelleData (pure, ne jette jamais de données).
 * - Les données plus récentes que l'app sont refusées (mode lecture seule) pour ne jamais
 *   écraser un fichier écrit par une version future.
 */
export const SCHEMA_VERSION = 1;
export const COLORS = ['yellow', 'blue', 'green', 'pink', 'purple', 'gray'];
export const STATUSES = ['todo', 'doing', 'done'];
export const THEMES = ['system', 'dark', 'light'];
export const DOCKS = ['left', 'right', 'float'];
export const DENSITIES = ['comfortable', 'compact'];
export const FONT_SIZES = ['sm', 'md', 'lg'];
export const LIMITS = { title: 300, text: 100000, tag: 40, tags: 20, name: 80, items: 50000 };
export const WIDTH = { min: 300, max: 900, def: 400 };

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'system', accent: 'yellow', density: 'comfortable', fontSize: 'md',
  dock: 'left', width: WIDTH.def, alwaysOnTop: true, autoHide: false, openAtLogin: false,
  autoUpdate: true
});

const MIGRATIONS = {}; // ex. { 1: data => ({ ...data, v: 2, /* ... */ }) }

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const oneOf = (v, list, def) => (list.includes(v) ? v : def);
const bool = (v, def) => (typeof v === 'boolean' ? v : def);
const ts = (v, def) => (Number.isFinite(v) && v > 0 ? v : def);

export function sanitizeSettings(raw) {
  const s = isObj(raw) ? raw : {};
  const d = DEFAULT_SETTINGS;
  return {
    theme: oneOf(s.theme, THEMES, d.theme),
    accent: oneOf(s.accent, COLORS, d.accent),
    density: oneOf(s.density, DENSITIES, d.density),
    fontSize: oneOf(s.fontSize, FONT_SIZES, d.fontSize),
    dock: oneOf(s.dock, DOCKS, d.dock),
    width: Number.isFinite(s.width) ? clamp(Math.round(s.width), WIDTH.min, WIDTH.max) : d.width,
    alwaysOnTop: bool(s.alwaysOnTop, d.alwaysOnTop),
    autoHide: bool(s.autoHide, d.autoHide),
    openAtLogin: bool(s.openAtLogin, d.openAtLogin),
    autoUpdate: bool(s.autoUpdate, d.autoUpdate)
  };
}

const cleanTags = v => (Array.isArray(v)
  ? [...new Set(v.filter(t => typeof t === 'string').map(t => t.trim().toLowerCase().slice(0, LIMITS.tag)).filter(Boolean))].slice(0, LIMITS.tags)
  : []);

/** Nettoie/valide un état arbitraire. Ne jette que ce qui est inexploitable ; compte les corrections. */
export function sanitize(raw) {
  let fixes = 0;
  const ids = new Set();
  const takeId = id => {
    let x = typeof id === 'string' && id.length > 0 && id.length <= 64 && !ids.has(id) ? id : (fixes++, uid());
    while (ids.has(x)) x = uid();
    ids.add(x);
    return x;
  };
  const list = v => (Array.isArray(v) ? v.filter(isObj).slice(0, LIMITS.items) : []);
  const t0 = Date.now();

  const projects = list(raw.projects).map(p => ({
    id: takeId(p.id), name: str(p.name, LIMITS.name).trim() || 'Projet', color: oneOf(p.color, COLORS, 'blue')
  }));
  const projectIds = new Set(projects.map(p => p.id));

  const notes = list(raw.notes).map(n => ({
    id: takeId(n.id), title: str(n.title, LIMITS.title), body: str(n.body, LIMITS.text),
    color: oneOf(n.color, COLORS, 'yellow'), pinned: bool(n.pinned, false), archived: bool(n.archived, false),
    tags: cleanTags(n.tags), created: ts(n.created, t0), updated: ts(n.updated, t0)
  }));

  const tasks = list(raw.tasks).map(t => {
    const status = oneOf(t.status, STATUSES, 'todo');
    return {
      id: takeId(t.id), title: str(t.title, LIMITS.title), desc: str(t.desc, LIMITS.text),
      project: typeof t.project === 'string' && projectIds.has(t.project) ? t.project : null,
      status, prio: Number.isInteger(t.prio) ? clamp(t.prio, 0, 3) : 0,
      due: isYmd(t.due) ? t.due : null, tags: cleanTags(t.tags),
      created: ts(t.created, t0), updated: ts(t.updated, t0),
      completedAt: status === 'done' ? ts(t.completedAt, t0) : null
    };
  });

  return { state: { v: SCHEMA_VERSION, settings: sanitizeSettings(raw.settings), notes, projects, tasks }, fixes };
}

/** Applique les migrations. Renvoie { newer:true, version } si les données viennent du futur. */
export function migrate(raw) {
  if (!isObj(raw)) throw new Error('Format de données invalide');
  let v = Number.isInteger(raw.v) && raw.v >= 1 ? raw.v : 1;
  if (v > SCHEMA_VERSION) return { newer: true, version: v };
  let data = raw;
  while (v < SCHEMA_VERSION) {
    const fn = MIGRATIONS[v];
    if (!fn) throw new Error(`Migration manquante depuis la v${v}`);
    data = fn(data);
    v++;
  }
  return { newer: false, data };
}

/** Texte JSON -> { state, fixes } ou { newer, version }. Lève si le JSON est illisible. */
export function loadState(text) {
  const m = migrate(JSON.parse(text));
  if (m.newer) return m;
  return { newer: false, ...sanitize(m.data) };
}

export function createSeed(today = new Date()) {
  const t = Date.now(), pid = uid();
  return {
    v: SCHEMA_VERSION, settings: { ...DEFAULT_SETTINGS },
    notes: [{
      id: uid(), title: 'Bienvenue 👋', color: 'yellow', pinned: true, archived: false, tags: ['aide'], created: t, updated: t,
      body: 'Clique pour éditer. Cases à cocher :\n- [ ] Créer une note\n- [x] Ouvrir NoteDock\n\nSnippets :\n```\nsudo systemctl status nginx\n```\nCtrl+Alt+N : afficher/masquer · Ctrl+Alt+Q : capture rapide · Réglages : ⚙'
    }],
    projects: [{ id: pid, name: 'Infra', color: 'blue' }],
    tasks: [{
      id: uid(), title: 'Renouveler le certificat SSL', desc: '- [ ] Générer la CSR\n- [ ] Déployer sur le load balancer',
      project: pid, status: 'todo', prio: 3, due: ymd(today), tags: ['ssl'], created: t, updated: t, completedAt: null
    }]
  };
}
