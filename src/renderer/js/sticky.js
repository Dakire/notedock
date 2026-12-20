// Post-it : une note détachée dans sa propre fenêtre. Aucune donnée n'est stockée ici : la page principale
// envoie le contenu (sticky:note) et reçoit chaque modification (sticky:edit). Elle seule écrit sur le disque.
import { ico } from './ui/icons.js';
import { listKeys, applyFormat } from './ui/textedit.js';
import { formatFor } from './core/keys.js';
import { t, setLang, getLang } from './i18n/index.js';

const COLORS = ['yellow', 'blue', 'green', 'pink', 'purple', 'gray'];
const SEND_MS = 250;
const $ = s => document.querySelector(s);
const api = window.sticky;
const root = document.documentElement, box = $('#sticky'), title = $('#title'), body = $('#body');

let note = null;      // dernier contenu reçu
let dirty = false;    // modification locale pas encore envoyée
let sendTimer = null;
let top = true;

function send() {
  clearTimeout(sendTimer);
  if (!dirty) return;
  dirty = false;
  api.edit(title.value, body.value);
}
const queue = () => { dirty = true; clearTimeout(sendTimer); sendTimer = setTimeout(send, SEND_MS); };

/** Applique le contenu reçu. Un champ en cours de saisie n'est jamais écrasé (le curseur ne saute pas). */
function apply(n) {
  note = n;
  root.dataset.theme = n.theme;
  root.dataset.accent = n.accent;
  root.dataset.fs = n.fontSize;
  box.className = `c-${COLORS.includes(n.color) ? n.color : 'yellow'}`;
  if (n.lang && setLang(n.lang)) translate();
  document.title = `${n.title.trim() || t('Post-it')} — NoteDock`;
  if (dirty) return;
  if (document.activeElement !== title && title.value !== n.title) title.value = n.title;
  if (document.activeElement !== body && body.value !== n.body) body.value = n.body;
}

// Textes fixes de sticky.html : le français d'origine est gardé pour retraduire si la langue change.
const ORIG = [...document.querySelectorAll('[title], [placeholder], [aria-label], [data-i18n]')].map(el => ({
  el, title: el.getAttribute('title'), placeholder: el.getAttribute('placeholder'), aria: el.getAttribute('aria-label'), text: el.hasAttribute('data-i18n') ? el.textContent : null
}));
function translate() {
  document.documentElement.lang = getLang();
  for (const o of ORIG) {
    if (o.title) { o.el.title = t(o.title); if (!o.aria) o.el.setAttribute('aria-label', o.el.title); }
    if (o.placeholder) o.el.placeholder = t(o.placeholder);
    if (o.aria) o.el.setAttribute('aria-label', t(o.aria));
    if (o.text) o.el.textContent = t(o.text.trim());
  }
  paintTop();
}

function paintTop() {
  const b = $('#bPin');
  b.classList.toggle('on', top);
  b.setAttribute('aria-pressed', String(top));
  b.title = top ? t('Toujours au premier plan (cliquer pour désactiver)') : t('Garder au premier plan');
  b.setAttribute('aria-label', b.title);
}

if (!api) {
  $('#gone').hidden = false; // page ouverte hors d'un post-it : rien à faire
} else {
  $('#bPin').innerHTML = ico('pin');
  $('#bOpen').innerHTML = ico('external');
  $('#bClose').innerHTML = ico('x');
  for (const b of document.querySelectorAll('[title]')) if (!b.hasAttribute('aria-label')) b.setAttribute('aria-label', b.title);
  paintTop();

  title.addEventListener('input', queue);
  body.addEventListener('input', queue);
  body.addEventListener('keydown', e => {
    const kind = formatFor(e); // Ctrl+B, Ctrl+I… : combinaisons par défaut (le post-it ne reçoit pas les réglages)
    if (kind) { e.preventDefault(); applyFormat(body, kind, kind === 'highlight' ? 'jaune' : null); return; }
    listKeys(e, body);
  });
  title.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); body.focus(); } });

  $('#bPin').onclick = () => api.setTop(!top);
  $('#bColor').onclick = () => {
    const cur = note ? COLORS.indexOf(note.color) : 0;
    api.setColor(COLORS[(cur + 1) % COLORS.length]);
  };
  $('#bOpen').onclick = () => { send(); api.openInApp(); };
  $('#bClose').onclick = () => { send(); api.done(); api.close(); };

  document.addEventListener('keydown', e => {
    if (e.ctrlKey && e.key.toLowerCase() === 'w') { e.preventDefault(); $('#bClose').click(); }
    else if (e.key === 'Escape' && document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  });
  // Fin d'une séance d'édition : on envoie tout de suite, puis la page principale conserve une version dans l'historique.
  window.addEventListener('blur', () => { send(); api.done(); if (note) apply(note); });
  document.addEventListener('focusout', () => { setTimeout(() => { if (!dirty && note) apply(note); }, 0); });
  window.addEventListener('pagehide', () => { send(); api.done(); });

  api.onNote(n => { if (n && typeof n === 'object') { $('#gone').hidden = true; apply(n); } });
  api.onTop(t => { top = !!t; paintTop(); });
  window.addEventListener('error', e => console.error('Erreur post-it :', e.message));
  api.ready();
}
