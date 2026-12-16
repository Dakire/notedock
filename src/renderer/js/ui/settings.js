import { esc } from '../core/util.js';
import { COLORS, WIDTH } from '../core/schema.js';
import { CATS, CAT_KEYS, CHOICES, catLabel, defaultLabel, accentLabel, matchSetting, validCat } from '../core/settingsmeta.js';
import { SHORTCUTS, WHERE_LABELS } from '../core/keys.js';
import { ico } from './icons.js';
import { ui } from './ui.js';

// Contexte injecté par main.js (infos app + état des mises à jour, de Google et des données).
const ctx = {
  info: { version: '?', electron: '?', platform: '?', packaged: false }, update: { state: 'idle' },
  google: { configured: false, connected: false, persistent: true, email: '', editing: false }, gsync: { state: 'idle', message: '' }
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

function googleHtml(s) {
  const g = ctx.google, busy = ctx.gsync.state === 'syncing';
  if (!g.configured || g.editing) {
    return `<p class="note-line">Synchronisez vos tâches avec Google Tasks. Créez d’abord vos identifiants OAuth (gratuit, 5 min) : <a href="#" data-url="https://github.com/Dakire/notedock/blob/main/docs/google-setup.md">guide pas à pas</a>.</p>
    <div class="lbl">ID client</div><input class="s-in" id="gId" autocomplete="off" spellcheck="false" placeholder="xxxx.apps.googleusercontent.com" aria-label="ID client Google">
    <div class="lbl">Secret client</div><input class="s-in" id="gSecret" type="password" autocomplete="off" spellcheck="false" placeholder="GOCSPX-…" aria-label="Secret client Google">
    <div class="row"><button class="btn primary" data-sa2="g-save">Enregistrer</button>${g.editing ? '<button class="btn" data-sa2="g-cancel">Annuler</button>' : ''}</div>`;
  }
  if (!g.connected) {
    return `<p class="note-line">Identifiants enregistrés. Connectez votre compte : une page Google s’ouvre dans le navigateur.</p>
    <div class="row wrap"><button class="btn primary" data-sa2="g-connect" ${busy ? 'disabled' : ''}>Se connecter à Google</button><button class="btn" data-sa2="g-edit">Modifier les identifiants</button></div>`;
  }
  return `<p class="note-line">Connecté${g.email ? ` : ${esc(g.email)}` : ''}${g.persistent ? '' : ' · session uniquement (trousseau indisponible)'}</p>
    ${g.contacts && g.drive && g.calendar ? '' : `<div class="row wrap"><span class="note-line">Autorisations manquantes : ${[g.contacts ? '' : 'contacts', g.drive ? '' : 'Drive', g.calendar ? '' : 'Agenda'].filter(Boolean).join(', ')}.</span><button class="btn" data-sa2="g-connect">Autoriser</button></div>`}
    ${sw('googleTasks', s.googleTasks, 'Synchroniser les tâches avec Google Tasks', 'Projets ↔ listes ; titre, description, échéance, terminée. Toutes les 5 min et à l’ouverture.')}
    ${g.calendar ? sw('googleCalendar', s.googleCalendar, 'Échéances dans Google Agenda', 'Chaque tâche ouverte avec une échéance devient un événement « journée entière » (sens unique : NoteDock → Agenda). Retiré à la fin de la tâche.') : ''}
    ${g.drive ? sw('googleDrive', s.googleDrive, 'Synchroniser les notes avec Google Drive', 'Un fichier .md par note dans Mon Drive › NoteDock (lisible et sauvegardé partout).') : ''}
    <p class="note-line" id="gLine" role="status">${googleLine(s.googleLast)}</p>
    <div class="row wrap"><button class="btn" data-sa2="g-sync" ${busy ? 'disabled' : ''}>${ico('refresh')} Synchroniser maintenant</button><button class="btn danger" data-sa2="g-disconnect">Se déconnecter</button></div>`;
}

const keyCap = k => `<kbd>${esc(k)}</kbd>`;
function shortcutsHtml() {
  return Object.entries(WHERE_LABELS).map(([w, title]) => {
    const list = SHORTCUTS.filter(s => s.where === w);
    return list.length ? `<div class="lbl">${title}</div><dl class="keys">${list.map(s => `<dt>${s.keys.map(keyCap).join(' ')}</dt><dd>${esc(s.label)}</dd>`).join('')}</dl>` : '';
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
        <input type="range" id="wRange" min="${WIDTH.min}" max="${WIDTH.max}" step="10" value="${s.width}" aria-labelledby="l-width" ${s.dock === 'float' ? 'disabled' : ''}>${help(s.dock === 'float' ? 'En mode flottant, redimensionnez la fenêtre à la souris' : '', 'width')}</div>`),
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
      row('exporter json markdown sauvegarde', `<div class="srow"><div class="slbl">Exporter</div><div class="row wrap"><button class="btn" data-sa2="export-json">Exporter (JSON)</button><button class="btn" data-sa2="export-md">Exporter (Markdown)</button></div><small class="shelp">JSON : sauvegarde complète réimportable · Markdown : lisible partout</small></div>`),
      row('importer sauvegarde google keep takeout', `<div class="srow"><div class="slbl">Importer</div><div class="row wrap"><button class="btn" data-sa2="import">Importer une sauvegarde…</button><button class="btn" data-sa2="import-keep" title="Export Google Takeout : le .zip ou les .json du dossier Keep">Importer depuis Keep…</button></div><small class="shelp">Import de sauvegarde : remplace le contenu actuel (annulable)</small></div>`),
      row('dossier de données emplacement sauvegardes quotidiennes', `<div class="srow"><div class="slbl">Emplacement</div><p class="note-line">Tout est enregistré localement, sans compte ni cloud. Sauvegardes automatiques quotidiennes (14 jours).</p><div class="row"><button class="btn" data-sa2="open-data">Ouvrir le dossier de données</button></div></div>`)
    ],
    shortcuts: [row(`raccourcis clavier ${SHORTCUTS.map(x => `${x.label} ${x.keys.join(' ')}`).join(' ')}`, `<div class="srow">${shortcutsHtml()}</div>`)],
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
