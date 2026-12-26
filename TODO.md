# TODO

Dernière mise à jour : 0.3.1. Les cases cochées sont faites ; le reste attend une décision ou une action.

## Signature du code
- [ ] **Windows (SignPath Foundation)** : candidature abandonnée pour l'instant (pas assez de réputation). À retenter quand le projet aura des téléchargements, des étoiles et une présence publique.
  - Brouillon « Reputation » honnête : projet lancé en 2026, maintenu activement (releases régulières, tests et CI), pas encore de base d'utilisateurs.
  - Formulaire : voir les réponses proposées dans la conversation (nom, dépôt, tagline, catégorie *Productivity*, mainteneur *Individual*, build *GitHub Actions*).
  - Une fois accepté : installer l'application GitHub SignPath, brancher la signature dans `.github/workflows/ci.yml` (signer le `.exe` avant la publication), puis mettre la mention « signé par SignPath Foundation » dans le README et les notes de release.
- [ ] **macOS** : compte Apple Developer (99 $/an), certificat « Developer ID Application », notarisation, secrets GitHub (`CSC_LINK`, identifiants Apple). Sans cela : Gatekeeper bloque l'app et la mise à jour automatique ne fonctionne pas.
- [ ] **macOS Intel (x64)** : le build actuel est arm64 uniquement.
- [ ] Alternatives si SignPath reste refusé : Microsoft Store (compte ≈ 19 €, paquet MSIX), Trusted Signing (Azure, selon éligibilité), certificat payant OV/EV.
- [x] En attendant : expliquer le contournement SmartScreen dans le README (« Informations complémentaires » → « Exécuter quand même »).

## Réputation et diffusion (prérequis d'une future candidature)
- [x] Captures d'écran dans le README (0.2.19 : clair, sombre, agenda ; un GIF reste possible).
- [x] Description et sujets du dépôt GitHub (faits le 20/12/2026 ; après la 0.2.21 : description en anglais, sujet `french` retiré, `i18n` ajouté).
- [ ] **(à faire par toi, action publique)** Présenter le projet : Reddit (r/selfhosted, r/opensource, r/electronjs), Show HN, communautés francophones.
- [ ] Citer les chiffres de téléchargement des releases GitHub dans la candidature.

## Multilingue (0.2.21)
- [x] Interface en 9 langues (FR, EN, ES, DE, PT, IT, NL, PL, RU), langue du système pour un profil neuf, français pour les données existantes.
- [ ] **Relecture par des locuteurs natifs** : les traductions sont automatiques. Les dictionnaires sont dans `src/renderer/js/i18n/<langue>.js` (et `src/main/i18n.js` pour le menu de l'icône de notification, les boîtes de dialogue et la page Google). Contrôle : `node scripts/i18n-keys.js`.
- [ ] Portugais : variante brésilienne retenue (la plus répandue). Ajouter `pt-PT` si on le demande.
- [ ] Messages du processus principal qui contiennent une valeur (extension refusée, code d'erreur, délai Google) : encore en français. Il faudrait des clés avec paramètres côté processus principal.
- [ ] Gardés en français parce qu'ils font partie du format des données : la syntaxe des couleurs (`{rouge}`, `=={vert}…==`), le nom « Sans titre » des fichiers Drive et le nom « Projet » donné à un projet sans nom par la réparation des données.
- [ ] README et documentation : versions anglaises.
- [x] Après la publication : sujet `french` retiré du dépôt GitHub, description en anglais.

## Ergonomie (0.2.22)
- [x] Fiche note / tâche à puces de propriétés (choix validé), menu « ⋯ », case ronde de la tâche, police normale pour le texte.
- [x] Saisie rapide visible (puces « Compris : … » au-dessus du champ).
- [x] Revue des autres écrans : retouches légères faites (note sans texte, modèles, teintes d'accent, paramètres allégés).
- [x] Pistes de mise en page soumises puis validées : faites en 0.2.24.
- [ ] Idées écartées pour l'instant (non retenues lors du choix) : tags en puces avec suggestions, dates en langage naturel (« demain 9h ») dans les champs d'échéance et de rappel.

## Glisser-déposer hors du panneau (0.2.23)
- [x] Image de glisser en mini post-it, bandeau d'indication, post-it ouvert à la couleur de la note avec fondu, carte illuminée.
- [ ] À vérifier en vrai sous Windows : rendu de l'image de glisser (inclinaison, ombre) à 100, 125 et 175 % ; le bandeau passe bien à « Lâchez… » en sortant de la fenêtre (détection par l'absence de `dragover`), et revient en rentrant.

## Mise en page (0.2.24)
- [x] Kanban une colonne à la fois en panneau étroit, icônes de la palette, bouton « + » à menu (choix validés).
- [x] Note lâchée sur un champ de texte : post-it, sans texte copié (0.2.25, à la place de l'insertion du texte de la 0.2.24).
- [ ] À vérifier en vrai : glisser une note vers Word, le Bloc-notes, un champ du navigateur, le bureau : post-it à chaque fois, rien d'inséré.

## Refonte de l'interface (0.3.0)
- [x] Maquettes validées, puis panneau, notes, tâches, menu clic droit, glisser-déposer, animations, fiches et paramètres.
- [ ] À vérifier en vrai sous Windows : fluidité du réordonnancement en direct à la souris et au pavé tactile, à 100, 125 et 175 % ; glisser une note hors du panneau (post-it) après l'avoir déplacée dans la liste.
- [ ] Menu clic droit avec NVDA (entrées, sous-menus et cases annoncés).

## Documentation
- [x] Section « Confidentialité » du README (0.2.19).
- [ ] Section « Signature du code » du README, une fois la signature en place.
- [x] Licence : GNU GPL v3 (GPL-3.0-only) depuis la 0.2.18, à la place de MIT. Titulaire des droits : « Dakire » (section Licence du README) ; versions jusqu'à 0.2.17 restées sous MIT.

## À valider en conditions réelles (testé seulement avec des simulations)
- [ ] **Google** (Tasks, Drive, Contacts, Agenda) : première connexion réelle avec son propre projet Google Cloud (voir `docs/google-setup.md` : activer les 4 API, mettre l'écran de consentement « In production » pour éviter l'expiration du jeton au bout de 7 jours). Vérifier en particulier l'effacement d'une échéance côté Tasks (`due: null`).
- [ ] **Windows réel** : réservation d'espace écran (AppBar), installation, mise à jour automatique.
  - [ ] **0.2.19, en premier** :
    - poignée visible (bord intérieur, curseur ↔) à **100 et 125 %**, à gauche puis à droite, avec et sans « Réserver l'espace » ; la largeur suit, est gardée après redémarrage ; vérifié en vrai seulement à 175 % sur un écran ;
    - après un changement de largeur avec « Réserver l'espace », le panneau ne saute plus (0.2.18 : petit saut ≈ 170 ms) ; Win+← / Win+→ changent toujours de bord ;
    - panneau à 240 px : barre du haut et boutons visibles ;
    - **deux écrans** : « Écran suivant » (menu de l'icône de notification, `Ctrl+K`) garde bord et largeur, la bande réservée suit ; quitter puis relancer : le panneau revient sur cet écran ; débrancher l'écran puis relancer : écran principal ;
    - Google Agenda réel : tâche avec un rappel le jour de l'échéance → événement de 30 min à l'heure du rappel, dans le bon fuseau ; retirer le rappel → journée entière ;
    - autocomplétion `[[` avec NVDA (liste annoncée, option active lue) ; renommer une note liée puis « Annuler » dans le toast ;
    - importer une sauvegarde `.zip` avec pièces jointes et refuser : rien ne reste dans `attachments/` ;
    - lien `mailto:` dans une note : ouvre le client de messagerie.
  - [ ] **0.2.18** : panneau ancré + « Réserver l'espace » + « Toujours au premier plan » **désactivé**, réduire la largeur à la souris (curseur ↔ juste au-delà du bord intérieur) puis l'agrandir, au bord **gauche** puis **droit**, à **100, 125 et 175 %** ; puis sur deux écrans (le panneau sur l'écran secondaire). Attendu : la largeur suit la souris dans les deux sens, elle est gardée après relâchement et après redémarrage, la fenêtre ne reste pas au premier plan une fois relâchée, les autres fenêtres se recalent. Vérifié en vrai seulement à 175 % sur un écran ; 100/125 % et deux écrans sont simulés.
  - [ ] 0.2.18 : même geste sans « Réserver l'espace », en flottant et sur un post-it (aucune régression attendue) ; un simple clic sur le bord sans glisser ne laisse pas le panneau au premier plan.
  - [ ] 0.2.18 : data.json verrouillé au démarrage (ouvrir le fichier dans un éditeur qui le verrouille, ou dossier en cours de synchronisation) : bandeau « Fichier de données inaccessible », lecture seule, rien d'écrasé ; relancer une fois le verrou levé.
  - [ ] 0.2.18 : premier lancement sur un profil vierge : note « Bienvenue » compréhensible, tâche « Découvrir NoteDock » ; panneau à 300 px (bouton + visible, puces défilables à la molette) ; contraste élevé Windows (onglet et puce sélectionnés entourés).
  - [ ] 0.1.7 : panneau ancré + « Réserver l'espace » : Win+← / Win+→ depuis chaque bord, Win+↑ ; redimensionner et changer de bord à la souris ; vérifier que le panneau ne bouge plus seul.
  - [ ] 0.1.7 : vidéo YouTube en plein écran (F11) et un jeu : le panneau passe derrière, puis revient au-dessus.
  - [x] 0.1.7 : build installé démarre avec le fuse d'intégrité asar (vérifié ; un asar modifié est refusé).
- [ ] **Post-it (0.2.0)**, à la souris sur Windows réel (les tests simulent la fin du glisser) : glisser une carte hors du panneau ouvre le post-it au point de dépôt ; lâcher sur une autre application (Bloc-notes, navigateur) ou relâcher Échap ; panneau ancré à droite / flottant ; deux écrans ; mise à l'échelle 125 / 175 % ; vidéo plein écran (le post-it passe derrière) ; redémarrage (post-it rouverts au même endroit).
- [ ] **Vérifications manuelles 0.2.1 → 0.2.4 sur un vrai Windows** :
  - [ ] Glisser-déposer réel entre fenêtres (carte → autre application, post-it), à 100, 125 et 175 % de mise à l'échelle, sur deux écrans de DPI différents.
  - [ ] 0.2.5 à la souris : glisser une carte sur « Archive » / « Archivées » (puce allumée, toast Annuler) ; image de glisser compacte nette à 125 / 175 % ; défilement automatique près des bords de la liste ; `Échap` pendant un glisser dans le panneau annule sans rien changer.
  - [ ] 0.2.7 : déposer depuis l'Explorateur un `.md`, un `.txt`, l'archive Takeout (`.zip`), une sauvegarde `.zip` ; calque visible pendant le survol et masqué en sortant de la fenêtre ; rien ne se passe si une fiche est ouverte (sauf pièces jointes sur une note).
  - [ ] 0.2.8 : `Ctrl+K` avec le lecteur d'écran NVDA (ligne active lue en se déplaçant aux flèches, groupes) ; palette à 300 px et à 175 %.
  - [ ] 0.2.9 : surlignage lisible sur chaque couleur de note, en clair, en sombre et en contraste élevé Windows ; frappe fluide dans la recherche sur une vraie base de plusieurs milliers d'éléments.
  - [ ] 0.2.10 : clic droit sur l'icône de notification → Nouvelle note / Nouvelle tâche / Capture rapide, panneau masqué puis visible ; raccourcis affichés à droite des entrées (et mis à jour après un changement dans les Paramètres).
  - [ ] 0.2.11 : rappel d'une note → vraie notification Windows (mode Ne pas déranger, centre de notifications), report depuis le toast ; données v11 relues par la 0.2.10 (lecture seule attendue).
  - [ ] 0.2.12 : changer le mot de passe d'une vraie note verrouillée synchronisée sur Drive, puis la rouvrir sur un autre PC avec le nouveau.
  - [ ] 0.2.13 : liens `[[Titre]]` avec un lecteur d'écran (bouton annoncé dans la carte) ; lisibilité du soulignement sur chaque couleur de note, en clair et en sombre.
  - [ ] 0.2.14 : modifier des raccourcis sur un clavier AZERTY réel (chiffres, `AltGr`, `Ctrl+Maj+lettre`) ; une combinaison prise par un autre logiciel (ex. lecteur d'écran) n'est pas détectable par NoteDock.
  - [ ] 0.2.15 : avec « Réserver l'espace », redimensionner le panneau à la souris (lentement, vite, en s'arrêtant sans relâcher) depuis chaque bord, à 100 et 175 % : plus d'allers-retours, la largeur finale est gardée, l'option reste active.
  - [ ] 0.2.15 : mise en forme sur un clavier AZERTY réel (`Ctrl+Maj+X`, `Ctrl+Maj+H`, et `AltGr` pour `{ } [ ]` toujours tapables dans le texte) ; couleurs et surlignage lisibles sur chaque couleur de note en clair, en sombre et en contraste élevé Windows.
  - [ ] 0.2.16 : vue Agenda et aperçu à 300 px et à 175 % (lignes coupées proprement) ; aperçu au lecteur d'écran NVDA (région annoncée, Entrée pour revenir à l'édition) ; données v13 relues par la 0.2.15 (lecture seule attendue).
  - [ ] Paramètres à 300 px et à 175 % : rien ne déborde, bande d'onglets défilable à la molette et au clavier.
  - [ ] Raccourcis globaux : en changer un, vérifier qu'il marche application masquée ; clavier AZERTY (lettres A, Q, Z, W, M avec Ctrl+Alt = AltGr) ; prendre une combinaison déjà tenue par un autre logiciel (ex. un raccourci de Teams) : message et ancien raccourci conservé.
  - [ ] Restaurer une vraie sauvegarde quotidienne, quitter, relancer : données restaurées, copie « avant restauration » présente.
  - [ ] Export `.zip` avec pièces jointes : ouvrir l'archive avec l'Explorateur Windows et 7-Zip ; la réimporter sur une autre machine.
- [ ] **macOS arm64** (0.1.7) : vérifier que l'app démarre après le nouveau `resetAdHocDarwinSignature` des fuses.
- [ ] **macOS réel** : lancement, dock, mise à jour.
- [ ] **Linux** : AppImage / deb selon les environnements de bureau.

## Limites connues
Ce qui ne marche pas, ou pas complètement, en 0.2.19. Ce qui a été corrigé est sorti de cette liste (voir le CHANGELOG).

**Données**
- Pièces jointes : stockées sur ce PC seulement (dossier `attachments/`), sans synchronisation Google. Les sauvegardes quotidiennes ne contiennent que les références : depuis la 0.2.19, une pièce jointe citée par une sauvegarde conservée n'est plus effacée, donc restaurer la sauvegarde la retrouve, tant que le dossier lui-même n'a pas été perdu. Pour une vraie copie : export `.zip` (Paramètres → Données) ou copie du dossier.
- Note verrouillée : titre et tags restent en clair ; pas de pièce jointe ; mot de passe oublié = contenu perdu (aucune récupération possible, c'est voulu).

**Google**
- Agenda : synchronisation dans un seul sens (NoteDock → Agenda). Un événement supprimé ou modifié dans Agenda n'est rétabli qu'à la prochaine modification de la tâche.
- Événement à heure précise seulement si le rappel tombe le jour de l'échéance (durée fixe : 30 min) ; sinon, journée entière.
- Drive : le droit `drive.file` ne voit que les fichiers créés par NoteDock (voulu : NoteDock n'a pas accès au reste du Drive).
- Création interrompue par une coupure réseau : pas renvoyée tout de suite ; elle est reliée au passage suivant au lieu d'être dupliquée (Tasks : même contenu dans la même liste ; Agenda : propriété privée `nd` ; Drive : `appProperties.nd`).

**Windows**
- Raccourci global déjà pris par une autre application : détecté seulement à l'enregistrement, et Windows ne dit pas laquelle.
- Glisser une carte puis appuyer sur Échap avec le curseur **hors** du panneau ouvre un post-it : Chromium ne transmet pas la touche pendant un glisser système, donc « annulé » et « lâché dehors » se confondent.
- Application non signée : SmartScreen avertit au premier lancement (voir « Signature du code »).

**Technique**
- Fuse `GrantFileProtocolExtraPrivileges` laissé activé : le désactiver empêche la page (`file://`) de se charger.
- Publication : un push rapide sur `main` annule la CI du précédent ; pousser une version à la fois (0.1.2 à 0.1.4 n'ont pas de release propre).

## P2 de l'audit de mise en production (reportés de la 0.2.18, faits en 0.2.19)
- [x] `npm audit` : forcer `semver >= 7.8.6` via `overrides` (ou attendre un `electron-updater` qui l'accepte), puis vérifier la mise à jour automatique de bout en bout. → 0.2.19 : `overrides` limité à `electron-updater`, 0 alerte ; la mise à jour de bout en bout reste à vérifier avec la prochaine release.
- [x] Réserver l'espace : après chaque changement de largeur, Windows repousse le panneau dans la zone de travail pendant ≈ 170 ms avant qu'il ne revienne (petit saut visible, présent depuis les versions précédentes). Piste : appliquer les bornes définitives dans `WM_WINDOWPOSCHANGING` au lieu d'attendre `display-metrics-changed`. → 0.2.19 : fait (hook `WM_WINDOWPOSCHANGING`), vérifié en vrai à 175 %.
- [x] Bord de redimensionnement du panneau ancré : la zone ↔ est hors de la partie visible (bordure invisible de Windows, 10 px physiques à 175 %). Proposition à valider (changement visuel) : une poignée visible de 4 à 6 px côté intérieur. → 0.2.19 : poignée de 5 px (pastille, couleur d'accent au survol).
- [x] Largeur minimale 240 px (actuellement 300) : non tentée, la mise en page n'a été vérifiée qu'à 300 et 900 px. → 0.2.19 : 240 px, rien ne déborde (nom de l'app masqué sous 280 px).
- [x] Google : la révocation du jeton passe le jeton dans l'URL (`?token=`) ; le passer dans le corps du POST (évite qu'il finisse dans un journal de proxy). → 0.2.19 : fait.
- [x] `openExternal` : `mailto:` refusé (seuls http et https sont ouverts) ; à autoriser si un lien de contact est ajouté. → 0.2.19 : `mailto:` strict autorisé, adresses cliquables dans les notes.
- [x] Performances : mesurer démarrage à froid, recherche et mémoire au repos sur une base de plusieurs milliers d'éléments (aucune mesure faite pour la 0.2.18) ; envisager le rendu par fenêtre glissante de la liste si besoin. → 0.2.19, 10 000 éléments : prêt en ≈ 650 ms, recherche 150 à 210 ms, ≈ 515 Mo pour l'ensemble des processus (176 Mo pour la page) ; pas d'optimisation nécessaire.

## Idées de fonctionnalités
- [ ] **Synchronisation des pièces jointes (Drive)** : non faite, il faut d'abord une conception. Risque de perte : une version plus ancienne qui synchronise réécrit le fichier `.md` sans la liste des pièces jointes. Autres limites : taille de `appProperties`, quota. Prérequis : format versionné côté Drive et refus d'écrire par les anciennes versions.
- [ ] **Widgets** : non faits, il faut définir le produit (quoi afficher, où). Le tableau Widgets de Windows 11 exige une application empaquetée (MSIX) avec un fournisseur dédié, donc pas réalisable avec l'installateur actuel.
- [x] Multi-écrans : écran retenu au démarrage, « Écran suivant » (0.2.19). Multi-fenêtres (plusieurs panneaux) : non prévu, les post-it couvrent ce besoin.
- [x] Événements Agenda à heure précise : rappel le jour de l'échéance → 30 min à cette heure (0.2.19).
- [x] Liens `[[Titre]]` : autocomplétion et mise à jour au renommage (0.2.19).
- [ ] Migration éventuelle vers Tauri pour réduire la mémoire : non retenue. Mesuré en 0.2.19 : ≈ 515 Mo avec 10 000 éléments, dont ≈ 180 Mo de GPU. Réécriture trop risquée pour le gain ; à reconsidérer seulement si la RAM devient un vrai problème signalé par des utilisateurs.
