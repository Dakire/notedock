// 0.2.15 — texte enrichi (gras, italique, souligné, barré, surligné, couleur), raccourcis de mise en forme,
// titre d'une tâche tiré de sa description.
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatEdit, TEXT_COLORS, HL_COLORS } from '../../src/renderer/js/core/format.js';
import { renderBody, plainText, titleFromText } from '../../src/renderer/js/core/markdown.js';
import { formatFor, shortcutFor, shortcutConflict, editableShortcut, setKeymap } from '../../src/renderer/js/core/keys.js';

const ev = (key, o = {}) => ({ key, code: o.code || '', ctrlKey: !!o.ctrl, altKey: !!o.alt, shiftKey: !!o.shift, metaKey: !!o.meta });
/** Applique formatEdit : [nouveau texte, texte sélectionné ensuite] (null : rien à faire). */
const ap = (v, a, b, kind, color) => {
  const r = formatEdit(v, a, b, kind, color);
  if (!r) return null;
  const n = v.slice(0, r.from) + r.text + v.slice(r.to);
  return [n, n.slice(r.selStart, r.selEnd)];
};

test('rendu : chaque mise en forme donne une balise fixe', () => {
  assert.equal(renderBody('**g** *i* ++u++ ~~b~~'), '<div><b>g</b> <i>i</i> <u>u</u> <s>b</s></div>');
  assert.equal(renderBody('==s== =={vert}v=='), '<div><mark class="hl hl-jaune">s</mark> <mark class="hl hl-vert">v</mark></div>');
  assert.equal(renderBody('{rouge}r{/}'), '<div><span class="tc tc-rouge">r</span></div>');
  assert.equal(renderBody('***gi***'), '<div><b><i>gi</i></b></div>');
  assert.equal(renderBody('**a *b* c**'), '<div><b>a <i>b</i> c</b></div>');
  assert.equal(renderBody('- [ ] **t**'), '<label class="ck" data-line="0"><input type="checkbox" tabindex="-1" ><span><b>t</b></span></label>');
});

test('rendu : le texte ordinaire n\'est pas pris pour de la mise en forme', () => {
  for (const s of ['C++ et C++/C++', 'a == b == c', '2*3*4', 'x ~ y', '{inconnu}x{/}', '** pas gras **', '* puce']) {
    assert.ok(!/<(b|i|u|s|mark|span)[ >]/.test(renderBody(s)), s);
  }
  assert.equal(renderBody('`**code**`'), '<div><code>**code**</code></div>'); // code : littéral
});

test('rendu : sécurité (HTML échappé, couleur hors liste ignorée, adresses intactes)', () => {
  assert.equal(renderBody('**<img src=x onerror=alert(1)>**'), '<div><b>&lt;img src=x onerror=alert(1)&gt;</b></div>');
  assert.ok(!renderBody('{red" onclick="x}a{/}').includes('onclick="x"'));
  assert.ok(!renderBody('=={"><script>}a==').includes('<script>'));
  assert.ok(renderBody('https://x.fr/?t=ab== fin').includes('href="https://x.fr/?t=ab=="'));
  assert.ok(renderBody('**https://y.fr**.').includes('<b><a href="https://y.fr"'));
  assert.ok(renderBody('voir https://a.fr/x_y*z').includes('href="https://a.fr/x_y*z"'));
  assert.ok(renderBody('(https://a.fr/x)').includes('href="https://a.fr/x"'));
  assert.ok(!renderBody('a0b').includes('undefined')); // repère interne tapé par l'utilisateur
});

test('formatEdit : poser et retirer, sélection conservée', () => {
  assert.deepEqual(ap('un mot ici', 3, 6, 'bold'), ['un **mot** ici', 'mot']);
  assert.deepEqual(ap('un **mot** ici', 5, 8, 'bold'), ['un mot ici', 'mot']);      // marqueurs autour
  assert.deepEqual(ap('un **mot** ici', 3, 10, 'bold'), ['un mot ici', 'mot']);     // marqueurs dans la sélection
  assert.deepEqual(ap('un mot ici', 3, 6, 'underline'), ['un ++mot++ ici', 'mot']);
  assert.deepEqual(ap('un mot ici', 3, 6, 'strike'), ['un ~~mot~~ ici', 'mot']);
  assert.deepEqual(ap('un mot ', 3, 7, 'bold'), ['un **mot** ', 'mot']);          // espace final (double-clic) laissé dehors
});

test('formatEdit : gras et italique se combinent sans se confondre', () => {
  assert.deepEqual(ap('**mot**', 2, 5, 'italic'), ['***mot***', 'mot']);
  assert.deepEqual(ap('***mot***', 3, 6, 'italic'), ['**mot**', 'mot']);
  assert.deepEqual(ap('***mot***', 3, 6, 'bold'), ['*mot*', 'mot']);
  assert.deepEqual(ap('*mot*', 1, 4, 'bold'), ['***mot***', 'mot']);
  assert.deepEqual(ap('*mot*', 1, 4, 'italic'), ['mot', 'mot']);
});

test('formatEdit : sélection vide -> marqueurs autour du curseur, retirés au second appui', () => {
  const r = formatEdit('ab', 1, 1, 'bold');
  assert.deepEqual(r, { from: 1, to: 1, text: '****', selStart: 3, selEnd: 3 });
  assert.deepEqual(ap('a****b', 3, 3, 'bold'), ['ab', '']);
});

test('formatEdit : couleurs (changer, retirer) et surlignage', () => {
  assert.deepEqual(ap('un mot', 3, 6, 'color', 'rouge'), ['un {rouge}mot{/}', 'mot']);
  assert.deepEqual(ap('un {bleu}mot{/}', 9, 12, 'color', 'rouge'), ['un {rouge}mot{/}', 'mot']);
  assert.deepEqual(ap('un {bleu}mot{/}', 9, 12, 'color', 'bleu'), ['un mot', 'mot']);
  assert.deepEqual(ap('un {bleu}mot{/}', 9, 12, 'color', null), ['un mot', 'mot']);
  assert.equal(formatEdit('un mot', 3, 6, 'color', null), null);       // rien à retirer
  assert.equal(formatEdit('un mot', 3, 6, 'color', 'fuchsia'), null);  // couleur inconnue = retirer -> rien
  assert.deepEqual(ap('un mot', 3, 6, 'highlight'), ['un ==mot==', 'mot']);
  assert.deepEqual(ap('un ==mot==', 5, 8, 'highlight', 'vert'), ['un =={vert}mot==', 'mot']);
  assert.deepEqual(ap('un =={vert}mot==', 11, 14, 'highlight', 'vert'), ['un mot', 'mot']);
  assert.ok(TEXT_COLORS.includes('rouge') && HL_COLORS.includes('jaune'));
  assert.equal(formatEdit('x', 0, 1, 'gras'), null);
});

test('formatEdit : plusieurs lignes -> chaque ligne, puces et cases laissées dehors', () => {
  const v = '- [ ] lait\n- pain\n\n## Titre';
  assert.deepEqual(ap(v, 0, v.length, 'bold'), ['- [ ] **lait**\n- **pain**\n\n## **Titre**', '- [ ] **lait**\n- **pain**\n\n## **Titre**']);
  const w = '- [ ] **lait**\n- **pain**';
  assert.equal(ap(w, 0, w.length, 'bold')[0], '- [ ] lait\n- pain'); // toutes en gras : on retire
  assert.equal(ap('a\n**b**', 0, 7, 'bold')[0], '**a**\n**b**');         // mélange : on pose partout
  assert.equal(ap('a\nb\nc', 0, 4, 'italic')[0], '*a*\n*b*\nc');          // jusqu'au début de « c » : « c » non prise
});

test('plainText et titre tiré de la description', () => {
  assert.equal(plainText('**g** *i* ++u++ ~~b~~ ==s== =={vert}v== {rouge}r{/} C++'), 'g i u b s v r C++');
  assert.equal(titleFromText('\n\n- [ ] **Appeler** {rouge}Paul{/}\nsuite'), 'Appeler Paul');
  assert.equal(titleFromText('## Titre'), 'Titre');
  assert.equal(titleFromText('   \n  '), '');
  assert.equal(titleFromText('x'.repeat(400)).length, 300);
});

test('raccourcis de mise en forme : Ctrl+B / I / U, Ctrl+Maj+X / H, personnalisables, sans conflit', () => {
  assert.equal(formatFor(ev('b', { ctrl: true })), 'bold');
  assert.equal(formatFor(ev('i', { ctrl: true })), 'italic');
  assert.equal(formatFor(ev('u', { ctrl: true })), 'underline');
  assert.equal(formatFor(ev('X', { ctrl: true, shift: true })), 'strike');
  assert.equal(formatFor(ev('H', { ctrl: true, shift: true })), 'highlight');
  assert.equal(formatFor(ev('x', { ctrl: true })), null);              // Ctrl+X : couper
  assert.equal(formatFor(ev('b')), null);
  assert.equal(formatFor(ev('b', { ctrl: true, alt: true })), null);   // AltGr : jamais une mise en forme
  assert.equal(shortcutFor(ev('b', { ctrl: true })), 'fmt-bold');
  assert.ok(editableShortcut('fmt-bold'));
  const keymap = setKeymap({}, 'fmt-bold', 'Ctrl+G');
  assert.equal(formatFor(ev('g', { ctrl: true }), keymap), 'bold');
  assert.equal(formatFor(ev('b', { ctrl: true }), keymap), null);
  assert.match(shortcutConflict('palette', 'Ctrl+B', {}), /Gras/);  // conflit signalé
});
