'use strict';
const { t } = require('./i18n');

/**
 * Icône de la zone de notification + menu rapide. `refresh()` met à jour l'état coché du dock et les raccourcis affichés.
 * `onQuick(kind)` : 'note' ou 'task' (nouvel élément), null (capture rapide : champ d'ajout).
 * `getHotkeys()` : raccourcis globaux actifs { show, quick } (accélérateurs Electron), affichés à droite des entrées.
 */
function createTray({ Tray, Menu, nativeImage, iconPath, wm, screen = null, onQuit, onQuick = () => {}, getHotkeys = () => ({}) }) {
  const img = nativeImage.createFromPath(iconPath).resize({ width: 18, height: 18 });
  const tray = new Tray(img);
  tray.setToolTip('NoteDock');
  tray.on('click', () => wm.toggle());

  function refresh() {
    const dock = wm.settings.dock, keys = getHotkeys() || {};
    const radio = (label, value) => ({ label, type: 'radio', checked: dock === value, click: () => { wm.patch({ dock: value }); refresh(); } });
    // raccourci affiché seulement (déjà enregistré globalement ailleurs)
    const shown = accel => (accel ? { accelerator: accel, registerAccelerator: false } : {});
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: t('Afficher / masquer'), click: () => wm.toggle(), ...shown(keys.show) },
      { type: 'separator' },
      { label: t('Nouvelle note'), click: () => onQuick('note') },
      { label: t('Nouvelle tâche'), click: () => onQuick('task') },
      { label: t('Capture rapide'), click: () => onQuick(null), ...shown(keys.quick) },
      { type: 'separator' },
      radio(t('Docker à gauche'), 'left'),
      radio(t('Docker à droite'), 'right'),
      radio(t('Fenêtre flottante'), 'float'),
      // plusieurs écrans seulement (le menu est reconstruit à chaque refresh et à chaque branchement d'écran)
      ...(screen && screen.getAllDisplays().length > 1 ? [{ label: t('Écran suivant'), click: () => wm.nextDisplay() }] : []),
      { type: 'separator' },
      { label: t('Quitter NoteDock'), click: onQuit }
    ]));
  }
  refresh();
  return { tray, refresh };
}

module.exports = { createTray };
