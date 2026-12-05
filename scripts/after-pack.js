'use strict';
// Durcit le binaire Electron empaqueté (fuses) : pas de ELECTRON_RUN_AS_NODE, pas de --inspect, app chargée uniquement
// depuis l'asar, asar vérifié (empreinte intégrée par electron-builder sous Windows et macOS ; sans effet sous Linux :
// un app.asar modifié fait refuser le démarrage).
// GrantFileProtocolExtraPrivileges reste ACTIVÉ : désactivé, la page (chargée en file://) ne se charge plus (vérifié sur
// un build Windows : fenêtre vide, aucune donnée écrite).
const fs = require('fs');
const path = require('path');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');

exports.default = async function afterPack(context) {
  const { appOutDir, electronPlatformName: platform, packager, arch } = context;
  const productName = packager.appInfo.productFilename;
  const candidates = platform === 'darwin'
    ? [path.join(appOutDir, `${productName}.app`)]
    : [path.join(appOutDir, platform === 'win32' ? `${productName}.exe` : (packager.executableName || productName)),
       path.join(appOutDir, productName), path.join(appOutDir, productName.toLowerCase())];
  const target = candidates.find(p => fs.existsSync(p));
  if (!target) throw new Error(`afterPack: binaire introuvable (${candidates.join(', ')})`);
  await flipFuses(target, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    // macOS arm64 : modifier le binaire invalide sa signature ad hoc ; sans nouvelle signature il ne démarre plus.
    resetAdHocDarwinSignature: platform === 'darwin' && arch === 3 /* Arch.arm64 */
  });
  console.log(`  • fuses appliqués : ${path.basename(target)}`);
};
