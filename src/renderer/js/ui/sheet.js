import { esc, now, uid, errMsg as cleanErr } from '../core/util.js';
import { setArchived, archiveLabels } from '../core/archive.js';
import { ymd, addDays, dueInfo } from '../core/dates.js';
import { parseTags } from '../core/quick.js';
import { COLORS } from '../core/schema.js';
import { setTaskStatus, repeatLabel, cleanRepeat } from '../core/repeat.js';
import { toTrash, restore, daysLeft } from '../core/trash.js';
import { attachHtml, wireAttach, hydrateThumbs } from './attach.js';
import { snapshot, versions, restoreVersion } from '../core/history.js';
import { BUILTIN, instantiate, fromNote, fromTask, templateName } from '../core/templates.js';
import { toLocalInput, fromLocalInput, setReminder, snoozeAt } from '../core/remindat.js';
import * as store from '../store.js';
import { ico } from './icons.js';
import { $, $$, labelize, focusables, focusKey } from './dom.js';
import { ui, STATUS_LABELS, PRIO_LABELS } from './ui.js';
import { settingsHtml } from './settings.js';
import { toast } from './toast.js';
import { listKeys, applyFormat } from './textedit.js';
import { wireLinkComplete } from './linkcomplete.js';
import { TEXT_COLORS, HL_COLORS } from '../core/format.js';
import { keysFor, shortcutById, displayCombo } from '../core/keys.js';
import { accentLabel } from '../core/settingsmeta.js';
import { titleFromText as taskTitleFrom, renderBody, toggleLine, plainText, CHECKBOX } from '../core/markdown.js';
import { resolveSubDates } from '../core/subtasks.js';
import { taskVisible } from '../core/filters.js';
import { detach } from './stickies.js';
import { render } from './views.js';
import { sheetGone } from '../core/guards.js';
import { newPasswordError, passwordChangeError } from '../core/vaultpw.js';
import { outLinks, backlinks, retitleLinks } from '../core/links.js';
import { t as tr, tn, tk, locale } from '../i18n/index.js'; // « t » désigne une tâche dans ce fichier

let draftColor = 'blue';
let contactSearch = async () => { throw new Error(tr('Recherche de contacts indisponible')); };
/** Injecté par main.js : (texte) -> Promise<[{id,name,email,phone,org}]>. */
export const setContactSearch = fn => { contactSearch = fn; };
let lastFocus = null; // sélecteur de l'élément qui avait le focus avant l'ouverture

const getNote = id => store.get().notes.find(n => n.id === id);
const getTask = id => store.get().tasks.find(t => t.id === id);
const getProj = id => store.get().projects.find(p => p.id === id);

export function openSheet(s) {
  lastFocus = focusKey(document.activeElement);
  if (s.type === 'note') { const n = getNote(s.id); if (n && !n.locked) s.base = { title: n.title, body: n.body }; }
  if (s.type === 'settings') ui.settingsHome = true; // panneau étroit : on arrive sur la liste des catégories
  ui.sheet = s;
  renderSheet();
}

/** Note renommée : les [[liens]] qui visaient l'ancien titre suivent (annulable). */
function followLinks(id, oldTitle) {
  const n = getNote(id);
  if (!n) return;
  const changes = retitleLinks(store.get(), id, oldTitle, n.title);
  if (!changes.length) return;
  const e = store.record(tr('Mettre à jour les liens'), st => {
    for (const c of changes) {
      const o = (c.kind === 'note' ? st.notes : st.tasks).find(x => x.id === c.id);
      if (!o) continue;
      if (c.kind === 'note') o.body = c.text; else o.desc = c.text;
      o.updated = now();
    }
  });
  if (e) toast.show(tn(changes.length, 'Liens vers « {titre} » mis à jour ({n} élément)', 'Liens vers « {titre} » mis à jour ({n} éléments)', { titre: oldTitle }), { undo: e });
}

/** Instantané « avant édition » de la note si elle a changé pendant cette ouverture. */
function commitHistory(s) {
  if (!s || s.type !== 'note' || !s.base) return;
  const n = getNote(s.id);
  if (n && (n.title !== s.base.title || n.body !== s.base.body)) store.mutate(st => { snapshot(st, n.id, s.base); });
  s.base = null;
}

export function closeSheet() {
  const s = ui.sheet;
  if (!s) return;
  if (s.type === 'task') addStep(); // étape tapée mais pas encore validée
  const oldTitle = s.type === 'note' && s.base ? s.base.title : null; // avant commitHistory (qui l'efface)
  commitHistory(s);
  if (s.pw) persistVault(s);
  clearVault(s);
  // Une note/tâche laissée vide est supprimée silencieusement.
  if (s.type === 'note') { const n = getNote(s.id); if (n && !n.title.trim() && !n.body.trim()) store.mutate(st => { st.notes = st.notes.filter(x => x !== n); }); }
  if (oldTitle !== null) followLinks(s.id, oldTitle);
  let hidden = false;
  if (s.type === 'task') {
    const t = getTask(s.id);
    // Sous-tâches « @dem », « @+3 » : date figée maintenant (sinon elle glisserait chaque jour).
    if (t) { const d = resolveSubDates(t.desc); if (d !== t.desc) store.mutate(() => { t.desc = d; t.updated = now(); }); }
    if (t && !t.title.trim()) {
      // Sans titre : la première ligne de la description en tient lieu (avant : tâche supprimée, description perdue).
      const line = taskTitleFrom(t.desc);
      if (line) store.mutate(() => { t.title = line; t.updated = now(); });
      else if (!t.files?.length && !t.contact) store.mutate(st => { st.tasks = st.tasks.filter(x => x !== t); });
    }
    const kept = getTask(s.id);
    hidden = !!kept && !!s.fresh && !taskVisible(kept, ui); // s.fresh : fiche ouverte sur une tâche qu'on vient de créer
  }
  ui.sheet = null;
  renderSheet();
  render(store.get()); // rendu immédiat pour pouvoir rendre le focus à l'élément d'origine
  if (lastFocus) $(lastFocus)?.focus();
  // Nouvelle tâche cachée par le filtre en cours (« Aujourd'hui » sans échéance…) : elle est bien enregistrée, on le dit.
  if (hidden) toast.show(tr('Tâche enregistrée, masquée par le filtre en cours'), { actions: [['show-task', 'Afficher']] });
}

/** Bouton « Enregistrer » (et Ctrl+Entrée) : ferme la fiche ; un élément vide est signalé au lieu d'être jeté sans un mot. */
export function saveSheet() {
  const s = ui.sheet;
  if (!s) return false;
  if (s.type === 'task') {
    const t = getTask(s.id);
    if (t && !t.title.trim() && !taskTitleFrom(t.desc)) { toast.show(tr('Donne un titre à la tâche pour l’enregistrer')); $('#sheet .s-title')?.focus(); return true; }
  } else if (s.type === 'note') {
    const n = getNote(s.id);
    if (n && !n.locked && !n.title.trim() && !n.body.trim()) { toast.show(tr('La note est vide : écris un titre ou du texte')); $('#sheet .s-title')?.focus(); return true; }
  } else if (s.type === 'project') return saveProject();
  closeSheet();
  return true;
}

export function renderSheet() {
  const el = $('#sheet'), s = ui.sheet;
  if (!s) { el.hidden = true; el.innerHTML = ''; return; }
  const st = store.get();
  let html;
  if (s.type === 'note') html = noteSheet(getNote(s.id), s);
  else if (s.type === 'task') html = taskSheet(st, getTask(s.id));
  else if (s.type === 'settings') html = settingsHtml(st);
  else if (s.type === 'trash') html = trashSheet(st);
  else if (s.type === 'templates') html = templatesSheet(st);
  else if (s.type === 'history') html = historySheet(st, getNote(s.id));
  else html = projectSheet(s.id ? getProj(s.id) : null);
  const same = !el.hidden && el.dataset.key === `${s.type}:${s.id || ''}`;
  el.dataset.key = `${s.type}:${s.id || ''}`;
  el.innerHTML = `<div class="backdrop" data-sa="close"></div>${html}`;
  el.hidden = false;
  if (same) $('.sheet', el).classList.add('still');
  labelize(el);
  wire();
  if (s.preview && $('.s-preview', el)) { paintPreview(); return; } // aperçu gardé après un nouveau rendu de la fiche
  const first = $('.s-title', el) || $('#pName', el);
  if (first && !first.value) first.focus(); else $('.sheet', el).focus();
}

/** Garde le focus clavier dans la fiche ouverte. */
export function trapTab(e) {
  if (e.key !== 'Tab' || !ui.sheet) return;
  const f = focusables($('#sheet .sheet'));
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && (document.activeElement === first || document.activeElement.classList.contains('sheet'))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

/* ---------- gabarits ---------- */
const dots = cur => COLORS.map(c => `<button class="dot d-${c}${c === cur ? ' on' : ''}" data-color="${c}" title="${tr('Couleur : {nom}', { nom: accentLabel(c) })}" aria-pressed="${c === cur}"></button>`).join('');
/** Couleurs d'une note : carrés à coin plié, dans la teinte réelle de la note. */
const noteDots = cur => COLORS.map(c => `<button class="swatch c-${c}${c === cur ? ' on' : ''}" data-color="${c}" title="${tr('Couleur : {nom}', { nom: accentLabel(c) })}" aria-pressed="${c === cur}">${ico('check')}</button>`).join('');
const keyHint = id => { const k = keysFor(shortcutById(id), store.get().settings.keymap); return k.length ? ` (${displayCombo(k[0])})` : ''; };
const fmtBtn = (kind, label, glyph) => `<button class="ib fmt" data-fmt="${kind}" title="${label}${keyHint(`fmt-${kind}`)}" aria-label="${label}">${glyph}</button>`;
// Noms des couleurs de mise en forme (les marqueurs {rouge}…{/} du texte restent en français : c'est le format des données).
const COLOR_NAMES = { rouge: tk('Rouge'), orange: tk('Orange'), vert: tk('Vert'), bleu: tk('Bleu'), violet: tk('Violet'), gris: tk('Gris'), jaune: tk('Jaune'), rose: tk('Rose') };
const swatches = (kind, colors, label) => `<div class="s-swatches" data-pal="${kind}" role="group" aria-label="${label}" hidden>${colors.map(c => `<button class="sw ${kind === 'color' ? 'tc' : 'hl'}-${c}" data-fmt="${kind}" data-c="${c}" title="${tr(COLOR_NAMES[c])}" aria-label="${label} : ${tr(COLOR_NAMES[c]).toLowerCase()}">${kind === 'color' ? 'A' : ''}</button>`).join('')}${kind === 'color' ? `<button class="sw none" data-fmt="color" data-c="" title="${tr('Couleur normale')}" aria-label="${tr('Retirer la couleur')}">✕</button>` : ''}</div>`;
const tools = () => `<div class="s-tools" role="toolbar" aria-label="${tr('Mise en forme')}">
  ${fmtBtn('bold', tr('Gras'), '<b>B</b>')}${fmtBtn('italic', tr('Italique'), '<i>I</i>')}${fmtBtn('underline', tr('Souligné'), '<u>U</u>')}${fmtBtn('strike', tr('Barré'), '<s>S</s>')}
  <span class="split"><button class="ib fmt" data-fmt="highlight" title="${tr('Surligner')}${keyHint('fmt-highlight')}" aria-label="${tr('Surligner')}"><span class="hlg">ab</span></button><button class="ib caret" data-pal-open="highlight" title="${tr('Couleur du surlignage')}" aria-label="${tr('Couleur du surlignage')}" aria-expanded="false">▾</button></span>
  <button class="ib fmt" data-pal-open="color" title="${tr('Couleur du texte')}" aria-label="${tr('Couleur du texte')}" aria-expanded="false"><span class="tcg">A</span></button>
  <span class="sep" aria-hidden="true"></span>
  <button class="ib" data-ins="check" title="${tr('Case à cocher')}">${ico('checksq')}</button>
  <button class="ib" data-ins="bullet" title="${tr('Puce')}">${ico('bullet')}</button>
  <button class="ib" data-ins="head" title="${tr('Titre')}">${ico('head')}</button>
  <button class="ib" data-ins="num" title="${tr('Liste numérotée')}">${ico('olist')}</button>
  <button class="ib" data-ins="quote" title="${tr('Citation')}">${ico('quote')}</button>
  <button class="ib" data-ins="code" title="${tr('Bloc de code')}">${ico('code')}</button>
</div>
  ${swatches('highlight', HL_COLORS, tr('Surligner'))}${swatches('color', TEXT_COLORS, tr('Couleur du texte'))}`;
/** Pied de fiche : l'enregistrement est automatique, le bouton ferme en vérifiant qu'il y a de quoi garder. */
/** Aperçu mis en forme du texte (bouton œil, Ctrl+E) : cases cochables ; un clic ailleurs revient à l'édition. */
const preview = () => `<div class="s-preview body" role="region" aria-label="${tr('Aperçu (cliquer pour modifier)')}" tabindex="0" hidden></div>`;
const saveRow = (lead = '') => `<div class="row s-save">${lead}<button class="ib pvbtn" data-sa="preview" title="${tr('Aperçu mis en forme')}${keyHint('preview')}" aria-label="${tr('Aperçu mis en forme')}" aria-pressed="false">${ico('eye')}</button><span class="note-line grow">${tr('Enregistré automatiquement')}</span><button class="btn primary" data-sa="save" title="${tr('Enregistrer et fermer')}${keyHint('close-save')}">${tr('Enregistrer')}</button></div>`;

const contactHtml = o => (o && o.contact
  ? `<div class="contact"><span class="cinfo"><b>👤 ${esc(o.contact.name)}</b>${o.contact.org ? ` · ${esc(o.contact.org)}` : ''}<small>${esc([o.contact.email, o.contact.phone].filter(Boolean).join(' · '))}</small></span><button class="ib" data-c="unlink" title="${tr('Retirer le contact')}" aria-label="${tr('Retirer le contact')}">${ico('x')}</button></div>`
  : `<button class="btn" data-c="pick">${tr('＋ Lier un contact')}</button>`);
const pickerHtml = () => `<div class="row"><input class="s-in grow" id="cQ" autocomplete="off" spellcheck="false" placeholder="${tr('Nom, société, e-mail…')}" aria-label="${tr('Rechercher un contact')}"><button class="btn" data-c="cancel">${tr('Annuler')}</button></div><div id="cRes" class="cres" role="listbox" aria-live="polite"></div>`;

/* ---------- Notes verrouillées (chiffrement dans le processus principal ; le mot de passe ne vit que dans la fiche ouverte) ---------- */
let pendingVault = Promise.resolve();
/** Attendre les chiffrements en cours (appelé avant la fermeture de l'application). */
export const flushVault = () => pendingVault;
function clearVault(s) { clearTimeout(s.t); s.pw = null; s.plain = undefined; s.dirty = false; s.mode = null; }
export function persistVault(s) {
  if (!s.pw || !s.dirty) return;
  clearTimeout(s.t); s.dirty = false;
  const { pw, plain: text, id } = s;
  pendingVault = pendingVault.then(async () => {
    try {
      const blob = await window.api.vault.encrypt(pw, text);
      store.mutate(st => { const n = st.notes.find(x => x.id === id); if (n && n.locked) { n.body = blob; n.updated = now(); } });
    } catch (e) { s.dirty = true; toast.show(tr('Échec du chiffrement : modifications non enregistrées')); }
  });
}
const vaultErr = m => { const e = $('#vErr'); if (e) e.textContent = m; };

function vaultForm(n, s) {
  const top = `<div class="s-top">${dots(n.color)}<span class="grow"></span><button class="ib" data-sa="close" title="${tr('Fermer (Échap)')}">${ico('x')}</button></div>`;
  if (s.mode === 'lock') {
    return `<div class="sheet c-${n.color}" role="dialog" aria-modal="true" aria-label="${tr('Verrouiller la note')}" tabindex="-1">${top}
    <h3>${ico('lock')} ${tr('Verrouiller cette note')}</h3>
    <p class="note-line">${tr('Le contenu sera chiffré (AES-256-GCM, clé dérivée par scrypt) : illisible sur le disque, dans les sauvegardes et sur Google Drive. Le titre et les tags restent visibles. <b>Mot de passe oublié = note perdue</b> : il n’existe aucun moyen de la récupérer.')}</p>
    <input class="s-in" id="vPw" type="password" autocomplete="new-password" minlength="8" maxlength="256" placeholder="${tr('Mot de passe (8 caractères minimum)')}" aria-label="${tr('Mot de passe')}">
    <input class="s-in" id="vPw2" type="password" autocomplete="new-password" maxlength="256" placeholder="${tr('Confirmer le mot de passe')}" aria-label="${tr('Confirmer le mot de passe')}">
    <p class="note-line" id="vErr" role="alert"></p>
    <div class="row"><button class="btn" data-sa="lock-cancel">${tr('Annuler')}</button><span class="grow"></span><button class="btn primary" data-sa="lock-go">${tr('Verrouiller')}</button></div></div>`;
  }
  if (s.mode === 'repw') {
    return `<div class="sheet c-${n.color}" role="dialog" aria-modal="true" aria-label="${tr('Changer le mot de passe')}" tabindex="-1">${top}
    <h3>${ico('lock')} ${tr('Changer le mot de passe')}</h3>
    <p class="note-line">${tr('La note sera rechiffrée avec le nouveau mot de passe. <b>L’ancien ne l’ouvrira plus</b> (les sauvegardes déjà faites gardent l’ancien).')}</p>
    <input class="s-in" id="vPw" type="password" autocomplete="current-password" maxlength="256" placeholder="${tr('Mot de passe actuel')}" aria-label="${tr('Mot de passe actuel')}">
    <input class="s-in" id="vPw2" type="password" autocomplete="new-password" minlength="8" maxlength="256" placeholder="${tr('Nouveau mot de passe (8 caractères minimum)')}" aria-label="${tr('Nouveau mot de passe')}">
    <input class="s-in" id="vPw3" type="password" autocomplete="new-password" maxlength="256" placeholder="${tr('Confirmer le nouveau mot de passe')}" aria-label="${tr('Confirmer le nouveau mot de passe')}">
    <p class="note-line" id="vErr" role="alert"></p>
    <div class="row"><button class="btn" data-sa="repw-cancel">${tr('Annuler')}</button><span class="grow"></span><button class="btn primary" data-sa="repw-go">${tr('Changer')}</button></div></div>`;
  }
  return `<div class="sheet c-${n.color}" role="dialog" aria-modal="true" aria-label="${tr('Note verrouillée')}" tabindex="-1">${top}
    <h3>${ico('lock')} ${esc(n.title || tr('Note verrouillée'))}</h3>
    <p class="note-line">${tr('Cette note est chiffrée. Saisissez son mot de passe pour la lire.')}</p>
    <input class="s-in" id="vPw" type="password" autocomplete="off" maxlength="256" placeholder="${tr('Mot de passe')}" aria-label="${tr('Mot de passe')}">
    <p class="note-line" id="vErr" role="alert"></p>
    <div class="row"><span class="grow"></span><button class="btn primary" data-sa="unlock-go">${tr('Déverrouiller')}</button></div></div>`;
}

async function lockGo() {
  const s = ui.sheet, n = getNote(s.id), a = $('#vPw').value, b = $('#vPw2').value;
  if (n.files && n.files.length) return vaultErr(tr('Retirez d’abord les pièces jointes : elles ne seraient pas chiffrées.'));
  const bad = newPasswordError(a, b);
  if (bad) return vaultErr(bad);
  try {
    const body = n.body;
    const blob = await window.api.vault.encrypt(a, body);
    store.mutate(st => { const x = st.notes.find(y => y.id === s.id); if (!x) return; x.body = blob; x.locked = true; x.updated = now(); delete st.history[x.id]; });
    store.forgetUndo(s.id); // la pile d'annulation (mémoire) ne doit plus pouvoir réécrire le texte en clair
    s.base = null; clearVault(s); ui.sheet = null; renderSheet(); store.emit(); toast.show(tr('Note verrouillée'));
  } catch (e) { vaultErr(cleanErr(e)); }
}
/**
 * Changement du mot de passe d'une note ouverte : le mot de passe actuel est vérifié sur le contenu enregistré (après
 * les chiffrements en cours), puis le texte est rechiffré avec le nouveau (sel et IV neufs). L'ancien chiffré ne reste
 * pas dans la pile d'annulation.
 */
async function repwGo() {
  const s = ui.sheet, cur = $('#vPw').value, a = $('#vPw2').value, b = $('#vPw3').value;
  const bad = passwordChangeError(cur, a, b);
  if (bad) return vaultErr(bad);
  const btn = $('[data-sa="repw-go"]'); if (btn) btn.disabled = true;
  try {
    await pendingVault;
    const n = getNote(s.id);
    if (!n || !n.locked) throw new Error(tr('Note introuvable'));
    await window.api.vault.decrypt(cur, n.body); // « Mot de passe incorrect » sinon
    const text = s.plain;
    const blob = await window.api.vault.encrypt(a, text);
    if (ui.sheet !== s) return; // fiche fermée entre-temps : rien n'est changé
    store.mutate(st => { const x = st.notes.find(y => y.id === s.id); if (x && x.locked) { x.body = blob; x.updated = now(); } });
    store.forgetUndo(s.id);
    s.pw = a; s.dirty = false; s.mode = null;
    renderSheet(); toast.show(tr('Mot de passe changé'));
  } catch (e) {
    if (btn) btn.disabled = false;
    vaultErr(cleanErr(e)); $('#vPw')?.select();
  }
}
async function unlockGo() {
  const s = ui.sheet, pw = $('#vPw').value;
  if (!pw) return;
  try {
    await pendingVault; // note rouverte aussitôt fermée : sans attendre, l'ancien texte s'afficherait et écraserait la modification
    const n = getNote(s.id);
    if (!n || ui.sheet !== s) return;
    const plain = await window.api.vault.decrypt(pw, n.body);
    s.pw = pw; s.plain = plain; s.dirty = false; renderSheet();
  } catch (e) { vaultErr(cleanErr(e)); $('#vPw')?.select(); }
}

/** Rappel à une heure précise (notes et tâches) : champ date-heure + raccourcis. */
const remindRow = o => `<div class="row wrap s-rem"><input type="datetime-local" class="s-in grow" id="sRemind" value="${toLocalInput(o.remindAt)}" aria-label="${tr('Rappel à une heure précise')}" title="${tr('Rappel à une heure précise')}">
    <div class="segb"><button data-rem="1h" title="${tr('Dans 1 heure')}">+1 h</button><button data-rem="tomorrow" title="${tr('Demain 9 h')}">${tr('Dem. 9 h')}</button><button data-rem="x" title="${tr('Retirer le rappel')}" aria-label="${tr('Retirer le rappel')}">✕</button></div></div>`;

/**
 * Liens [[Titre]] de la note et rétroliens (notes qui pointent vers elle). Masqué s'il n'y a ni l'un ni l'autre.
 * Note verrouillée ouverte : ses liens sont lus dans le texte déchiffré (en mémoire seulement).
 */
function linksSection(n, text) {
  const notes = store.get().notes;
  const out = outLinks(notes, { ...n, locked: false, body: text || '' }), back = backlinks(notes, n);
  if (!out.length && !back.length) return '';
  const btn = (id, title, extra = '') => `<button type="button" class="wlink${id ? '' : ' missing'}" data-act="open-link"${id ? ` data-id="${esc(id)}"` : ''} data-title="${esc(title)}"${extra}>${esc(title)}</button>`;
  const row = (label, items) => (items.length ? `<div class="links"><span class="lk">${label}</span>${items.join('')}</div>` : '');
  return `<div class="lbl">${tr('Liens')}</div>
  ${row(tr('Vers'), out.map(l => btn(l.id, l.title, l.id ? '' : ` title="${tr('Note absente : cliquer pour la créer')}"`)))}
  ${row(tr('Depuis'), back.slice(0, 30).map(b => btn(b.id, b.title || tr('Note sans titre'))))}${back.length > 30 ? `<span class="lk">${tn(back.length - 30, '… et {n} autre', '… et {n} autres')}</span>` : ''}`;
}

/* ---------- fiche note / tâche : en-tête, puces de propriétés, menu « ⋯ » ---------- */
/** Puce d'une propriété : valeur si elle est renseignée, sinon son nom en discret ; un clic ouvre son panneau. */
const pchip = (id, icon, label, set, cls = '', name = '') => {
  const open = ui.sheet?.panel === id;
  return `<button type="button" class="pchip${set ? ' set' : ''}${cls ? ` ${cls}` : ''}${open ? ' open' : ''}" data-panel-open="${id}" aria-expanded="${open}" aria-controls="sp-${id}">${ico(icon)}${name ? `<span class="pn">${name}</span>` : ''}<span class="pv">${label}</span></button>`;
};
const panel = (id, label, inner, open) => `<div class="s-panel" id="sp-${id}" data-panel="${id}" role="group" aria-label="${label}"${open ? '' : ' hidden'}>${inner}</div>`;
const remindText = o => (Number.isFinite(o.remindAt) && !o.remindFired ? new Date(o.remindAt).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

function propChips(o, isNote) {
  const files = (o.files || []).length, rem = remindText(o), tags = o.tags.length ? o.tags.map(x => `#${esc(x)}`).join(' ') : '';
  const nm = (set, name) => (!isNote && set ? name : ''); // fiche tâche : ligne « nom … valeur »
  const common = [
    pchip('remind', 'bell', rem ? esc(rem) : tr('Rappel'), !!rem, '', nm(rem, tr('Rappel'))),
    ...(isNote ? [] : [pchip('repeat', 'repeat', o.repeat ? esc(repeatLabel(cleanRepeat(o.repeat))) : tr('Répétition'), !!o.repeat, '', nm(o.repeat, tr('Répétition')))]),
    pchip('tags', 'tag', tags || tr('Tags'), !!tags, '', nm(tags, tr('Tags'))),
    pchip('contact', 'user', o.contact ? esc(o.contact.name) : tr('Contact'), !!o.contact, '', nm(o.contact, tr('Contact'))),
    o.locked ? '' : pchip('files', 'clip', files ? String(files) : tr('Pièces jointes'), !!files, '', nm(files, tr('Pièces jointes')))
  ];
  if (isNote) return common.join('');
  const di = dueInfo(o.due), p = store.get().projects.find(x => x.id === o.project);
  // Tâche : échéance, priorité et projet toujours en lignes, comme ce qui est renseigné ; le reste en puces à ajouter.
  const isSet = h => h.startsWith('<button type="button" class="pchip set');
  return [
    pchip('due', 'cal', di ? di.label : '—', !!di, `main ${di ? di.cls : ''}`, tr('Échéance')),
    pchip('prio', o.prio ? `prio${o.prio}` : 'flag', o.prio ? tr(PRIO_LABELS[o.prio]) : '—', !!o.prio, 'main', tr('Priorité')),
    pchip('project', 'folder', p ? `<i class="pd d-${p.color}"></i>${esc(p.name)}` : tr('Boîte de réception'), !!p, 'main', tr('Projet')),
    ...common.filter(isSet), ...common.filter(h => !isSet(h))
  ].join('');
}
/** Redessine seulement les puces (la saisie en cours dans un panneau n'est pas interrompue). */
function refreshProps() {
  const s = ui.sheet, box = $('#sheet .s-props');
  if (!s || !box) return;
  const o = s.type === 'note' ? getNote(s.id) : getTask(s.id);
  if (o) box.innerHTML = propChips(o, s.type === 'note');
}
const filesOpen = o => !o.locked && (ui.sheet?.panel === 'files' || (o.files || []).length > 0);
/** Panneaux des propriétés communes (rappel, tags, contact, pièces jointes). */
const commonPanels = (o, isNote) => {
  const p = ui.sheet?.panel;
  return `${panel('remind', tr('Rappel'), remindRow(o), p === 'remind')}
  ${isNote ? '' : panel('repeat', tr('Répétition'), repeatHtml(o), p === 'repeat')}
  ${panel('tags', tr('Tags'), `<input class="s-tags" placeholder="${isNote ? tr('Tags : infra, urgent') : tr('Tags : réseau, urgent')}" value="${esc(o.tags.join(', '))}" aria-label="${tr('Tags')}">`, p === 'tags')}
  ${panel('contact', tr('Contact'), `<div id="cBox">${contactHtml(o)}</div>`, p === 'contact')}
  ${o.locked ? '' : panel('files', tr('Pièces jointes'), `<div id="aBox">${attachHtml(o)}</div>`, filesOpen(o))}`;
};
const menuItem = (act, icon, label, cls = '') => `<button type="button" role="menuitem" class="mitem${cls ? ` ${cls}` : ''}" data-sa="${act}">${icon.startsWith('<') ? icon : ico(icon)}<span>${label}</span></button>`;
const menu = items => `<div class="s-menu" role="menu" aria-label="${tr('Plus d’actions')}"${ui.sheet?.menu ? '' : ' hidden'}>${items.join('')}</div>`;
const head = (lead, title, pinned, pinLabel, extra = '') => `<div class="s-head">${lead}
    ${title}${extra}
    <button class="ib${pinned ? ' on' : ''}" data-sa="pin" title="${pinLabel}" aria-label="${pinLabel}" aria-pressed="${!!pinned}">${ico('pin')}</button>
    <button class="ib" data-sa="more" title="${tr('Plus d’actions')}" aria-label="${tr('Plus d’actions')}" aria-haspopup="menu" aria-expanded="${!!ui.sheet?.menu}">${ico('more')}</button>
    <button class="ib" data-sa="close" title="${tr('Fermer (Échap)')}" aria-label="${tr('Fermer')}">${ico('x')}</button></div>`;
/** Pied collé en bas : mise en forme du texte, état de l'enregistrement, bouton de fermeture. */
const foot = (lead, extra = '') => `<div class="s-foot">${extra}${tools()}${saveRow(lead)}</div>`;

/* ---------- étapes d'une tâche : les lignes « - [ ] » de sa description, à cocher et à ajouter sans toucher au texte ---------- */
function stepLines(text) {
  let code = false;
  return (text || '').split('\n').map((l, i) => {
    if (/^\s*```/.test(l)) { code = !code; return null; }
    const m = !code && l.match(CHECKBOX);
    return m ? { i, on: m[2] !== ' ', text: plainText(m[3]) } : null;
  }).filter(Boolean);
}
const stepsHtml = text => {
  const a = stepLines(text);
  return a.length ? `<div class="lbl">${tr('Étapes')} <b>${a.filter(x => x.on).length}/${a.length}</b></div>${a.map(x => `<button type="button" class="step${x.on ? ' on' : ''}" role="checkbox" aria-checked="${x.on}" data-step="${x.i}"><span class="stc">${ico('check')}</span><span>${esc(x.text)}</span></button>`).join('')}` : '';
};
function refreshSteps() { const b = $('#sheet .s-steplist'), ta = $('#sheet .s-body'); if (b && ta) b.innerHTML = stepsHtml(ta.value); }
/** Écrit la description depuis les étapes ; le champ de texte (et l'aperçu) suivent. */
function setDesc(v) {
  const ta = $('#sheet .s-body');
  ta.value = v;
  ta.dispatchEvent(new Event('input'));
  if (ui.sheet?.preview) paintPreview();
}
function addStep() {
  const inp = $('#sheet .s-addstep input'), ta = $('#sheet .s-body'), text = inp?.value.trim();
  if (!text || !ta) return;
  inp.value = '';
  const a = stepLines(ta.value), lines = ta.value.split('\n'), line = `- [ ] ${text}`;
  if (a.length) lines.splice(a[a.length - 1].i + 1, 0, line); else if (ta.value.trim()) lines.push(line); else lines.splice(0, lines.length, line);
  setDesc(lines.join('\n'));
}

/** Barre qui apparaît près du texte sélectionné à la souris (au clavier : raccourcis, ou barre du pied). */
const floatBar = () => `<div class="s-float" role="toolbar" aria-label="${tr('Mise en forme')}" hidden>${fmtBtn('bold', tr('Gras'), '<b>B</b>')}${fmtBtn('italic', tr('Italique'), '<i>I</i>')}${fmtBtn('underline', tr('Souligné'), '<u>U</u>')}${fmtBtn('strike', tr('Barré'), '<s>S</s>')}${fmtBtn('highlight', tr('Surligner'), '<span class="hlg">ab</span>')}</div>`;
function wireFloat(ta) {
  const f = $('#sheet .s-float'), box = $('#sheet .sheet');
  if (!f) return;
  const hide = () => { f.hidden = true; };
  ta.addEventListener('pointerdown', hide);
  ta.addEventListener('scroll', hide);
  ta.addEventListener('keydown', hide);
  ta.addEventListener('input', hide);
  ta.addEventListener('blur', hide);
  ta.addEventListener('pointerup', e => setTimeout(() => { // la sélection n'est à jour qu'après l'événement
    if (!ta.isConnected || ta.selectionStart === ta.selectionEnd || document.activeElement !== ta) return;
    f.hidden = false;
    const r = box.getBoundingClientRect(), w = f.offsetWidth, h = f.offsetHeight;
    const y = e.clientY - r.top + box.scrollTop;
    f.style.left = `${Math.max(8, Math.min(e.clientX - r.left - w / 2, r.width - w - 8))}px`;
    f.style.top = `${y - h - 16 > box.scrollTop + 50 ? y - h - 16 : y + 20}px`;
  }));
  f.addEventListener('pointerdown', e => e.preventDefault()); // garde la sélection
  f.addEventListener('mousedown', e => e.preventDefault());
}

function noteSheet(n, s = {}) {
  if (s.mode === 'lock' || s.mode === 'repw' || (n.locked && s.plain === undefined)) return vaultForm(n, s);
  const vaulted = n.locked;
  const items = [...(vaulted
      ? [menuItem('relock', 'lock', tr('Verrouiller maintenant')), menuItem('repw', '<span class="mico">🔑</span>', tr('Changer le mot de passe')), menuItem('unlock-perm', '<span class="mico">🔓</span>', tr('Retirer le verrouillage'))]
      : [menuItem('sticky', 'sticky', tr('Détacher en post-it')), menuItem('lock', 'lock', tr('Verrouiller (chiffrer) la note')), menuItem('hist', 'clock', tr('Historique des versions')), menuItem('tpl', 'tpl', tr('Enregistrer comme modèle'))]),
    menuItem('archive', 'archive', n.archived ? tr('Désarchiver') : tr('Archiver')),
    menuItem('del', 'trash', tr('Supprimer (corbeille)'), 'danger')];
  return `<div class="sheet tall c-${n.color}" role="dialog" aria-modal="true" aria-label="${tr('Édition de la note')}" tabindex="-1">
  ${head('', `<input class="s-title" placeholder="${tr('Titre')}" maxlength="300" value="${esc(n.title)}" aria-label="${tr('Titre')}">`, n.pinned, tr('Épingler'), vaulted ? '' : `<button class="ib s-detach" data-sa="sticky" title="${tr('Détacher en post-it')}">${ico('sticky')}</button>`)}
  ${menu(items)}
  <textarea class="s-body" spellcheck="false" maxlength="100000" aria-label="${tr('Contenu')}" placeholder="${tr('Écris ici…  ( - [ ] = case à cocher · ``` = bloc de code )')}">${esc(vaulted ? s.plain : n.body)}</textarea>
  ${preview()}
  <div class="s-props" role="group" aria-label="${tr('Propriétés')}">${propChips(n, true)}</div>
  ${commonPanels(n, true)}
  ${linksSection(n, vaulted ? s.plain : n.body)}
  ${foot('', `<div class="s-mcolors" role="group" aria-label="${tr('Couleur')}">${noteDots(n.color)}</div>`)}
  ${floatBar()}</div>`;
}

function taskSheet(st, t) {
  const seg = (key, items, cur) => `<div class="segb" role="group">${items.map(([v, l]) => `<button data-set="${key}:${v}" class="${String(cur) === String(v) ? 'on' : ''}" aria-pressed="${String(cur) === String(v)}">${tr(l)}</button>`).join('')}</div>`;
  const done = t.status === 'done', p = ui.sheet?.panel;
  const chk = `<button class="hchk${done ? ' on' : ''}" data-set="status:${done ? 'todo' : 'done'}" title="${done ? tr('Rouvrir') : tr('Marquer comme terminée')}" aria-label="${done ? tr('Rouvrir') : tr('Marquer comme terminée')}" aria-pressed="${done}">${ico('check')}</button>`;
  const items = [menuItem('tpl', 'tpl', tr('Enregistrer comme modèle')),
    menuItem('archive', 'archive', t.archived ? tr('Désarchiver') : tr('Archiver')),
    menuItem('del', 'trash', tr('Supprimer (corbeille)'), 'danger')];
  return `<div class="sheet plain${done ? ' is-done' : ''}" role="dialog" aria-modal="true" aria-label="${tr('Édition de la tâche')}" tabindex="-1">
  ${head(chk, `<input class="s-title" placeholder="${tr('Titre de la tâche')}" maxlength="300" value="${esc(t.title)}" aria-label="${tr('Titre')}">`, t.pinned, tr('Épingler en haut de la liste'))}
  ${menu(items)}
  <div class="s-status" role="group" aria-label="${tr('Statut')}">${seg('status', STATUS_LABELS, t.status)}</div>
  <div class="s-props list" role="group" aria-label="${tr('Propriétés')}">${propChips(t, false)}</div>
  ${panel('due', tr('Échéance'), `<div class="row wrap"><input type="date" class="s-in grow" id="sDue" value="${t.due || ''}" aria-label="${tr('Échéance')}">
    <div class="segb"><button data-due="0">${tr('Auj.')}</button><button data-due="1">${tr('Dem.')}</button><button data-due="7">${tr('+7j')}</button><button data-due="x" title="${tr('Retirer l’échéance')}" aria-label="${tr('Retirer l’échéance')}">✕</button></div></div>`, p === 'due')}
  ${panel('prio', tr('Priorité'), seg('prio', PRIO_LABELS.map((l, i) => [i, l]), t.prio), p === 'prio')}
  ${panel('project', tr('Projet'), `<select id="sProj" aria-label="${tr('Projet')}"><option value="">${tr('Boîte de réception')}</option>${st.projects.map(x => `<option value="${x.id}"${x.id === t.project ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`, p === 'project')}
  ${commonPanels(t, false)}
  <div class="s-steps"><div class="s-steplist">${stepsHtml(t.desc)}</div>
    <label class="s-addstep">${ico('plus')}<input maxlength="300" autocomplete="off" placeholder="${tr('Ajouter une étape')}" aria-label="${tr('Ajouter une étape')}"></label></div>
  <textarea class="s-body compact" spellcheck="false" maxlength="100000" aria-label="${tr('Description')}" placeholder="${tr('Notes, commandes… (- [ ] sous-tâche, @dem ou @2026-12-24 pour la dater) · facultatif')}">${esc(t.desc)}</textarea>
  ${preview()}
  ${foot(`<button class="ib danger" data-sa="del" title="${tr('Supprimer (corbeille)')}">${ico('trash')}</button>`)}</div>`;
}

const REPEATS = [['', tk('Jamais')], ['day', tk('Jour')], ['week', tk('Semaine')], ['month', tk('Mois')], ['year', tk('An')]];
const repeatHtml = t => {
  const r = cleanRepeat(t.repeat);
  return `<div class="row wrap"><div class="segb" role="group">${REPEATS.map(([v, l]) => `<button data-rep="${v}" class="${(r ? r.every : '') === v ? 'on' : ''}" aria-pressed="${(r ? r.every : '') === v}">${tr(l)}</button>`).join('')}</div>
    ${r ? `<label class="note-line">${tr('tous les')} <input type="number" class="s-in" id="sRepN" min="1" max="99" value="${r.n}" style="width:4.5em" aria-label="${tr('Intervalle de répétition')}"></label>` : ''}</div>
    ${r ? `<p class="note-line">${esc(repeatLabel(r))} : ${t.due ? tr('terminer la tâche avance l’échéance (sous-tâches décochées).') : tr('terminer la tâche avance l’échéance (à partir d’aujourd’hui, sous-tâches décochées).')}</p>` : ''}`;
};

const fmtAt = ms => new Date(ms).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
function historySheet(st, n) {
  const vs = n ? versions(st, n.id) : [];
  const rows = vs.map(v => `<div class="contact"><span class="cinfo"><b>${fmtAt(v.at)} · ${esc(v.title.trim() || tr('(sans titre)'))}</b><small>${esc(v.body.replace(/\s+/g, ' ').slice(0, 140))}${v.body.length > 140 ? '…' : ''}</small></span>
    <button class="btn" data-hv="${v.at}">${tr('Restaurer')}</button></div>`).join('');
  return `<div class="sheet plain" role="dialog" aria-modal="true" aria-label="${tr('Historique')}" tabindex="-1"><div class="s-top"><b>${tr('Historique de la note')}</b><span class="grow"></span>
    <button class="btn" data-sa="hist-back">${tr('Retour')}</button><button class="ib" data-sa="close" title="${tr('Fermer (Échap)')}">${ico('x')}</button></div>
  <p class="note-line">${tr('Une version est conservée à chaque fois que vous modifiez et fermez la note (20 versions max). Restaurer garde aussi la version actuelle.')}</p>
  ${rows || `<div class="empty"><b>${tr('Pas encore d’historique')}</b><span>${tr('Modifiez la note puis fermez-la.')}</span></div>`}</div>`;
}

function templatesSheet(st) {
  const kindIco = k => `<span class="tico">${ico(k === 'note' ? 'tpl' : 'checksq')}</span>`;
  const row = (t, own) => `<div class="contact"><span class="cinfo"><b>${kindIco(t.kind)} ${esc(templateName(t))}</b><small>${t.kind === 'note' ? tr('Note') : tr('Tâche')}${own ? ` · ${tr('à vous')}` : ''}</small></span>
    <button class="btn" data-tp="use" data-id="${esc(t.id)}">${tr('Créer')}</button>${own ? `<button class="ib danger" data-tp="del" data-id="${esc(t.id)}" title="${tr('Supprimer ce modèle')}" aria-label="${tr('Supprimer ce modèle')}">${ico('x')}</button>` : ''}</div>`;
  return `<div class="sheet plain" role="dialog" aria-modal="true" aria-label="${tr('Modèles')}" tabindex="-1"><div class="s-top"><b>${tr('Nouveau depuis un modèle')}</b><span class="grow"></span>
    <button class="ib" data-sa="close" title="${tr('Fermer (Échap)')}">${ico('x')}</button></div>
  ${st.templates.length ? `<div class="lbl">${tr('Mes modèles')}</div>${st.templates.map(t => row(t, true)).join('')}` : ''}
  <div class="lbl">${tr('Intégrés')}</div>${BUILTIN.map(t => row(t, false)).join('')}
  <p class="note-line">${tr('Astuce : « Enregistrer comme modèle », dans le menu « ⋯ » d’une note ou d’une tâche, l’ajoute ici. <code>{{date}}</code> devient la date du jour.')}</p></div>`;
}

function useTemplate(id) {
  const st = store.get(), t = [...st.templates, ...BUILTIN].find(x => x.id === id);
  if (!t) return;
  const f = instantiate(t), at = now();
  if (t.kind === 'note') {
    const n = { id: uid(), title: f.title, body: f.body, color: f.color, pinned: false, archived: false, locked: false, tags: f.tags, order: Math.min(0, ...st.notes.map(x => x.order)) - 1, created: at, updated: at, contact: null, fid: null, fname: null, fmd5: null, fhash: null };
    store.mutate(s => { s.notes.push(n); });
    openSheet({ type: 'note', id: n.id });
  } else {
    const task = { id: uid(), title: f.title, desc: f.body, project: st.projects.some(p => p.id === ui.project) ? ui.project : null, status: 'todo', prio: f.prio, due: null, tags: f.tags, order: Math.min(0, ...st.tasks.map(x => x.order)) - 1, created: at, updated: at, completedAt: null, contact: null, archived: false, repeat: f.repeat, remindAt: null, remindFired: false };
    store.mutate(s => { s.tasks.push(task); });
    openSheet({ type: 'task', id: task.id, fresh: true });
  }
}

function trashSheet(st) {
  const days = st.settings.trashDays;
  const rows = st.trash.map((e, i) => ({ e, i })).reverse().map(({ e, i }) => `<div class="contact"><span class="cinfo"><b>${e.kind === 'note' ? '📝' : '✅'} ${esc(e.item.title.trim() || tr('(sans titre)'))}</b><small>${days ? tr('Supprimée définitivement dans {n} j', { n: daysLeft(e, days) }) : ''}</small></span>
    <button class="btn" data-tr="restore" data-i="${i}">${tr('Restaurer')}</button><button class="ib danger" data-tr="purge" data-i="${i}" title="${tr('Supprimer définitivement')}" aria-label="${tr('Supprimer définitivement')}">${ico('x')}</button></div>`).join('');
  return `<div class="sheet plain" role="dialog" aria-modal="true" aria-label="${tr('Corbeille')}" tabindex="-1"><div class="s-top"><b>${tr('Corbeille')}</b><span class="grow"></span>
    ${st.trash.length ? `<button class="btn danger" data-tr="empty">${tr('Vider')}</button>` : ''}<button class="ib" data-sa="close" title="${tr('Fermer (Échap)')}">${ico('x')}</button></div>
  <p class="note-line">${days ? tr('Les éléments supprimés sont conservés {n} jours.', { n: days }) : tr('La corbeille est désactivée : les suppressions sont définitives.')} ${tr('Réglage dans Paramètres.')}</p>
  ${rows || `<div class="empty"><b>${tr('Corbeille vide')}</b></div>`}</div>`;
}

function projectSheet(p) {
  const cur = p ? p.color : COLORS[store.get().projects.length % COLORS.length];
  draftColor = cur;
  return `<div class="sheet plain" role="dialog" aria-modal="true" aria-label="${tr('Projet')}" tabindex="-1"><div class="s-top"><b>${p ? tr('Modifier le projet') : tr('Nouveau projet')}</b><span class="grow"></span>
    <button class="ib" data-sa="close" title="${tr('Fermer (Échap)')}">${ico('x')}</button></div>
  <input class="s-in" id="pName" maxlength="80" placeholder="${tr('Nom du projet')}" value="${esc(p ? p.name : '')}" aria-label="${tr('Nom du projet')}">
  <div class="s-top" id="pDots">${dots(cur)}</div>
  <div class="row">${p ? `<button class="btn danger" data-sa="del">${tr('Supprimer')}</button>` : ''}<span class="grow"></span><button class="btn primary" data-sa="psave">${tr('Enregistrer')}</button></div></div>`;
}

/* ---------- liaison des champs ---------- */
function wire() {
  const s = ui.sheet, el = $('#sheet');
  if (s.type === 'settings' || s.type === 'trash' || s.type === 'templates' || s.type === 'history') return;
  if (s.type === 'project') {
    $('#pName').addEventListener('keydown', e => { if (e.key === 'Enter') saveProject(); });
    return;
  }
  const isNote = s.type === 'note';
  if (isNote && !$('.s-body', el)) { // formulaires de verrouillage / déverrouillage
    const pw = $('#vPw', el), go = () => (s.mode === 'lock' ? lockGo() : s.mode === 'repw' ? repwGo() : unlockGo());
    for (const i of $$('input', el)) i.onkeydown = e => { if (e.key === 'Enter') go(); };
    if (pw) pw.focus();
    return;
  }
  const find = () => (isNote ? getNote(s.id) : getTask(s.id));
  const field = isNote ? 'body' : 'desc';
  const edit = fn => store.mutate(() => { const o = find(); if (o) { fn(o); o.updated = now(); } });
  const editP = fn => { edit(fn); refreshProps(); }; // propriété : la puce suit
  $('.s-title', el).oninput = e => edit(o => { o.title = e.target.value; });
  const ta = $('.s-body', el);
  if (isNote && getNote(s.id).locked) ta.oninput = () => { s.plain = ta.value; s.dirty = true; clearTimeout(s.t); s.t = setTimeout(() => persistVault(s), 1200); };
  else ta.oninput = () => { edit(o => { o[field] = ta.value; }); refreshSteps(); };
  wireFloat(ta);
  // [[ : titres de notes proposés (la note ouverte exclue) ; touches de la liste avant celles des listes à puces
  const linkKey = wireLinkComplete(ta, { titles: () => store.get().notes.filter(n => !n.archived).map(n => n.title), self: () => (isNote ? getNote(s.id)?.title || '' : '') });
  ta.onkeydown = e => { if (!linkKey(e)) listKeys(e, ta); };
  const pv = $('.s-preview', el);
  if (pv) pv.onkeydown = e => { if (e.key === 'Enter' && !e.ctrlKey && !e.altKey) { e.preventDefault(); togglePreview(false); } };
  // Échap : referme d'abord le menu « ⋯ », une rangée de couleurs ou le panneau où se trouve le focus (la fiche reste ouverte).
  $('.sheet', el).addEventListener('keydown', e => {
    if (e.key !== 'Escape') return menuKey(e);
    if (s.menu) { e.stopPropagation(); toggleMenu(false); $('#sheet [data-sa=more]')?.focus(); }
    else if ($$('[data-pal]', el).some(p => !p.hidden)) { e.stopPropagation(); togglePalette(null); ta.focus(); }
    else if (s.panel && e.target.closest?.('.s-panel')) { e.stopPropagation(); const id = s.panel; togglePanel(null); $(`#sheet [data-panel-open="${id}"]`)?.focus(); }
  });
  $('.s-tags', el).oninput = e => editP(o => { o.tags = parseTags(e.target.value); });
  wireContact($('#cBox', el), find, editP);
  if (!(isNote && getNote(s.id).locked)) {
    wireAttach($('#aBox', el), find, editP, () => {
      $('#aBox', el).innerHTML = attachHtml(find()); hydrateThumbs(el);
      const box = $('#sp-files', el); if (box) box.hidden = !filesOpen(find()); // fichier déposé ou collé : la liste se montre
    });
  }
  hydrateThumbs(el);
  const st = $('.s-addstep input', el);
  if (st) {
    st.onchange = addStep;
    st.onkeydown = e => { if (e.key === 'Enter' && !e.ctrlKey && !e.altKey) { e.preventDefault(); addStep(); } };
  }
  $('#sRemind', el).onchange = e => editP(o => { setReminder(o, fromLocalInput(e.target.value)); });
  if (!isNote) {
    $('#sDue').oninput = e => editP(o => { o.due = e.target.value || null; });
    $('#sProj').onchange = e => editP(o => { o.project = e.target.value || null; });
    const rn = $('#sRepN'); if (rn) rn.oninput = e => editP(o => { o.repeat = cleanRepeat({ ...o.repeat, n: parseInt(e.target.value, 10) }); });
  }
}

/** Sélecteur de contact : recherche Google (anti-rebond), ou saisie libre sans compte. */
function wireContact(box, find, edit) {
  let results = [], timer = null, seq = 0;
  const paint = () => { box.innerHTML = contactHtml(find()); };
  const manual = q => (q ? `<button class="cr" data-c="manual" role="option">${tr('Utiliser « {nom} » comme nom', { nom: esc(q) })}<small>${tr('sans lien avec Google Contacts')}</small></button>` : '');
  const list = (q, items, msg = '') => {
    $('#cRes', box).innerHTML = items.map((c, i) => `<button class="cr" data-c="use" data-i="${i}" role="option"><b>${esc(c.name || c.email)}</b><small>${esc([c.org, c.email, c.phone].filter(Boolean).join(' · '))}</small></button>`).join('')
      + (msg ? `<p class="note-line">${esc(msg)}</p>` : '') + manual(q);
  };
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    const c = b.dataset.c;
    if (c === 'unlink') { edit(o => { o.contact = null; }); paint(); }
    else if (c === 'pick') { box.innerHTML = pickerHtml(); $('#cQ', box).focus(); }
    else if (c === 'cancel') paint();
    else if (c === 'use') { const ct = results[Number(b.dataset.i)]; if (ct) { edit(o => { o.contact = { ...ct }; }); paint(); } }
    else if (c === 'manual') { const name = $('#cQ', box).value.trim().slice(0, 200); if (name) { edit(o => { o.contact = { id: '', name, email: '', phone: '', org: '' }; }); paint(); } }
  });
  box.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#cQ', box)) { e.stopPropagation(); paint(); } });
  box.addEventListener('input', e => {
    if (e.target.id !== 'cQ') return;
    clearTimeout(timer);
    const q = e.target.value.trim(), my = ++seq;
    if (!q) { results = []; list('', []); return; }
    list(q, [], tr('Recherche…'));
    timer = setTimeout(async () => {
      try { const r = await contactSearch(q); if (my === seq) { results = r; list(q, r, r.length ? '' : tr('Aucun contact trouvé')); } }
      catch (err) { if (my === seq) { results = []; list(q, [], cleanErr(err)); } }
    }, 250);
  });
}

/** Ouvre / ferme le panneau d'une propriété (un seul à la fois) ; le focus va à son premier champ. */
function togglePanel(id) {
  const s = ui.sheet; if (!s) return;
  s.panel = id && s.panel !== id ? id : null;
  const o = s.type === 'note' ? getNote(s.id) : getTask(s.id);
  for (const p of $$('#sheet [data-panel]')) p.hidden = p.dataset.panel === 'files' && o ? !filesOpen(o) : p.dataset.panel !== s.panel;
  refreshProps();
  const p = s.panel && $(`#sheet [data-panel="${s.panel}"]`);
  if (p) { p.querySelector('input:not([type=hidden]), select, button')?.focus(); p.scrollIntoView({ block: 'nearest' }); }
}
/** Menu « ⋯ » des actions secondaires. */
function toggleMenu(on) {
  const s = ui.sheet, m = $('#sheet .s-menu'); if (!s || !m) return;
  s.menu = on ?? !s.menu;
  m.hidden = !s.menu;
  $('#sheet [data-sa=more]')?.setAttribute('aria-expanded', String(s.menu));
  if (s.menu) m.querySelector('[role=menuitem]')?.focus();
}
/** Flèches haut / bas dans le menu « ⋯ ». */
function menuKey(e) {
  if (!ui.sheet?.menu || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const items = $$('#sheet .s-menu [role=menuitem]'), i = items.indexOf(document.activeElement);
  if (!items.length) return;
  e.preventDefault();
  const n = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
  items[n].focus();
}

/** Aperçu mis en forme ⇄ édition (le texte n'est pas touché ; le mode est gardé tant que la fiche reste ouverte). */
export function togglePreview(on) {
  const s = ui.sheet, ta = $('#sheet .s-body'), pv = $('#sheet .s-preview');
  if (!s || !ta || !pv) return false;
  s.preview = on ?? !s.preview;
  paintPreview();
  (s.preview ? pv : ta).focus();
  return true;
}
function paintPreview() {
  const s = ui.sheet, ta = $('#sheet .s-body'), pv = $('#sheet .s-preview');
  if (!s || !ta || !pv) return;
  const on = !!s.preview;
  if (on) pv.innerHTML = ta.value.trim() ? renderBody(ta.value) : `<p class="note-line">${tr('Rien à afficher : cliquer pour écrire.')}</p>`;
  ta.hidden = on; pv.hidden = !on;
  const b = $('#sheet [data-sa=preview]'); if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  for (const x of $$('#sheet [data-fmt], #sheet [data-ins], #sheet [data-pal-open]')) x.disabled = on; // pas de mise en forme sans le texte
  if (on) togglePalette(null);
}
/** Clic dans l'aperçu : case -> cochée dans le texte ; lien -> laissé à main.js ; ailleurs -> retour à l'édition. */
function previewClick(e) {
  const pv = e.target.closest('.s-preview');
  if (!pv) return false;
  if (e.target.closest('a, .wlink')) return false;
  const ck = e.target.closest('.ck[data-line]');
  const ta = $('#sheet .s-body');
  if (ck) {
    e.preventDefault();
    ta.value = toggleLine(ta.value, Number(ck.dataset.line));
    ta.dispatchEvent(new Event('input'));
    paintPreview();
    return true;
  }
  togglePreview(false);
  return true;
}

let lastHl = 'jaune'; // couleur du dernier surlignage choisi (bouton « ab » et Ctrl+Maj+H)
/** Ouvre une rangée de couleurs (une seule à la fois) ; null : tout fermer. */
function togglePalette(kind) {
  for (const p of $$('#sheet [data-pal]')) {
    const open = p.dataset.pal === kind && p.hidden;
    p.hidden = !open;
    const btn = $(`#sheet [data-pal-open="${p.dataset.pal}"]`);
    if (btn) btn.setAttribute('aria-expanded', String(open));
    if (open) p.querySelector('button')?.focus();
  }
}
/** Raccourci de mise en forme dans le texte de la fiche (main.js). */
export function formatKey(e, kind) {
  const ta = e.target;
  if (!ui.sheet || !ta?.matches?.('#sheet .s-body')) return false;
  applyFormat(ta, kind, kind === 'highlight' ? lastHl : null);
  return true;
}

function insertTool(kind) {
  const ta = $('#sheet .s-body'); if (!ta) return;
  const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
  if (kind === 'code') {
    const sel = v.slice(a, b), pre = a > 0 && v[a - 1] !== '\n' ? '\n' : '';
    ta.setRangeText(`${pre}\`\`\`\n${sel}\n\`\`\`\n`, a, b, 'end');
    const p = a + pre.length + 4; ta.setSelectionRange(p, p + sel.length);
  } else {
    const start = v.lastIndexOf('\n', a - 1) + 1;
    const prev = v.slice(v.lastIndexOf('\n', start - 2) + 1, Math.max(0, start - 1)).match(/^\s*(\d+)[.)] /); // numéro suivant
    const prefix = { check: '- [ ] ', bullet: '- ', head: '## ', quote: '> ', num: `${prev && start > 0 ? Number(prev[1]) + 1 : 1}. ` }[kind];
    ta.setRangeText(prefix, start, start, 'end');
    ta.setSelectionRange(a + prefix.length, b + prefix.length);
  }
  ta.focus();
  ta.dispatchEvent(new Event('input'));
}

function saveProject() {
  const name = $('#pName').value.trim();
  if (!name) { $('#pName').focus(); return; }
  const id = ui.sheet.id;
  store.mutate(st => {
    if (id) { const p = st.projects.find(x => x.id === id); if (p) { p.name = name; p.color = draftColor; } }
    else { const p = { id: uid(), name, color: draftColor }; st.projects.push(p); ui.project = p.id; }
  });
  ui.sheet = null; renderSheet(); store.emit();
}

/**
 * Ferme une fiche dont l'élément a disparu (supprimé par la synchro, un post-it…) sans toucher à l'état :
 * aucune action ne peut plus viser un élément absent (avant : exception et interface incohérente).
 */
export function dropGoneSheet({ quiet = false } = {}) {
  const s = ui.sheet;
  if (!s || !sheetGone(store.get(), s)) return false;
  clearVault(s);
  ui.sheet = null;
  renderSheet();
  if (!quiet) toast.show(s.type === 'task' ? tr('Cette tâche n’existe plus (supprimée ailleurs)') : s.type === 'project' ? tr('Ce projet n’existe plus') : tr('Cette note n’existe plus (supprimée ailleurs)'));
  if (lastFocus) $(lastFocus)?.focus();
  return true;
}

/** Gère les clics propres aux fiches. Renvoie true si l'événement a été traité. */
export function sheetClick(e) {
  const sa = e.target.closest('[data-sa]');
  const s = ui.sheet;
  if (s && sa?.dataset.sa !== 'undo' && dropGoneSheet()) return true;
  // Menu « ⋯ » ouvert : tout clic le referme (une action du menu s'exécute ensuite), sauf le choix d'une couleur (pied de la fiche).
  if (s?.menu && sa?.dataset.sa !== 'more' && !e.target.closest('.s-mcolors')) toggleMenu(false);
  if (sa) { handleAction(sa.dataset.sa); return true; }
  if (!s) return false;
  const po2 = e.target.closest('[data-panel-open]');
  if (po2) { togglePanel(po2.dataset.panelOpen); return true; }
  const col = e.target.closest('[data-color]');
  if (col) {
    if (s.type === 'project') { draftColor = col.dataset.color; $$('#pDots .dot').forEach(d => { d.classList.toggle('on', d === col); d.setAttribute('aria-pressed', d === col); }); return true; }
    if (s.type === 'note') {
      store.record(tr('Couleur'), () => { const n = getNote(s.id); n.color = col.dataset.color; n.updated = now(); });
      $('#sheet .sheet').className = `sheet tall still c-${col.dataset.color}`;
      $$('#sheet .s-foot [data-color]').forEach(d => { d.classList.toggle('on', d === col); d.setAttribute('aria-pressed', d === col); });
      return true;
    }
  }
  if (previewClick(e)) return true;
  const stp = e.target.closest('[data-step]');
  if (stp) {
    const i = stp.dataset.step;
    setDesc(toggleLine($('#sheet .s-body').value, Number(i)));
    $(`#sheet [data-step="${i}"]`)?.focus();
    return true;
  }
  const ins = e.target.closest('[data-ins]');
  if (ins) { insertTool(ins.dataset.ins); return true; }
  const fb = e.target.closest('[data-fmt]');
  if (fb) {
    const pal = fb.closest('[data-pal]');
    if (fb.dataset.fmt === 'highlight' && !pal) applyFormat($('#sheet .s-body'), 'highlight', lastHl);
    else {
      if (fb.dataset.fmt === 'highlight') lastHl = fb.dataset.c;
      applyFormat($('#sheet .s-body'), fb.dataset.fmt, 'c' in fb.dataset ? fb.dataset.c || null : null);
    }
    if (pal) togglePalette(null);
    return true;
  }
  const po = e.target.closest('[data-pal-open]');
  if (po) { togglePalette(po.dataset.palOpen); return true; }
  const set = e.target.closest('[data-set]');
  if (set && s.type === 'task') {
    const [k, v] = set.dataset.set.split(':');
    store.record(k === 'status' ? tr('Changer le statut') : tr('Changer la priorité'), () => {
      const t = getTask(s.id);
      if (k === 'status') { const next = setTaskStatus(t, v); if (next) toast.show(tr('Tâche reconduite : prochaine échéance le {date}', { date: new Date(`${next}T00:00:00`).toLocaleDateString(locale()) })); } else { t[k] = Number(v); t.updated = now(); }
    });
    renderSheet();
    return true;
  }
  const rep = e.target.closest('[data-rep]');
  if (rep && s.type === 'task') {
    store.mutate(() => { const t = getTask(s.id); t.repeat = cleanRepeat({ every: rep.dataset.rep, n: (t.repeat && t.repeat.n) || 1 }); t.updated = now(); });
    renderSheet();
    return true;
  }
  const hv = e.target.closest('[data-hv]');
  if (hv && s.type === 'history') {
    let ok = false;
    store.mutate(st => { const n = st.notes.find(x => x.id === s.id); ok = !!n && restoreVersion(st, n, Number(hv.dataset.hv)); });
    if (ok) { openSheet({ type: 'note', id: s.id }); store.emit(); toast.show(tr('Version restaurée')); }
    return true;
  }
  const rem = e.target.closest('[data-rem]');
  if (rem && (s.type === 'task' || s.type === 'note')) {
    store.mutate(() => {
      const o = s.type === 'task' ? getTask(s.id) : getNote(s.id);
      if (!o) return;
      setReminder(o, rem.dataset.rem === 'x' ? null : snoozeAt(rem.dataset.rem)); $('#sRemind').value = toLocalInput(o.remindAt);
    });
    refreshProps();
    return true;
  }
  const tp = e.target.closest('[data-tp]');
  if (tp && s.type === 'templates') {
    if (tp.dataset.tp === 'use') useTemplate(tp.dataset.id);
    else { const e = store.record(tr('Supprimer le modèle'), st => { st.templates = st.templates.filter(x => x.id !== tp.dataset.id); }); renderSheet(); toast.show(tr('Modèle supprimé'), { undo: e }); }
    return true;
  }
  const trb = e.target.closest('[data-tr]');
  if (trb && s.type === 'trash') { trashAction(trb.dataset.tr, Number(trb.dataset.i)); return true; }
  const due = e.target.closest('[data-due]');
  if (due && s.type === 'task') {
    const v = due.dataset.due;
    store.mutate(() => { const t = getTask(s.id); t.due = v === 'x' ? null : ymd(addDays(new Date(), Number(v))); t.updated = now(); $('#sDue').value = t.due || ''; });
    refreshProps();
    return true;
  }
  return false;
}

function trashAction(act, i) {
  if (act === 'restore') { let kind; const e = store.record(tr('Restaurer'), st => { kind = restore(st, i); }); store.emit(); renderSheet(); toast.show(kind === 'note' ? tr('Note restaurée') : tr('Tâche restaurée'), { undo: e }); }
  else if (act === 'purge') { const e = store.record(tr('Supprimer définitivement'), st => { st.trash.splice(i, 1); }); renderSheet(); toast.show(tr('Supprimé définitivement'), { undo: e }); }
  else if (act === 'empty') { if (window.confirm(tr('Vider la corbeille définitivement ?'))) { const e = store.record(tr('Vider la corbeille'), st => { st.trash.length = 0; }); renderSheet(); toast.show(tr('Corbeille vidée'), { undo: e }); } }
}

function saveTemplate(t) {
  if (!t) return;
  store.mutate(st => { st.templates.push(t); st.templates = st.templates.slice(-200); });
  toast.show(tr('Modèle « {nom} » enregistré', { nom: t.name }));
}

function handleAction(act) {
  const s = ui.sheet;
  if (act === 'close') return closeSheet();
  if (act === 'psave') return saveProject();
  if (act === 'save') return saveSheet();
  if (act === 'preview') return togglePreview();
  if (act === 'more') return toggleMenu();
  if (act === 'undo' || act === 'redo') return; // traités par main.js (Ctrl+Z / Ctrl+Maj+Z / bouton du toast)
  if (!s) return;
  if (s.type === 'history') { if (act === 'hist-back') openSheet({ type: 'note', id: s.id }); return; }
  const finish = (msg, entry) => { ui.sheet = null; renderSheet(); store.emit(); toast.show(msg, { undo: entry }); };
  if (s.type === 'note') {
    const n = getNote(s.id);
    if (act === 'pin') { store.record(n.pinned ? tr('Désépingler') : tr('Épingler'), () => { n.pinned = !n.pinned; n.updated = now(); }); const b = $('#sheet [data-sa=pin]'); b.classList.toggle('on', n.pinned); b.setAttribute('aria-pressed', String(n.pinned)); }
    if (act === 'archive') {
      commitHistory(s); if (s.pw) persistVault(s);
      const on = !n.archived, l = archiveLabels('note', 1, on);
      finish(l.done, store.record(l.action, st => { setArchived(st.notes, [n.id], on); }));
    }
    if (act === 'lock') { s.mode = 'lock'; renderSheet(); }
    if (act === 'lock-cancel') { s.mode = null; renderSheet(); }
    if (act === 'lock-go') lockGo();
    if (act === 'repw' && getNote(s.id)?.locked && s.pw) { persistVault(s); s.mode = 'repw'; renderSheet(); } // modifications en attente enregistrées d'abord
    if (act === 'repw-cancel') { s.mode = null; renderSheet(); }
    if (act === 'repw-go') repwGo();
    if (act === 'unlock-go') unlockGo();
    if (act === 'relock') { persistVault(s); clearVault(s); ui.sheet = null; renderSheet(); store.emit(); toast.show(tr('Note verrouillée')); }
    if (act === 'unlock-perm' && window.confirm(tr('Retirer le chiffrement ? Le contenu sera de nouveau stocké en clair (et synchronisé en clair sur Drive).'))) {
      const plain = s.plain; clearVault(s);
      store.mutate(() => { n.body = plain; n.locked = false; n.updated = now(); });
      s.base = { title: n.title, body: n.body }; renderSheet(); store.emit(); toast.show(tr('Verrouillage retiré'));
    }
    if (act === 'tpl' && !n.locked) saveTemplate(fromNote(n));
    if (act === 'sticky' && !n.locked) {
      if (!n.title.trim() && !n.body.trim()) { toast.show(tr('Écris quelque chose avant de détacher la note')); return; }
      if (detach(n.id)) closeSheet();
    }
    if (act === 'hist') { commitHistory(s); ui.sheet = { type: 'history', id: s.id }; renderSheet(); }
    if (act === 'del') { commitHistory(s); if (s.pw) persistVault(s); clearVault(s); finish(tr('Note mise à la corbeille'), store.record(tr('Supprimer la note'), st => { toTrash(st, 'note', n); })); }
  } else if (s.type === 'task' && act === 'pin') {
    const t = getTask(s.id);
    store.record(t.pinned ? tr('Désépingler') : tr('Épingler'), () => { t.pinned = !t.pinned; t.updated = now(); });
    const b = $('#sheet [data-sa=pin]'); b.classList.toggle('on', !!t.pinned); b.setAttribute('aria-pressed', String(!!t.pinned));
  } else if (s.type === 'task' && act === 'tpl') {
    saveTemplate(fromTask(getTask(s.id)));
  } else if (s.type === 'task' && act === 'archive') {
    const on = !getTask(s.id).archived, l = archiveLabels('task', 1, on);
    finish(l.done, store.record(l.action, st => { setArchived(st.tasks, [s.id], on); }));
  } else if (s.type === 'task' && act === 'del') {
    finish(tr('Tâche mise à la corbeille'), store.record(tr('Supprimer la tâche'), st => { toTrash(st, 'task', st.tasks.find(x => x.id === s.id)); }));
  } else if (s.type === 'project' && act === 'del') {
    const e = store.record(tr('Supprimer le projet'), st => { st.tasks.forEach(t => { if (t.project === s.id) t.project = null; }); st.projects = st.projects.filter(p => p.id !== s.id); });
    ui.project = 'all';
    finish(tr('Projet supprimé (tâches conservées)'), e);
  }
}
