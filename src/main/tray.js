'use strict';

/** Icône de la zone de notification + menu rapide. `refresh()` met à jour l'état coché du dock. */
function createTray({ Tray, Menu, nativeImage, iconPath, wm, onQuit }) {
  const img = nativeImage.createFromPath(iconPath).resize({ width: 18, height: 18 });
  const tray = new Tray(img);
  tray.setToolTip('NoteDock');
  tray.on('click', () => wm.toggle());

  function refresh() {
    const dock = wm.settings.dock;
    const radio = (label, value) => ({ label, type: 'radio', checked: dock === value, click: () => { wm.patch({ dock: value }); refresh(); } });
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Afficher / masquer', click: () => wm.toggle() },
      { type: 'separator' },
      radio('Docker à gauche', 'left'),
      radio('Docker à droite', 'right'),
      radio('Fenêtre flottante', 'float'),
      { type: 'separator' },
      { label: 'Quitter NoteDock', click: onQuit }
    ]));
  }
  refresh();
  return { tray, refresh };
}

module.exports = { createTray };
