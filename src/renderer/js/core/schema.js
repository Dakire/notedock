import { clamp, str, uid } from './util.js';
import { isYmd, ymd } from './dates.js';
import { cleanRepeat } from './repeat.js';
import { cleanTemplate } from './templates.js';
import { HOTKEY_DEFAULTS, validHotkey, cleanKeymap } from './keys.js';
import { t, LANG_IDS } from '../i18n/index.js';

/**
 * Format de données NoteDock.
 * - `v` = version du schéma. Toute évolution : incrémenter SCHEMA_VERSION et ajouter
 *   MIGRATIONS[ancienneVersion] = data => nouvelleData (pure, ne jette jamais de données).
 * - Les données plus récentes que l'app sont refusées (mode lecture seule) pour ne jamais
 *   écraser un fichier écrit par une version future.
 */
export const SCHEMA_VERSION = 13;
// Identifiant d'élément accepté : 1 à 64 caractères, sans espace ni caractère significatif en HTML.
const SAFE_ID = /^[^\s"'<>&`\\]{1,64}$/;
export const COLORS = ['yellow', 'blue', 'green', 'pink', 'purple', 'gray'];
export const STATUSES = ['todo', 'doing', 'done'];
export const THEMES = ['system', 'dark', 'light'];
export const DOCKS = ['left', 'right', 'float'];
export const TASK_SORTS = ['manual', 'smart'];
export const DENSITIES = ['comfortable', 'compact'];
export const FONT_SIZES = ['sm', 'md', 'lg'];
export const LOCKED_MAX = 300000; // un corps chiffré (base64 + sel/IV/tag) dépasse le texte clair d'environ 35 %
export const LIMITS = { title: 300, text: 100000, tag: 40, tags: 20, name: 80, items: 50000 };
export const WIDTH = { min: 240, max: 900, def: 400 };

export const DEFAULT_SETTINGS = Object.freeze({
  lang: 'fr', // langue de l'interface ; absente des fichiers d'avant la 0.2.21 : français (un nouveau profil prend celle du système)
  theme: 'system', accent: 'yellow', density: 'comfortable', fontSize: 'md',
  dock: 'left', width: WIDTH.def, alwaysOnTop: true, autoHide: false, reserveSpace: false, openAtLogin: false,
  noteColumns: 2, motion: true, // colonnes de notes dans un panneau étroit (1 ou 2) ; animations
  autoUpdate: true, taskSort: 'manual', googleTasks: false, googleLast: 0, googleDrive: false, driveLast: 0, reminders: true, remindedDay: '', trashDays: 30, googleCalendar: false,
  ...HOTKEY_DEFAULTS, // raccourcis globaux : « Ctrl+Alt+N », '' = désactivé
  displayAt: null, // écran du panneau (centre de l'écran, DIP) : retrouvé au démarrage s'il est encore branché
  keymap: Object.freeze({}), // raccourcis du panneau personnalisés : { id: « Ctrl+Maj+K » | '' (désactivé) }
  stickies: Object.freeze([]) // post-it ouverts (propres à cette machine) : [{ id, x, y, w, h, top }]
});
export const MAX_STICKIES = 20;

const byDefaultView = (a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.updated || 0) - (a.updated || 0);
const MIGRATIONS = {
  // v1 -> v2 : ordre manuel. On fige l'ordre visuel actuel (notes : épinglées puis récentes ; tâches : création).
  1: data => {
    const notes = [...(Array.isArray(data.notes) ? data.notes : [])].filter(n => n && typeof n === 'object').sort(byDefaultView).map((n, order) => ({ ...n, order }));
    const tasks = [...(Array.isArray(data.tasks) ? data.tasks : [])].filter(t => t && typeof t === 'object').sort((a, b) => (a.created || 0) - (b.created || 0)).map((t, order) => ({ ...t, order }));
    return { ...data, v: 2, notes, tasks };
  },
  // v2 -> v3 : champs de synchronisation Google (gid…) ajoutés par `sanitize` ; rien d'autre à convertir.
  2: data => ({ ...data, v: 3 }),
  // v3 -> v4 : corbeille (`trash`), archivage et récurrence des tâches (`archived`, `repeat`), `trashDays` : ajoutés par `sanitize`.
  3: data => ({ ...data, v: 4 }),
  // v4 -> v5 : modèles (`templates`), rappels à heure précise des tâches (`remindAt`, `remindFired`) : ajoutés par `sanitize`.
  4: data => ({ ...data, v: 5 }),
  // v5 -> v6 : historique des notes (`history`) : ajouté par `sanitize`.
  5: data => ({ ...data, v: 6 }),
  // v6 -> v7 : note verrouillée (`locked`, corps = blob chiffré « nd1: ») : ajouté par `sanitize`.
  6: data => ({ ...data, v: 7 }),
  // v7 -> v8 : pièces jointes (`files`) sur notes et tâches : ajoutées par `sanitize`.
  7: data => ({ ...data, v: 8 }),
  // v8 -> v9 : lien Google Agenda (`calId`, `calHash` sur les tâches, `cknown`, réglage `googleCalendar`) : ajoutés par `sanitize`.
  8: data => ({ ...data, v: 9 }),
  // v9 -> v10 : raccourcis globaux personnalisables (`hotkeyShow`, `hotkeyQuick`) : ajoutés par `sanitize`.
  9: data => ({ ...data, v: 10 }),
  // v10 -> v11 : rappels à heure précise sur les notes (`remindAt`, `remindFired`) : ajoutés par `sanitize`.
  10: data => ({ ...data, v: 11 }),
  // v11 -> v12 : raccourcis du panneau personnalisables (réglage `keymap`) : ajouté par `sanitize`.
  11: data => ({ ...data, v: 12 }),
  // v12 -> v13 : tâches épinglées (`pinned`) : ajouté par `sanitize`.
  12: data => ({ ...data, v: 13 })
};

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const oneOf = (v, list, def) => (list.includes(v) ? v : def);
const bool = (v, def) => (typeof v === 'boolean' ? v : def);
const ord = (v, i) => (Number.isFinite(v) ? v : i);
const ts = (v, def) => (Number.isFinite(v) && v > 0 ? v : def);
const cstr = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
/** Contact lié (instantané copié depuis Google Contacts, utilisable hors ligne) ; null si absent/invalide. */
const cont = c => {
  if (!isObj(c)) return null;
  const name = cstr(c.name, 200) || cstr(c.email, 200);
  return name ? { id: cstr(c.id, 100), name, email: cstr(c.email, 200), phone: cstr(c.phone, 50), org: cstr(c.org, 200) } : null;
};
/** Post-it ouverts : identifiant de note + bornes de fenêtre. Liste bornée, sans doublon ; tout le reste est écarté. */
const stickies = v => (Array.isArray(v) ? v : [])
  .filter(r => isObj(r) && typeof r.id === 'string' && r.id.length > 0 && r.id.length <= 64 && ['x', 'y', 'w', 'h'].every(k => Number.isFinite(r[k])))
  .map(r => ({ id: r.id, x: Math.round(clamp(r.x, -100000, 100000)), y: Math.round(clamp(r.y, -100000, 100000)), w: Math.round(clamp(r.w, 150, 1200)), h: Math.round(clamp(r.h, 120, 1200)), top: bool(r.top, true) }))
  .filter((r, i, a) => a.findIndex(x => x.id === r.id) === i).slice(0, MAX_STICKIES);
const gid = v => (typeof v === 'string' && /^[\w-]{1,200}$/.test(v) ? v : null);
/** Pièces jointes : références {id = SHA-256, name, size, ext} (les fichiers vivent dans le dossier de données). */
export const FILE_EXTS = ['png', 'jpg', 'gif', 'webp', 'pdf', 'txt', 'md', 'csv', 'json', 'zip', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'];
export const MAX_FILES = 20;
const files = v => (Array.isArray(v) ? v : []).filter(f => isObj(f) && typeof f.id === 'string' && /^[0-9a-f]{64}$/.test(f.id) && FILE_EXTS.includes(f.ext))
  .map(f => ({ id: f.id, name: cstr(f.name, 120) || 'fichier', size: Number.isFinite(f.size) && f.size > 0 ? Math.round(f.size) : 0, ext: f.ext }))
  .filter((f, i, a) => a.findIndex(x => x.id === f.id) === i).slice(0, MAX_FILES);
/** Champs de liaison Google (null tant que l'élément n'est pas synchronisé). */
const gfields = o => ({
  gid: gid(o.gid), glist: gid(o.glist),
  gupdated: typeof o.gupdated === 'string' ? o.gupdated.slice(0, 40) : null,
  ghash: typeof o.ghash === 'string' ? o.ghash.slice(0, 200) : null
});

/** Point d'écran (DIP) plausible, ou null. */
const cleanPoint = p => (isObj(p) && [p.x, p.y].every(v => Number.isFinite(v) && Math.abs(v) <= 100000) ? { x: Math.round(p.x), y: Math.round(p.y) } : null);

export function sanitizeSettings(raw) {
  const s = isObj(raw) ? raw : {};
  const d = DEFAULT_SETTINGS;
  return {
    lang: oneOf(s.lang, LANG_IDS, d.lang),
    theme: oneOf(s.theme, THEMES, d.theme),
    accent: oneOf(s.accent, COLORS, d.accent),
    density: oneOf(s.density, DENSITIES, d.density),
    fontSize: oneOf(s.fontSize, FONT_SIZES, d.fontSize),
    dock: oneOf(s.dock, DOCKS, d.dock),
    width: Number.isFinite(s.width) ? clamp(Math.round(s.width), WIDTH.min, WIDTH.max) : d.width,
    alwaysOnTop: bool(s.alwaysOnTop, d.alwaysOnTop),
    autoHide: bool(s.autoHide, d.autoHide),
    reserveSpace: bool(s.reserveSpace, d.reserveSpace),
    openAtLogin: bool(s.openAtLogin, d.openAtLogin),
    autoUpdate: bool(s.autoUpdate, d.autoUpdate),
    noteColumns: oneOf(s.noteColumns, [1, 2], d.noteColumns),
    motion: bool(s.motion, d.motion),
    taskSort: oneOf(s.taskSort, TASK_SORTS, d.taskSort),
    googleTasks: bool(s.googleTasks, d.googleTasks),
    googleLast: ts(s.googleLast, 0),
    googleDrive: bool(s.googleDrive, d.googleDrive),
    driveLast: ts(s.driveLast, 0),
    reminders: bool(s.reminders, d.reminders),
    remindedDay: isYmd(s.remindedDay) ? s.remindedDay : '',
    googleCalendar: bool(s.googleCalendar, d.googleCalendar),
    trashDays: s.trashDays === 0 || [7, 30, 90].includes(s.trashDays) ? s.trashDays : d.trashDays,
    hotkeyShow: validHotkey(s.hotkeyShow) ? s.hotkeyShow : d.hotkeyShow,
    hotkeyQuick: validHotkey(s.hotkeyQuick) ? s.hotkeyQuick : d.hotkeyQuick,
    displayAt: cleanPoint(s.displayAt),
    keymap: cleanKeymap(s.keymap),
    stickies: stickies(s.stickies)
  };
}

const cleanTags = v => (Array.isArray(v)
  ? [...new Set(v.filter(t => typeof t === 'string').map(t => t.trim().toLowerCase().slice(0, LIMITS.tag)).filter(Boolean))].slice(0, LIMITS.tags)
  : []);

/** Nettoie/valide un état arbitraire. Ne jette que ce qui est inexploitable ; compte les corrections. */
export function sanitize(raw, inner = false) {
  let fixes = 0;
  const ids = new Set();
  // Les identifiants finissent dans des attributs HTML (data-id, value) : un fichier importé (hostile) ne doit pas
  // pouvoir y glisser de guillemet ni de balise. Ceux de NoteDock (hexadécimal / base 36) passent tels quels.
  const takeId = id => {
    let x = typeof id === 'string' && SAFE_ID.test(id) && !ids.has(id) ? id : (fixes++, uid());
    while (ids.has(x)) x = uid();
    ids.add(x);
    return x;
  };
  const list = v => (Array.isArray(v) ? v.filter(isObj).slice(0, LIMITS.items) : []);
  const t0 = Date.now();

  const projects = list(raw.projects).map(p => ({
    id: takeId(p.id), name: str(p.name, LIMITS.name).trim() || 'Projet', color: oneOf(p.color, COLORS, 'blue'),
    ...gfields(p)
  }));
  const projectIds = new Set(projects.map(p => p.id));

  const isBlob = n => n.locked === true && typeof n.body === 'string' && n.body.startsWith('nd1:');
  const notes = list(raw.notes).map((n, i) => ({
    id: takeId(n.id), title: str(n.title, LIMITS.title), body: str(n.body, isBlob(n) ? LOCKED_MAX : LIMITS.text), locked: isBlob(n),
    color: oneOf(n.color, COLORS, 'yellow'), pinned: bool(n.pinned, false), archived: bool(n.archived, false),
    tags: cleanTags(n.tags), order: ord(n.order, i), created: ts(n.created, t0), updated: ts(n.updated, t0),
    contact: cont(n.contact), files: files(n.files),
    remindAt: Number.isFinite(n.remindAt) && n.remindAt > 0 ? n.remindAt : null, remindFired: bool(n.remindFired, false),
    fid: gid(n.fid), fname: typeof n.fname === 'string' ? n.fname.slice(0, 200) : null,
    fmd5: typeof n.fmd5 === 'string' ? n.fmd5.slice(0, 64) : null, fhash: typeof n.fhash === 'string' ? n.fhash.slice(0, 64) : null
  }));

  const tasks = list(raw.tasks).map((t, i) => {
    const status = oneOf(t.status, STATUSES, 'todo');
    return {
      id: takeId(t.id), title: str(t.title, LIMITS.title), desc: str(t.desc, LIMITS.text),
      project: typeof t.project === 'string' && projectIds.has(t.project) ? t.project : null,
      status, prio: Number.isInteger(t.prio) ? clamp(t.prio, 0, 3) : 0,
      due: isYmd(t.due) ? t.due : null, tags: cleanTags(t.tags), order: ord(t.order, i),
      created: ts(t.created, t0), updated: ts(t.updated, t0),
      completedAt: status === 'done' ? ts(t.completedAt, t0) : null,
      contact: cont(t.contact), archived: bool(t.archived, false), pinned: bool(t.pinned, false), repeat: cleanRepeat(t.repeat),
      remindAt: Number.isFinite(t.remindAt) && t.remindAt > 0 ? t.remindAt : null, remindFired: bool(t.remindFired, false), files: files(t.files),
      calId: gid(t.calId), calHash: typeof t.calHash === 'string' ? t.calHash.slice(0, 600) : null,
      ...gfields(t)
    };
  });

  // Éléments connus de Google au dernier passage : permet de distinguer « supprimé ici » de « jamais synchronisé ».
  const gknown = (Array.isArray(raw.gknown) ? raw.gknown : []).filter(x => isObj(x) && (x.kind === 'task' || x.kind === 'project' || x.kind === 'note') && gid(x.gid))
    .map(x => ({ kind: x.kind, gid: x.gid })).slice(-5000);

  // Corbeille : chaque élément repasse par le même nettoyage (projets conservés pour les tâches).
  let trash = [];
  if (!inner && Array.isArray(raw.trash)) {
    const es = raw.trash.filter(e => isObj(e) && (e.kind === 'note' || e.kind === 'task') && isObj(e.item)).slice(-1000);
    const clean = es.map(e => sanitize({ projects: raw.projects, [e.kind === 'note' ? 'notes' : 'tasks']: [e.item] }, true).state)
      .map((st, i) => ({ kind: es[i].kind, at: ts(es[i].at, t0), item: es[i].kind === 'note' ? st.notes[0] : st.tasks[0] }))
      .filter(e => e.item);
    // Un identifiant déjà présent dans les listes actives (restauration + copie) ne doit pas exister en double.
    const live = new Set([...notes, ...tasks].map(x => x.id));
    trash = clean.filter(e => !live.has(e.item.id));
  }

  const history = {};
  if (!inner && isObj(raw.history)) {
    const known = new Set([...notes.map(n => n.id), ...trash.filter(e => e.kind === 'note').map(e => e.item.id)]);
    for (const [id, list] of Object.entries(raw.history)) {
      if (id === '__proto__' || !known.has(id) || !Array.isArray(list)) continue;
      const vs = list.filter(v => isObj(v) && typeof v.title === 'string' && typeof v.body === 'string')
        .map(v => ({ at: ts(v.at, t0), title: v.title.slice(0, LIMITS.title), body: v.body.slice(0, LIMITS.text) })).slice(-20);
      if (vs.length) history[id] = vs;
    }
  }
  const templates = inner ? [] : (Array.isArray(raw.templates) ? raw.templates : []).map(cleanTemplate).filter(Boolean).slice(0, 200);

  return { state: { v: SCHEMA_VERSION, settings: sanitizeSettings(raw.settings), notes, projects, tasks, trash, templates, history, cknown: inner ? [] : (Array.isArray(raw.cknown) ? raw.cknown.filter(gid).slice(-5000) : []), gknown }, fixes };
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

/** Données d'un nouveau profil, dans la langue `lang` (textes traduits par t() : appeler setLang(lang) avant). */
export function createSeed(today = new Date(), lang = 'fr') {
  const at = Date.now(), pid = uid();
  return {
    v: SCHEMA_VERSION, settings: { ...DEFAULT_SETTINGS, lang: LANG_IDS.includes(lang) ? lang : 'fr', stickies: [] },
    notes: [{
      id: uid(), title: t('Bienvenue 👋'), color: 'yellow', pinned: true, archived: false, locked: false, files: [], tags: [t('aide')], remindAt: null, remindFired: false, order: 0, created: at, updated: at, contact: null, fid: null, fname: null, fmd5: null, fhash: null,
      body: t('NoteDock reste sur le bord de l’écran :\n- **Ctrl+Alt+N** : afficher ou masquer le panneau, depuis n’importe quelle application\n- **Ctrl+K** : chercher une note, une tâche ou une commande\n- **⚙** en haut : position, largeur, thème, raccourcis\n\n## Premiers pas\n- [ ] Écrire une note : champ du bas, puis Entrée (ou Ctrl+N)\n- [ ] Ajouter une tâche : onglet Tâches, puis le champ du bas\n- [ ] Glisser une carte hors du panneau : elle devient un post-it\n- [x] Ouvrir NoteDock\n\nCochez les cases au fil de l’eau, puis supprimez cette note quand vous voulez.')
    }],
    projects: [{ id: pid, name: t('Personnel'), color: 'blue', ...gfields({}) }],
    gknown: [], trash: [], templates: [], history: {}, cknown: [],
    tasks: [{
      id: uid(), title: t('Découvrir NoteDock'), desc: t('- [ ] Cocher la case ronde pour terminer une tâche\n- [ ] Ouvrir la tâche pour lui donner une échéance ou un rappel'),
      project: pid, status: 'todo', prio: 2, due: ymd(today), tags: [t('aide')], order: 0, created: at, updated: at, completedAt: null, contact: null, archived: false, pinned: false, repeat: null, remindAt: null, remindFired: false, files: [], calId: null, calHash: null, ...gfields({})
    }]
  };
}
