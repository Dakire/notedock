import { esc } from '../core/util.js';
import { COLORS, WIDTH } from '../core/schema.js';
import { ico } from './icons.js';

// Contexte injecté par main.js (infos app + état des mises à jour).
const ctx = {
  info: { version: '?', electron: '?', platform: '?', packaged: false }, update: { state: 'idle' },
  google: { configured: false, connected: false, persistent: true, email: '', editing: false }, gsync: { state: 'idle', message: '' }
};
export const setContext = patch => Object.assign(ctx, patch);

const seg = (key, items, cur) =>
  `<div class="segb" role="group">${items.map(([v, l]) => `<button data-setting="${key}:${v}" class="${cur === v ? 'on' : ''}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div>`;
const sw = (key, on, label, hint = '') =>
  `<button class="mi" data-toggle="${key}" role="switch" aria-checked="${on}"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><span class="sw${on ? ' on' : ''}"></span></button>`;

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

export function settingsHtml(st) {
  const s = st.settings, u = ctx.update, i = ctx.info;
  const busy = u.state === 'checking' || u.state === 'downloading';
  const canCheck = u.state !== 'disabled' && !busy;
  return `<div class="sheet plain tall" role="dialog" aria-modal="true" aria-label="Paramètres" tabindex="-1">
  <div class="s-top"><b class="stitle">Paramètres</b><span class="grow"></span><button class="ib" data-sa="close" title="Fermer (Échap)">${ico('x')}</button></div>

  <section><h4>Apparence</h4>
    <div class="lbl">Thème</div>${seg('theme', [['system', 'Système'], ['light', 'Clair'], ['dark', 'Sombre']], s.theme)}
    <div class="lbl">Couleur d’accent</div>
    <div class="s-top accents">${COLORS.map(c => `<button class="dot d-${c}${s.accent === c ? ' on' : ''}" data-setting="accent:${c}" title="Accent : ${c}" aria-pressed="${s.accent === c}"></button>`).join('')}</div>
    <div class="lbl">Densité</div>${seg('density', [['comfortable', 'Confortable'], ['compact', 'Compact']], s.density)}
    <div class="lbl">Tri des tâches</div>${seg('taskSort', [['manual', 'Manuel (glisser-déposer)'], ['smart', 'Priorité puis échéance']], s.taskSort)}
    <div class="lbl">Taille du texte</div>${seg('fontSize', [['sm', 'Petit'], ['md', 'Normal'], ['lg', 'Grand']], s.fontSize)}
  </section>

  <section><h4>Fenêtre</h4>
    <div class="lbl">Position</div>${seg('dock', [['left', 'Gauche'], ['float', 'Flottante'], ['right', 'Droite']], s.dock)}
    <div class="lbl">Largeur du panneau : <span id="wv">${s.width}</span> px</div>
    <input type="range" id="wRange" min="${WIDTH.min}" max="${WIDTH.max}" step="10" value="${s.width}" aria-label="Largeur du panneau" ${s.dock === 'float' ? 'disabled' : ''}>
    ${sw('alwaysOnTop', s.alwaysOnTop, 'Toujours au premier plan')}
    ${sw('autoHide', s.autoHide, 'Masquage automatique', 'Le panneau se replie sur le bord et se rouvre au survol')}
    ${i.platform === 'win32' ? sw('reserveSpace', s.reserveSpace, 'Réserver l’espace à l’écran', s.autoHide ? 'Sans effet tant que le masquage automatique est actif' : 'Les autres fenêtres se redimensionnent au lieu de passer dessous (comme Sticky Notes)') : ''}
    ${sw('reminders', s.reminders, 'Rappel quotidien des échéances', 'Une notification à partir de 9 h : tâches du jour et en retard')}
    ${sw('openAtLogin', s.openAtLogin, 'Lancer au démarrage de l’ordinateur', i.packaged ? '' : 'Effectif uniquement dans la version installée')}
  </section>

  <section><h4>Mises à jour</h4>
    <p class="note-line" id="updLine" role="status">${updateLine()}</p>
    ${sw('autoUpdate', s.autoUpdate, 'Rechercher automatiquement', 'Au démarrage puis toutes les 6 h')}
    <div class="row">
      <button class="btn" data-sa2="update-check" ${canCheck ? '' : 'disabled'}>${ico('refresh')} Rechercher maintenant</button>
      ${u.state === 'ready' ? `<button class="btn primary" data-sa2="update-install">${ico('download')} Redémarrer et installer</button>` : ''}
    </div>
  </section>

  <section><h4>Google</h4>${googleHtml(s)}</section>

  <section><h4>Corbeille</h4>
    <p class="note-line">Notes et tâches supprimées : récupérables pendant…</p>
    ${seg('trashDays', [[0, 'Jamais'], [7, '7 jours'], [30, '30 jours'], [90, '90 jours']], s.trashDays)}
    <div class="row"><button class="btn" data-sa2="open-trash">Ouvrir la corbeille (${st.trash.length})</button></div>
  </section>

  <section><h4>Données</h4>
    <p class="note-line">Tout est enregistré localement, sans compte ni cloud. Sauvegardes automatiques quotidiennes (14 jours).</p>
    <div class="row wrap">
      <button class="btn" data-sa2="export-json">Exporter (JSON)</button>
      <button class="btn" data-sa2="export-md">Exporter (Markdown)</button>
      <button class="btn" data-sa2="import">Importer…</button>
      <button class="btn" data-sa2="import-keep" title="Export Google Takeout : le .zip ou les .json du dossier Keep">Importer depuis Keep…</button>
      <button class="btn" data-sa2="open-data">Dossier de données</button>
    </div>
  </section>

  <section><h4>Raccourcis</h4>
    <dl class="keys">
      <dt>Ctrl+Alt+N</dt><dd>Afficher / masquer (global)</dd>
      <dt>Ctrl+Alt+Q</dt><dd>Capture rapide (global)</dd>
      <dt>Ctrl+N</dt><dd>Nouvelle note / tâche</dd>
      <dt>Ctrl+F</dt><dd>Rechercher</dd>
      <dt>Ctrl+1 · 2 · 3</dt><dd>Tout · Notes · Tâches</dd>
      <dt>Ctrl+Entrée</dt><dd>Fermer l’éditeur</dd>
      <dt>Échap</dt><dd>Fermer / effacer la recherche</dd>
    </dl>
  </section>

  <section><h4>À propos</h4>
    <p class="note-line">NoteDock ${esc(i.version)} · Electron ${esc(i.electron)} · ${esc(i.platform)}</p>
    <div class="row wrap"><button class="btn" data-sa2="open-logs">Journal technique</button><button class="btn danger" data-sa2="quit">Quitter NoteDock</button></div>
  </section></div>`;
}
