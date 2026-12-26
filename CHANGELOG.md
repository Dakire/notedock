# Changelog

Règle de versionnement : on incrémente à chaque lot de corrections/fonctionnalités poussé sur `main` ; plafond 0.3.x (pas de 0.4 sans feu vert).

## Hors version
- Licence **MIT** (fichier `LICENSE`, champ `license` du `package.json`) ; documentation mise à jour (fonctions détaillées, sécurité, données, publication).

## 0.3.1
- **Note verrouillée** fermée puis rouverte immédiatement : NoteDock attend la fin du chiffrement avant de la déverrouiller (l'ancien texte pouvait s'afficher, puis écraser la dernière modification).
- CI : environ deux fois plus rapide (attente inutile à la fermeture des tests supprimée, builds en même temps que les tests).
- Tests : e2e `lot030` (note verrouillée rouverte aussitôt fermée).

## 0.3.0
Refonte de l'interface, d'après maquettes validées.
- **Barre du haut** sur une seule ligne : onglets, recherche, menu « ⋯ », masquer. Le menu « ⋯ » regroupe la position du panneau, le premier plan, les modèles, la corbeille et les paramètres. Le champ de recherche s'ouvre avec la loupe ou `Ctrl+F` et se referme avec Échap.
- **Notes en deux colonnes** dès que le panneau le permet (réglage « Notes dans un panneau étroit » : une ou deux colonnes ; davantage dans un panneau large), à coin plié, couleurs retouchées (post-it compris).
- **Tâches** en lignes sur une même surface : seuls le retard, aujourd'hui et « En cours » sont en couleur ; la priorité devient trois barres à droite. Liste, Kanban et Agenda se choisissent directement. Agenda : « Reporter à aujourd'hui » pour toutes les tâches en retard (annulable en une fois).
- **Clic droit** (ou bouton « ⋯ » au survol, touche Menu, `Maj+F10`) sur une carte : ouvrir, épingler, couleur, échéance, priorité, projet, tags, rappel, détacher, dupliquer, archiver, supprimer… Sur une sélection, l'action vaut pour tout le groupe et s'annule en une fois. Clic droit sur le fond de la liste : créer.
- **Glisser-déposer** : la carte prend sa place pendant le geste et les voisines s'écartent ; des cibles apparaissent en bas (notes : épingler, archiver, corbeille ; tâches : aujourd'hui, demain, archiver, corbeille), aussi pour une sélection. Relâchée ailleurs, la carte retrouve sa place.
- **Animations** : cartes déplacées, ajoutées, terminées ou supprimées. Réglage « Animations » ; toujours coupées si le système demande de les réduire.
- **Fiche d'une tâche** : statut toujours visible, propriétés en lignes, **étapes** (les lignes `- [ ]` de la description) à cocher et à ajouter. **Fiche d'une note** : pleine hauteur, couleurs en bas, bouton post-it, barre de mise en forme près du texte sélectionné à la souris.
- **Paramètres** : dans un panneau étroit, liste des catégories avec leur valeur actuelle, puis la catégorie avec un bouton de retour ; position et thème choisis en image.
- Format des données inchangé (v13) : deux réglages ajoutés (`noteColumns`, `motion`), complétés à l'ouverture.
- Tests : unitaires et e2e `lot030` ; tests existants adaptés aux éléments déplacés (paramètres, position, recherche, choix de la vue, couleur d'une note).

## 0.2.25
- **Note lâchée sur un champ de texte** (Word, Bloc-notes, navigateur…) : elle devient un post-it, comme partout hors du panneau ; ni son titre ni son texte n'y sont copiés (retour sur la 0.2.24, qui insérait le texte). Le post-it ne dépend plus de l'application visée : une application qui « accepte » le dépôt ne l'empêche plus.
- Tests : e2e `lot0224` mis à jour (note lâchée sur un champ de texte : post-it, aucun texte transmis).

## 0.2.24
Mise en page : Kanban en panneau étroit, palette plus lisible, bouton « + » à menu ; glisser vers un champ de texte.
- **Kanban dans un panneau étroit** (moins de 540 px de liste) : une seule colonne, en pleine largeur, choisie par des onglets avec compteurs. Une carte lâchée sur un onglet prend ce statut ; un onglet survolé un instant pendant le glisser affiche sa colonne, pour déposer la carte à une place précise. Panneau large : inchangé (colonnes côte à côte).
- **Palette `Ctrl+K`** : une icône devant chaque ligne (commande, réglage, note, tâche).
- **Bouton « + »** : un clic crée comme avant ; la flèche voisine (ou un clic droit sur « + ») ouvre un menu « Nouvelle note · Nouvelle tâche · Depuis un modèle… », au clavier (↑ ↓, Entrée, Échap). Le bouton « Modèles » de la barre du bas rejoint ce menu : la barre gagne de la place.
- **Glisser une carte vers un champ de texte** (dans NoteDock ou une autre application : éditeur, navigateur, messagerie) : le titre et le texte y sont insérés (avant : refusé). Note verrouillée : titre seul, jamais le contenu chiffré. Lâchée là où rien n'accepte de texte, une note devient toujours un post-it.
- Tests : e2e `lot0224` (Kanban étroit, icônes de la palette, menu « + », texte glissé) ; test des modèles adapté au menu « + », parcours Kanban adapté au panneau étroit (onglet « Terminé » ouvert avant de cliquer la tâche).

## 0.2.23
Glisser une note hors du panneau pour en faire un post-it : un geste qu'on voit.
- **Image de glisser** : une note seule apparaît comme un petit post-it à sa couleur, légèrement incliné, avec son titre et le début de son texte (avant : une étiquette avec le titre). Tâches et groupes gardent l'étiquette compacte.
- **Bandeau d'indication** au bas de la liste pendant le glisser d'une note détachable : « Glissez hors du panneau pour créer un post-it », puis « Lâchez pour créer le post-it » une fois le curseur sorti de la fenêtre. Pas de bandeau pour une tâche, une note verrouillée ou archivée, un groupe, ni en lecture seule ; il n'apparaît qu'après un court délai (pas de clignotement lors d'un simple réordonnancement).
- **Ouverture du post-it** : la fenêtre naît à la couleur de la note (plus d'éclair d'une autre couleur) et apparaît en fondu, avec une légère mise à l'échelle ; la carte d'origine s'illumine brièvement. Rien de tout cela si Windows demande de réduire les animations.
- Sécurité : la couleur transmise au processus principal est validée (`#rrggbb` seulement), sinon couleur par défaut.
- Tests : unitaires (couleur validée, options du dépôt), e2e `lot0223` (image de glisser, bandeau, couleur de la fenêtre, carte illuminée ; pas de bandeau pour une tâche ou une note verrouillée).

## 0.2.22
Création et modification plus simples, paramètres allégés.
- **Fiche d'une note ou d'une tâche** : le titre puis le texte d'abord, dans une police normale (avant : police de code).
  - Les propriétés sont des **puces** sous le texte : échéance, priorité, projet, statut, rappel, répétition, tags, contact, pièces jointes. Une puce renseignée montre sa valeur (« Demain », « Haute », « #client »), une puce vide reste discrète ; un clic ouvre ses réglages juste en dessous (un seul panneau à la fois, Échap le referme).
  - **Tâche** : case ronde à côté du titre pour la terminer ou la rouvrir.
  - Actions secondaires (couleur de la note, post-it, verrouillage, historique, modèle, archiver, supprimer) dans un **menu « ⋯ »**, au clavier aussi (flèches, Échap).
  - Barre de mise en forme sur une seule ligne, collée en bas avec le bouton Enregistrer ; l'aperçu est à côté.
  - Les pièces jointes restent affichées quand il y en a ; une image collée ou glissée dans la fiche s'affiche tout de suite.
- **Saisie rapide visible** : pendant la frappe dans le champ du bas, ce que NoteDock a compris s'affiche en puces (« Compris : Demain · Haute · #perso », « Liste · 3 éléments »), tel que l'élément sera créé.
- **Paramètres** : « Par défaut : … » n'apparaît plus que pour un réglage modifié (on voit d'un coup d'œil ce qui a changé) ; le bouton « Rétablir » de la catégorie est discret et n'apparaît que s'il y a quelque chose à rétablir ; bande d'onglets aux bords fondus quand le panneau est étroit ; liens et boutons « Désactiver » des raccourcis plus discrets.
- **Retouches** : une note sans texte n'a plus d'espace vide sous son titre ; modèles avec icônes au trait, boutons neutres et astuce à jour (« Enregistrer comme modèle » est dans le menu « ⋯ ») ; filtres actifs, choix segmentés et ligne choisie de la palette Ctrl+K en teinte d'accent plutôt qu'en aplat.
- CI passée à **Node 24** (fin de Node 20 sur GitHub Actions) : tests et builds sous Node 24, actions mises à jour (`checkout` v7, `setup-node` v7, `upload-artifact` v7, `download-artifact` v8, `action-gh-release` v3).
- Format des données inchangé (v13).
- Tests : 262 unitaires, 75 e2e (nouveau lot0222 : puces, case ronde, panneaux et Échap, menu « ⋯ » au clavier, couleur d'une note, saisie rapide visible). Les tests e2e passent par le menu « ⋯ » et les puces comme un utilisateur.

## 0.2.21
Application multilingue.
- **9 langues** : français, anglais, espagnol, allemand, portugais (Brésil), italien, néerlandais, polonais, russe. Choix dans *Paramètres → Apparence → Langue* : le changement est immédiat, sans redémarrage, et s'applique aussi aux post-it et au menu de l'icône de notification.
- **Langue par défaut** : un profil neuf prend la langue du système (anglais si elle n'est pas traduite). Les données existantes restent en français.
- **Saisie et recherche** : chaque langue a ses mots-clés (`@today`, `@mañana`, `is:erledigt`, `due:сегодня`…) et les mots français restent toujours compris. Les aides affichées utilisent ceux de la langue choisie.
- Dates, nombres et pluriels selon la langue (pluriels russes et polonais compris).
- Traductions automatiques, à faire relire : les corrections sont bienvenues.
- Messages venus du processus principal (erreurs, état des mises à jour) traduits à l'affichage. Ceux qui contiennent une valeur (extension de fichier, code d'erreur) restent en français.
- « À propos » indiquait encore « licence MIT » : corrigé en GNU GPL v3.
- Format des données inchangé (v13) : réglage `lang` facultatif, `fr` quand il manque.
- Tests : 262 unitaires, 72 e2e. Les tests e2e lancent l'application en français (`--lang=fr-FR`), quelle que soit la langue de la machine.

## 0.2.20
Deux corrections.
- **Mises à jour** : une version déjà téléchargée n'arrête plus la recherche. Si une version plus récente sort pendant que NoteDock reste ouvert, elle est téléchargée et c'est elle que « Redémarrer et installer » installe. Sans réseau, la version prête reste installable.
- **Icône de la barre des tâches** : en développement et en test, NoteDock utilise un identifiant Windows distinct. Electron créait sinon un raccourci « Electron.lnk » qui portait l'identifiant de l'application installée, et Windows affichait parfois l'icône d'Electron. Les installations normales n'étaient pas touchées.
- Format des données inchangé (v13).
- Tests : 251 unitaires, 68 e2e.

## 0.2.19
Suite de la mise en production : P2 de l'audit, limites connues, idées de fonctionnalités.
- **Panneau ancré** :
  - **poignée visible** sur le bord intérieur (curseur ↔) : la largeur suit la souris, sans dépendre de la bordure invisible de Windows ;
  - avec « Réserver l'espace », le panneau **ne saute plus** après un changement de largeur (Windows le repoussait ≈ 170 ms dans la zone de travail) ;
  - largeur minimale **240 px** (300 avant).
- **Multi-écrans** : le panneau **revient sur son écran** au démarrage (s'il est débranché : écran principal). **« Écran suivant »** dans le menu de l'icône de notification (avec plusieurs écrans) et dans `Ctrl+K` : le bord et la largeur sont gardés, la bande réservée suit.
- **Liens `[[Titre]]`** :
  - **autocomplétion** après `[[` (↑/↓, Entrée ou Tab, Échap) ;
  - renommer une note **met à jour les liens** qui la visent (notes et tâches, annulable). Rien n'est changé si une autre note porte encore l'ancien titre.
- **Google Agenda** : une tâche avec un rappel le jour de son échéance devient un **événement de 30 min** à l'heure du rappel (sinon, journée entière comme avant).
- **Pièces jointes** :
  - un import `.zip` refusé retire tout de suite les pièces jointes qu'il venait d'ajouter ;
  - le ménage garde celles que citent les sauvegardes conservées, donc restaurer une sauvegarde quotidienne retrouve ses pièces jointes.
- **Sécurité** :
  - la révocation Google envoie le jeton dans le corps de la requête, plus dans l'URL ;
  - `npm audit` (dépendances livrées) : 0 alerte (`semver` forcé à 7.8.6 pour `electron-updater` seulement) ;
  - liens `mailto:` stricts autorisés, et adresses e-mail cliquables dans les notes.
- **Documentation** : captures d'écran et section « Confidentialité » dans le README ; « Limites connues » de la TODO réécrite.
- **Performances mesurées** (10 000 éléments) : prêt en ≈ 650 ms, recherche 150 à 210 ms. Aucune optimisation nécessaire.
- Format des données inchangé (v13). Le réglage `displayAt` vaut `null` par défaut pour les fichiers existants.
- Tests : 250 unitaires, 68 e2e.

## 0.2.18
Préparation de la mise en production publique : redimensionnement du panneau, données, premier lancement.
- **Licence : GNU GPL v3** (GPL-3.0-only) à partir de cette version, à la place de MIT. Toute version redistribuée doit rester libre, avec son code source. Les versions jusqu'à la 0.2.17 restent sous MIT.
- **Panneau ancré avec « Réserver l'espace »** : on peut de nouveau le **rétrécir** à la souris (seul l'agrandissement marchait). Cause : sans « Toujours au premier plan », Windows bloquait le bord intérieur pendant le geste. Le panneau passe au premier plan le temps du redimensionnement, puis revient à son réglage. Deux défauts voisins corrigés : la largeur choisie pouvait être remplacée par l'ancienne juste après le relâchement, et la largeur maximale était calculée sur l'espace restant au lieu de l'écran.
- **Données** :
  - Un `data.json` momentanément verrouillé au démarrage (antivirus, synchronisation) est relu plusieurs fois. S'il reste inaccessible : bandeau, lecture seule, et le fichier n'est **jamais** mis de côté ni remplacé par les données d'exemple (ce qui pouvait arriver avant, avec en prime le nettoyage des pièces jointes).
  - Fichier corrompu qu'on ne peut pas renommer : il est copié à côté ; si même la copie échoue, lecture seule plutôt que d'écrire par-dessus.
  - **Copie automatique avant migration du format** (`avant-migration-vN-<date>.json`, 3 gardées), visible et restaurable dans Paramètres → Données.
- **Sécurité** : les identifiants d'un fichier importé (sauvegarde, `.zip`) contenant des guillemets ou des balises sont remplacés (ils finissent dans des attributs HTML).
- **Premier lancement** : note « Bienvenue » réécrite pour un débutant (raccourcis essentiels, « Premiers pas » à cocher), tâche « Découvrir NoteDock » dans un projet « Personnel ».
- **Panneau étroit et accessibilité** : à 300 px, le bouton **+** du bas n'est plus coupé ; les bandes de puces et les onglets des paramètres défilent à la molette ; en contraste élevé Windows, l'onglet, la puce et la catégorie sélectionnés restent entourés.
- Tests : 229 unitaires, 65 e2e.

## 0.2.17
Correctif.
- Le toast « Tâche enregistrée, masquée par le filtre en cours » (0.2.15) ne s'affichait que par hasard : la tâche nouvelle était reconnue en comparant deux instants à la milliseconde près. Elle est maintenant marquée à la création (bouton +, `Ctrl+N`, modèle). Rouvrir une tâche existante n'affiche toujours rien.
- La **saisie rapide** (champ du bas) prévient aussi quand la tâche créée est cachée par le filtre (« Aujourd'hui » sans `@auj`…), avec **Afficher**.
- Tests : 211 unitaires, 63 e2e (le test e2e de la 0.2.15 échouait sur la CI Linux pour cette raison).

## 0.2.16
Aperçu, listes, sous-tâches datées, Agenda, tâches épinglées.
- **Aperçu mis en forme** dans la fiche (bouton œil, `Ctrl+E`) : le texte s'affiche comme sur la carte, sans les marqueurs. Les cases se cochent depuis l'aperçu ; un clic ailleurs (ou `Entrée`) revient à l'édition. L'aperçu reste actif tant que la fiche est ouverte ; les boutons de mise en forme sont grisés pendant ce temps.
- **Listes numérotées** (`1.` ou `1)`, numéro gardé tel quel, retrait pour une sous-liste) et **citations** (`> `) rendues sur les cartes. Boutons « Liste numérotée » et « Citation » dans la fiche (le numéro suit la ligne précédente) ; `Entrée` prolonge une citation comme une liste.
- **Sous-tâches datées** dans la description d'une tâche : `- [ ] relancer le support @dem` (aussi `@auj`, `@+3`, `@2026-12-24`). Les dates relatives sont figées à la fermeture de la fiche (sinon « @dem » glisserait chaque jour). Une adresse comme `nom@dem.fr` n'est pas touchée.
  - Badge « ↳ Demain » sur la carte quand une sous-tâche non cochée arrive avant l'échéance de la tâche (rouge si en retard) ; date affichée « 📅 24 déc. » dans le texte.
  - « Aujourd'hui » et « 7 jours » tiennent compte de la prochaine sous-tâche datée.
- **Vue Agenda** (onglet Tâches, bouton de vue : Liste → Kanban → Agenda ; aussi dans la palette `Ctrl+K`) : « En retard » puis chaque jour des 7 prochains jours, avec les tâches datées, les sous-tâches datées et les rappels à heure précise (tâches et notes). Projet, tag et recherche appliqués ; un clic ouvre l'élément. Pas de tri manuel dans cette vue.
- **Tâches épinglées** : bouton épingle dans la fiche d'une tâche ou touche **`P`** sur une carte (note ou tâche, annulable ; modifiable dans les raccourcis). Les tâches épinglées passent en tête, dans les deux tris et dans le Kanban, avec un badge.
- **Format de données v13** : `pinned` sur les tâches, migration automatique depuis la v12. Une version précédente ouvrira un fichier v13 en lecture seule. L'épingle reste locale (non envoyée à Google Tasks).
- Tests : 211 unitaires, 63 e2e.

## 0.2.15
Texte enrichi, enregistrement des tâches, espace réservé.
- **Mise en forme du texte** des notes et des tâches : **gras** (`Ctrl+B`), *italique* (`Ctrl+I`), souligné (`Ctrl+U`), barré (`Ctrl+Maj+X`), **surligné** (`Ctrl+Maj+H` ; jaune, vert, bleu, rose) et **couleur du texte** (rouge, orange, vert, bleu, violet, gris). Boutons dans la fiche, au-dessus du texte ; les mêmes raccourcis marchent dans un post-it.
  - Sur une sélection : pose la mise en forme, ou la retire si elle y est déjà (gras et italique se combinent). Sans sélection : marqueurs posés autour du curseur. Sur plusieurs lignes : chaque ligne, puces et cases laissées dehors. Les espaces en bord de sélection (double-clic) sont ignorés. `Ctrl+Z` annule une mise en forme comme une frappe.
  - Stockage en texte lisible (`**gras**`, `*italique*`, `++souligné++`, `~~barré~~`, `==surligné==`, `=={vert}…==`, `{rouge}…{/}`) : rien ne change pour Google Drive, Keep, l'export Markdown, la recherche ou le chiffrement. Rendu sur les cartes, couleurs lisibles sur chaque couleur de note, en clair, en sombre et en contraste élevé.
  - Raccourcis modifiables dans *Paramètres → Raccourcis* (rubrique « Dans une fiche »), avec la vérification des conflits habituelle. `Ctrl+Alt` n'est jamais une mise en forme (`AltGr` sur AZERTY : `{ } [ ]`… restent tapables).
  - Sécurité : texte échappé avant la mise en forme, balises fixes, couleurs d'une liste fermée ; code et adresses web mis de côté (leur contenu reste littéral ; « https://…?t=ab== » garde ses `==`).
- **Tâches** : bouton **Enregistrer** en bas de la fiche (l'enregistrement reste automatique ; `Ctrl+Entrée` fait pareil) ; « Échéance facultative » indiqué.
  - Une tâche créée depuis « Aujourd'hui » ou « 7 jours » **sans échéance** était bien enregistrée mais disparaissait de la vue (filtre) : un toast le dit maintenant, avec **Afficher** (retour à « Actives »).
  - Correction : une tâche **sans titre** était supprimée à la fermeture **même avec une description**. Elle est gardée, titrée par la première ligne de la description. Une tâche entièrement vide est toujours retirée ; « Enregistrer » sur une tâche vide le signale au lieu de la jeter.
- Notes : même bouton **Enregistrer** ; une note vide le signale.
- **Espace réservé (Windows)** : en redimensionnant ou en déplaçant le panneau à la souris, la fenêtre pouvait faire plusieurs allers-retours (la réservation était refaite en plein geste et Windows réarrangeait les fenêtres pendant qu'il appliquait encore la souris ; le coupe-circuit anti-boucle finissait parfois par désactiver l'option). Le panneau n'est plus recollé ni l'espace réservé qu'une fois la souris relâchée, avec la largeur finale.
- Aucun changement du format de données.
- Tests : 205 unitaires, 61 e2e.

## 0.2.14
Raccourcis clavier modifiables.
- *Paramètres → Raccourcis* : **chaque raccourci du panneau, des cartes et des fiches se modifie** comme les raccourcis globaux : cliquer sur le raccourci, taper la combinaison (`Échap` : annuler). Chacun peut aussi être **désactivé** ou **rétabli** ; « Rétablir les valeurs par défaut » de la catégorie remet tout à l'origine.
- Restent fixes : `Entrée` / `Espace` (ouvrir une carte) et `Échap` (fermer), pour l'accessibilité.
- Règles : dans le panneau et les fiches, `Ctrl` ou `Alt` est obligatoire (sinon la frappe dans un champ le déclencherait), sauf F1 à F12 ; sur une carte, une touche seule suffit (pas `Entrée` ni une flèche seule). Touches possibles : lettres, chiffres, F1-F12, flèches, `Entrée`, `,` `;` `.` `-` `=`. Claviers AZERTY et `AltGr` pris en charge.
- Refus expliqués : combinaison réservée (`Ctrl+C`, `Ctrl+V`, `Ctrl+X`, `Ctrl+A`, `Ctrl+W`, `Alt+F4`), raccourci global de NoteDock, ou autre raccourci actif au même endroit (le panneau recouvre cartes et fiches ; un raccourci désactivé libère sa combinaison). Les raccourcis globaux vérifient aussi les raccourcis personnalisés.
- La palette (`Ctrl+K`) affiche les raccourcis en vigueur.
- Correction au passage : une combinaison `Ctrl+Alt+lettre` (`AltGr` sous Windows) n'était pas reconnue dans le panneau quand le clavier donnait un autre caractère (`€` pour E).
- **Format de données v12** : réglage `keymap` (`{ raccourci: combinaison | '' }`), migration automatique depuis la v11, valeurs invalides écartées. Une version précédente ouvrira un fichier v12 en lecture seule.
- Tests : 194 unitaires, 59 e2e.

## 0.2.13
Liens entre notes.
- Écrire **`[[Titre]]`** dans une note crée un lien vers la note de ce titre (sans accents ni casse ; une note active passe avant une archivée). Sur la carte, le lien est cliquable (souris, ou `Tab` puis `Entrée`) ; un lien vers une note absente est en pointillés et **crée la note** au clic (« Annuler » dans le toast, ou `Ctrl+Z`).
- Section **Liens** dans la fiche d'une note : « Vers » (ses liens, absents en pointillés) et « Depuis » (**rétroliens** : les notes qui pointent vers elle, plus récentes d'abord).
- Note verrouillée : elle peut être visée par son titre ; ses propres liens n'apparaissent que lorsqu'elle est déverrouillée (lus en mémoire) ; son contenu chiffré n'est jamais lu pour les rétroliens.
- Sécurité : le texte est découpé autour des `[[…]]` **avant** la mise en forme ; le titre est échappé seul et aucune autre règle (adresse web, gras) ne s'applique à l'intérieur (testé avec du HTML et une adresse dans le titre).
- Logique dans `core/links.js` (pur). Aucun changement du format de données.
- Tests : 189 unitaires, 57 e2e. Performances inchangées (aucun coût sans lien ; index des titres fait une fois par rendu sinon).

## 0.2.12
Changer le mot de passe d'une note verrouillée.
- Bouton 🔑 **Changer le mot de passe** dans la fiche d'une note déverrouillée : mot de passe actuel, nouveau (8 caractères minimum), confirmation. Le mot de passe actuel est vérifié sur le contenu enregistré ; la note est rechiffrée (sel et IV neufs) et reste ouverte. `Entrée` valide, Annuler ne change rien.
- Les modifications en attente sont enregistrées avant le changement ; l'ancien contenu chiffré ne reste pas dans la pile d'annulation (`Ctrl+Z` ne peut pas revenir à l'ancien mot de passe).
- Refus explicites : mot de passe actuel incorrect, confirmation différente, nouveau identique à l'actuel (même comparaison que la dérivation de clé, NFKC).
- À savoir : les sauvegardes et exports déjà faits gardent l'ancien chiffrement (dit dans le formulaire).
- Règles des mots de passe dans `core/vaultpw.js` (pur), partagées avec le verrouillage. Aucun nouveau canal : le chiffrement reste dans le processus principal.
- Tests : 185 unitaires, 55 e2e.

## 0.2.11
Rappels sur les notes.
- Une **note peut avoir un rappel à heure précise**, comme une tâche : champ « Rappel » dans la fiche (date et heure, `+1 h`, `Dem. 9 h`, `✕` pour le retirer). À l'heure dite : notification Windows et toast avec **Reporter 10 min / 1 h / Demain 9 h / OK**, notes et tâches dans le même toast. Une note archivée ne sonne pas ; un rappel manqué depuis plus de 24 h (application fermée) est abandonné, comme pour les tâches.
- Badge « ⏰ 16 déc., 14:30 » sur la carte tant que le rappel est en attente (aussi sur une note verrouillée).
- Note verrouillée : la notification montre son titre, ou « Note verrouillée », jamais son contenu.
- Le rappel d'une note reste **local à ce PC** (non envoyé à Google Drive), comme celui d'une tâche.
- **Format de données v11** : `remindAt` et `remindFired` sur les notes. Migration automatique depuis la v10 (rien d'autre ne change) ; valeurs invalides nettoyées. Une version précédente de NoteDock ouvrira un fichier v11 en lecture seule.
- Tests : 183 unitaires, 54 e2e. Performances inchangées.

## 0.2.10
Ajout rapide depuis la zone de notification.
- Le menu de l'icône NoteDock (clic droit) propose **Nouvelle note**, **Nouvelle tâche** et **Capture rapide** : le panneau s'affiche et la fiche du nouvel élément s'ouvre, curseur dans le titre (capture rapide : curseur dans le champ d'ajout, comme `Ctrl+Alt+Q`). Une fiche ou la palette ouverte est d'abord fermée (et enregistrée). Un élément laissé vide est supprimé à la fermeture, comme d'habitude.
- Les **raccourcis globaux réellement actifs** sont affichés à droite de « Afficher / masquer » et « Capture rapide » ; ils suivent les changements faits dans *Paramètres → Raccourcis* (un raccourci désactivé ou refusé par le système n'est plus affiché).
- Sécurité : aucun nouveau canal ; l'événement `quick` (main → page) porte `{ kind }`, validé des deux côtés (toute autre valeur = champ d'ajout).
- Tests : 181 unitaires, 52 e2e.

## 0.2.9
Recherche avancée.
- La recherche **ignore les accents** (`ete` trouve « Été ») et accepte des opérateurs, combinables :
  - `"mot de passe"` (phrase exacte), `-brouillon` (exclure) ;
  - `tag:reseau` ou `#reseau`, `-#vieux` ;
  - `is:archivée`, `is:terminée`, `is:ouverte`, `is:épinglée` (ou `archived`, `done`, `open`, `pinned`) et leur négation `-is:…` ;
  - `due:<7j` (d'ici 7 jours, retards compris), `due:>3j`, `due:auj`, `due:demain`, `due:retard`, `due:aucune`, `due:2026-12-25`.
  Un opérateur inconnu reste du texte (une adresse `http://…` se cherche normalement). L'aide est dans l'infobulle du champ.
- `is:archivée`, `is:terminée`, `is:ouverte` **prennent le pas sur la vue** (puce « Archive », période « Actives »…) : `is:archivée facture` depuis la vue Notes montre les notes archivées. Le projet et le tag choisis restent appliqués.
- **Mots trouvés surlignés** dans les titres et le texte des cartes (texte inversé, lisible sur toutes les couleurs, en clair et en sombre ; couleurs système en contraste élevé). Le surlignage passe par le DOM, aucun HTML n'est injecté. Rien n'est lu dans une note verrouillée, qui reste cherchée par son titre et ses tags.
- Correction en cours de route : avec `is:terminée` dans la période « Actives », les tâches trouvées étaient filtrées mais pas affichées (groupes « À faire / En cours ») ; la liste est maintenant à plat.
- Performances : texte replié mémorisé par élément (recalculé seulement s'il change). Première recherche sur 4 000 éléments : 33 ms (24 ms avant, sans repli des accents) ; frappes suivantes plus rapides ; onglets et mémoire inchangés (`scripts/perf.js`).
- Tests : 179 unitaires, 51 e2e.

## 0.2.8
Palette de commandes.
- **`Ctrl+K`** ouvre une palette au-dessus du panneau : on tape quelques lettres (sans accents ni majuscules), `↑` `↓` pour choisir, `Entrée` pour lancer, `Échap` (ou `Ctrl+K`, ou un clic à côté) pour fermer ; le focus revient où il était.
- **Commandes** : nouvelle note / tâche, rechercher, onglets, notes ou tâches archivées, tâches du jour, Kanban, annuler / rétablir, corbeille, modèles, thème, ancrage, premier plan, synchroniser Google, exporter, importer des fichiers, masquer, et chaque catégorie des paramètres. Les raccourcis existants sont affichés à côté.
- **Notes et tâches** : les titres qui correspondent passent d'abord, puis le début du texte ; éléments archivés et terminés en dernier, signalés. Une note verrouillée n'est cherchée que par son titre (rien de son contenu chiffré n'est lu ni affiché).
- Accessibilité : dialogue modal, champ `combobox` relié à une liste `listbox` (`aria-activedescendant`), groupes annoncés, `Tab` gardé dans la palette, contrastes vérifiés en clair et en sombre, mode contraste élevé.
- Correction en cours de route : un pointeur immobile sous la palette choisissait une ligne à l'ouverture (Chromium envoie un `mousemove` quand le contenu change sous la souris) ; seul un vrai déplacement compte.
- Tests : 174 unitaires, 49 e2e.

## 0.2.7
Déposer des fichiers sur le panneau.
- **Glisser des fichiers depuis l'Explorateur** sur le panneau (calque plein panneau pendant le survol) :
  - `.md`, `.markdown`, `.txt` : une note par fichier (titre : premier `# Titre` du fichier, sinon le nom du fichier ; BOM et fins de ligne Windows nettoyés ; texte trop long tronqué et signalé) ;
  - `.json` Google Keep ou archive Takeout `.zip` : import Keep (doublons évités) ;
  - `.json` ou `.zip` de sauvegarde NoteDock : confirmation avec résumé (notes, tâches, projets, pièces jointes), remplace le contenu (réglages gardés), annulable.
  Résumé dans un toast (« 2 notes créées · 1 note Keep importée · 1 fichier ignoré ») et **un seul « Annuler »**. 50 fichiers au plus à la fois ; tailles bornées (texte 5 Mo, JSON 64 Mo, archive 200 Mo).
- Sécurité : la page lit les fichiers déposés elle-même (aucun chemin n'est transmis) ; une archive `.zip` est ouverte par le processus principal **à partir de ses octets** (nouveau canal `file:drop-zip`, taille bornée, mêmes garde-fous que l'import : lecture ZIP bornée, pièces jointes contrôlées).
- Pas de calque quand une fiche est ouverte (la fiche d'une note garde le dépôt de pièces jointes).
- Équivalent clavier : *Paramètres → Données → Importer des fichiers…* (sélecteur du système, mêmes règles).
- L'import d'une sauvegarde `.zip` et le dépôt d'une archive partagent le même code côté main.
- Tests : 171 unitaires, 46 e2e.

## 0.2.6
Sélection multiple.
- **Sélectionner plusieurs cartes** : `Ctrl+clic`, `Maj+clic` (plage depuis la dernière carte choisie, dans l'ordre affiché), case ronde au survol d'une carte, ou `X` au clavier sur la carte sélectionnée. Tant qu'une sélection existe, un clic simple ajoute ou retire une carte au lieu de l'ouvrir ; `Échap` vide la sélection. Une sélection ne mélange pas notes et tâches ; elle est vidée en changeant d'onglet ou de filtre.
- **Barre d'actions** (au-dessus du champ d'ajout, rôle `toolbar`, nombre annoncé) : archiver / désarchiver, tags (`urgent -vieux` ajoute et retire), couleur (notes), supprimer (corbeille, ou définitif si la corbeille est désactivée), tout sélectionner. **Une seule action annulable** par opération (`Ctrl+Z` ou « Annuler » du toast).
- **Glisser de groupe** : glisser une carte sélectionnée déplace toute la sélection (ordre relatif conservé), vers une autre position, une colonne Kanban ou une puce « Archive » / « Archivées ». L'image de glisser indique « 3 notes ». Un groupe lâché hors du panneau n'ouvre pas de post-it.
- `E` sur une carte sélectionnée archive toute la sélection.
- Correction : une carte lâchée sur elle-même partait en fin de liste ; elle ne bouge plus.
- Tests : 167 unitaires, 43 e2e. Performances inchangées (`scripts/perf.js`).

## 0.2.5
Glisser-déposer et archives.
- **Archiver en glissant** : les puces de filtre deviennent des zones de dépôt. Une note glissée sur « Archive » est archivée, sur « Notes » désarchivée ; une tâche glissée sur « Archivées » est archivée, sur « Actives » désarchivée. La puce s'allume au survol ; toast avec « Annuler ». Une puce n'accepte que son type (une note n'est pas déposable sur une puce de tâches).
- **Touche `E`** sur une carte sélectionnée : archiver (dans l'archive : désarchiver) ; le focus passe à la carte voisine. Équivalent clavier du dépôt sur les puces. Dans un champ de texte, `E` reste une lettre.
- Un élément archivé ou désarchivé (fiche, puce, touche `E`) arrive **en tête** de sa nouvelle liste au lieu de reprendre une position ancienne au milieu ; l'ordre des autres ne bouge pas. Réorganisation dans la vue Archive vérifiée stable (ordre des notes actives inchangé).
- **Image de glisser compacte** (titre de la carte) au lieu de la carte entière, qui masquait la liste.
- **Défilement automatique** de la liste quand le curseur approche du bord haut ou bas pendant un glisser.
- Performances inchangées (`scripts/perf.js`, 2000 notes + 2000 tâches : onglets 230 / 87 / 99 ms, 537 Mo).
- Tests : 161 unitaires, 40 e2e.

## 0.2.4
Données, sauvegardes, raccourcis et Google (suite des Paramètres).
- **Sauvegardes visibles et restaurables** (*Données & sauvegardes*) : emplacement du fichier, taille, date du dernier enregistrement ; liste des sauvegardes (quotidiennes, copie récente, copies « avant restauration ») avec **Restaurer**. Avant de restaurer : confirmation, écriture des dernières modifications, puis copie de l'état actuel dans `backups/avant-restauration-….json` (5 conservées). Restauration annulable (`Ctrl+Z` ou le toast). Nouveaux canaux `backup:list` et `backup:restore` : la page ne transmet qu'un **nom** de sauvegarde, validé par motif strict (jamais un chemin).
- **Export complet en `.zip`** (option « Inclure les pièces jointes ») : `data.json` + `attachments/`. Écriture ZIP sans dépendance (méthode « stored », CRC-32, noms UTF-8 relatifs uniquement, nombre d'entrées et taille bornés). L'import accepte ce `.zip` et restaure les pièces jointes avec les contrôles habituels (type, taille, empreinte). Canal `file:export-zip` : JSON validé comme une sauvegarde, pièces jointes lues côté main à partir de leurs empreintes.
- **Raccourcis globaux personnalisables** (*Raccourcis*) : cliquer, taper la combinaison ; refus d'une combinaison trop simple (un seul modificateur volerait `Ctrl+N` à toutes les applications), identique à l'autre raccourci ou à un raccourci du panneau ; une combinaison déjà prise par une autre application est signalée et l'ancien raccourci gardé. Désactivation possible ; raccourcis suspendus pendant la saisie. Canal `shortcuts:set` : format strict vérifié dans le processus principal avant `globalShortcut`.
- **Google : assistant en trois étapes** (identifiants, connexion, services) ; l'étape en cours est annoncée (`aria-current`) ; état de chaque service : actif, désactivé, autorisation manquante (avec « Autoriser »).
- Panneau étroit : l'onglet de catégorie choisi reste visible dans la bande (elle revenait au début à chaque rendu).
- **Format de données v10** : réglages `hotkeyShow` / `hotkeyQuick` (migration depuis la v9 testée).
- Tests : 157 unitaires, 36 e2e.

## 0.2.3
Paramètres refaits.
- **Catégories** : Général, Apparence, Fenêtre & dock, Notes & tâches, Rappels, Google, Données & sauvegardes, Raccourcis, À propos. Colonne à gauche, ou onglets défilants sous 560 px de large (largeur minimale 300 px vérifiée : rien ne déborde). Navigation au clavier (flèches, Début, Fin ; rôles `tablist` / `tab` / `tabpanel`). La dernière catégorie ouverte est retenue.
- **Recherche** d'un réglage (`Ctrl+F` dans les Paramètres, `Échap` efface d'abord la recherche) : résultats groupés par catégorie, message si rien ne correspond.
- Sous chaque réglage : une aide courte et la **valeur par défaut** ; bouton **« Rétablir les valeurs par défaut »** par catégorie (avec confirmation).
- **Aperçu en direct** (carte de note, carte de tâche, boutons) dans Apparence.
- **Raccourcis** : une seule table (`core/keys.js`) sert au clavier ET à la liste affichée, qui ne peut donc plus mentir. Correction : `Ctrl+1/2/3` ne marchaient pas en AZERTY (la touche donne `&`, `é`, `"`) ni au pavé numérique.
- Tests : 148 unitaires, 32 e2e.
## 0.2.2
- **Annuler / rétablir à plusieurs niveaux** : `Ctrl+Z` / `Ctrl+Maj+Z` (ou `Ctrl+Y`), 50 actions, pour les actions de liste : mise à la corbeille, restauration, suppression définitive, corbeille vidée, archivage, déplacement (glisser, `Alt+↑/↓`), statut et priorité, case cochée sur une carte, épingle, couleur, suppression de projet ou de modèle, imports (Keep et sauvegarde). Dans un champ de texte, `Ctrl+Z` reste l'annulation du texte.
- L'annulation ne remet plus tout l'état d'un coup : chaque action ne retient que les champs qu'elle a changés. Une synchronisation Google faite entre-temps, ou une modification d'un autre élément, n'est plus défaite (avant : liens Google revenus en arrière, risque de doublons). Un élément ressuscité repart sans lien Google et sera recréé chez Google au lieu d'être supprimé à nouveau.
- Le bouton « Annuler » d'un toast n'annule que **son** action (si d'autres ont suivi : invitation à utiliser `Ctrl+Z`) ; toasts d'action affichés 8 s, « Annulé : … » propose « Rétablir ».
- Sécurité : verrouiller une note retire de la pile d'annulation (en mémoire) tout ce qui la concerne : un rétablissement ne peut pas réécrire son texte en clair.
- Coût mesuré : ≈ 7 ms par action annulable sur 4000 éléments (copie superficielle, pas de JSON de tout l'état).
- Tests : 143 unitaires, 30 e2e.

## 0.2.1
Fiabilité (chaque correctif a son test, écrit d'abord pour reproduire le bug).
- **Correction grave : plus aucune sauvegarde si l'app était lancée par un chemin de casse différente** (`c:\…` au lieu de `C:\…`, Windows). La vérification de l'expéditeur IPC comparait les chemins en tenant compte de la casse et refusait alors tous les canaux de la page principale. Comparaison désormais insensible à la casse sous Windows (et seulement là).
- Sauvegarde : un enregistrement qui échouait par **rejet** (et non par réponse d'erreur) laissait croire que tout était écrit ; le nouvel essai et la fermeture ne réécrivaient rien. Les données restent maintenant « à écrire » jusqu'au succès.
- Fiche ouverte sur une note/tâche supprimée ailleurs (synchro Drive/Tasks, annulation, post-it) : la fiche se ferme avec un message au lieu de lever une exception au clic suivant.
- Lecture seule : « Nouvelle note / tâche » n'ouvre plus de fiche fantôme (exception).
- Glisser-déposer : la liste n'est plus re-rendue pendant un glisser (une synchro remplaçait la carte et la fin du glisser se perdait : état bloqué, pas de post-it) ; rendu rattrapé à la fin ; filet de sécurité (clic, 5 s sans événement) ; la marque d'insertion ne clignote plus (mise à jour seulement quand elle change).
- Post-it : archiver une note ferme son post-it (une note archivée ne se détache plus).
- Google Tasks : une création interrompue par une coupure (tâche créée chez Google, réponse perdue) est **reliée** au passage suivant au lieu de produire un double local puis un double distant.
- Google Agenda : avant de créer un événement, NoteDock cherche celui qu'il a déjà marqué pour cette tâche (même cause, même effet).
- Google : messages d'erreur compréhensibles (hors ligne, session expirée, autorisation ou API manquante, quota, panne Google) ; synchro reportée hors ligne et relancée au retour du réseau ; message technique conservé dans le journal (sans contenu de notes).
- Paramètres : une action qui échoue affiche « Action impossible : … » au lieu d'une promesse rejetée silencieuse ; pièce jointe effacée à la main du dossier : message explicite.
- Tests : 137 unitaires, 29 e2e.

## 0.2.0
- **Post-it** : glisser une carte note **hors du panneau** l'ouvre dans une petite fenêtre « post-it » à l'endroit du dépôt (aussi : bouton « Détacher en post-it » dans la fiche). Titre et texte modifiables directement (listes `- [ ]` prolongées par Entrée), couleur, « toujours au premier plan » réglable par post-it (passe derrière les applications plein écran), « Ouvrir dans NoteDock », fermeture (Ctrl+W) sans perdre la note. Les post-it ouverts et leur position sont mémorisés et rouverts au démarrage. Une note verrouillée ne se détache pas ; une note mise à la corbeille ou verrouillée ferme son post-it. 20 post-it au plus.
- Fiabilité : la page principale reste le seul écrivain de `data.json` (un post-it ne fait que relayer ses modifications) ; chaque séance d'édition dans un post-it rejoint l'historique de la note ; modifications écrites aussitôt à la mise en veille, au verrouillage de session, à l'extinction et à la fermeture de session (Windows).
- Sécurité : les canaux IPC de la page principale n'acceptent plus que la fenêtre principale (pas seulement « une page de notre dossier ») ; les post-it ont un préchargement dédié et minimal (ni fichiers, ni Google, ni chiffrement), la note visée est déduite de la fenêtre émettrice et le contenu est revalidé champ par champ ; le glisser-déposer des cartes utilise un type propre à NoteDock (plus d'identifiant collé par erreur dans une autre application) ; déchiffrements/chiffrements (scrypt, 128 Mo) exécutés un à la fois.
- Stabilité : lectures/écritures de fichiers de l'IPC (pièces jointes, import, export) asynchrones : le processus principal n'est plus bloqué.
- Tests : 128 unitaires, 25 e2e.

## 0.1.7
- **Correction : la fenêtre bougeait seule et bloquait le PC** après Win+← / Win+→, panneau ancré avec « Réserver l'espace » : le snap de Windows était pris pour un redimensionnement, d'où une boucle sans fin réservation → réarrangement par Windows → nouvelle réservation. Seuls les gestes à la souris changent désormais la largeur (Win+flèche change seulement de bord), une position inchangée n'est jamais renvoyée à Windows, la fenêtre n'est plus agrandissable, et un coupe-circuit désactive la réservation au-delà de 10 repositionnements en 3 s.
- Mise à l'échelle fractionnaire (125 %, 175 %…) : tolérance de 3 px sur les bornes de la fenêtre (Windows rendait 2 px de plus, d'où des repositionnements inutiles et une largeur qui dérivait).
- **Applications plein écran** (vidéo, jeu, présentation) : le panneau « toujours au-dessus » passe derrière, puis revient (Windows).
- Google : délai de 30 s par requête, nouvel essai sur coupure réseau (sauf création, pour éviter les doublons), jeton renouvelé une fois sur 401, renouvellements regroupés ; la page « NoteDock est connecté ✓ » n'est plus coupée avant d'arriver au navigateur.
- Import Google Keep : la limite de taille porte sur les octets réellement décompressés (une archive piégée pouvait saturer la mémoire) ; lecture asynchrone, 1 Go maximum.
- Sauvegarde : asynchrone et sérialisée (le processus principal n'est plus bloqué jusqu'à 146 ms) ; nouvel essai si un antivirus verrouille `data.json` ; messages clairs (disque plein, fichier verrouillé).
- Sécurité : expéditeur vérifié sur tous les canaux IPC ; `NOTEDOCK_DEVTOOLS` / `NOTEDOCK_NO_SANDBOX` ignorés dans l'app installée ; asar vérifié au démarrage (fuse d'intégrité) ; pas de titres de notes dans le journal.
- Tests : 114 unitaires, 23 e2e, e2e désormais aussi sous Windows en CI.

## 0.1.6
- **Échéances dans Google Agenda** (option, sens unique NoteDock → Agenda) : chaque tâche ouverte, non archivée, avec une échéance devient un événement « journée entière » (disponible, sans notification Google) sur l'agenda principal ; titre, description et date suivent la tâche ; terminer, archiver, supprimer la tâche ou retirer l'échéance retire l'événement. Désactiver l'option ou se déconnecter retire les événements créés. Seuls les événements créés par NoteDock sont touchés (jamais lus ni modifiés pour le reste de l'agenda).
- Nouvelle permission Google `calendar.events` : les comptes déjà connectés cliquent sur « Autoriser » (paramètres › Google) ; activer aussi **Google Calendar API** dans le projet Google Cloud (voir `docs/google-setup.md`).
- Schéma v9 (migration automatique). 95 tests unitaires, 23 e2e.

## 0.1.5
- **Images et pièces jointes** sur les notes et les tâches : bouton « Ajouter un fichier… », collage d'une image (Ctrl+V) ou glisser-déposer dans la fiche. Vignettes sur les cartes (première image d'une note), badge 📎, aperçu, ouverture avec l'application du système, retrait.
- Sécurité : seuls images et documents courants sont acceptés (png, jpg, gif, webp, pdf, txt, md, csv, json, zip, docx, xlsx, pptx, odt, ods, odp ; jamais d'exécutable ni de HTML), contenu des images vérifié par ses octets, 10 Mo par fichier, 1 Go au total, 20 fichiers par élément ; stockage dédoublonné par empreinte SHA-256 (`attachments/` dans le dossier de données, droits 0600) ; la page ne manipule que des empreintes validées. Ménage automatique des fichiers orphelins (7 jours de grâce, jamais en lecture seule).
- Limites assumées : pièces jointes **locales** (non synchronisées avec Drive/Tasks, non incluses dans les sauvegardes JSON) ; indisponibles sur une note chiffrée (elles ne seraient pas protégées).
- Schéma v8. 90 tests unitaires, 23 e2e.

## 0.1.4
- **Notes verrouillées (chiffrement)** : bouton cadenas dans la note. Le contenu est chiffré par le processus principal (AES-256-GCM, clé dérivée du mot de passe par scrypt N=2^15, sel et IV aléatoires, authentification : toute altération est détectée) ; il n'apparaît jamais en clair dans `data.json`, les sauvegardes, la corbeille, l'historique (supprimé au verrouillage), l'export Markdown ni sur Google Drive (le fichier `.md` porte `locked: true` et le texte chiffré). Le mot de passe n'est ni stocké ni journalisé : il ne vit que dans la fiche ouverte (oublié = note irrécupérable). Modifications rechiffrées automatiquement, déverrouillage/retrait du verrou possibles. Le titre et les tags restent visibles ; le contenu est exclu de la recherche.
- Schéma v7 (migration automatique). 87 tests unitaires, 22 e2e.

## 0.1.3
- **Historique des versions d'une note** : un instantané « avant édition » est conservé à chaque modification suivie d'une fermeture (20 versions max par note, ~4 M de caractères au total, les plus anciennes sont retirées d'abord). Bouton horloge dans la note : liste datée avec aperçu, restauration réversible (l'état courant est lui aussi conservé). L'historique suit la note à la corbeille et disparaît avec elle.
- Schéma v6 (migration automatique). 82 tests unitaires, 21 e2e.

## 0.1.2
- **Modèles** de notes et de tâches : 6 modèles intégrés (réunion, journal, checklist, snippet, déploiement, revue hebdo), vos propres modèles (bouton « modèle » d'une note/tâche), `{{date}}` remplacé à la création ; bouton dédié près du champ d'ajout.
- **Rappels à heure précise** par tâche (date + heure, +1 h, demain 9 h) : notification de bureau et bandeau avec **report** (10 min, 1 h, demain 9 h). Les rappels de plus de 24 h manqués (application fermée) ne sont plus notifiés. Sur une tâche récurrente, le rappel suit l'échéance.
- Schéma v5 (migration automatique). 79 tests unitaires, 20 e2e.

## 0.1.1
- **Corbeille** : les notes et tâches supprimées sont conservées 7 / 30 (défaut) / 90 jours, ou supprimées aussitôt (réglage « Jamais »). Restauration, suppression définitive, « Vider » ; purge automatique au démarrage et toutes les heures. Les liens Google sont retirés à l'envoi à la corbeille (la restauration recrée l'élément au lieu d'être prise pour une suppression distante).
- **Archivage des tâches** (comme les notes) : bouton dans la fiche, filtre « Archivées », hors décompte et hors Kanban.
- **Tâches récurrentes** (tous les N jours / semaines / mois / ans) : terminer la tâche avance l'échéance (sans arriéré si elle était très en retard, fins de mois et années bissextiles gérées), décoche les sous-tâches et la remet « à faire ». Badge ↻ sur la carte.
- Schéma de données v4 (migration automatique depuis v3). 74 tests unitaires, 19 e2e.

## 0.1.0
- **Import Google Keep** (export Takeout, `.zip` ou `.json`) : notes, listes → cases à cocher, étiquettes → tags, couleur, épinglage, archive, liens ; corbeille ignorée, doublons évités, annulation possible. Lecteur ZIP intégré sans dépendance, borné contre les archives piégées (entrées, taille par fichier et totale).
- README : fonctions, performances mesurées, import Keep, sécurité à jour (dépôt public, mises à jour automatiques actives).
- Tests e2e : import Keep, contacts, notes longues, Google (réglages) ; 18 e2e, 68 unitaires.

## 0.0.9
- **Notes ↔ Google Drive** : dossier `NoteDock` à la racine de Mon Drive, un fichier Markdown par note (en-tête minimal : couleur, épinglage, archivage, tags, contact). Synchro bidirectionnelle (le plus récent gagne), renommage, import des fichiers distants, corbeille Drive pour les suppressions. Garde-fous : dossier supprimé, liste vide ou suppression de masse ⇒ rien n'est supprimé localement, les notes sont renvoyées. Droit `drive.file` uniquement (jamais le reste du Drive).
- **Rappel quotidien des échéances** : une notification de bureau à partir de 9 h (tâches du jour et en retard), une seule fois par jour ; réglable.
- Réglages : message unique « Autorisations manquantes » pour reconnecter Google quand de nouveaux droits sont nécessaires.

## 0.0.8
- **Notes longues** : bouton « ▾ Tout afficher / ▴ Réduire » directement sur la carte (affiché seulement si le texte est réellement coupé), sans ouvrir la note. Badge de progression des cases (3/5) sur les notes.
- **Contacts Google** : lier un client (nom, société, e-mail, téléphone) à une note ou une tâche depuis sa fiche, recherche dans vos contacts Google ou saisie libre ; badge sur les cartes, recherche et export Markdown tiennent compte du contact. Lecture seule (`contacts.readonly`).
- **Performances** : rendu par tranches de 100 notes / 200 tâches avec chargement progressif au défilement, cache du HTML des cartes. Mesuré sur 2000 notes + 2000 tâches : démarrage 2,7 s → 0,6 s, changement d'onglet 1,9 s → 0,13 s, mémoire 1,3 Go → 0,56 Go, ajout d'une note 1,8 s → 0,09 s. Script `scripts/perf.js`.
- **Sécurité** : Electron 33 → 45 (Chromium à jour), electron-builder 26, requêtes réseau des pages bloquées en plus de la CSP, permissions périphériques refusées. `npm audit` production : 0 vulnérabilité.

## 0.0.7
- **Synchronisation Google Tasks** (bidirectionnelle) : projets ↔ listes, tâches ↔ tâches (titre, description, échéance, terminée). Connexion OAuth « application de bureau » (boucle locale + PKCE) avec vos propres identifiants Google ; secret et jeton chiffrés par le trousseau de l'OS ; synchro toutes les 5 min, à l'ouverture et à la demande ; conflit = le plus récent gagne ; suppressions propagées ; aucune suppression sur la foi d'une lecture échouée. Guide : `docs/google-setup.md`.
- Schéma v3 (champs `gid`/`glist`/`ghash`/`gupdated`, `gknown`) avec migration automatique.
- Tests : moteur de synchro (faux Google en mémoire), OAuth (PKCE, state, refresh, révocation, chiffrement), client REST et intégration HTTP complète.

## 0.0.6
- **Windows : réservation de l'espace écran** (option « Réserver l'espace à l'écran », désactivée par défaut) : le panneau s'enregistre comme barre d'application (SHAppBarMessage via koffi) et les autres fenêtres se redimensionnent au lieu de passer dessous. Libéré quand le panneau est masqué, flottant ou en masquage auto, et à la fermeture ; repli automatique sur le recouvrement en cas d'échec. Logique testée avec une API Win32 simulée ; **à valider sur un vrai Windows** (DPI mixte, multi-écrans).
- Nouveau réglage `reserveSpace` (sans migration de schéma).

## 0.0.5
- Nouvel onglet **Tout** (par défaut) : tâches ouvertes et notes sur la même page, sans changer d'onglet. Ajout rapide avec bascule Note/Tâche et préfixes `t:` (tâche), `n:` (note), `l:` (liste à cases, ex. `l: Courses: lait; pain`).
- **Glisser-déposer** pour réordonner notes et tâches (aussi entre colonnes Kanban) ; équivalent clavier Alt+↑ / Alt+↓. Réglage « Tri des tâches » : manuel ou priorité puis échéance.
- Données : schéma v2 (champ `order`), migration automatique depuis v1 en conservant l'ordre affiché.
- Raccourcis Ctrl+1/2/3 (Tout / Notes / Tâches).

## 0.0.4
- Correctif : un re-rendu (ex. re-collage de la fenêtre) ne fait plus perdre le focus clavier de la carte/du filtre sélectionné ; test e2e associé.

## 0.0.3
- Tests e2e : `shell.openExternal` simulé (un vrai `xdg-open` bloquait le runner CI), fermeture d'app bornée, test des URL externes refusées (file:, javascript:).
- CI : délai maximal de 12 min sur l'étape e2e.

## 0.0.2
- CI : lanceur de tests compatible Node 20 ; test du journal indépendant de la version.
- CI : la release (tag + binaires Windows/Linux/macOS + SHA256) est créée automatiquement quand la version de `package.json` change sur `main`, une fois les builds verts.

## 0.0.1
Première version.
- Notes (couleurs, épinglage, tags, archive, cases à cocher, blocs de code), tâches (projets, statuts, priorités, échéances, sous-tâches, Kanban), saisie rapide.
- Panneau docké à gauche/droite (ou flottant), largeur réglable, masquage automatique, raccourcis globaux, zone de notification.
- Paramètres : thème système/clair/sombre, accent, densité, taille du texte, fenêtre, données, mises à jour.
- Mises à jour automatiques (electron-updater), sauvegardes automatiques, restauration après corruption.
