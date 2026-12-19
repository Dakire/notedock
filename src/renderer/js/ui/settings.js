import { esc } from '../core/util.js';
import { COLORS, WIDTH } from '../core/schema.js';
import { CATS, CAT_KEYS, CHOICES, catLabel, defaultLabel, accentLabel, matchSetting, validCat } from '../core/settingsmeta.js';
import { SHORTCUTS, WHERE_LABELS, HOTKEY_DEFAULTS, HOTKEY_LABELS, hotkeyLabel, keysFor, editableShortcut } from '../core/keys.js';
import { ico } from './icons.js';
import { ui } from './ui.js';

// Contexte injecté par main.js (infos app + état des mises à jour, de Google et des données).
const ctx = {
  info: { version: '?', electron: '?', platform: '?', packaged: false }, update: { state: 'idle' },
  google: { configured: false, connected: false, persistent: true, email: '', editing: false }, gsync: { state: 'idle', message: '' },
  data: { file: '', size: 0, saved: 0, items: [], loaded: false },
  hotkeys: { show: 'ok', quick: 'ok' }
};
export const setContext = patch => Object.assign(ctx, patch);

/* ---------- contrôles ---------- */
const help = (text, key) => {
  const parts = [text, key ? `Par défaut : ${defaultLabel(key)}` : ''].filter(Boolean);
  return parts.length ? `<small class="shelp">${parts.join(' · ')}</small>` : '';
};
const seg = (key, items, cur, labelId) =>
  `<div class="segb" role="group" aria-labelledby="${labelId}">${items.map(([v, l]) => `<button data-setting="${key}:${v}" class="${cur === v ? 'on' : ''}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div>`;
const sw = (key, on, label, hint = '', withDefault = true) =>
  `<button class="mi" data-toggle="${key}" role="switch" aria-checked="${on}"><span>${label}${hint || withDefault ? `<small>${[hint, withDefault ? `Par défaut : ${defaultLabel(key)}` : ''].filter(Boolean).join(' · ')}</small>` : ''}</span><span class="sw${on ? ' on' : ''}"></span></button>`;

/** Une ligne de réglage : `search` sert au filtre en direct, `html` est le rendu. */
const row = (search, html) => ({ search, html });
const segRow = (s, key, label, hint = '') => row(`${label} ${hint} ${CHOICES[key].map(c => c[1]).join(' ')}`,
  `<div class="srow"><div class="slbl" id="l-${key}">${label}</div>${seg(key, CHOICES[key], s[key], `l-${key}`)}${help(hint, key)}</div>`);
const swRow = (s, key, label, hint = '') => row(`${label} ${hint}`, `<div class="srow">${sw(key, s[key], label, hint)}</div>`);

export function updateLine(u = ctx.update) {
  switch (u.state) {
    case 'checking': return 'Recherche en cours…';
    case 'downloading': return `Téléchargement de la version ${esc(u.version)}… ${u.percent ?? 0} %`;
    case 'ready': return `Version ${esc(u.version)} prête à être installée`;
    case 'none': return 'NoteDock est à jour ✓';
    case 'error': return `⚠ ${esc(u.message || 'Échec de la vérification')}`;
    case 'disabled': return esc(u.message || 'Indisponible');
    default: return 'Aucune vérification effectuée';
  }
}

const fmtTime = ms => new Date(ms).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
export function googleLine(last = 0, g = ctx.gsync) {
  if (g.state === 'syncing') return 'Synchronisation en cours…';
  if (g.state === 'error') return `⚠ ${esc(g.message)}`;
  const warn = g.message ? ` · ${esc(g.message)}` : '';
  return (last ? `Dernière synchronisation : ${fmtTime(last)} ✓` : 'Pas encore synchronisé') + warn;
}

/* ---------- Google : assistant en trois étapes ---------- */
const STEP_CLS = { done: 'done', cur: 'cur', todo: 'todo' };
const step = (n, state, title, status, body = '') => `<li class="gstep ${STEP_CLS[state]}"${state === 'cur' ? ' aria-current="step"' : ''}>
  <div class="gs-head"><span class="gs-n" aria-hidden="true">${state === 'done' ? '✓' : n}</span><span class="gs-t">${title}</span><span class="gs-s">${status}</span></div>${body ? `<div class="gs-body">${body}</div>` : ''}</li>`;
const pill = (cls, text) => `<span class="pill ${cls}">${text}</span>`;

/** Services Google : autorisation accordée ? réglage actif ? */
function googleServices(s, g) {
  const svc = [
    ['googleTasks', 'Google Tasks', true, 'Projets ↔ listes ; titre, description, échéance, terminée. Toutes les 5 min et à l’ouverture.'],
    ['googleCalendar', 'Google Agenda', g.calendar, 'Chaque tâche ouverte avec une échéance devient un événement « journée entière », ou de 30 min à l’heure de son rappel s’il tombe ce jour-là (NoteDock → Agenda). Retiré à la fin de la tâche.'],
    ['googleDrive', 'Google Drive', g.drive, 'Un fichier .md par note dans Mon Drive › NoteDock.'],
    [null, 'Google Contacts', g.contacts, 'Lecture seule : chercher un contact depuis une tâche.']
  ];
  return `<ul class="gsvc">${svc.map(([key, name, granted, desc]) => {
    const state = !granted ? pill('warn', 'Autorisation manquante') : !key ? pill('ok', 'Disponible') : s[key] ? pill('ok', 'Actif') : pill('', 'Désactivé');
    const ctl = !granted ? '<button class="btn" data-sa2="g-connect">Autoriser</button>'
      : key ? `<button class="sw${s[key] ? ' on' : ''}" data-toggle="${key}" role="switch" aria-checked="${!!s[key]}" aria-label="${name}"></button>` : '';
    return `<li><div class="gsvc-main"><span class="gsvc-name">${name}</span>${state}<small class="shelp">${desc}</small></div>${ctl}</li>`;
  }).join('')}</ul>`;
}

function googleHtml(s) {
  const g = ctx.google, busy = ctx.gsync.state === 'syncing';
  const hasClient = g.configured && !g.editing, connected = hasClient && g.connected;
  const form = `<p class="note-line">Créez vos identifiants OAuth (gratuit, 5 min) en suivant le <a href="#" data-url="https://github.com/Dakire/notedock/blob/main/docs/google-setup.md">guide pas à pas</a>, puis collez-les ici. Ils restent sur cet ordinateur.</p>
    <div class="lbl"><label for="gId">ID client</label></div><input class="s-in" id="gId" autocomplete="off" spellcheck="false" placeholder="xxxx.apps.googleusercontent.com">
    <div class="lbl"><label for="gSecret">Secret client</label></div><input class="s-in" id="gSecret" type="password" autocomplete="off" spellcheck="false" placeholder="GOCSPX-…">
    <div class="row"><button class="btn primary" data-sa2="g-save">Enregistrer</button>${g.editing ? '<button class="btn" data-sa2="g-cancel">Annuler</button>' : ''}</div>`;
  const s1 = hasClient
    ? step(1, 'done', 'Identifiants OAuth', 'Enregistrés', connected ? '' : '<div class="row"><button class="btn" data-sa2="g-edit">Modifier les identifiants</button></div>')
    : step(1, 'cur', 'Identifiants OAuth', 'À renseigner', form);
  const s2 = !hasClient ? step(2, 'todo', 'Connexion du compte', 'Après l’étape 1')
    : connected ? step(2, 'done', 'Connexion du compte', `Connecté${g.email ? ` : ${esc(g.email)}` : ''}${g.persistent ? '' : ' · session uniquement (trousseau indisponible)'}`)
      : step(2, 'cur', 'Connexion du compte', 'Non connecté', `<p class="note-line">Une page Google s’ouvre dans le navigateur : autorisez NoteDock, puis revenez ici.</p><div class="row"><button class="btn primary" data-sa2="g-connect" ${busy ? 'disabled' : ''}>Se connecter à Google</button></div>`);
  const s3 = !connected ? step(3, 'todo', 'Services synchronisés', 'Après l’étape 2')
    : step(3, 'cur', 'Services synchronisés', `${['googleTasks', 'googleCalendar', 'googleDrive'].filter(k => s[k]).length} actif(s)`, `${googleServices(s, g)}
      <p class="note-line" id="gLine" role="status">${googleLine(s.googleLast)}</p>
      <div class="row wrap"><button class="btn" data-sa2="g-sync" ${busy ? 'disabled' : ''}>${ico('refresh')} Synchroniser maintenant</button><button class="btn danger" data-sa2="g-disconnect">Se déconnecter</button></div>`);
  return `<ol class="gsteps" aria-label="Configuration de Google">${s1}${s2}${s3}</ol>`;
}

/* ---------- Données ---------- */
export const fmtSize = n => (n < 1024 ? `${n} o` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0).replace('.', ',')} Ko` : `${(n / 1048576).toFixed(1).replace('.', ',')} Mo`);
const fmtDate = ms => new Date(ms).toLocaleString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const KIND_LABELS = { daily: 'Quotidienne', rolling: 'Copie récente', pre: 'Avant restauration', migration: 'Avant mise à jour du format' };
export const backupLabel = it => `${KIND_LABELS[it.kind] || 'Sauvegarde'} · état du ${fmtDate(it.mtime)}`;

function dataHtml() {
  const d = ctx.data;
  if (!d.loaded) return '<p class="note-line">Lecture…</p>';
  return `<dl class="dinfo"><dt>Fichier</dt><dd class="path">${esc(d.file)}</dd><dt>Taille</dt><dd>${fmtSize(d.size)}</dd>
    <dt>Dernier enregistrement</dt><dd>${d.saved ? fmtDate(d.saved) : '—'}</dd></dl>
    <div class="row"><button class="btn" data-sa2="open-data">Ouvrir le dossier de données</button></div>`;
}
function backupsHtml() {
  const d = ctx.data;
  if (!d.loaded) return '';
  if (!d.items.length) return '<p class="note-line">Aucune sauvegarde pour l’instant : la première est faite au prochain enregistrement.</p>';
  return `<ul class="bklist" aria-label="Sauvegardes disponibles">${d.items.map(it => `<li><span class="bk-main"><span>${esc(backupLabel(it))}</span><small class="shelp">${fmtSize(it.size)}</small></span>
    <button class="btn" data-restore="${esc(it.name)}" aria-label="Restaurer : ${esc(backupLabel(it))}">Restaurer</button></li>`).join('')}</ul>`;
}

/* ---------- Raccourcis globaux ---------- */
const HK_STATUS = { taken: '⚠ Inactif : déjà pris par une autre application', same: '⚠ Inactif : identique à l’autre raccourci', off: 'Désactivé' };
function hotkeyRow(s, key) {
  const id = key === 'hotkeyShow' ? 'show' : 'quick', rec = ui.hkRec === key;
  const status = rec ? (ui.hkMsg || 'Appuyez sur la combinaison voulue · Échap : annuler') : HK_STATUS[ctx.hotkeys[id]] || '';
  const label = HOTKEY_LABELS[key];
  return row(`raccourci global personnaliser ${label} ${s[key]}`, `<div class="srow"><div class="slbl" id="l-${key}">${label}</div>
    <div class="row wrap"><button class="btn hkbtn${rec ? ' rec' : ''}" data-hk="${key}" aria-pressed="${rec}" aria-labelledby="l-${key} hk-${key}" aria-describedby="hs-${key}"><span id="hk-${key}">${rec ? 'Appuyez…' : s[key] ? hotkeyLabel(s[key]).split('+').map(keyCap).join('+') : 'Désactivé'}</span></button>
    ${s[key] && !rec ? `<button class="btn" data-hkoff="${key}">Désactiver</button>` : ''}</div>
    <small class="shelp" id="hs-${key}" role="status">${[status, `Par défaut : ${hotkeyLabel(HOTKEY_DEFAULTS[key])}`].filter(Boolean).join(' · ')}</small></div>`);
}

const keyCap = k => `<kbd>${esc(k)}</kbd>`;
const caps = keys => (keys.length ? keys.map(k => `<span class="kc">${k.split(/\+(?=.)/).map(keyCap).join('+')}</span>`).join(' ') : '<span class="shelp">Désactivé</span>');
/**
 * Raccourcis du panneau : un bouton par raccourci modifiable (clic puis combinaison, comme les globaux), « Désactiver »,
 * « Rétablir » s'il est personnalisé. Entrée / Espace / Échap restent fixes.
 */
function shortcutLine(s, keymap) {
  const keys = keysFor(s, keymap);
  if (!editableShortcut(s.id)) return `<dt>${caps(keys)}</dt><dd>${esc(s.label)} <small class="shelp">(fixe)</small></dd>`;
  const key = `kb:${s.id}`, rec = ui.hkRec === key, custom = Object.prototype.hasOwnProperty.call(keymap || {}, s.id);
  const help = rec ? (ui.hkMsg || 'Appuyez sur la combinaison voulue · Échap : annuler') : custom ? `Par défaut : ${s.keys.join(' ou ')}` : '';
  return `<dt><button class="btn hkbtn kbbtn${rec ? ' rec' : ''}" data-hk="${key}" aria-pressed="${rec}" aria-label="Modifier le raccourci : ${esc(s.label)} (actuel : ${esc(keys.join(' ou ') || 'désactivé')})">${rec ? 'Appuyez…' : caps(keys)}</button></dt>
    <dd>${esc(s.label)}${rec ? '' : `${keys.length ? ` <button class="lnk" data-kboff="${s.id}">Désactiver</button>` : ''}${custom ? ` <button class="lnk" data-kbreset="${s.id}">Rétablir</button>` : ''}`}${help ? `<small class="shelp" role="status">${esc(help)}</small>` : ''}</dd>`;
}
function shortcutsHtml(keymap) {
  return Object.entries(WHERE_LABELS).map(([w, title]) => {
    const list = w === 'global' ? [] : SHORTCUTS.filter(s => s.where === w); // globaux : lignes modifiables au-dessus
    return list.length ? `<div class="lbl">${title}</div><dl class="keys">${list.map(s => shortcutLine(s, keymap)).join('')}</dl>` : '';
  }).join('');
}

/** Toutes les lignes, rangées par catégorie. */
function sections(st) {
  const s = st.settings, u = ctx.update, i = ctx.info;
  const busy = u.state === 'checking' || u.state === 'downloading';
  const canCheck = u.state !== 'disabled' && !busy;
  return {
    general: [
      swRow(s, 'openAtLogin', 'Lancer au démarrage de l’ordinateur', i.packaged ? '' : 'Effectif uniquement dans la version installée'),
      row('mises à jour automatiques rechercher version installer', `<div class="srow"><div class="slbl">Mises à jour</div>
        <p class="note-line" id="updLine" role="status">${updateLine()}</p>
        ${sw('autoUpdate', s.autoUpdate, 'Rechercher automatiquement', 'Au démarrage puis toutes les 6 h')}
        <div class="row wrap"><button class="btn" data-sa2="update-check" ${canCheck ? '' : 'disabled'}>${ico('refresh')} Rechercher maintenant</button>
        ${u.state === 'ready' ? `<button class="btn primary" data-sa2="update-install">${ico('download')} Redémarrer et installer</button>` : ''}</div></div>`)
    ],
    appearance: [
      segRow(s, 'theme', 'Thème', 'Système suit le réglage clair / sombre de l’ordinateur'),
      row(`couleur d accent ${COLORS.map(accentLabel).join(' ')}`, `<div class="srow"><div class="slbl" id="l-accent">Couleur d’accent</div>
        <div class="accents" role="group" aria-labelledby="l-accent">${COLORS.map(c => `<button class="dot d-${c}${s.accent === c ? ' on' : ''}" data-setting="accent:${c}" title="Accent : ${accentLabel(c)}" aria-label="Accent ${accentLabel(c)}" aria-pressed="${s.accent === c}"></button>`).join('')}</div>${help('', 'accent')}</div>`),
      segRow(s, 'density', 'Densité', 'Espacement des cartes'),
      segRow(s, 'fontSize', 'Taille du texte'),
      row('aperçu', `<div class="srow"><div class="slbl">Aperçu</div><div class="spreview" aria-label="Aperçu de l’apparence">
        <div class="note pv c-yellow"><h3>Courses</h3><div class="body short"><div class="ck"><input type="checkbox" tabindex="-1" disabled><span>Lait</span></div><div class="ck done"><input type="checkbox" checked tabindex="-1" disabled><span>Pain</span></div></div><div class="tags"><span class="tag">#maison</span></div></div>
        <div class="task pv doing"><span class="chk"></span><div class="tmain"><div class="ttitle">Renouveler le certificat</div><div class="tmeta"><span class="badge today">${ico('cal')}Aujourd’hui</span><span class="badge p3">${ico('flag')}Haute</span></div></div></div>
        <div class="row"><span class="btn primary" aria-hidden="true">Bouton principal</span><span class="chip on" aria-hidden="true">Filtre actif</span></div></div></div>`)
    ],
    window: [
      segRow(s, 'dock', 'Position', 'Collé au bord gauche ou droit de l’écran, ou fenêtre libre'),
      row('largeur du panneau', `<div class="srow"><div class="slbl" id="l-width">Largeur du panneau : <span id="wv">${s.width}</span> px</div>
        <input type="range" id="wRange" min="${WIDTH.min}" max="${WIDTH.max}" step="10" value="${s.width}" aria-labelledby="l-width" ${s.dock === 'float' ? 'disabled' : ''}>${help(s.dock === 'float' ? 'En mode flottant, redimensionnez la fenêtre à la souris' : 'Ou faites glisser la poignée du bord intérieur du panneau (le curseur devient ↔)', 'width')}</div>`),
      swRow(s, 'alwaysOnTop', 'Toujours au premier plan'),
      swRow(s, 'autoHide', 'Masquage automatique', 'Le panneau se replie sur le bord et se rouvre au survol'),
      ...(i.platform === 'win32' ? [swRow(s, 'reserveSpace', 'Réserver l’espace à l’écran', s.autoHide ? 'Sans effet tant que le masquage automatique est actif' : 'Les autres fenêtres se redimensionnent au lieu de passer dessous')] : [])
    ],
    items: [
      segRow(s, 'taskSort', 'Tri des tâches', 'Le premier glisser-déposer repasse en tri manuel'),
      row('modèles de notes et de tâches', `<div class="srow"><div class="slbl">Modèles</div><div class="row"><button class="btn" data-sa2="open-templates">Gérer les modèles</button></div><small class="shelp">Modèles intégrés et les vôtres, ${'{{date}}'} remplacé à la création</small></div>`)
    ],
    reminders: [
      swRow(s, 'reminders', 'Rappel quotidien des échéances', 'Une notification à partir de 9 h : tâches du jour et en retard'),
      row('rappels à heure précise report', '<div class="srow"><div class="slbl">Rappels à heure précise</div><p class="note-line">Se règlent dans chaque tâche (date et heure, +1 h, demain 9 h) ; la notification propose un report (10 min, 1 h, demain 9 h).</p></div>')
    ],
    google: [row('google tasks drive agenda contacts synchronisation connexion identifiants oauth', `<div class="srow">${googleHtml(s)}</div>`)],
    data: [
      segRow(s, 'trashDays', 'Conserver la corbeille', 'Durée pendant laquelle une note ou tâche supprimée reste récupérable'),
      row('corbeille ouvrir', `<div class="srow"><div class="row"><button class="btn" data-sa2="open-trash">Ouvrir la corbeille (${st.trash.length})</button></div></div>`),
      row('emplacement dossier fichier taille dernier enregistrement', `<div class="srow"><div class="slbl">Emplacement</div><p class="note-line">Tout est enregistré sur cet ordinateur, sans compte ni cloud.</p>${dataHtml()}</div>`),
      row('sauvegardes quotidiennes restaurer revenir version précédente', `<div class="srow"><div class="slbl">Sauvegardes automatiques</div><p class="note-line">Une par jour (14 jours), une copie récente, et une copie avant chaque restauration.</p>${backupsHtml()}</div>`),
      row('exporter json markdown zip pièces jointes sauvegarde', `<div class="srow"><div class="slbl">Exporter</div>
        <label class="ckline"><input type="checkbox" id="expFiles" ${ui.exportFiles ? 'checked' : ''}> Inclure les pièces jointes (archive .zip)</label>
        <div class="row wrap"><button class="btn" data-sa2="export-json">${ui.exportFiles ? 'Exporter (.zip)' : 'Exporter (JSON)'}</button><button class="btn" data-sa2="export-md">Exporter (Markdown)</button></div><small class="shelp">JSON / .zip : sauvegarde complète réimportable · Markdown : lisible partout</small></div>`),
      row('importer sauvegarde zip google keep takeout', `<div class="srow"><div class="slbl">Importer</div><div class="row wrap"><button class="btn" data-sa2="import">Importer une sauvegarde…</button><button class="btn" data-sa2="import-keep" title="Export Google Takeout : le .zip ou les .json du dossier Keep">Importer depuis Keep…</button><button class="btn" data-sa2="import-files">Importer des fichiers…</button></div><small class="shelp">Sauvegarde .json ou .zip : remplace le contenu actuel (annulable) · Fichiers .md / .txt : une note chacun (aussi en les déposant sur le panneau)</small></div>`)
    ],
    shortcuts: [
      row('raccourcis globaux partout système', `<div class="lbl">${WHERE_LABELS.global}</div><p class="note-line">Actifs même quand NoteDock est masqué. Cliquez sur un raccourci puis tapez la nouvelle combinaison.</p>`),
      hotkeyRow(s, 'hotkeyShow'), hotkeyRow(s, 'hotkeyQuick'),
      row(`raccourcis clavier modifier personnaliser ${SHORTCUTS.filter(x => x.where !== 'global').map(x => `${x.label} ${keysFor(x, s.keymap).join(' ')}`).join(' ')}`, `<div class="srow"><p class="note-line">Cliquez sur un raccourci puis tapez la nouvelle combinaison (dans le panneau : avec Ctrl ou Alt).</p>${shortcutsHtml(s.keymap)}</div>`)
    ],
    about: [row('à propos version journal technique quitter licence', `<div class="srow"><p class="note-line">NoteDock ${esc(i.version)} · Electron ${esc(i.electron)} · ${esc(i.platform)} · licence MIT</p>
      <div class="row wrap"><button class="btn" data-sa2="open-logs">Journal technique</button><button class="btn danger" data-sa2="quit">Quitter NoteDock</button></div></div>`)]
  };
}

/** Contenu du panneau de droite : la catégorie active, ou les résultats de la recherche (toutes catégories). */
export function settingsPanelHtml(st) {
  const all = sections(st), q = ui.settingsQ || '';
  if (q.trim()) {
    const parts = CATS.map(([id, label]) => {
      const hits = all[id].filter(r => matchSetting(`${label} ${r.search}`, q));
      return hits.length ? `<h3 class="scat-title">${label}</h3>${hits.map(r => r.html).join('')}` : '';
    }).join('');
    return parts || `<div class="empty"><b>Aucun réglage ne correspond</b><span>Essayez un autre mot (ex. « thème », « largeur », « Keep »).</span></div>`;
  }
  const cat = validCat(ui.settingsCat);
  const reset = CAT_KEYS[cat] ? `<button class="btn" data-sreset="${cat}" title="Remettre les réglages de cette catégorie à leur valeur par défaut">↺ Rétablir les valeurs par défaut</button>` : '';
  return `<div class="scat-head"><h3 class="scat-title">${catLabel(cat)}</h3>${reset}</div>${all[cat].map(r => r.html).join('')}`;
}

/** Panneau étroit (< 560 px) : catégories en bande d'onglets horizontale au lieu d'une colonne. */
export const NARROW_QUERY = '(max-width: 559px)';
const narrow = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(NARROW_QUERY).matches;

export function settingsHtml(st) {
  const cat = validCat(ui.settingsCat), searching = !!(ui.settingsQ || '').trim();
  const nav = CATS.map(([id, label]) => {
    const on = id === cat && !searching;
    return `<button class="scat${on ? ' on' : ''}" role="tab" id="tab-${id}" data-scat="${id}" aria-selected="${on}" aria-controls="setPanel" tabindex="${on || (searching && id === cat) ? 0 : -1}">${label}</button>`;
  }).join('');
  return `<div class="sheet plain tall settings" role="dialog" aria-modal="true" aria-label="Paramètres" tabindex="-1">
  <div class="s-top"><b class="stitle">Paramètres</b><span class="grow"></span><button class="ib" data-sa="close" title="Fermer (Échap)">${ico('x')}</button></div>
  <div class="ssearch"><span class="sicon2">${ico('search')}</span><input id="setQ" class="s-in" type="search" placeholder="Rechercher un réglage…  (Ctrl+F)" aria-label="Rechercher un réglage" autocomplete="off" spellcheck="false" value="${esc(ui.settingsQ || '')}"></div>
  <div class="sbody">
    <nav class="snav" role="tablist" aria-orientation="${narrow() ? 'horizontal' : 'vertical'}" aria-label="Catégories">${nav}</nav>
    <div class="spanel" id="setPanel" role="tabpanel" aria-labelledby="tab-${cat}" aria-live="polite">${settingsPanelHtml(st)}</div>
  </div></div>`;
}
