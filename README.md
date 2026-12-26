# NoteDock

Notes + tâches + projets dans un panneau **dockable** sur le bord de l'écran (gauche/droite) ou flottant. Local, rapide, sans compte obligatoire.

<p>
  <img src="docs/images/panneau-clair.png" alt="Panneau NoteDock en thème clair : tâches du jour et notes de couleur" width="230">
  <img src="docs/images/panneau-sombre.png" alt="Le même panneau en thème sombre" width="230">
  <img src="docs/images/agenda.png" alt="Vue Agenda des tâches : en retard, aujourd'hui, demain et jours suivants" width="230">
</p>

**Fonctions** : page unifiée (tâches + notes), **post-it** (glisser une note hors du panneau), listes à cases, glisser-déposer, Kanban, projets, tags, recherche · bouton « Tout afficher » sur les notes longues · corbeille avec rétention · archivage notes/tâches · tâches récurrentes · modèles · historique des versions · notes chiffrées (mot de passe) · images et pièces jointes · rappels à l'heure avec report · contacts liés aux notes/tâches · rappel quotidien des échéances · synchro **Google Tasks** (tâches), **Google Agenda** (échéances), **Google Drive** (notes en `.md` dans `NoteDock/`) et **Google Contacts** · import **Google Keep** (Takeout) · export JSON / `.zip` (avec pièces jointes) / Markdown · restauration d'une sauvegarde automatique · réservation d'espace écran sous Windows (option) · largeur réglable à la poignée du bord intérieur · plusieurs écrans (écran retenu, « Écran suivant ») · mises à jour automatiques · thèmes clair/sombre/système · **9 langues** (français, anglais, espagnol, allemand, portugais, italien, néerlandais, polonais, russe).

## Utilisation
| | |
|---|---|
| `Ctrl+Alt+N` | afficher / masquer (global, modifiable dans *Paramètres → Raccourcis*) |
| `Ctrl+Alt+Q` | capture rapide (global, modifiable) ; aussi *Nouvelle note* / *Nouvelle tâche* dans le menu de l'icône de notification |
| `Ctrl+K` | palette de commandes : actions, paramètres, ouvrir une note ou une tâche par son titre |

Tous les raccourcis ci-dessous, sauf `Entrée` / `Espace` / `Échap`, se modifient ou se désactivent dans *Paramètres → Raccourcis*.

| `Ctrl+N` / `Ctrl+F` / `Ctrl+,` | nouveau / recherche (dans les paramètres : un réglage) / paramètres |
| `Ctrl+1` `Ctrl+2` `Ctrl+3` | Tout / Notes / Tâches (aussi en AZERTY et au pavé numérique) |
| `Alt+↑` `Alt+↓` | Déplacer la carte sélectionnée |
| `E` | archiver / désarchiver la carte sélectionnée (ou toute la sélection) |
| `X` · `Ctrl+clic` · `Maj+clic` | sélection multiple (carte, carte, plage) ; `Échap` la vide |
| glisser une carte sur la puce « Archive » / « Archivées » | l'archiver (sur « Notes » / « Actives » : la désarchiver) |
| `Ctrl+Z` · `Ctrl+Maj+Z` (`Ctrl+Y`) | annuler / rétablir les actions de liste (50 niveaux) |
| glisser une note hors du panneau | la détacher en post-it, même lâchée sur une autre application (`Ctrl+W` ferme le post-it, la note reste) |
| clic droit sur une carte (ou `Maj+F10`, ou « ⋯ » au survol) | menu : ouvrir, épingler, couleur, échéance, priorité, projet, tags, rappel, dupliquer, archiver, supprimer… (toute la sélection si la carte en fait partie) |
| flèche à côté de « + » (ou clic droit sur « + ») | menu : nouvelle note, nouvelle tâche, depuis un modèle |
| `Échap` · `Ctrl+Entrée` | fermer l'éditeur (`Ctrl+Entrée` = bouton « Enregistrer ») |
| `Ctrl+B` · `Ctrl+I` · `Ctrl+U` | gras / italique / souligné dans le texte (aussi dans un post-it) |
| `Ctrl+Maj+X` · `Ctrl+Maj+H` | barré / surligné dans le texte |
| `Ctrl+E` | aperçu mis en forme / retour à l'édition (fiche) |
| `P` | épingler / désépingler la carte sélectionnée (note ou tâche) |

Saisie rapide des tâches : `Migrer le NAS #stockage !2 @dem` (`#tag`, `!1-3` priorité, `@auj` `@dem` `@+3` `@2026-12-25`). Ce qui est compris s'affiche en puces au-dessus du champ pendant la frappe. Dans la fiche, les propriétés (échéance, priorité, projet, rappel, répétition, tags, contact, pièces jointes) sont des puces : un clic ouvre leurs réglages ; les autres actions sont dans le menu « ⋯ ».
Markdown léger : cases `- [ ]` (cochables sur la carte, = sous-tâches ; datables avec `@dem`, `@+3`, `@2026-12-24`), listes `1.`, citations `>`, ```` ``` ```` code, `##` titres, liens.
Texte enrichi (boutons de la fiche ou raccourcis) : `**gras**`, `*italique*`, `++souligné++`, `~~barré~~`, `==surligné==` (`=={vert}…==` : vert, bleu, rose), `{rouge}couleur{/}` (rouge, orange, vert, bleu, violet, gris). Le texte reste lisible tel quel (Drive, Keep, export Markdown) et la mise en forme s'affiche sur les cartes.

## Langues
Français, anglais, espagnol, allemand, portugais (Brésil), italien, néerlandais, polonais et russe. Au premier lancement, NoteDock prend la langue du système (anglais si elle n'est pas traduite). Les données créées avant la 0.2.21 restent en français. On change de langue dans *Paramètres → Apparence → Langue*, sans redémarrer.
Les mots-clés de saisie (`@dem`, `@today`, `@mañana`…) et de recherche (`is:terminée`, `is:done`, `due:heute`…) de toutes les langues sont compris en même temps.
Les traductions sont automatiques : les corrections sont bienvenues (dictionnaires dans `src/renderer/js/i18n/`, contrôle avec `node scripts/i18n-keys.js`).

## Fonctions détaillées
- **Recherche** sans accents, avec opérateurs : `"phrase exacte"`, `-mot`, `tag:x` / `#x`, `is:archivée` · `is:terminée` · `is:ouverte` · `is:épinglée` (et `-is:…`), `due:<7j` · `due:>3j` · `due:auj` · `due:demain` · `due:retard` · `due:aucune` · `due:AAAA-MM-JJ`. `is:archivée` / `is:terminée` / `is:ouverte` passent outre la vue en cours. Mots trouvés surlignés. **Palette** `Ctrl+K` : commandes et ouverture d'une note ou d'une tâche par son titre.
- **Paramètres** par catégories (Général, Apparence, Fenêtre & dock, Notes & tâches, Rappels, Google, Données & sauvegardes, Raccourcis, À propos), au clavier (flèches, Début, Fin) ; recherche d'un réglage (`Ctrl+F`) ; aide et valeur par défaut sous chaque réglage ; « Rétablir les valeurs par défaut » par catégorie ; aperçu en direct du thème et de la couleur d'accent. La dernière catégorie ouverte est retenue ; sous 560 px de large, on choisit la catégorie dans une liste (avec sa valeur actuelle), puis « ‹ » y ramène. Accès : menu « ⋯ » du panneau ou `Ctrl+,`.
- **Déposer des fichiers sur le panneau** (ou *Paramètres → Données → Importer des fichiers…*) : `.md` / `.txt` → une note par fichier (titre : premier `# Titre`, sinon le nom du fichier) ; `.json` ou `.zip` Google Keep → import Keep ; `.json` ou `.zip` de sauvegarde NoteDock → import avec confirmation et résumé. Un seul « Annuler ».
- **Sélection multiple** : `Ctrl+clic`, `Maj+clic` (plage), la case qui apparaît au survol d'une carte, ou `X` au clavier. Barre d'actions : archiver / désarchiver, tags (`urgent -vieux` : ajoute et retire), couleur (notes), supprimer, tout sélectionner. Chaque action groupée s'annule en une fois. Glisser une carte sélectionnée déplace tout le groupe (ordre relatif conservé), aussi vers les puces « Archive » / « Archivées ».
- **Raccourcis du panneau modifiables** (*Paramètres → Raccourcis*) : cliquer, taper la combinaison ; `Ctrl` ou `Alt` obligatoire dans le panneau, touche seule possible sur une carte ; refus des combinaisons réservées ou déjà prises au même endroit ; désactiver ou rétablir chacun.
- **Raccourcis globaux personnalisables** : cliquer sur le raccourci, taper la combinaison (au moins deux touches parmi Ctrl, Alt, Maj, ou Ctrl / Alt + F1 à F12) ; refus d'une combinaison déjà utilisée par NoteDock ; si une autre application la tient déjà, l'ancien raccourci est gardé. Chacun peut être désactivé.
- **Sauvegardes** (*Paramètres → Données & sauvegardes*) : emplacement, taille et date du dernier enregistrement ; liste des sauvegardes automatiques avec **Restaurer** (confirmation, copie « avant restauration » de l'état actuel, annulable avec `Ctrl+Z`). **Export complet en `.zip`** (option « Inclure les pièces jointes ») : `data.json` + `attachments/`, réimportable tel quel.
- **Google** : assistant en trois étapes (identifiants, connexion, services) avec l'état de chaque service (Tasks, Agenda, Drive, Contacts).
- **Liens entre notes** : `[[Titre]]` dans le texte (cliquable sur la carte ; une note absente est créée au clic) ; section « Liens » de la fiche avec les **rétroliens**. Autocomplétion du titre après `[[` ; renommer une note met à jour les liens qui la visent (annulable).
- **Corbeille** : suppressions récupérables 7 / 30 (défaut) / 90 jours (ou définitives), purge automatique. **Archivage** des notes et des tâches (filtre « Archivées »).
- **Kanban** dans un panneau étroit : une colonne à la fois, choisie par des onglets avec compteurs (« À faire 2 · En cours 1 · Terminé 1 ») ; une carte lâchée sur un onglet prend ce statut, un onglet survolé pendant le glisser ouvre sa colonne. Panneau large : toutes les colonnes côte à côte.
- **Vue Agenda** (onglet Tâches, choix Liste · Kanban · Agenda) : retard et 7 prochains jours, avec tâches, sous-tâches datées et rappels. **Reporter à aujourd'hui** : toutes les tâches en retard en un clic. **Tâches épinglées** en tête de liste.
- **Glisser une carte** : elle prend sa place en direct ; en bas du panneau, des cibles permettent de l'épingler, la reporter à aujourd'hui ou demain, l'archiver ou la supprimer.
- **Étapes d'une tâche** : les lignes `- [ ]` de sa description se cochent et s'ajoutent dans la fiche.
- **Notes en deux colonnes** (ou une seule : *Paramètres → Notes & tâches*) ; **animations** désactivables (*Paramètres → Apparence*).
- **Tâches récurrentes** (tous les N jours / semaines / mois / ans) : terminer une tâche avance l'échéance et décoche ses sous-tâches. **Rappels à heure précise** par tâche ou par note (badge ⏰ sur la carte), avec notification et report (10 min, 1 h, demain 9 h).
- **Modèles** de notes et de tâches (6 intégrés + les vôtres, `{{date}}`), bouton près du champ d'ajout.
- **Historique** d'une note : 20 versions conservées, restauration réversible.
- **Notes verrouillées** : contenu chiffré (AES-256-GCM, clé scrypt) ; titre et tags restent visibles ; mot de passe modifiable (menu « ⋯ » de la fiche déverrouillée) ; mot de passe oublié = note perdue ; incompatible avec les pièces jointes.
- **Post-it** : une note glissée hors du panneau (ou « Détacher en post-it » dans le menu « ⋯ » de la fiche) s'ouvre dans sa propre petite fenêtre, modifiable, colorée, au premier plan (réglable) ; positions mémorisées et post-it rouverts au démarrage. Indisponible pour une note verrouillée.
- **Pièces jointes** (notes et tâches) : images (vignettes, aperçu) et documents courants, 10 Mo max ; collage ou glisser-déposer ; stockage **local** (non synchronisé, hors sauvegardes JSON ; incluses dans l'export `.zip`).

## Synchronisation Google
Tâches ↔ Google Tasks, notes ↔ Google Drive (dossier `NoteDock`), échéances → Google Agenda (sens unique, événements « journée entière », ou à l'heure du rappel s'il tombe le jour de l'échéance), contacts en lecture seule, avec **vos propres identifiants OAuth** (aucun serveur intermédiaire) : voir [docs/google-setup.md](docs/google-setup.md).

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
  js/store.js   état + sauvegarde fiable (debounce, file d’attente, ré-essais) + annuler/rétablir (core/undo.js)
  js/ui/        vues, fiches, paramètres
  js/i18n/      traductions : le texte français du code sert de clé (t, tn pour les pluriels) ; src/main/i18n.js pour le processus principal
test/unit       node:test (core + main) ·  test/e2e : Electron réel via playwright-core
```
Choix : logique métier pure et testée à part ; `main.js` ne fait que de la délégation d'événements ; dépendances runtime : `electron-updater` et `koffi` (liaison Win32 pour la réservation d'espace écran, chargée seulement sous Windows).

## Fiabilité
- Écriture **atomique** (tmp + fsync + rename), refus d'écrire du JSON invalide, flush garanti à la fermeture.
- Sauvegardes : `data.json.bak` (glissante) + 1 copie/jour pendant 14 jours (`backups/`) + les 5 dernières copies « avant restauration ». Restauration depuis les paramètres : le processus principal ne lit qu'un **nom** de sauvegarde validé (jamais un chemin).
- Fichier corrompu → conservé (`data.corrupt-*.json`) et dernière sauvegarde restaurée avec un bandeau d'information.
- Données d'une version future → **lecture seule** (jamais écrasées). Schéma versionné (`SCHEMA_VERSION`, `MIGRATIONS`).
- Les suppressions passent par la corbeille ; les notes gardent un historique de versions.
- Échec d'écriture → bandeau + ré-essais automatiques. Crash du renderer → rechargement (limité). Journal : menu Paramètres → Journal technique.

Données : Windows `%APPDATA%\NoteDock\` · macOS `~/Library/Application Support/NoteDock/` · Linux `~/.config/NoteDock/` (`data.json`, `backups/`, `attachments/`). Les pièces jointes ne sont pas dans les sauvegardes `data.json` : utilisez l'export `.zip` ou copiez aussi `attachments/`.

## Sécurité
`contextIsolation`, `sandbox`, pas de Node dans la page, CSP stricte (`default-src 'none'`, pas de `unsafe-*`), requêtes réseau des pages bloquées (tout passe par le processus principal), toutes permissions web refusées, secrets Google chiffrés par le trousseau de l'OS (jamais dans `data.json`), notes verrouillées chiffrées en AES-256-GCM (chiffrement dans le processus principal, mot de passe jamais stocké), pièces jointes limitées à des types sûrs (jamais d'exécutable) et vérifiées par leurs octets, navigation / fenêtres / webviews bloqués, IPC limité à notre page et, pour la page principale, à sa fenêtre (les post-it ont un préchargement minimal et ne visent que leur propre note), URLs externes http(s) uniquement, entrée HTML toujours échappée, fuses Electron (`RunAsNode`, `--inspect` désactivés, asar seul).

## Confidentialité
- **Aucune télémétrie** : pas de statistiques d'usage, pas de rapport de plantage envoyé, pas de compte NoteDock.
- Vos notes, tâches, pièces jointes et sauvegardes restent dans le dossier de données de **cet ordinateur** (voir plus haut).
- Ne sortent de la machine que :
  - les synchronisations **Google** que vous activez (Tasks, Drive, Agenda, Contacts en lecture), directement entre NoteDock et Google, avec vos propres identifiants OAuth ; « Se déconnecter » révoque l'accès ;
  - la **vérification des mises à jour** (version installée seulement) : lecture des Releases GitHub du projet, sans identifiant ni donnée personnelle ;
  - les liens que vous ouvrez vous-même (navigateur, messagerie).
- La page de l'application n'a aucun accès réseau : toute requête passe par le processus principal, qui n'appelle que les adresses ci-dessus.
- Les journaux (`logs/`) restent locaux ; ils ne reprennent pas le texte des notes, et les titres cités dans les erreurs de synchronisation y sont masqués (« … »).

## Mises à jour automatiques
`electron-updater` lit les **Releases GitHub** (vérification au démarrage puis toutes les 6 h, téléchargement en arrière-plan, installation à la fermeture ou via « Redémarrer et installer »). Actif uniquement pour la version **installée** (pas portable, pas en dev).
Le dépôt est public : le client lit les Releases sans jeton.
⚠️ Les binaires ne sont pas signés (SmartScreen / Gatekeeper afficheront un avertissement). macOS exige une signature pour la mise à jour automatique.
- **Windows** : à la première installation, « Windows a protégé votre ordinateur » → **Informations complémentaires** → **Exécuter quand même**. Téléchargez uniquement depuis la page Releases du dépôt.
- **macOS** : l'application n'est pas notarisée ; Gatekeeper la bloque à l'ouverture (clic droit → **Ouvrir**, ou Réglages Système → Confidentialité et sécurité → **Ouvrir quand même**) et la mise à jour automatique ne fonctionne pas.

## Publier une version
1. `package.json` → `version`, mettre à jour `CHANGELOG.md`, commit et push sur `main`.
2. Quand la CI est verte et que le tag `vX.Y.Z` n'existe pas encore, elle le crée, construit Windows/Linux/macOS, calcule `SHA256SUMS.txt` et publie la Release. (Un tag poussé à la main reste possible.)

Attention : un nouveau push sur `main` annule la CI du push précédent encore en cours ; si deux versions sont poussées coup sur coup, seule la dernière est publiée.

## Licence
Copyright (C) 2026 Dakire

NoteDock est un logiciel libre, sous licence **[GNU GPL v3](LICENSE)** (GPL-3.0-only). Vous pouvez l'utiliser, l'étudier, le modifier et le redistribuer. Toute version redistribuée, modifiée ou non, doit rester sous cette même licence, avec son code source. Le logiciel est fourni **sans aucune garantie** (articles 15 et 16 de la licence).

Les versions publiées jusqu'à la 0.2.17 restent disponibles sous licence MIT ; la GPL v3 s'applique à partir de la 0.2.18.
