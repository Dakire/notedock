// Post-it : logique pure (sans DOM) sur la liste `settings.stickies` = [{ id, x, y, w, h, top }].
import { MAX_STICKIES } from './schema.js';

/**
 * Une note verrouillée ne se détache pas : son contenu en clair ne doit exister que dans la fiche ouverte.
 * Une note archivée non plus : elle a quitté la liste, elle ne reste pas affichée sur le bureau (son post-it se ferme).
 */
export const canDetach = n => !!n && !n.locked && !n.archived;

/** Ajoute ou met à jour l'entrée d'un post-it. Renvoie false si la liste est pleine. */
export function upsertSticky(settings, id, { bounds = null, top } = {}) {
  const list = settings.stickies;
  let r = list.find(x => x.id === id);
  if (!r) {
    if (list.length >= MAX_STICKIES) return false;
    r = { id, x: 0, y: 0, w: 280, h: 260, top: true };
    list.push(r);
  }
  if (bounds && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(bounds[k]))) {
    r.x = Math.round(bounds.x); r.y = Math.round(bounds.y); r.w = Math.round(bounds.width); r.h = Math.round(bounds.height);
  }
  if (typeof top === 'boolean') r.top = top;
  return true;
}

export function removeSticky(settings, id) {
  const i = settings.stickies.findIndex(x => x.id === id);
  if (i < 0) return false;
  settings.stickies.splice(i, 1);
  return true;
}

/** Contenu envoyé à un post-it : la note et l'apparence courante, rien d'autre. */
export const stickyPayload = (n, look) => ({ title: n.title, body: n.body, color: n.color, theme: look.theme, accent: look.accent, fontSize: look.fontSize, ...(look.lang ? { lang: look.lang } : {}) });

export const samePayload = (a, b) => !!a && !!b && Object.keys(b).every(k => a[k] === b[k]);
