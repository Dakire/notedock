# NoteDock

Notes + tâches + projets dans un panneau **dockable** sur le bord de l'écran (gauche/droite) ou flottant. Local, rapide, sans compte obligatoire.

**Fonctions** : page unifiée (tâches + notes), listes à cases, glisser-déposer, Kanban, projets, tags, recherche · bouton « Tout afficher » sur les notes longues · corbeille avec rétention · archivage notes/tâches · tâches récurrentes · modèles · historique des versions · notes chiffrées (mot de passe) · images et pièces jointes · rappels à l'heure avec report · contacts liés aux notes/tâches · rappel quotidien des échéances · synchro **Google Tasks** (tâches), **Google Agenda** (échéances), **Google Drive** (notes en `.md` dans `NoteDock/`) et **Google Contacts** · import **Google Keep** (Takeout) · export JSON/Markdown · réservation d'espace écran sous Windows (option) · mises à jour automatiques · thèmes clair/sombre/système.

## Utilisation
| | |
|---|---|
| `Ctrl+Alt+N` | afficher / masquer (global) |
| `Ctrl+Alt+Q` | capture rapide (global) |
| `Ctrl+N` / `Ctrl+F` / `Ctrl+,` | nouveau / recherche / paramètres |
| `Ctrl+1` `Ctrl+2` `Ctrl+3` | Tout / Notes / Tâches |
| `Alt+↑` `Alt+↓` | Déplacer la carte sélectionnée |
| `Échap` · `Ctrl+Entrée` | fermer l'éditeur |

Saisie rapide des tâches : `Migrer le NAS #stockage !2 @dem` (`#tag`, `!1-3` priorité, `@auj` `@dem` `@+3` `@2026-12-25`).
Markdown léger : cases `- [ ]` (cochables sur la carte, = sous-tâches), ```` ``` ```` code, `##` titres, liens.

## Synchronisation Google
Tâches ↔ Google Tasks, notes ↔ Google Drive (dossier `NoteDock`), contacts en lecture seule, avec **vos propres identifiants OAuth** (aucun serveur intermédiaire) : voir [docs/google-setup.md](docs/google-setup.md).

## Importer Google Keep
Keep n'a pas d'API publique pour les comptes personnels. Exportez vos notes sur [Google Takeout](https://takeout.google.com/) (produit « Keep »), puis *Paramètres → Données → Importer depuis Keep…* et choisissez le `.zip` (ou les `.json`). Les notes sont converties (listes → cases à cocher, étiquettes → tags, couleur, épinglage, archive) ; la corbeille est ignorée et les doublons sont évités. Annulation possible juste après.

## Performances
Rendu par tranches (100 notes / 200 tâches, chargement au défilement) et cache du HTML des cartes. Mesure sur 2000 notes + 2000 tâches (`xvfb-run -a node scripts/perf.js`) : démarrage ≈ 0,6 s, changement d'onglet ≈ 0,1 s, ≈ 0,56 Go de mémoire tous processus confondus, CPU au repos ≈ 0,5 %. Aucun sondage permanent (le masquage automatique n'interroge la souris que s'il est activé).

## Développement
```bash
npm ci
npm run dev        # build du renderer + Electron
npm run check      # lint + tests unitaires
npm run test:e2e   # tests sur le vrai Electron (Linux : xvfb-run -a npm run test:e2e)
npm run dist       # installeurs dans dist/ (selon l'OS)
```

## Architecture
```
src/main/       processus principal (CommonJS) : window (dock), storage, ipc, security, updater, tray, logger
src/preload/    pont contextBridge minimal et figé
src/renderer/   UI (modules ES, bundlée par esbuild -> build/renderer)
  js/core/      logique pure, sans DOM : schema (versionné + migrations), markdown, filtres, dates…
  js/store.js   état + sauvegarde fiable (debounce, file d'attente, ré-essais) + annulation
  js/ui/        vues, fiches, paramètres
test/unit       node:test (core + main) ·  test/e2e : Electron réel via playwright-core
```
Choix : logique métier pure et testée à part ; `main.js` ne fait que de la délégation d'événements ; aucune dépendance runtime hormis `electron-updater`.

## Fiabilité
- Écriture **atomique** (tmp + fsync + rename), refus d'écrire du JSON invalide, flush garanti à la fermeture.
- Sauvegardes : `data.json.bak` (glissante) + 1 copie/jour pendant 14 jours (`backups/`).
- Fichier corrompu → conservé (`data.corrupt-*.json`) et dernière sauvegarde restaurée avec un bandeau d'information.
- Données d'une version future → **lecture seule** (jamais écrasées). Schéma versionné (`SCHEMA_VERSION`, `MIGRATIONS`).
- Échec d'écriture → bandeau + ré-essais automatiques. Crash du renderer → rechargement (limité). Journal : menu Paramètres → Journal technique.

Données : Windows `%APPDATA%\NoteDock\` · macOS `~/Library/Application Support/NoteDock/` · Linux `~/.config/NoteDock/`.

## Sécurité
`contextIsolation`, `sandbox`, pas de Node dans la page, CSP stricte (`default-src 'none'`, pas de `unsafe-*`), requêtes réseau des pages bloquées (tout passe par le processus principal), toutes permissions web refusées, secrets Google chiffrés par le trousseau de l'OS (jamais dans `data.json`), navigation / fenêtres / webviews bloqués, IPC limité à notre page, URLs externes http(s) uniquement, entrée HTML toujours échappée, fuses Electron (`RunAsNode`, `--inspect` désactivés, asar seul).

## Mises à jour automatiques
`electron-updater` lit les **Releases GitHub** (vérification au démarrage puis toutes les 6 h, téléchargement en arrière-plan, installation à la fermeture ou via « Redémarrer et installer »). Actif uniquement pour la version **installée** (pas portable, pas en dev).
Le dépôt est public : le client lit les Releases sans jeton.
⚠️ Les binaires ne sont pas signés (SmartScreen / Gatekeeper afficheront un avertissement). macOS exige une signature pour la mise à jour automatique.

## Publier une version
1. `package.json` → `version`, mettre à jour `CHANGELOG.md`, commit sur `main` (la CI doit être verte).
2. `git tag v1.2.3 && git push origin v1.2.3` : la CI vérifie que le tag = version, construit Windows/Linux/macOS, calcule `SHA256SUMS.txt` et publie la Release.

## Licence
[MIT](LICENSE)
