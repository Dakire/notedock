import { now, uid, errMsg as cleanErr, rawErrMsg } from './core/util.js';
import { ymd } from './core/dates.js';
import { parseCapture } from './core/quick.js';
import { quickHint } from './ui/quickhint.js';
import { taskVisible } from './core/filters.js';
import { topOrder } from './core/order.js';
import { COLORS, loadState } from './core/schema.js';
import { toMarkdown } from './core/export.js';
import { toggleLine } from './core/markdown.js';
import * as store from './store.js';
import { $, $$, labelize } from './ui/dom.js';
import { ico } from './ui/icons.js';
import { initAddMenu } from './ui/addmenu.js';
import { ui } from './ui/ui.js';
import { render } from './ui/views.js';
import { initCtx, openCtx } from './ui/ctxmenu.js';
import { markDone } from './ui/anim.js';
import { initReorder, moveByKeyboard } from './ui/reorder.js';
import { openSheet, closeSheet, renderSheet, sheetClick, trapTab, setContactSearch, persistVault, flushVault, saveSheet, formatKey, togglePreview } from './ui/sheet.js';
import { setContext, updateLine, googleLine, settingsPanelHtml, backupLabel, narrow as isNarrow } from './ui/settings.js';
import { shortcutFor, hotkeyFromEvent, hotkeyConflict, hotkeyLabel, comboFromEvent, shortcutConflict, shortcutById, setKeymap, displayCombo } from './core/keys.js';
import { CAT_IDS, resetPatch, catLabel, validCat } from './core/settingsmeta.js';
import { runSync } from './core/gsync.js';
import { runDriveSync } from './core/dsync.js';
import { runCalendarSync } from './core/csync.js';
import { googleErrorText } from './core/gerrors.js';
import { dropGoneSheet } from './ui/sheet.js';
import { importKeep } from './core/keep.js';
import { setTaskStatus } from './core/repeat.js';
import { dueAllReminders, snoozeAt, setReminder } from './core/remindat.js';
import { purgeExpired } from './core/trash.js';
import { referencedIds, importDone as attachImportDone } from './ui/attach.js';
import { archiveItems } from './ui/archive.js';
import { initFileDrop, pickFiles } from './ui/filedrop.js';
import { initPalette, openPalette, closePalette, paletteOpen, paletteKey } from './ui/palette.js';
import { searchHelp } from './core/search.js';
import { findByTitle, linkNoteTitle } from './core/links.js';
import { selectClick, toggleCard, clearSelection, hasSelection, selected, bulkClick, bulkTagKey, runBulk } from './ui/selection.js';
import { pruneHistory } from './core/history.js';
import { dueSummary, shouldRemind, reminderText } from './core/reminders.js';
import { toast, setBanner } from './ui/toast.js';
import { initStickies, syncStickies } from './ui/stickies.js';
import { t as tr, tn, setLang, getLang, locale } from './i18n/index.js';

/* ---------- API : Electron, ou repli localStorage pour développer dans un navigateur ---------- */
const fallback = {
  load: async () => ({ text: localStorage.getItem('notedock'), source: 'main', recovered: false }),
  save: async d => { localStorage.setItem('notedock', d); return { ok: true }; },
  info: async () => ({ version: 'dev', electron: '-', platform: 'web', packaged: false }),
  notify() {}, applyWindow() {}, setZoom() {}, syncSettings() {}, setLogin() {}, dockChanged() {}, hide() {}, quit() {}, flushed() {},
  openData() {}, openLogs() {}, importKeep: null,
  openExternal: u => window.open(u, '_blank', 'noopener'),
  exportFile: async (name, content) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content])); a.download = name; a.click(); return true; },
  importFile: () => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = async () => res(i.files[0] ? await i.files[0].text() : null); i.click(); }),
  updateStatus: async () => ({ state: 'disabled', message: tr('Indisponible dans le navigateur') }),
  updateCheck: async () => ({ state: 'disabled' }), updateInstall: async () => {},
  onSettings: () => () => {}, onQuick: () => () => {}, onFlush: () => () => {}, onUpdate: () => () => {}
};
const api = window.api || fallback;
const hasGoogle = !!(api.google && api.google.status);
store.init(api);

/* ---------- Apparence & fenêtre ---------- */
const mq = window.matchMedia('(prefers-color-scheme: dark)');
function applyAppearance() {
  const s = store.get().settings, root = document.documentElement;
  root.dataset.theme = (s.theme === 'system' ? mq.matches : s.theme === 'dark') ? 'dark' : 'light';
  root.dataset.accent = s.accent;
  root.dataset.density = s.density;
  root.dataset.fs = s.fontSize;
  root.dataset.motion = s.motion ? 'on' : 'off';
  api.setZoom({ sm: 0.92, md: 1, lg: 1.12 }[s.fontSize] || 1);
  syncStickies(); // les post-it suivent le thème
}
mq.addEventListener('change', () => { if (store.get() && store.get().settings.theme === 'system') applyAppearance(); });
const applyWin = () => { const s = store.get().settings; api.applyWindow({ dock: s.dock, width: s.width, alwaysOnTop: s.alwaysOnTop, autoHide: s.autoHide, reserveSpace: s.reserveSpace }); };

const APPEARANCE = ['theme', 'accent', 'density', 'fontSize', 'motion'];
const WINDOW = ['dock', 'width', 'alwaysOnTop', 'autoHide', 'reserveSpace'];
/** Ménage des pièces jointes orphelines (jamais en lecture seule ; 7 jours de grâce côté main). */
function gcAttachments() {
  const st = store.get();
  if (!st || store.isReadOnly() || !api.attach) return;
  api.attach.gc(referencedIds(st)).catch(() => {});
}

function purgeTrash() {
  const st = store.get();
  if (!st || store.isReadOnly()) return;
  const probe = { settings: st.settings, trash: [...st.trash], notes: st.notes, history: { ...st.history } };
  if (purgeExpired(probe) + pruneHistory(probe)) store.mutate(s => { purgeExpired(s); pruneHistory(s); });
}
setInterval(purgeTrash, 60 * 60 * 1000);

function setSetting(key, value) {
  store.mutate(st => { st.settings[key] = value; });
  if (APPEARANCE.includes(key)) applyAppearance();
  if (WINDOW.includes(key)) applyWin();
  if (key === 'dock') api.dockChanged();
  if (key === 'openAtLogin') api.setLogin(value);
  if (key === 'autoUpdate') api.syncSettings({ autoUpdate: value });
  if (key === 'trashDays') purgeTrash();
  if (key === 'hotkeyShow' || key === 'hotkeyQuick') applyHotkeys();
  if ((key === 'googleTasks' || key === 'googleDrive' || key === 'googleCalendar') && value) syncNow();
  if (key === 'googleCalendar' && !value && gStatus.calendar) runCalendarSync(store, capi, { enabled: false }).catch(e => toast.show(tr('Agenda : {erreur}', { erreur: cleanErr(e) })));
  if (key === 'lang') applyLang();
}
/** Rerend les paramètres en conservant défilement et focus. */
function refreshSettings(focusSel) {
  if (!ui.sheet || ui.sheet.type !== 'settings') return;
  const top = $('#setPanel')?.scrollTop || 0;
  renderSheet();
  const panel = $('#setPanel'); if (panel) panel.scrollTop = top;
  $('.scat.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // bande d'onglets (panneau étroit) : l'onglet actif reste visible
  if (focusSel) $(focusSel)?.focus();
}
/** Catégorie des paramètres (mémorisée sur cette machine, hors données). */
const CAT_STORE = 'notedock.settingsCat';
/** `home` : reste sur la liste des catégories (panneau étroit, flèches du clavier). */
function setCat(cat, focus = true, home = false) {
  if (!ui.sheet || ui.sheet.type !== 'settings') return;
  ui.settingsCat = validCat(cat); ui.settingsQ = ''; ui.settingsHome = home;
  try { localStorage.setItem(CAT_STORE, ui.settingsCat); } catch { /* stockage indisponible : sans mémorisation */ }
  refreshSettings(focus ? `[data-scat="${ui.settingsCat}"]` : null);
  if (focus && !home && isNarrow()) $('[data-sback]')?.focus(); // la liste est masquée
  if (ui.settingsCat === 'data') loadDataInfo();
  const p = $('#setPanel'); if (p) p.scrollTop = 0;
}
/** Recherche en direct : seul le panneau est redessiné (le champ garde le focus et le curseur). */
function setSearch(q) {
  ui.settingsQ = q;
  const input = $('#setQ'); if (input && input.value !== q) input.value = q;
  const panel = $('#setPanel'); if (!panel) return;
  panel.innerHTML = settingsPanelHtml(store.get());
  labelize(panel);
  for (const b of $$('[data-scat]')) { const on = !q.trim() && b.dataset.scat === ui.settingsCat; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
}
/** Flèches / Début / Fin dans la liste des catégories (onglets verticaux, ou horizontaux en panneau étroit). */
function settingsNavKey(e) {
  const b = e.target.closest?.('[data-scat]');
  if (!b || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return false;
  e.preventDefault();
  const i = CAT_IDS.indexOf(b.dataset.scat), n = CAT_IDS.length;
  const fwd = e.key === 'ArrowDown' || e.key === 'ArrowRight';
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (fwd ? 1 : -1) + n) % n;
  setCat(CAT_IDS[next], true, ui.settingsHome);
  return true;
}
function resetCategory(cat) {
  const patch = resetPatch(store.get().settings, cat);
  const keys = Object.keys(patch);
  if (!keys.length) return toast.show(tr('Déjà aux valeurs par défaut'));
  if (!window.confirm(tn(keys.length, 'Rétablir les valeurs par défaut de « {cat} » ? ({n} réglage)', 'Rétablir les valeurs par défaut de « {cat} » ? ({n} réglages)', { cat: catLabel(cat) }))) return;
  for (const k of keys) setSetting(k, patch[k]);
  refreshSettings(`[data-sreset="${cat}"]`);
  toast.show(tr('« {cat} » : valeurs par défaut rétablies', { cat: catLabel(cat) }));
}

/* ---------- Données : emplacement, sauvegardes, restauration ---------- */
async function loadDataInfo() {
  if (!api.backups) return;
  try { setContext({ data: { ...(await api.backups.list()), loaded: true } }); } catch (e) { console.error('Sauvegardes :', cleanErr(e)); return; }
  if (ui.sheet && ui.sheet.type === 'settings' && (ui.settingsCat === 'data' || ui.settingsQ)) refreshSettings();
}
async function restoreBackup(name) {
  if (store.isReadOnly()) return toast.show(tr('Lecture seule : restauration impossible'));
  const it = (await api.backups.list()).items.find(x => x.name === name);
  if (!it) { loadDataInfo(); return toast.show(tr('Cette sauvegarde n’existe plus')); }
  if (!window.confirm(tr('Restaurer : {nom} ?\nVos données actuelles sont d’abord copiées (« Avant restauration »), et vous pourrez annuler juste après.', { nom: backupLabel(it) }))) return;
  await store.flush(); // la copie de sécurité doit contenir les toutes dernières modifications
  let r;
  try { r = loadState(await api.backups.restore(name)); } catch (e) { return toast.show(tr('Restauration impossible : {erreur}', { erreur: cleanErr(e) })); }
  if (r.newer) return toast.show(tr('Sauvegarde créée par une version plus récente de NoteDock'));
  const e = store.replaceContent(r.state, tr('Restauration'));
  closeSheet();
  toast.show(tr('Restauré : {contenu}', { contenu: `${tn(r.state.notes.length, '{n} note', '{n} notes')}, ${tn(r.state.tasks.length, '{n} tâche', '{n} tâches')}` }), { undo: e });
}

/* ---------- Raccourcis globaux (personnalisables) ---------- */
const HK_ID = { hotkeyShow: 'show', hotkeyQuick: 'quick' };
async function applyHotkeys(h = null) {
  if (!api.setShortcuts) return null;
  const s = store.get().settings;
  let r;
  try { r = await api.setShortcuts(h || { show: s.hotkeyShow, quick: s.hotkeyQuick }); } catch (e) { console.error('Raccourcis :', cleanErr(e)); return null; }
  if (!h) { setContext({ hotkeys: r }); if (ui.sheet && ui.sheet.type === 'settings' && !ui.hkRec) refreshSettings(document.activeElement?.dataset?.hk ? `[data-hk="${document.activeElement.dataset.hk}"]` : null); }
  return r;
}
/** Saisie d'un raccourci : les raccourcis globaux sont suspendus le temps de la saisie (sinon ils seraient captés par le système). */
function startHotkey(key) {
  ui.hkRec = key; ui.hkMsg = '';
  applyHotkeys({ show: '', quick: '' });
  refreshSettings(`[data-hk="${key}"]`);
}
function stopHotkey() {
  const key = ui.hkRec;
  if (!key) return;
  ui.hkRec = null; ui.hkMsg = '';
  applyHotkeys();
  refreshSettings(`[data-hk="${key}"]`);
}
async function setHotkey(key, h) {
  const prev = store.get().settings[key];
  ui.hkRec = null; ui.hkMsg = '';
  store.mutate(st => { st.settings[key] = h; });
  const r = await applyHotkeys();
  if (r && r[HK_ID[key]] === 'taken') {
    store.mutate(st => { st.settings[key] = prev; });
    await applyHotkeys();
    toast.show(tr('{touches} est déjà pris par une autre application : raccourci inchangé', { touches: displayCombo(hotkeyLabel(h)) }));
  } else toast.show(tr('Raccourci enregistré : {touches}', { touches: displayCombo(hotkeyLabel(h)) }));
  refreshSettings(`[data-hk="${key}"]`);
}
/** Touche pendant la saisie d'un raccourci. Renvoie true si l'événement est consommé. */
function hotkeyKey(e) {
  if (!ui.hkRec) return false;
  e.preventDefault(); e.stopPropagation();
  if (e.key === 'Escape' || e.key === 'Tab') { stopHotkey(); return true; }
  const key = ui.hkRec;
  if (key.startsWith('kb:')) return appShortcutKey(e, key.slice(3));
  const r = hotkeyFromEvent(e);
  if (!r) return true;
  const msg = r.error || hotkeyConflict(r.hotkey, key, store.get().settings);
  if (msg) { ui.hkMsg = `${msg} · ${tr('Échap : annuler')}`; refreshSettings(`[data-hk="${key}"]`); return true; }
  setHotkey(key, r.hotkey);
  return true;
}

/* ---------- Raccourcis du panneau (réglage `keymap`) : même saisie que les globaux, bouton data-hk="kb:<id>" ---------- */
function appShortcutKey(e, id) {
  const s = shortcutById(id);
  const r = comboFromEvent(e, s?.where);
  if (!r || !s) return true;
  const msg = r.error || shortcutConflict(id, r.combo, store.get().settings);
  if (msg) { ui.hkMsg = `${msg} · ${tr('Échap : annuler')}`; refreshSettings(`[data-hk="kb:${id}"]`); return true; }
  setAppShortcut(id, r.combo, tr('Raccourci enregistré : {touches} ({nom})', { touches: displayCombo(r.combo), nom: tr(s.label) }));
  return true;
}
/** combo : nouvelle combinaison, '' (désactivé) ou null (retour à l'origine). */
function setAppShortcut(id, combo, msg) {
  const rec = ui.hkRec;
  ui.hkRec = null; ui.hkMsg = '';
  if (rec) applyHotkeys(); // saisie terminée : les raccourcis globaux reprennent
  setSetting('keymap', setKeymap(store.get().settings.keymap, id, combo));
  toast.show(msg);
  refreshSettings(`[data-hk="kb:${id}"]`);
}

/* ---------- Google Tasks ---------- */
const gapi = Object.fromEntries(['lists', 'defaultList', 'tasks', 'insert', 'patch', 'remove', 'insertList', 'patchList'].map(op => [op, (...a) => api.google.call(op, ...a)]));
setContactSearch(q => (hasGoogle ? api.google.contacts(q) : Promise.reject(new Error(tr('Connectez Google dans les paramètres pour chercher dans vos contacts')))));
const dapi = Object.fromEntries(['folder', 'list', 'get', 'create', 'update', 'trash'].map(op => [op, (...a) => api.google.drive(op, ...a)]));
const capi = Object.fromEntries(['find', 'insert', 'patch', 'remove'].map(op => [op, (...a) => api.google.calendar(op, ...a)]));
const gstate = { state: 'idle', message: '' };

/* ---------- Rappel quotidien des échéances ---------- */
function checkReminders() {
  const st = store.get();
  if (!st || store.isReadOnly() || !api.notify) return;
  const summary = dueSummary(st.tasks);
  if (!shouldRemind(st.settings, summary)) return;
  const { title, body } = reminderText(summary);
  api.notify(title, body);
  store.mutate(s => { s.settings.remindedDay = ymd(new Date()); });
}
setInterval(checkReminders, 10 * 60 * 1000);

/* ---------- Rappels à heure précise (notification + report) ---------- */
let snoozeIds = [];
function checkTaskReminders() {
  const st = store.get();
  if (!st || store.isReadOnly()) return;
  const { fire, stale } = dueAllReminders(st); // tâches et notes
  if (!fire.length && !stale.length) return;
  const keys = new Set([...fire, ...stale].map(r => `${r.kind}:${r.id}`));
  store.mutate(s => {
    for (const t of s.tasks) if (keys.has(`task:${t.id}`)) t.remindFired = true;
    for (const n of s.notes) if (keys.has(`note:${n.id}`)) n.remindFired = true;
  });
  if (!fire.length) return;
  const more = fire.length > 1 ? ` (+${fire.length - 1})` : '';
  snoozeIds = fire.map(r => `${r.kind}:${r.id}`);
  if (api.notify) api.notify(`⏰ ${fire[0].name}${more}`, fire.slice(0, 3).map(r => `• ${r.kind === 'note' ? `${tr('Note')} · ` : ''}${r.name.slice(0, 60)}`).join('\n'));
  toast.show(`⏰ ${fire[0].name}${more}`, { ms: 60000, actions: [['snooze:10m', tr('Reporter 10 min')], ['snooze:1h', tr('1 h')], ['snooze:tomorrow', tr('Demain 9 h')], ['snooze:ok', 'OK']] });
}
setInterval(checkTaskReminders, 30 * 1000);
function snoozeReminders(kind) {
  const keys = new Set(snoozeIds); snoozeIds = [];
  if (kind !== 'ok') store.mutate(s => {
    for (const t of s.tasks) if (keys.has(`task:${t.id}`)) setReminder(t, snoozeAt(kind));
    for (const n of s.notes) if (keys.has(`note:${n.id}`)) setReminder(n, snoozeAt(kind));
  });
  toast.hide();
}
let gStatus = { configured: false, connected: false, persistent: true, email: '', editing: false };
function pushGoogleCtx() { setContext({ google: gStatus, gsync: { ...gstate } }); }
async function refreshGoogle() {
  if (!hasGoogle) return;
  try { gStatus = { ...(await api.google.status()), editing: gStatus.editing }; } catch { /* inchangé */ }
  pushGoogleCtx();
}
function paintGoogleLine() {
  pushGoogleCtx();
  const l = $('#gLine'); if (l) l.innerHTML = googleLine(store.get().settings.googleLast);
  if (ui.sheet && ui.sheet.type === 'settings') { const b = $('[data-sa2="g-sync"]'); if (b) b.disabled = gstate.state === 'syncing'; }
}
let syncing = false;
async function syncNow() {
  const s = store.get().settings;
  const doTasks = s.googleTasks, doDrive = s.googleDrive && gStatus.drive, doCal = s.googleCalendar && gStatus.calendar;
  if (!hasGoogle || syncing || !(doTasks || doDrive || doCal) || !gStatus.connected || store.isReadOnly()) return;
  if (navigator.onLine === false) { gstate.state = 'ok'; gstate.message = tr('Hors ligne : synchronisation reportée'); paintGoogleLine(); return; }
  syncing = true; gstate.state = 'syncing'; gstate.message = ''; paintGoogleLine();
  try {
    const errors = [];
    if (doTasks) errors.push(...(await runSync(store, gapi)).errors);
    if (doDrive) errors.push(...(await runDriveSync(store, dapi)).errors);
    if (doCal) errors.push(...(await runCalendarSync(store, capi)).errors);
    store.mutate(st => { st.settings.googleLast = Date.now(); });
    gstate.state = 'ok'; gstate.message = errors.length ? tn(errors.length, '{n} élément en échec, nouvel essai au prochain passage', '{n} éléments en échec, nouvel essai au prochain passage') : '';
    if (errors.length) console.error('Synchro Google :', errors.map(m => String(m).replace(/«[^»]*»/g, '«…»')).join(' | ')); // pas de contenu dans le journal
  } catch (e) {
    console.error('Synchro Google :', rawErrMsg(e).replace(/«[^»]*»/g, '«…»'));
    gstate.state = 'error'; gstate.message = googleErrorText(rawErrMsg(e));
    await refreshGoogle(); // jeton révoqué -> l'interface propose de se reconnecter
  } finally { syncing = false; paintGoogleLine(); }
}
setInterval(syncNow, 5 * 60 * 1000);
window.addEventListener('online', () => { syncNow(); });
window.addEventListener('blur', () => stopHotkey()); // saisie d'un raccourci abandonnée : les raccourcis globaux reviennent
window.addEventListener('focus', () => { const l = store.get() && store.get().settings.googleLast; if (!l || Date.now() - l > 2 * 60 * 1000) syncNow(); });

/* ---------- Actions de création ---------- */
function newNote(open) {
  const n = { id: uid(), title: '', body: '', color: COLORS[store.get().notes.length % COLORS.length], pinned: false, archived: false, tags: [], order: topOrder(store.get().notes), created: now(), updated: now() };
  if (!store.mutate(st => { st.notes.push(n); })) return null; // lecture seule : rien n'est créé, aucune fiche à ouvrir
  if (open) openSheet({ type: 'note', id: n.id });
  return n;
}
/** Lien [[Titre]] ou rétrolien : ouvre la note visée ; un titre sans note crée la note (annulable). */
function openLink(id, title) {
  const st = store.get();
  let n = id ? st.notes.find(x => x.id === id) : findByTitle(st.notes, title);
  if (!n) {
    const t = linkNoteTitle(title);
    if (!t) return;
    const fresh = { id: uid(), title: t, body: '', color: COLORS[st.notes.length % COLORS.length], pinned: false, archived: false, tags: [], order: topOrder(st.notes), created: now(), updated: now() };
    const e = store.record(tr('Créer « {titre} »', { titre: t.slice(0, 40) }), s => { s.notes.push(fresh); });
    if (!e) return; // lecture seule
    n = fresh;
    toast.show(tr('Note « {titre} » créée', { titre: t.slice(0, 40) }), { undo: e });
  }
  if (ui.sheet) closeSheet();
  openSheet({ type: 'note', id: n.id });
}

function newTask() {
  const st = store.get();
  const t = { id: uid(), title: '', desc: '', project: st.projects.some(p => p.id === ui.project) ? ui.project : null, status: 'todo', prio: 0, due: null, tags: [], order: topOrder(st.tasks), created: now(), updated: now(), completedAt: null };
  if (!store.mutate(s => { s.tasks.push(t); })) return;
  openSheet({ type: 'task', id: t.id, fresh: true });
}
/** Saisie rapide : note, tâche ou liste (préfixes t: n: l:), selon l'onglet / le type choisi. */
function quickAdd(open) {
  const input = $('#quick'), raw = input.value.trim();
  if (!raw) return;
  const fallback = ui.tab === 'notes' ? 'note' : ui.tab === 'tasks' ? 'task' : ui.quickType;
  const q = parseCapture(raw, fallback);
  if (!q.title && !q.items?.length) return;
  if (q.kind === 'task') {
    const pj = store.get().projects.some(p => p.id === ui.project) ? ui.project : null;
    const t = { id: uid(), title: q.title, desc: '', project: pj, status: 'todo', prio: q.prio, due: q.due, tags: q.tags, order: topOrder(store.get().tasks), created: now(), updated: now(), completedAt: null };
    if (!store.mutate(st => { st.tasks.push(t); })) return;
    // Vue « Aujourd'hui » et tâche sans @auj… : enregistrée mais cachée par le filtre, on le dit.
    if (ui.tab === 'tasks' && !taskVisible(t, ui)) toast.show(tr('Tâche enregistrée, masquée par le filtre en cours'), { actions: [['show-task', 'Afficher']] });
  } else {
    const n = newNote(false);
    if (!n) return;
    store.mutate(() => { n.title = q.title; n.tags = q.tags; if (q.kind === 'list') n.body = (q.items.length ? q.items : ['']).map(i => `- [ ] ${i}`).join('\n'); });
    if (open) openSheet({ type: 'note', id: n.id });
  }
  input.value = '';
}
const setStatus = (t, status) => {
  const next = setTaskStatus(t, status);
  if (next) toast.show(tr('Tâche reconduite : prochaine échéance le {date}', { date: new Date(`${next}T00:00:00`).toLocaleDateString(locale()) }));
};

/** Agenda : toutes les tâches en retard affichées passent à aujourd'hui (annulable). */
function lateToToday() {
  const today = ymd(new Date()), ids = new Set($$('#list .grp.late + .agday .task').map(c => c.dataset.id));
  let n = 0;
  const e = store.record(tr('Reporter à aujourd’hui'), st => { for (const t of st.tasks) if (ids.has(t.id) && t.due && t.due < today) { t.due = today; t.updated = now(); n++; } });
  if (e && n) toast.show(tn(n, '{n} tâche reportée à aujourd’hui', '{n} tâches reportées à aujourd’hui'), { undo: e });
}

/* ---------- Actions des paramètres ---------- */
const stamp = () => ymd(new Date());
const GOOGLE_ACTIONS = {
  async 'g-save'() {
    const id = $('#gId')?.value || '', secret = $('#gSecret')?.value || '';
    try { gStatus = { ...(await api.google.setClient(id, secret)), editing: false }; } catch (e) { return toast.show(cleanErr(e)); }
    $('#gSecret').value = ''; pushGoogleCtx(); refreshSettings();
  },
  'g-edit'() { gStatus.editing = true; pushGoogleCtx(); refreshSettings(); },
  'g-cancel'() { gStatus.editing = false; pushGoogleCtx(); refreshSettings(); },
  async 'g-connect'() {
    const wasConnected = gStatus.connected;
    gstate.state = 'idle'; toast.show(tr('Autorisez NoteDock dans la page Google ouverte…'));
    try { gStatus = { ...(await api.google.connect()), editing: false }; } catch (e) { gstate.state = 'error'; gstate.message = cleanErr(e); pushGoogleCtx(); refreshSettings(); return toast.show(cleanErr(e)); }
    gstate.state = 'idle'; pushGoogleCtx();
    if (!wasConnected) setSetting('googleTasks', true);
    refreshSettings();
  },
  async 'g-disconnect'() {
    if (!window.confirm(tr('Se déconnecter de Google ? Vos tâches restent ici et dans Google, mais ne seront plus synchronisées. Les événements créés dans Google Agenda sont retirés.'))) return;
    if (store.get().settings.googleCalendar && gStatus.calendar) { try { await runCalendarSync(store, capi, { enabled: false }); } catch (e) { console.error('Agenda :', e); } }
    try { gStatus = { ...(await api.google.disconnect()), editing: false }; } catch (e) { return toast.show(cleanErr(e)); }
    store.mutate(st => { // liens propres à ce compte : un autre compte repartirait de zéro
      st.settings.googleTasks = false; st.settings.googleDrive = false; st.settings.googleCalendar = false; st.gknown = []; st.cknown = [];
      for (const o of [...st.tasks, ...st.projects]) { o.gid = null; o.glist = null; o.gupdated = null; o.ghash = null; }
      for (const t of st.tasks) { t.calId = null; t.calHash = null; }
      for (const n of st.notes) { n.fid = null; n.fname = null; n.fmd5 = null; n.fhash = null; }
    });
    gstate.state = 'idle'; pushGoogleCtx(); refreshSettings();
  },
  async 'g-sync'() { await syncNow(); }
};
const SETTINGS_ACTIONS = {
  ...GOOGLE_ACTIONS,
  'update-check': () => { api.updateCheck(); },
  'update-install': () => { api.updateInstall(); },
  'open-data': () => api.openData(),
  'open-trash': () => openSheet({ type: 'trash' }),
  'open-templates': () => openSheet({ type: 'templates' }),
  'open-logs': () => api.openLogs(),
  'import-files': () => { closeSheet(); pickFiles(api); },
  quit: () => api.quit(),
  async 'export-json'() {
    await store.flush();
    const st = store.get();
    if (!ui.exportFiles) { if (await api.exportFile(`notedock-${stamp()}.json`, JSON.stringify(st, null, 2))) toast.show(tr('Export enregistré')); return; }
    const r = await api.exportZip(`notedock-${stamp()}.zip`, JSON.stringify(st, null, 2), referencedIds(st));
    if (r) toast.show(`${tn(r.files, 'Export enregistré : données et {n} pièce jointe', 'Export enregistré : données et {n} pièces jointes')}${r.missing ? ` (${tn(r.missing, '{n} introuvable sur le disque', '{n} introuvables sur le disque')})` : ''}`);
  },
  async 'export-md'() { if (await api.exportFile(`notedock-${stamp()}.md`, toMarkdown(store.get()))) toast.show(tr('Export enregistré')); },
  async 'import-keep'() {
    if (!api.importKeep) return toast.show(tr('Import Keep indisponible dans le navigateur'));
    let texts;
    try { texts = await api.importKeep(); } catch (e) { return toast.show(cleanErr(e)); }
    if (!texts) return;
    const r = importKeep(texts, store.get().notes);
    if (!r.notes.length) return toast.show(r.skipped ? tn(r.skipped, 'Rien de nouveau ({n} déjà présente)', 'Rien de nouveau ({n} déjà présentes)') : tr('Aucune note Keep trouvée dans ce fichier'));
    const e = store.record(tr('Import Keep'), st => { st.notes.push(...r.notes); });
    toast.show(`${tn(r.notes.length, '{n} note importée depuis Keep', '{n} notes importées depuis Keep')}${r.skipped ? ` (${tn(r.skipped, '{n} déjà présente', '{n} déjà présentes')})` : ''}`, { undo: e });
  },
  async import() {
    let f;
    try { f = await api.importFile(); } catch (e) { return toast.show(`${tr('Lecture du fichier impossible')}${/archive|zip/i.test(cleanErr(e)) ? ` : ${cleanErr(e)}` : ''}`); }
    if (!f) return;
    const extra = f.files || f.failed ? ` · ${tn(f.files, '{n} pièce jointe restaurée', '{n} pièces jointes restaurées')}${f.failed ? `, ${tn(f.failed, '{n} refusée', '{n} refusées')}` : ''}` : '';
    try {
      const r = loadState(f.text);
      if (r.newer) { attachImportDone(false, store.get()); return toast.show(tr('Fichier créé par une version plus récente de NoteDock')); }
      if (!window.confirm(tr('Remplacer vos données actuelles par {contenu} ?\n(Vous pourrez annuler juste après.)', { contenu: [tn(r.state.notes.length, '{n} note', '{n} notes'), tn(r.state.tasks.length, '{n} tâche', '{n} tâches'), tn(r.state.projects.length, '{n} projet', '{n} projets')].join(', ') }))) return attachImportDone(false, store.get());
      attachImportDone(true);
      const e = store.replaceContent(r.state, tr('Import de sauvegarde'));
      closeSheet();
      toast.show(`${tr('Import terminé')}${extra}`, { undo: e });
    } catch { attachImportDone(false, store.get()); toast.show(tr('Fichier invalide : import annulé')); }
  }
};

/* ---------- Annuler / rétablir ---------- */
/** Fiche ouverte après annulation : fermée si son élément a disparu, sinon redessinée (sauf paramètres). */
function refreshAfterHistory() {
  if (dropGoneSheet({ quiet: true })) return;
  if (ui.sheet && ['trash', 'templates', 'note', 'task'].includes(ui.sheet.type) && !ui.sheet.pw) renderSheet();
}
/** `id` : entrée visée par le bouton d'un toast (refusée si d'autres actions ont suivi). */
function undoAction(id = null) {
  const e = store.undo(id);
  if (e) { refreshAfterHistory(); toast.show(tr('Annulé : {action}', { action: e.label }), { redo: true }); }
  else if (id !== null && store.canUndo()) toast.show(tr('D’autres modifications ont suivi : utilisez Ctrl+Z pour annuler pas à pas'));
  else toast.show(tr('Rien à annuler'));
}
function redoAction() {
  const e = store.redo();
  if (e) { refreshAfterHistory(); toast.show(tr('Rétabli : {action}', { action: e.label }), { undo: e }); }
  else toast.show(tr('Rien à rétablir'));
}

/* ---------- Clics (délégation) ---------- */
document.addEventListener('click', async e => {
  const link = e.target.closest('a[data-url]');
  if (link) { e.preventDefault(); e.stopPropagation(); api.openExternal(link.dataset.url); return; }

  const ck = e.target.closest('.ck');
  const card = e.target.closest('.note');
  if (ck && card && !hasSelection() && !e.ctrlKey && !e.metaKey && !e.shiftKey) { // case à cocher directement sur la carte
    e.preventDefault(); e.stopPropagation();
    const line = Number(ck.dataset.line);
    store.record(tr('Cocher'), st => { const n = st.notes.find(x => x.id === card.dataset.id); if (n) { n.body = toggleLine(n.body, line); n.updated = now(); } });
    return;
  }

  const bn = e.target.closest('[data-banner]');
  if (bn) {
    const id = bn.dataset.banner;
    if (id === 'retry') store.retryNow();
    else if (id === 'restart') api.updateInstall();
    else if (id === 'dismiss') setBanner($('#banner').dataset.key, null);
    return;
  }

  const ur = e.target.closest('#toast [data-sa=undo], #toast [data-sa=redo]');
  if (ur) { e.stopPropagation(); if (ur.dataset.sa === 'undo') undoAction(ur.dataset.undo ? Number(ur.dataset.undo) : null); else redoAction(); return; }
  const tb = e.target.closest('[data-toast]');
  if (tb && tb.dataset.toast.startsWith('snooze:')) { snoozeReminders(tb.dataset.toast.slice(7)); return; }
  if (tb && tb.dataset.toast === 'show-task') { // nouvelle tâche masquée par le filtre : retour à « Actives », sans recherche ni tag
    toast.hide(); $('#search').value = ''; ui.searchOpen = false;
    Object.assign(ui, { tab: ui.tab === 'notes' ? 'tasks' : ui.tab, view: 'list', smart: 'open', project: 'all', tag: null, q: '' });
    store.emit(); return;
  }
  if (ui.hkRec && !e.target.closest(`[data-hk="${ui.hkRec}"]`)) stopHotkey(); // clic ailleurs : saisie abandonnée
  const hk = e.target.closest('[data-hk]');
  if (hk) { if (ui.hkRec === hk.dataset.hk) stopHotkey(); else startHotkey(hk.dataset.hk); return; }
  const kbo = e.target.closest('[data-kboff], [data-kbreset]');
  if (kbo) {
    const id = kbo.dataset.kboff || kbo.dataset.kbreset, s = shortcutById(id);
    if (!s) return;
    if (kbo.dataset.kboff) setAppShortcut(id, '', tr('Raccourci désactivé : {nom}', { nom: tr(s.label) }));
    else setAppShortcut(id, null, tr('Raccourci d’origine rétabli : {touches}', { touches: s.keys.map(displayCombo).join(tr(' ou ')) }));
    return;
  }
  const hko = e.target.closest('[data-hkoff]');
  if (hko) { setSetting(hko.dataset.hkoff, ''); refreshSettings(`[data-hk="${hko.dataset.hkoff}"]`); return; }
  const rs = e.target.closest('[data-restore]');
  if (rs) { try { await restoreBackup(rs.dataset.restore); } catch (err) { toast.show(tr('Restauration impossible : {erreur}', { erreur: cleanErr(err) })); } return; }
  const sc = e.target.closest('[data-scat]');
  if (sc) { setCat(sc.dataset.scat); return; }
  if (e.target.closest('[data-sback]')) { ui.settingsHome = true; ui.settingsQ = ''; refreshSettings(`[data-scat="${ui.settingsCat}"]`); return; }
  const sr = e.target.closest('[data-sreset]');
  if (sr) { resetCategory(sr.dataset.sreset); return; }
  const set = e.target.closest('[data-setting]');
  if (set) { const [k, v] = set.dataset.setting.split(':'); setSetting(k, k === 'width' || k === 'trashDays' || k === 'noteColumns' ? Number(v) : v); refreshSettings(`[data-setting="${set.dataset.setting}"]`); return; }
  const tg = e.target.closest('[data-toggle]');
  if (tg) { const k = tg.dataset.toggle; setSetting(k, !store.get().settings[k]); refreshSettings(`[data-toggle="${k}"]`); return; }
  const a2 = e.target.closest('[data-sa2]');
  if (a2) {
    // Aucune promesse rejetée sans retour : l'utilisateur voit l'échec, le journal en garde la cause (sans contenu).
    try { await SETTINGS_ACTIONS[a2.dataset.sa2]?.(); } catch (err) { console.error('Action', a2.dataset.sa2, ':', cleanErr(err)); toast.show(tr('Action impossible : {erreur}', { erreur: cleanErr(err) })); }
    return;
  }

  if (sheetClick(e)) return;

  // Sélection multiple : Ctrl/Maj+clic, case de la carte, ou tout clic sur une carte tant qu'une sélection existe.
  if (bulkClick(e)) return;
  const scard = e.target.closest('#list .note, #list .task');
  if (scard && !e.target.closest('a, .wlink') && (e.target.closest('.selbox') || e.ctrlKey || e.metaKey || e.shiftKey || hasSelection())) { e.preventDefault(); selectClick(scard, e); return; }

  const dk = e.target.closest('[data-dock]');
  if (dk) { setSetting('dock', dk.dataset.dock); return; }

  const a = e.target.closest('[data-act]');
  if (!a) return;
  const id = a.dataset.id, v = a.dataset.v;
  switch (a.dataset.act) {
    case 'tab': ui.tab = a.dataset.tab; ui.tag = null; store.emit(); break;
    case 'quick-type': ui.quickType = ui.quickType === 'note' ? 'task' : 'note'; store.emit(); $('#quick').focus(); break;
    case 'more-notes': ui.limit.notes += 100; store.emit(); break;
    case 'more-tasks': ui.limit.tasks += 200; store.emit(); break;
    case 'expand-note': e.stopPropagation(); if (!ui.expanded.delete(id)) ui.expanded.add(id); store.emit(); break;
    case 'expand-tasks': ui.allExpanded = !ui.allExpanded; store.emit(); break;
    case 'view': ui.view = v; store.emit(); break;
    case 'card-menu': { e.stopPropagation(); const r = a.getBoundingClientRect(); openCtx(a.closest('.note, .task'), r.right, r.bottom + 4); break; }
    case 'late-today': lateToToday(); break;
    case 'board-col': ui.boardCol = a.dataset.col; store.emit(); break;
    case 'smart': ui.smart = v; store.emit(); break;
    case 'project': ui.project = v; store.emit(); break;
    case 'project-new': openSheet({ type: 'project' }); break;
    case 'project-edit': openSheet({ type: 'project', id }); break;
    case 'archive': ui.archive = v === '1'; ui.tag = null; store.emit(); break;
    case 'tag': ui.tag = v || null; store.emit(); break;
    case 'open-note': openSheet({ type: 'note', id }); break;
    case 'open-link': e.preventDefault(); e.stopPropagation(); openLink(id, a.dataset.title); break;
    case 'open-task': openSheet({ type: 'task', id }); break;
    case 'toggle-task': e.stopPropagation(); store.record(tr('Terminer / rouvrir'), st => { const t = st.tasks.find(x => x.id === id); if (!t) return; if (t.status !== 'done') markDone(id); setStatus(t, t.status === 'done' ? 'todo' : 'done'); }); break;
    case 'start-task': e.stopPropagation(); store.record(tr('Démarrer'), st => { const t = st.tasks.find(x => x.id === id); if (t) setStatus(t, 'doing'); }); break;
  }
});

/* Réglages : curseur de largeur */
document.addEventListener('input', e => {
  if (e.target.id === 'wRange') $('#wv').textContent = e.target.value;
  else if (e.target.id === 'setQ') setSearch(e.target.value);
});
document.addEventListener('change', e => {
  if (e.target.id === 'wRange') setSetting('width', Number(e.target.value));
  else if (e.target.id === 'sLang') { setSetting('lang', e.target.value); refreshSettings('#sLang'); }
  else if (e.target.id === 'expFiles') { ui.exportFiles = e.target.checked; refreshSettings('#expFiles'); }
});

// Poignée du bord intérieur (panneau ancré) : la largeur est calculée par le processus principal à partir du curseur.
(() => {
  const g = $('#grip');
  if (!g || !api.grip) return;
  let on = false, raf = 0;
  const stop = () => { if (!on) return; on = false; cancelAnimationFrame(raf); g.classList.toggle('active', false); api.grip('end'); };
  g.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    g.setPointerCapture(e.pointerId);
    on = true; g.classList.toggle('active', true); api.grip('start');
  });
  g.addEventListener('pointermove', () => { if (on && !raf) raf = requestAnimationFrame(() => { raf = 0; if (on) api.grip('move'); }); });
  g.addEventListener('pointerup', stop);
  g.addEventListener('lostpointercapture', stop);
})();
// bandes horizontales sans barre de défilement (puces de filtre, onglets des paramètres en panneau étroit) :
// la molette verticale les fait défiler, sinon les dernières puces restent inatteignables à la souris
document.addEventListener('wheel', e => {
  const strip = e.target.closest?.('.chips, .snav');
  if (!strip || e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  if (strip.scrollWidth <= strip.clientWidth || getComputedStyle(strip).flexDirection !== 'row') return;
  strip.scrollLeft += e.deltaY;
  e.preventDefault();
}, { passive: false });
// Maj+clic sur une carte : pas de sélection de texte (la plage de cartes est gérée au clic).
document.addEventListener('mousedown', e => { if (e.shiftKey && e.target.closest?.('#list .note, #list .task')) e.preventDefault(); });

/* ---------- Glisser-déposer (notes, tâches, Kanban ; fichiers déposés sur le panneau) ---------- */
initReorder();
initFileDrop(api);

/* ---------- Clavier (table unique : core/keys.js, aussi affichée dans les paramètres) ---------- */
const editable = el => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
const inSettings = () => !!ui.sheet && ui.sheet.type === 'settings';
const KEY_ACTIONS = {
  undo: e => (editable(e.target) ? false : undoAction()),
  redo: e => (editable(e.target) ? false : redoAction()),
  close: () => {
    if (!ui.sheet && hasSelection()) return clearSelection(); // Échap vide d'abord la sélection
    if (inSettings() && document.activeElement?.id === 'setQ' && ui.settingsQ) return setSearch(''); // Échap vide d'abord la recherche
    if (ui.sheet) closeSheet();
    else if (panelMenuOpen()) panelMenu(false);
    else if (ui.q || ui.searchOpen) showSearch(false);
    else return false;
  },
  'close-save': () => (ui.sheet ? saveSheet() : false),
  'fmt-bold': e => formatKey(e, 'bold'), 'fmt-italic': e => formatKey(e, 'italic'), 'fmt-underline': e => formatKey(e, 'underline'),
  'fmt-strike': e => formatKey(e, 'strike'), 'fmt-highlight': e => formatKey(e, 'highlight'),
  search: () => {
    if (inSettings()) { $('#setQ')?.focus(); $('#setQ')?.select(); return; }
    if (ui.sheet) return false;
    showSearch(true);
  },
  new: () => (ui.sheet ? false : $('#btnAdd').click()),
  settings: () => $('#btnSettings').click(),
  'tab-all': () => setTab('all'), 'tab-notes': () => setTab('notes'), 'tab-tasks': () => setTab('tasks'),
  open: e => (e.target.matches?.('.note, .task') ? e.target.click() : false),
  archive: e => archiveCard(e.target),
  palette: () => { if (ui.hkRec) return false; openPalette(); },
  select: e => (e.target.matches?.('#list .note, #list .task') && !ui.sheet ? toggleCard(e.target) : false),
  pin: e => pinCard(e.target),
  preview: () => (ui.sheet ? togglePreview() : false)
};
/** Touche E sur une carte : archive (ou désarchive dans l'archive) ; le focus passe à la carte voisine. */
let focusAfter = null;
function archiveCard(card) {
  if (!card.matches?.('#list .note, #list .task') || ui.sheet) return false;
  const kind = card.dataset.kind, id = card.dataset.id;
  if (selected(kind, id) && ui.sel.ids.length > 1) return runBulk('archive'); // carte sélectionnée : toute la sélection
  const item = store.get()[kind === 'note' ? 'notes' : 'tasks'].find(x => x.id === id);
  if (!item) return false;
  const cards = $$(`#list .${kind}`), i = cards.indexOf(card), next = cards[i + 1] || cards[i - 1];
  focusAfter = next ? `#list .${kind}[data-id="${next.dataset.id}"]` : null;
  archiveItems(kind, [id], !item.archived);
}
/** Touche P sur une carte : épingle / désépingle la note ou la tâche (annulable). */
function pinCard(card) {
  if (!card.matches?.('#list .note, #list .task') || ui.sheet) return false;
  const kind = card.dataset.kind, item = store.get()[kind === 'note' ? 'notes' : 'tasks'].find(x => x.id === card.dataset.id);
  if (!item) return false;
  const on = !item.pinned, key = `#list .${kind}[data-id="${item.id}"]`;
  const e = store.record(on ? tr('Épingler') : tr('Désépingler'), st => { const x = st[kind === 'note' ? 'notes' : 'tasks'].find(y => y.id === item.id); if (x) { x.pinned = on; x.updated = now(); } });
  if (!e) return true;
  focusAfter = key; // le focus reste sur la carte après le nouveau rendu
  toast.show(on ? tr('Épinglée en haut de la liste') : tr('Désépinglée'), { undo: e });
}
function setTab(t) { if (ui.sheet) return false; ui.tab = t; ui.tag = null; store.emit(); }
document.addEventListener('keydown', e => {
  if (hotkeyKey(e)) return;
  if (paletteKey(e)) return;
  const keymap = store.get()?.settings.keymap; // raccourcis personnalisés
  if (paletteOpen()) { if (shortcutFor(e, keymap) === 'palette') { e.preventDefault(); closePalette(); } return; } // seule la saisie passe
  if (bulkTagKey(e)) return;
  trapTab(e);
  const id = shortcutFor(e, keymap);
  if ((id === 'move-up' || id === 'move-down') && moveByKeyboard(e, id === 'move-up' ? -1 : 1)) return;
  if (settingsNavKey(e)) return;
  if (!id || !KEY_ACTIONS[id]) return;
  if (KEY_ACTIONS[id](e) !== false) e.preventDefault();
});

/* ---------- Palette de commandes (Ctrl+K) : actions de core/commands.js ---------- */
const showView = patch => { if (ui.sheet) closeSheet(); Object.assign(ui, { tag: null }, patch); store.emit(); };
const COMMAND_ACTIONS = {
  'new-note': () => { if (ui.sheet) closeSheet(); newNote(true); },
  'new-task': () => { if (ui.sheet) closeSheet(); newTask(); },
  search: () => { if (ui.sheet) closeSheet(); showSearch(true); },
  'tab-all': () => showView({ tab: 'all' }), 'tab-notes': () => showView({ tab: 'notes' }), 'tab-tasks': () => showView({ tab: 'tasks' }),
  'notes-archive': () => showView({ tab: 'notes', archive: true }),
  'tasks-archive': () => showView({ tab: 'tasks', view: 'list', smart: 'archived' }),
  'tasks-today': () => showView({ tab: 'tasks', view: 'list', smart: 'today' }),
  board: () => showView({ tab: 'tasks', view: ui.tab === 'tasks' && ui.view === 'board' ? 'list' : 'board' }),
  agenda: () => showView({ tab: 'tasks', view: ui.tab === 'tasks' && ui.view === 'agenda' ? 'list' : 'agenda' }),
  undo: () => undoAction(), redo: () => redoAction(),
  trash: () => { if (ui.sheet) closeSheet(); openSheet({ type: 'trash' }); },
  templates: () => { if (ui.sheet) closeSheet(); openSheet({ type: 'templates' }); },
  'theme-light': () => setSetting('theme', 'light'), 'theme-dark': () => setSetting('theme', 'dark'), 'theme-system': () => setSetting('theme', 'system'),
  'dock-left': () => setSetting('dock', 'left'), 'dock-right': () => setSetting('dock', 'right'), 'dock-float': () => setSetting('dock', 'float'),
  'next-display': async () => { if (!api.nextDisplay || !(await api.nextDisplay())) toast.show(tr('Un seul écran détecté')); },
  'on-top': () => { const on = !store.get().settings.alwaysOnTop; setSetting('alwaysOnTop', on); toast.show(on ? tr('Toujours au premier plan') : tr('Premier plan désactivé')); },
  sync: () => { if (!gStatus.connected) return toast.show(tr('Google n’est pas connecté : Paramètres → Google')); toast.show(tr('Synchronisation…')); syncNow(); },
  export: () => openSettingsAt('data'),
  'import-files': () => { if (ui.sheet) closeSheet(); pickFiles(api); },
  hide: () => api.hide(),
  settings: () => { if (ui.sheet) closeSheet(); $('#btnSettings').click(); }
};
function openSettingsAt(cat) {
  if (ui.sheet) closeSheet();
  $('#btnSettings').click();
  setCat(cat);
}
initPalette(r => {
  if (r.type === 'open') { if (ui.sheet) closeSheet(); openSheet({ type: r.kind, id: r.id }); return; }
  if (r.id.startsWith('settings:')) return openSettingsAt(r.id.slice(9));
  try { COMMAND_ACTIONS[r.id]?.(); } catch (e) { toast.show(tr('Action impossible : {erreur}', { erreur: cleanErr(e) })); }
});

/* ---------- Contrôles statiques ---------- */
$('#btnPin').onclick = () => setSetting('alwaysOnTop', !store.get().settings.alwaysOnTop);
initAddMenu({
  note: () => { if (ui.sheet) closeSheet(); newNote(true); },
  task: () => { if (ui.sheet) closeSheet(); newTask(); },
  tpl: () => openSheet({ type: 'templates' }),
});
/** Recherche : champ caché tant qu'il ne sert pas (loupe ou Ctrl+F) ; le refermer efface la recherche. */
function showSearch(on) {
  ui.searchOpen = on;
  if (!on) { clearTimeout(searchT); $('#search').value = ''; ui.q = ''; }
  render(store.get());
  if (on) { $('#search').focus(); $('#search').select(); } else if (document.activeElement === document.body) $('#btnSearch').focus();
}
$('#btnSearch').onclick = () => showSearch($('#searchrow').hidden);

/* Menu « ⋯ » du panneau : position, premier plan, modèles, corbeille, paramètres. */
const panelMenuOpen = () => !$('#panelMenu').hidden;
const panelOutside = e => { if (!e.target.closest('#panelMenu, #btnPanel')) panelMenu(false, false); };
function panelMenu(on, focus = true) {
  $('#panelMenu').hidden = !on;
  $('#btnPanel').setAttribute('aria-expanded', String(on));
  document[on ? 'addEventListener' : 'removeEventListener']('pointerdown', panelOutside, true);
  if (focus) (on ? $('#panelMenu button') : $('#btnPanel')).focus();
}
$('#btnPanel').onclick = () => panelMenu(!panelMenuOpen());
$('#panelMenu').addEventListener('keydown', e => {
  const mv = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!mv) return;
  const b = $$('#panelMenu button'), i = b.indexOf(document.activeElement);
  b[(i + mv + b.length) % b.length].focus(); e.preventDefault(); e.stopPropagation();
});
const fromPanel = type => () => { panelMenu(false, false); if (ui.sheet) closeSheet(); openSheet({ type }); };
$('#menuTpl').onclick = fromPanel('templates');
$('#menuTrash').onclick = fromPanel('trash');
initCtx({
  open: (kind, id, panel) => { openSheet({ type: kind, id, ...(panel ? { panel } : {}) }); if (panel) $(`#sheet [data-panel="${panel}"] input`)?.focus(); },
  create: k => (k === 'note' ? newNote(true) : k === 'task' ? newTask() : openSheet({ type: 'templates' }))
});
$('#btnSettings').onclick = () => { panelMenu(false, false); ui.settingsQ = ''; ui.hkRec = null; openSheet({ type: 'settings' }); loadDataInfo(); };
$('#btnHide').onclick = () => api.hide();
$('#btnAdd').onclick = () => {
  if ($('#quick').value.trim()) return quickAdd(true);
  const kind = ui.tab === 'notes' ? 'note' : ui.tab === 'tasks' ? 'task' : ui.quickType;
  if (kind === 'note') newNote(true); else newTask();
};
$('#quick').onkeydown = e => { if (e.key === 'Enter') { quickAdd(e.shiftKey); quickHint(); } };
$('#quick').oninput = () => quickHint(); // ce qui sera créé, en puces au-dessus du champ
let searchT;
$('#search').oninput = e => { clearTimeout(searchT); searchT = setTimeout(() => { ui.q = e.target.value.trim(); store.emit(); }, 80); };

/* ---------- Robustesse ---------- */
window.addEventListener('error', e => { console.error('Erreur renderer:', e.message, e.filename, e.lineno); toast.show(tr('Erreur inattendue (voir le journal)')); });
window.addEventListener('unhandledrejection', e => { console.error('Promesse rejetée:', e.reason && (e.reason.stack || e.reason.message || e.reason)); });
window.addEventListener('pagehide', () => { store.flush(); });
api.onFlush(async () => { if (ui.sheet && ui.sheet.pw) persistVault(ui.sheet); await flushVault(); await store.flush(); api.flushed(); });
// Ajout rapide venu du main : { kind: 'note' | 'task' } ouvre un nouvel élément (menu de la zone de notification) ;
// sinon (raccourci global, valeur inattendue) : focus sur le champ d'ajout.
api.onQuick(p => {
  const kind = p && typeof p === 'object' && (p.kind === 'note' || p.kind === 'task') ? p.kind : null;
  if (paletteOpen()) closePalette({ restore: false });
  if (ui.sheet) closeSheet();
  if (kind === 'note') newNote(true);
  else if (kind === 'task') newTask();
  else $('#quick').focus();
});
api.onSettings(p => { store.mutate(st => { Object.assign(st.settings, p); }); applyAppearance(); });

store.onStatus(s => {
  if (s.kind === 'error') setBanner('save', { kind: 'error', text: tr('Sauvegarde impossible : {erreur}. Nouvel essai automatique…', { erreur: s.message }), actions: [{ id: 'retry', label: tr('Réessayer') }] });
  else if (s.kind === 'saved') setBanner('save', null);
  else if (s.kind === 'readonly') toast.show(tr('Mode lecture seule : modifications désactivées'));
});

function onUpdate(u) {
  setContext({ update: u });
  if (u.state === 'ready') setBanner('update', { kind: 'update', text: tr('Mise à jour {version} prête.', { version: u.version }), actions: [{ id: 'restart', label: tr('Redémarrer et installer') }], dismiss: true });
  else setBanner('update', null);
  if (ui.sheet && ui.sheet.type === 'settings') {
    if (u.state === 'ready' || u.state === 'idle') refreshSettings();
    else { const l = $('#updLine'); if (l) l.innerHTML = updateLine(u); }
  }
}

/* ---------- Langue ---------- */
// Textes fixes de index.html (titres, étiquettes, textes data-i18n) : le français d'origine est gardé pour retraduire.
const ORIG = new Map();
function translateStatic() {
  if (!ORIG.size) {
    for (const el of $$('[title], [placeholder], [aria-label], [data-i18n]')) {
      const text = el.hasAttribute('data-i18n') ? el.firstChild : null;
      ORIG.set(el, { title: el.getAttribute('title'), placeholder: el.getAttribute('placeholder'), aria: el.getAttribute('aria-label'), text: text && text.nodeType === 3 ? text.nodeValue : null });
    }
  }
  document.documentElement.lang = getLang();
  for (const [el, o] of ORIG) {
    if (o.title) el.title = tr(o.title);
    if (o.placeholder) el.placeholder = tr(o.placeholder);
    if (o.aria) el.setAttribute('aria-label', tr(o.aria));
    else if (o.title && el.hasAttribute('aria-label')) el.setAttribute('aria-label', tr(o.title)); // posée par labelize
    if (o.text !== null) el.firstChild.nodeValue = o.text.replace(o.text.trim(), tr(o.text.trim()));
  }
  $('#search').title = tr('Recherche : {aide}', { aide: searchHelp() });
}
/** Langue changée dans les paramètres : textes fixes, liste, fiche ouverte, post-it et processus principal. */
function applyLang() {
  setLang(store.get().settings.lang);
  translateStatic();
  api.syncSettings({ lang: getLang() });
  syncStickies();
  store.emit();
}

/* ---------- Démarrage ---------- */
async function boot() {
  $('#dockSeg [data-dock=left]').innerHTML = ico('dockL');
  $('#dockSeg [data-dock=float]').innerHTML = ico('float');
  $('#dockSeg [data-dock=right]').innerHTML = ico('dockR');
  for (const [id, i] of [['btnPin', 'pin'], ['menuTpl', 'tpl'], ['menuTrash', 'trash'], ['btnSettings', 'gear']]) $(`#${id}`).insertAdjacentHTML('afterbegin', ico(i));
  $('#btnSearch').innerHTML = ico('search');
  $('#btnPanel').innerHTML = ico('more');
  $('#btnHide').innerHTML = ico('hide');
  $('#btnAdd').innerHTML = ico('plus');
  $('.sicon').innerHTML = ico('search');

  try { ui.settingsCat = validCat(localStorage.getItem(CAT_STORE)); } catch { /* première catégorie */ }
  const [info, appInfo] = await Promise.all([store.load(), api.info().catch(() => null)]); // store.load choisit aussi la langue
  translateStatic();
  await refreshGoogle();
  if (appInfo) setContext({ info: appInfo });
  if (info.newer) setBanner('readonly', { kind: 'error', text: tr('Ces données viennent d’une version plus récente de NoteDock (format v{n}). Mode lecture seule : mettez l’application à jour.', { n: info.newer }) });
  else if (info.unreadable && info.error) setBanner('readonly', { kind: 'error', text: tr('Fichier de données inaccessible (un antivirus ou un logiciel de synchronisation le bloque peut-être). Lecture seule pour ne rien écraser : quittez NoteDock depuis l’icône de notification, puis relancez-le.') });
  else if (info.unreadable) setBanner('readonly', { kind: 'error', text: tr('Données illisibles : mode lecture seule pour ne rien écraser. Voir le dossier de données.') });
  else if (info.recovered) setBanner('info', { kind: 'warn', text: tr('Le fichier de données était corrompu : la dernière sauvegarde a été restaurée (l’ancien fichier est conservé).'), dismiss: true });

  applyAppearance();
  applyWin();
  api.syncSettings({ autoUpdate: store.get().settings.autoUpdate, lang: getLang() });
  applyHotkeys(); // état réel des raccourcis globaux (un autre logiciel a pu les prendre)
  store.onRender(render);
  store.onRender(() => { dropGoneSheet(); }); // fiche dont l'élément a été supprimé ailleurs (synchro, post-it)
  store.onRender(() => { if (focusAfter) { $(focusAfter)?.focus(); focusAfter = null; } }); // après la touche E
  render(store.get());
  initStickies(api, {
    // « Ouvrir dans NoteDock » depuis un post-it
    onFocus: id => { if (ui.sheet) closeSheet(); openSheet({ type: 'note', id }); },
    // Note modifiée dans son post-it pendant que sa fiche est ouverte : on met à jour les champs non actifs.
    onEdit: (id, n) => {
      const s = ui.sheet;
      if (!s || s.type !== 'note' || s.id !== id || n.locked) return;
      const t = $('#sheet .s-title'), b = $('#sheet .s-body');
      if (t && document.activeElement !== t && t.value !== n.title) t.value = n.title;
      if (b && document.activeElement !== b && b.value !== n.body) b.value = n.body;
    }
  });
  labelize(document);
  api.onUpdate(onUpdate);
  api.updateStatus().then(onUpdate).catch(() => {});
  document.documentElement.dataset.ready = '1';
  setTimeout(syncNow, 4000);
  setTimeout(checkReminders, 8000);
  setTimeout(checkTaskReminders, 3000);
  purgeTrash();
  setTimeout(gcAttachments, 20000);
}
boot();
