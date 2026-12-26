import { esc } from '../core/util.js';
import { COLORS, WIDTH } from '../core/schema.js';
import { CATS, CAT_KEYS, CHOICES, catLabel, defaultLabel, accentLabel, matchSetting, validCat, resetPatch } from '../core/settingsmeta.js';
import { DEFAULT_SETTINGS } from '../core/schema.js';
import { SHORTCUTS, WHERE_LABELS, HOTKEY_DEFAULTS, HOTKEY_LABELS, hotkeyLabel, keysFor, editableShortcut, displayCombo } from '../core/keys.js';
import { ico } from './icons.js';
import { ui } from './ui.js';
import { t as tr, tk, locale, LANGS } from '../i18n/index.js';

// Contexte injecté par main.js (infos app + état des mises à jour, de Google et des données).
const ctx = {
  info: { version: '?', electron: '?', platform: '?', packaged: false }, update: { state: 'idle' },
  google: { configured: false, connected: false, persistent: true, email: '', editing: false }, gsync: { state: 'idle', message: '' },
  data: { file: '', size: 0, saved: 0, items: [], loaded: false },
  hotkeys: { show: 'ok', quick: 'ok' }
};
export const setContext = patch => Object.assign(ctx, patch);

/* ---------- contrôles ---------- */
let cur = {}; // réglages affichés (posés par settingsPanelHtml)
/** « Par défaut : … » n'est indiqué que pour un réglage modifié (moins de bruit, et on voit ce qui a changé). */
const changed = key => !!key && key in DEFAULT_SETTINGS && key in cur && cur[key] !== DEFAULT_SETTINGS[key];
const help = (text, key) => {
  const parts = [text, changed(key) ? tr('Par défaut : {valeur}', { valeur: defaultLabel(key) }) : ''].filter(Boolean);
  return parts.length ? `<small class="shelp">${parts.join(' · ')}</small>` : '';
};
const seg = (key, items, cur, labelId) =>
  `<div class="segb" role="group" aria-labelledby="${labelId}">${items.map(([v, l]) => `<button data-setting="${key}:${v}" class="${cur === v ? 'on' : ''}" aria-pressed="${cur === v}">${tr(l)}</button>`).join('')}</div>`;
const sw = (key, on, label, hint = '', withDefault = true) =>
  `<button class="mi" data-toggle="${key}" role="switch" aria-checked="${on}"><span>${label}${hint || (withDefault && changed(key)) ? `<small>${[hint, withDefault && changed(key) ? tr('Par défaut : {valeur}', { valeur: defaultLabel(key) }) : ''].filter(Boolean).join(' · ')}</small>` : ''}</span><span class="sw${on ? ' on' : ''}"></span></button>`;

/** Une ligne de réglage : `search` sert au filtre en direct, `html` est le rendu. */
const row = (search, html) => ({ search, html });
const segRow = (s, key, label, hint = '') => row(`${label} ${hint} ${CHOICES[key].map(c => tr(c[1])).join(' ')}`,
  `<div class="srow"><div class="slbl" id="l-${key}">${label}</div>${seg(key, CHOICES[key], s[key], `l-${key}`)}${help(hint, key)}</div>`);
/* Choix par l'image : la position et le thème se reconnaissent mieux dessinés que nommés. */
const scr = inner => `<svg viewBox="0 0 64 40" aria-hidden="true"><rect class="pw" x="1" y="1" width="62" height="38" rx="5"/>${inner}</svg>`;
const thm = (id, x, w) => `<svg class="th-${id}" x="${x}" width="${w}" height="40" viewBox="${x} 0 ${w} 40"><rect class="tb" x="1" y="1" width="62" height="38" rx="5"/><rect class="tt" x="8" y="8" width="24" height="4" rx="2"/><rect class="tp" x="8" y="16" width="48" height="8" rx="2"/><rect class="tp" x="8" y="27" width="48" height="8" rx="2"/></svg>`;
const PICS = {
  dock: { left: scr('<rect class="pp" x="4" y="4" width="17" height="32" rx="3"/>'), float: scr('<rect class="pp" x="23" y="9" width="18" height="22" rx="3"/>'), right: scr('<rect class="pp" x="43" y="4" width="17" height="32" rx="3"/>') },
  theme: { light: thm('light', 0, 64), dark: thm('dark', 0, 64), system: thm('light', 0, 32) + thm('dark', 32, 32) }
};
const picRow = (s, key, label, hint = '') => row(`${label} ${hint} ${CHOICES[key].map(c => tr(c[1])).join(' ')}`,
  `<div class="srow"><div class="slbl" id="l-${key}">${label}</div><div class="pics" role="group" aria-labelledby="l-${key}">${CHOICES[key].map(([v, l]) => `<button data-setting="${key}:${v}" class="${s[key] === v ? 'on' : ''}" aria-pressed="${s[key] === v}"><svg viewBox="0 0 64 40" aria-hidden="true">${PICS[key][v]}</svg><span>${tr(l)}</span></button>`).join('')}</div>${help(hint, key)}</div>`);
const swRow = (s, key, label, hint = '') => row(`${label} ${hint}`, `<div class="srow">${sw(key, s[key], label, hint)}</div>`);

export function updateLine(u = ctx.update) {
  switch (u.state) {
    case 'checking': return tr('Recherche en cours…');
    case 'downloading': return tr('Téléchargement de la version {version}… {pct} %', { version: esc(u.version), pct: u.percent ?? 0 });
    case 'ready': return tr('Version {version} prête à être installée', { version: esc(u.version) });
    case 'none': return tr('NoteDock est à jour ✓');
    case 'error': return `⚠ ${esc(tr(u.message || 'Échec de la vérification'))}`;
    case 'disabled': return esc(u.message ? tr(u.message) : tr('Indisponible'));
    default: return tr('Aucune vérification effectuée');
  }
}

const fmtTime = ms => new Date(ms).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
export function googleLine(last = 0, g = ctx.gsync) {
  if (g.state === 'syncing') return tr('Synchronisation en cours…');
  if (g.state === 'error') return `⚠ ${esc(g.message)}`;
  const warn = g.message ? ` · ${esc(g.message)}` : '';
  return (last ? tr('Dernière synchronisation : {date} ✓', { date: fmtTime(last) }) : tr('Pas encore synchronisé')) + warn;
}

/* ---------- Google : assistant en trois étapes ---------- */
const STEP_CLS = { done: 'done', cur: 'cur', todo: 'todo' };
const step = (n, state, title, status, body = '') => `<li class="gstep ${STEP_CLS[state]}"${state === 'cur' ? ' aria-current="step"' : ''}>
  <div class="gs-head"><span class="gs-n" aria-hidden="true">${state === 'done' ? '✓' : n}</span><span class="gs-t">${title}</span><span class="gs-s">${status}</span></div>${body ? `<div class="gs-body">${body}</div>` : ''}</li>`;
const pill = (cls, text) => `<span class="pill ${cls}">${text}</span>`;

/** Services Google : autorisation accordée ? réglage actif ? */
function googleServices(s, g) {
  const svc = [
    ['googleTasks', 'Google Tasks', true, tr('Projets ↔ listes ; titre, description, échéance, terminée. Toutes les 5 min et à l’ouverture.')],
    ['googleCalendar', tr('Google Agenda'), g.calendar, tr('Chaque tâche ouverte avec une échéance devient un événement « journée entière », ou de 30 min à l’heure de son rappel s’il tombe ce jour-là (NoteDock → Agenda). Retiré à la fin de la tâche.')],
    ['googleDrive', 'Google Drive', g.drive, tr('Un fichier .md par note dans Mon Drive › NoteDock.')],
    [null, 'Google Contacts', g.contacts, tr('Lecture seule : chercher un contact depuis une tâche.')]
  ];
  return `<ul class="gsvc">${svc.map(([key, name, granted, desc]) => {
    const state = !granted ? pill('warn', tr('Autorisation manquante')) : !key ? pill('ok', tr('Disponible')) : s[key] ? pill('ok', tr('Actif')) : pill('', tr('Désactivé'));
    const ctl = !granted ? `<button class="btn" data-sa2="g-connect">${tr('Autoriser')}</button>`
      : key ? `<button class="sw${s[key] ? ' on' : ''}" data-toggle="${key}" role="switch" aria-checked="${!!s[key]}" aria-label="${name}"></button>` : '';
    return `<li><div class="gsvc-main"><span class="gsvc-name">${name}</span>${state}<small class="shelp">${desc}</small></div>${ctl}</li>`;
  }).join('')}</ul>`;
}

function googleHtml(s) {
  const g = ctx.google, busy = ctx.gsync.state === 'syncing';
  const hasClient = g.configured && !g.editing, connected = hasClient && g.connected;
  const form = `<p class="note-line">${tr('Créez vos identifiants OAuth (gratuit, 5 min) en suivant le {lien}, puis collez-les ici. Ils restent sur cet ordinateur.', { lien: `<a href="#" data-url="https://github.com/Dakire/notedock/blob/main/docs/google-setup.md">${tr('guide pas à pas')}</a>` })}</p>
    <div class="lbl"><label for="gId">${tr('ID client')}</label></div><input class="s-in" id="gId" autocomplete="off" spellcheck="false" placeholder="xxxx.apps.googleusercontent.com">
    <div class="lbl"><label for="gSecret">${tr('Secret client')}</label></div><input class="s-in" id="gSecret" type="password" autocomplete="off" spellcheck="false" placeholder="GOCSPX-…">
    <div class="row"><button class="btn primary" data-sa2="g-save">${tr('Enregistrer')}</button>${g.editing ? `<button class="btn" data-sa2="g-cancel">${tr('Annuler')}</button>` : ''}</div>`;
  const s1 = hasClient
    ? step(1, 'done', tr('Identifiants OAuth'), tr('Enregistrés'), connected ? '' : `<div class="row"><button class="btn" data-sa2="g-edit">${tr('Modifier les identifiants')}</button></div>`)
    : step(1, 'cur', tr('Identifiants OAuth'), tr('À renseigner'), form);
  const s2 = !hasClient ? step(2, 'todo', tr('Connexion du compte'), tr('Après l’étape 1'))
    : connected ? step(2, 'done', tr('Connexion du compte'), `${g.email ? tr('Connecté : {email}', { email: esc(g.email) }) : tr('Connecté')}${g.persistent ? '' : ` · ${tr('session uniquement (trousseau indisponible)')}`}`)
      : step(2, 'cur', tr('Connexion du compte'), tr('Non connecté'), `<p class="note-line">${tr('Une page Google s’ouvre dans le navigateur : autorisez NoteDock, puis revenez ici.')}</p><div class="row"><button class="btn primary" data-sa2="g-connect" ${busy ? 'disabled' : ''}>${tr('Se connecter à Google')}</button></div>`);
  const s3 = !connected ? step(3, 'todo', tr('Services synchronisés'), tr('Après l’étape 2'))
    : step(3, 'cur', tr('Services synchronisés'), tr('{n} actif(s)', { n: ['googleTasks', 'googleCalendar', 'googleDrive'].filter(k => s[k]).length }), `${googleServices(s, g)}
      <p class="note-line" id="gLine" role="status">${googleLine(s.googleLast)}</p>
      <div class="row wrap"><button class="btn" data-sa2="g-sync" ${busy ? 'disabled' : ''}>${ico('refresh')} ${tr('Synchroniser maintenant')}</button><button class="btn danger" data-sa2="g-disconnect">${tr('Se déconnecter')}</button></div>`);
  return `<ol class="gsteps" aria-label="${tr('Configuration de Google')}">${s1}${s2}${s3}</ol>`;
}

/* ---------- Données ---------- */
const num = (v, d) => v.toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtSize = n => (n < 1024 ? tr('{n} o', { n }) : n < 1048576 ? tr('{n} Ko', { n: num(n / 1024, n < 10240 ? 1 : 0) }) : tr('{n} Mo', { n: num(n / 1048576, 1) }));
const fmtDate = ms => new Date(ms).toLocaleString(locale(), { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const KIND_LABELS = { daily: tk('Quotidienne'), rolling: tk('Copie récente'), pre: tk('Avant restauration'), migration: tk('Avant mise à jour du format') };
export const backupLabel = it => `${tr(KIND_LABELS[it.kind] || 'Sauvegarde')} · ${tr('état du {date}', { date: fmtDate(it.mtime) })}`;

function dataHtml() {
  const d = ctx.data;
  if (!d.loaded) return `<p class="note-line">${tr('Lecture…')}</p>`;
  return `<dl class="dinfo"><dt>${tr('Fichier')}</dt><dd class="path">${esc(d.file)}</dd><dt>${tr('Taille')}</dt><dd>${fmtSize(d.size)}</dd>
    <dt>${tr('Dernier enregistrement')}</dt><dd>${d.saved ? fmtDate(d.saved) : '—'}</dd></dl>
    <div class="row"><button class="btn" data-sa2="open-data">${tr('Ouvrir le dossier de données')}</button></div>`;
}
function backupsHtml() {
  const d = ctx.data;
  if (!d.loaded) return '';
  if (!d.items.length) return `<p class="note-line">${tr('Aucune sauvegarde pour l’instant : la première est faite au prochain enregistrement.')}</p>`;
  return `<ul class="bklist" aria-label="${tr('Sauvegardes disponibles')}">${d.items.map(it => `<li><span class="bk-main"><span>${esc(backupLabel(it))}</span><small class="shelp">${fmtSize(it.size)}</small></span>
    <button class="btn" data-restore="${esc(it.name)}" aria-label="${tr('Restaurer : {nom}', { nom: esc(backupLabel(it)) })}">${tr('Restaurer')}</button></li>`).join('')}</ul>`;
}

/* ---------- Raccourcis globaux ---------- */
const HK_STATUS = { taken: tk('⚠ Inactif : déjà pris par une autre application'), same: tk('⚠ Inactif : identique à l’autre raccourci'), off: tk('Désactivé') };
function hotkeyRow(s, key) {
  const id = key === 'hotkeyShow' ? 'show' : 'quick', rec = ui.hkRec === key;
  const status = rec ? (ui.hkMsg || tr('Appuyez sur la combinaison voulue · Échap : annuler')) : HK_STATUS[ctx.hotkeys[id]] ? tr(HK_STATUS[ctx.hotkeys[id]]) : '';
  const label = tr(HOTKEY_LABELS[key]);
  return row(`${tr('raccourci global personnaliser')} ${label} ${s[key]}`, `<div class="srow"><div class="slbl" id="l-${key}">${label}</div>
    <div class="row wrap"><button class="btn hkbtn${rec ? ' rec' : ''}" data-hk="${key}" aria-pressed="${rec}" aria-labelledby="l-${key} hk-${key}" aria-describedby="hs-${key}"><span id="hk-${key}">${rec ? tr('Appuyez…') : s[key] ? displayCombo(hotkeyLabel(s[key])).split('+').map(keyCap).join('+') : tr('Désactivé')}</span></button>
    ${s[key] && !rec ? `<button class="btn ghost sm" data-hkoff="${key}">${tr('Désactiver')}</button>` : ''}</div>
    <small class="shelp" id="hs-${key}" role="status">${[status, s[key] !== HOTKEY_DEFAULTS[key] ? tr('Par défaut : {valeur}', { valeur: displayCombo(hotkeyLabel(HOTKEY_DEFAULTS[key])) }) : ''].filter(Boolean).join(' · ')}</small></div>`);
}

const keyCap = k => `<kbd>${esc(k)}</kbd>`;
const caps = keys => (keys.length ? keys.map(k => `<span class="kc">${displayCombo(k).split(/\+(?=.)/).map(keyCap).join('+')}</span>`).join(' ') : `<span class="shelp">${tr('Désactivé')}</span>`);
/**
 * Raccourcis du panneau : un bouton par raccourci modifiable (clic puis combinaison, comme les globaux), « Désactiver »,
 * « Rétablir » s'il est personnalisé. Entrée / Espace / Échap restent fixes.
 */
function shortcutLine(s, keymap) {
  const keys = keysFor(s, keymap);
  if (!editableShortcut(s.id)) return `<dt>${caps(keys)}</dt><dd>${esc(tr(s.label))} <small class="shelp">${tr('(fixe)')}</small></dd>`;
  const key = `kb:${s.id}`, rec = ui.hkRec === key, custom = Object.prototype.hasOwnProperty.call(keymap || {}, s.id);
  const help = rec ? (ui.hkMsg || tr('Appuyez sur la combinaison voulue · Échap : annuler')) : custom ? tr('Par défaut : {valeur}', { valeur: s.keys.map(displayCombo).join(tr(' ou ')) }) : '';
  return `<dt><button class="btn hkbtn kbbtn${rec ? ' rec' : ''}" data-hk="${key}" aria-pressed="${rec}" aria-label="${tr('Modifier le raccourci : {nom} (actuel : {touches})', { nom: esc(tr(s.label)), touches: esc(keys.map(displayCombo).join(tr(' ou ')) || tr('désactivé')) })}">${rec ? tr('Appuyez…') : caps(keys)}</button></dt>
    <dd>${esc(tr(s.label))}${rec ? '' : `${keys.length ? ` <button class="lnk" data-kboff="${s.id}">${tr('Désactiver')}</button>` : ''}${custom ? ` <button class="lnk" data-kbreset="${s.id}">${tr('Rétablir')}</button>` : ''}`}${help ? `<small class="shelp" role="status">${esc(help)}</small>` : ''}</dd>`;
}
function shortcutsHtml(keymap) {
  return Object.entries(WHERE_LABELS).map(([w, title]) => {
    const list = w === 'global' ? [] : SHORTCUTS.filter(s => s.where === w); // globaux : lignes modifiables au-dessus
    return list.length ? `<div class="lbl">${tr(title)}</div><dl class="keys">${list.map(s => shortcutLine(s, keymap)).join('')}</dl>` : '';
  }).join('');
}

/** Toutes les lignes, rangées par catégorie. */
function sections(st) {
  const s = st.settings, u = ctx.update, i = ctx.info;
  const busy = u.state === 'checking' || u.state === 'downloading';
  const canCheck = u.state !== 'disabled' && !busy;
  return {
    general: [
      swRow(s, 'openAtLogin', tr('Lancer au démarrage de l’ordinateur'), i.packaged ? '' : tr('Effectif uniquement dans la version installée')),
      row(tr('mises à jour automatiques rechercher version installer'), `<div class="srow"><div class="slbl">${tr('Mises à jour')}</div>
        <p class="note-line" id="updLine" role="status">${updateLine()}</p>
        ${sw('autoUpdate', s.autoUpdate, tr('Rechercher automatiquement'), tr('Au démarrage puis toutes les 6 h'))}
        <div class="row wrap"><button class="btn" data-sa2="update-check" ${canCheck ? '' : 'disabled'}>${ico('refresh')} ${tr('Rechercher maintenant')}</button>
        ${u.state === 'ready' ? `<button class="btn primary" data-sa2="update-install">${ico('download')} ${tr('Redémarrer et installer')}</button>` : ''}</div></div>`)
    ],
    appearance: [
      row(`${tr('Langue')} language ${LANGS.map(l => l.name).join(' ')}`, `<div class="srow"><div class="slbl"><label for="sLang">${tr('Langue')}</label> <span class="shelp">· Language</span></div>
        <select id="sLang" class="s-in">${LANGS.map(l => `<option value="${l.id}"${s.lang === l.id ? ' selected' : ''} lang="${l.id}">${l.name}</option>`).join('')}</select>
        ${s.lang === 'fr' ? '' : `<small class="shelp">${tr('Traduction automatique à relire : les corrections sont bienvenues sur GitHub.')}</small>`}</div>`),
      picRow(s, 'theme', tr('Thème'), tr('Système suit le réglage clair / sombre de l’ordinateur')),
      row(`${tr('couleur d accent')} ${COLORS.map(accentLabel).join(' ')}`, `<div class="srow"><div class="slbl" id="l-accent">${tr('Couleur d’accent')}</div>
        <div class="accents" role="group" aria-labelledby="l-accent">${COLORS.map(c => `<button class="dot d-${c}${s.accent === c ? ' on' : ''}" data-setting="accent:${c}" title="${tr('Accent : {nom}', { nom: accentLabel(c) })}" aria-label="${tr('Accent : {nom}', { nom: accentLabel(c) })}" aria-pressed="${s.accent === c}"></button>`).join('')}</div>${help('', 'accent')}</div>`),
      segRow(s, 'density', tr('Densité'), tr('Espacement des cartes')),
      segRow(s, 'fontSize', tr('Taille du texte')),
      swRow(s, 'motion', tr('Animations'), tr('Toujours coupées si le système demande de les réduire')),
      row(tr('aperçu'), `<div class="srow"><div class="slbl">${tr('Aperçu')}</div><div class="spreview" aria-label="${tr('Aperçu de l’apparence')}">
        <div class="note pv c-yellow"><h3>${tr('Courses')}</h3><div class="body short"><div class="ck"><input type="checkbox" tabindex="-1" disabled><span>${tr('Lait')}</span></div><div class="ck done"><input type="checkbox" checked tabindex="-1" disabled><span>${tr('Pain')}</span></div></div><div class="tags"><span class="tag">${tr('#maison')}</span></div></div>
        <div class="task pv doing"><span class="chk"></span><div class="tmain"><div class="ttitle">${tr('Renouveler le certificat')}</div><div class="tmeta"><span class="badge today">${ico('cal')}${tr('Aujourd’hui')}</span></div></div><span class="prio p3">${ico('prio3')}</span></div>
        <div class="row"><span class="btn primary" aria-hidden="true">${tr('Bouton principal')}</span><span class="chip on" aria-hidden="true">${tr('Filtre actif')}</span></div></div></div>`)
    ],
    window: [
      picRow(s, 'dock', tr('Position'), tr('Collé au bord gauche ou droit de l’écran, ou fenêtre libre')),
      row(tr('largeur du panneau'), `<div class="srow"><div class="slbl" id="l-width">${tr('Largeur du panneau : {n} px', { n: `<span id="wv">${s.width}</span>` })}</div>
        <input type="range" id="wRange" min="${WIDTH.min}" max="${WIDTH.max}" step="10" value="${s.width}" aria-labelledby="l-width" ${s.dock === 'float' ? 'disabled' : ''}>${help(s.dock === 'float' ? tr('En mode flottant, redimensionnez la fenêtre à la souris') : tr('Ou faites glisser la poignée du bord intérieur du panneau (le curseur devient ↔)'), 'width')}</div>`),
      swRow(s, 'alwaysOnTop', tr('Toujours au premier plan')),
      swRow(s, 'autoHide', tr('Masquage automatique'), tr('Le panneau se replie sur le bord et se rouvre au survol')),
      ...(i.platform === 'win32' ? [swRow(s, 'reserveSpace', tr('Réserver l’espace à l’écran'), s.autoHide ? tr('Sans effet tant que le masquage automatique est actif') : tr('Les autres fenêtres se redimensionnent au lieu de passer dessous'))] : [])
    ],
    items: [
      segRow(s, 'noteColumns', tr('Notes dans un panneau étroit'), tr('Un panneau large en affiche davantage')),
      segRow(s, 'taskSort', tr('Tri des tâches'), tr('Le premier glisser-déposer repasse en tri manuel')),
      row(tr('modèles de notes et de tâches'), `<div class="srow"><div class="slbl">${tr('Modèles')}</div><div class="row"><button class="btn" data-sa2="open-templates">${tr('Gérer les modèles')}</button></div><small class="shelp">${tr('Modèles intégrés et les vôtres, {{date}} remplacé à la création')}</small></div>`)
    ],
    reminders: [
      swRow(s, 'reminders', tr('Rappel quotidien des échéances'), tr('Une notification à partir de 9 h : tâches du jour et en retard')),
      row(tr('rappels à heure précise report'), `<div class="srow"><div class="slbl">${tr('Rappels à heure précise')}</div><p class="note-line">${tr('Se règlent dans chaque tâche (date et heure, +1 h, demain 9 h) ; la notification propose un report (10 min, 1 h, demain 9 h).')}</p></div>`)
    ],
    google: [row(tr('google tasks drive agenda contacts synchronisation connexion identifiants oauth'), `<div class="srow">${googleHtml(s)}</div>`)],
    data: [
      segRow(s, 'trashDays', tr('Conserver la corbeille'), tr('Durée pendant laquelle une note ou tâche supprimée reste récupérable')),
      row(tr('corbeille ouvrir'), `<div class="srow"><div class="row"><button class="btn" data-sa2="open-trash">${tr('Ouvrir la corbeille ({n})', { n: st.trash.length })}</button></div></div>`),
      row(tr('emplacement dossier fichier taille dernier enregistrement'), `<div class="srow"><div class="slbl">${tr('Emplacement')}</div><p class="note-line">${tr('Tout est enregistré sur cet ordinateur, sans compte ni cloud.')}</p>${dataHtml()}</div>`),
      row(tr('sauvegardes quotidiennes restaurer revenir version précédente'), `<div class="srow"><div class="slbl">${tr('Sauvegardes automatiques')}</div><p class="note-line">${tr('Une par jour (14 jours), une copie récente, et une copie avant chaque restauration.')}</p>${backupsHtml()}</div>`),
      row(tr('exporter json markdown zip pièces jointes sauvegarde'), `<div class="srow"><div class="slbl">${tr('Exporter')}</div>
        <label class="ckline"><input type="checkbox" id="expFiles" ${ui.exportFiles ? 'checked' : ''}> ${tr('Inclure les pièces jointes (archive .zip)')}</label>
        <div class="row wrap"><button class="btn" data-sa2="export-json">${ui.exportFiles ? tr('Exporter (.zip)') : tr('Exporter (JSON)')}</button><button class="btn" data-sa2="export-md">${tr('Exporter (Markdown)')}</button></div><small class="shelp">${tr('JSON / .zip : sauvegarde complète réimportable · Markdown : lisible partout')}</small></div>`),
      row(tr('importer sauvegarde zip google keep takeout'), `<div class="srow"><div class="slbl">${tr('Importer')}</div><div class="row wrap"><button class="btn" data-sa2="import">${tr('Importer une sauvegarde…')}</button><button class="btn" data-sa2="import-keep" title="${tr('Export Google Takeout : le .zip ou les .json du dossier Keep')}">${tr('Importer depuis Keep…')}</button><button class="btn" data-sa2="import-files">${tr('Importer des fichiers…')}</button></div><small class="shelp">${tr('Sauvegarde .json ou .zip : remplace le contenu actuel (annulable) · Fichiers .md / .txt : une note chacun (aussi en les déposant sur le panneau)')}</small></div>`)
    ],
    shortcuts: [
      row(tr('raccourcis globaux partout système'), `<div class="lbl">${tr(WHERE_LABELS.global)}</div><p class="note-line">${tr('Actifs même quand NoteDock est masqué. Cliquez sur un raccourci puis tapez la nouvelle combinaison.')}</p>`),
      hotkeyRow(s, 'hotkeyShow'), hotkeyRow(s, 'hotkeyQuick'),
      row(`${tr('raccourcis clavier modifier personnaliser')} ${SHORTCUTS.filter(x => x.where !== 'global').map(x => `${tr(x.label)} ${keysFor(x, s.keymap).map(displayCombo).join(' ')}`).join(' ')}`, `<div class="srow"><p class="note-line">${tr('Cliquez sur un raccourci puis tapez la nouvelle combinaison (dans le panneau : avec Ctrl ou Alt).')}</p>${shortcutsHtml(s.keymap)}</div>`)
    ],
    about: [row(tr('à propos version journal technique quitter licence'), `<div class="srow"><p class="note-line">NoteDock ${esc(i.version)} · Electron ${esc(i.electron)} · ${esc(i.platform)} · ${tr('licence GNU GPL v3')}</p>
      <div class="row wrap"><button class="btn" data-sa2="open-logs">${tr('Journal technique')}</button><button class="btn danger" data-sa2="quit">${tr('Quitter NoteDock')}</button></div></div>`)]
  };
}

/** Contenu du panneau de droite : la catégorie active, ou les résultats de la recherche (toutes catégories). */
export function settingsPanelHtml(st) {
  cur = st.settings;
  const all = sections(st), q = ui.settingsQ || '';
  if (q.trim()) {
    const parts = CATS.map(([id]) => {
      const label = catLabel(id);
      const hits = all[id].filter(r => matchSetting(`${label} ${r.search}`, q));
      return hits.length ? `<h3 class="scat-title">${label}</h3>${hits.map(r => r.html).join('')}` : '';
    }).join('');
    return parts || `<div class="empty"><b>${tr('Aucun réglage ne correspond')}</b><span>${tr('Essayez un autre mot (ex. « thème », « largeur », « Keep »).')}</span></div>`;
  }
  const cat = validCat(ui.settingsCat);
  // Bouton discret, et seulement s'il y a quelque chose à rétablir dans la catégorie.
  const reset = CAT_KEYS[cat] && Object.keys(resetPatch(st.settings, cat)).length ? `<button class="btn ghost sm" data-sreset="${cat}" title="${tr('Remettre les réglages de cette catégorie à leur valeur par défaut')}">${ico('refresh')}${tr('Rétablir')}</button>` : '';
  return `<div class="scat-head"><h3 class="scat-title">${catLabel(cat)}</h3>${reset}</div>${all[cat].map(r => r.html).join('')}`;
}

/** Panneau étroit (< 560 px) : liste des catégories, puis la catégorie choisie avec un bouton de retour. Large : côte à côte. */
export const NARROW_QUERY = '(max-width: 559px)';
export const narrow = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(NARROW_QUERY).matches;

const CAT_ICONS = { general: 'gear', appearance: 'brush', window: 'dockR', items: 'checksq', reminders: 'bell', google: 'cloud', data: 'disk', shortcuts: 'keyb', about: 'info' };
/** Valeur actuelle résumée sous le nom d'une catégorie (liste du panneau étroit). */
function catSummary(id, s) {
  const val = k => tr((CHOICES[k].find(([v]) => v === s[k]) || ['', ''])[1]), onOff = b => (b ? tr('Actif') : tr('Désactivé'));
  switch (id) {
    case 'general': return `${tr('Mises à jour')} : ${onOff(s.autoUpdate)}`;
    case 'appearance': return `${val('theme')} · ${accentLabel(s.accent)}`;
    case 'window': return s.dock === 'float' ? val('dock') : `${val('dock')} · ${s.width} px`;
    case 'items': return val('taskSort');
    case 'reminders': return onOff(s.reminders);
    case 'google': return ctx.google.connected ? esc(ctx.google.email || tr('Connecté')) : tr('Non connecté');
    case 'data': return `${tr('Corbeille')} : ${val('trashDays')}`;
    case 'shortcuts': return s.hotkeyShow ? esc(displayCombo(hotkeyLabel(s.hotkeyShow))) : tr('Désactivé');
    default: return `NoteDock ${esc(ctx.info.version)}`;
  }
}

export function settingsHtml(st) {
  const cat = validCat(ui.settingsCat), searching = !!(ui.settingsQ || '').trim();
  const nav = CATS.map(([id]) => {
    const label = catLabel(id);
    const on = id === cat && !searching;
    return `<button class="scat${on ? ' on' : ''}" role="tab" id="tab-${id}" data-scat="${id}" aria-selected="${on}" aria-controls="setPanel" tabindex="${on || (searching && id === cat) ? 0 : -1}">${ico(CAT_ICONS[id] || 'gear')}<span class="sl">${label}</span><small>${catSummary(id, st.settings)}</small><span class="sgo">${ico('right')}</span></button>`;
  }).join('');
  return `<div class="sheet plain tall settings${ui.settingsHome && !searching ? ' home' : ''}" role="dialog" aria-modal="true" aria-label="${tr('Paramètres')}" tabindex="-1">
  <div class="s-top"><button class="ib sback" data-sback title="${tr('Retour')}">${ico('left')}</button><b class="stitle">${tr('Paramètres')}</b><span class="grow"></span><button class="ib" data-sa="close" title="${tr('Fermer (Échap)')}">${ico('x')}</button></div>
  <div class="ssearch"><span class="sicon2">${ico('search')}</span><input id="setQ" class="s-in" type="search" placeholder="${tr('Rechercher un réglage…  (Ctrl+F)')}" aria-label="${tr('Rechercher un réglage')}" autocomplete="off" spellcheck="false" value="${esc(ui.settingsQ || '')}"></div>
  <div class="sbody">
    <nav class="snav" role="tablist" aria-orientation="vertical" aria-label="${tr('Catégories')}">${nav}</nav>
    <div class="spanel" id="setPanel" role="tabpanel" aria-labelledby="tab-${cat}" aria-live="polite">${settingsPanelHtml(st)}</div>
  </div></div>`;
}
