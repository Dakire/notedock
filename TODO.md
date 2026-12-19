# TODO

Dernière mise à jour : 0.2.18. Les cases cochées sont faites ; le reste attend une décision ou une action.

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
- [ ] Captures d'écran / GIF dans le README.
- [ ] Description et sujets du dépôt GitHub (`sticky-notes`, `electron`, `tasks`, `notes`, `productivity`).
- [ ] Présenter le projet : Reddit (r/selfhosted, r/opensource, r/electronjs), Show HN, communautés francophones.
- [ ] Citer les chiffres de téléchargement des releases GitHub dans la candidature.

## Documentation
- [ ] Section « Confidentialité » du README (aucune télémétrie ; seules sortent de la machine les synchronisations Google activées et la vérification des mises à jour GitHub).
- [ ] Section « Signature du code » du README, une fois la signature en place.
- [ ] Choisir le nom à mettre dans `LICENSE` (actuellement « Dakire »).

## À valider en conditions réelles (testé seulement avec des simulations)
- [ ] **Google** (Tasks, Drive, Contacts, Agenda) : première connexion réelle avec son propre projet Google Cloud (voir `docs/google-setup.md` : activer les 4 API, mettre l'écran de consentement « In production » pour éviter l'expiration du jeton au bout de 7 jours). Vérifier en particulier l'effacement d'une échéance côté Tasks (`due: null`).
- [ ] **Windows réel** : réservation d'espace écran (AppBar), installation, mise à jour automatique.
  - [ ] **0.2.18, en premier** : panneau ancré + « Réserver l'espace » + « Toujours au premier plan » **désactivé**, réduire la largeur à la souris (curseur ↔ juste au-delà du bord intérieur) puis l'agrandir, au bord **gauche** puis **droit**, à **100, 125 et 175 %** ; puis sur deux écrans (le panneau sur l'écran secondaire). Attendu : la largeur suit la souris dans les deux sens, elle est gardée après relâchement et après redémarrage, la fenêtre ne reste pas au premier plan une fois relâchée, les autres fenêtres se recalent. Vérifié en vrai seulement à 175 % sur un écran ; 100/125 % et deux écrans sont simulés.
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
- Pièces jointes locales : non synchronisées (Drive/Tasks), absentes des sauvegardes automatiques `data.json` (export `.zip` depuis 0.2.4, ou copier `attachments/`).
- Import d'une sauvegarde `.zip` : les pièces jointes sont copiées avant la confirmation ; si l'import est refusé, elles restent orphelines puis sont effacées par le nettoyage habituel (7 jours).
- Liens `[[Titre]]` : renommer une note ne met pas à jour les liens qui la visent (ils deviennent « à créer ») ; pas d'autocomplétion du titre en tapant `[[`.
- Raccourci global : une combinaison déjà tenue par une autre application n'est détectée qu'au moment de l'enregistrement (Windows ne dit pas laquelle).
- Note verrouillée : titre et tags en clair ; impossible avec des pièces jointes ; mot de passe oublié = note perdue .
- Agenda : sens unique ; un événement supprimé dans Agenda n'est recréé que si la tâche est modifiée.
- Drive : le droit `drive.file` ne voit que les fichiers créés par NoteDock.
- Alertes `npm audit --omit=dev` (0.2.18) : 2 modérées, `semver` (ReDoS) via `electron-updater`, qui fige `semver ~7.7.3`. Non exploitable par un tiers (seules les métadonnées de nos releases GitHub y passent).
- Fuse `GrantFileProtocolExtraPrivileges` laissé activé : le désactiver empêche la page (`file://`) de se charger.
- Google : une création (POST) interrompue par une coupure réseau n'est pas renvoyée automatiquement ; depuis 0.2.1 elle est **reliée** au passage suivant (Tasks : même contenu dans la même liste ; Agenda : propriété privée `nd` ; Drive : `appProperties.nd`) au lieu d'être dupliquée.
- Glisser une carte puis appuyer sur Échap avec le curseur **hors** du panneau ouvre un post-it (Chromium ne transmet pas la touche pendant un glisser système ; on ne distingue pas « annulé » de « lâché hors du panneau »).
- Un push rapide sur `main` annule la CI du précédent : pousser une version à la fois pour que chacune soit publiée (0.1.2 à 0.1.4 n'ont pas de release propre).

## Reporté à après la 0.2.18 (P2 de l'audit de mise en production)
- [ ] `npm audit` : forcer `semver >= 7.8.6` via `overrides` (ou attendre un `electron-updater` qui l'accepte), puis vérifier la mise à jour automatique de bout en bout.
- [ ] Réserver l'espace : après chaque changement de largeur, Windows repousse le panneau dans la zone de travail pendant ≈ 170 ms avant qu'il ne revienne (petit saut visible, présent depuis les versions précédentes). Piste : appliquer les bornes définitives dans `WM_WINDOWPOSCHANGING` au lieu d'attendre `display-metrics-changed`.
- [ ] Bord de redimensionnement du panneau ancré : la zone ↔ est hors de la partie visible (bordure invisible de Windows, 10 px physiques à 175 %). Proposition à valider (changement visuel) : une poignée visible de 4 à 6 px côté intérieur.
- [ ] Largeur minimale 240 px (actuellement 300) : non tentée, la mise en page n'a été vérifiée qu'à 300 et 900 px.
- [ ] Google : la révocation du jeton passe le jeton dans l'URL (`?token=`) ; le passer dans le corps du POST (évite qu'il finisse dans un journal de proxy).
- [ ] `openExternal` : `mailto:` refusé (seuls http et https sont ouverts) ; à autoriser si un lien de contact est ajouté.
- [ ] Performances : mesurer démarrage à froid, recherche et mémoire au repos sur une base de plusieurs milliers d'éléments (aucune mesure faite pour la 0.2.18) ; envisager le rendu par fenêtre glissante de la liste si besoin.

## Idées de fonctionnalités
- [ ] Synchronisation des pièces jointes (Drive).
- [ ] Widgets.
- [ ] Multi-fenêtres / multi-écrans : améliorations du dock.
- [ ] Événements Agenda à heure précise (aujourd'hui : « journée entière »).
- [ ] Migration éventuelle vers Tauri pour réduire la mémoire (Electron ≈ 150 à 300 Mo à vide) : à envisager seulement si la RAM devient un vrai problème.
