# Synchroniser NoteDock avec Google Tasks

NoteDock utilise **vos propres identifiants OAuth** : vos données passent directement entre votre PC et Google, sans serveur intermédiaire. Compter 5 minutes, une seule fois.

1. Ouvrez la [console Google Cloud](https://console.cloud.google.com/) et créez un projet (ex. « NoteDock »).
2. **API et services → Bibliothèque** : activez **Google Tasks API**, **People API** (contacts), **Google Drive API** (notes) et **Google Calendar API** (échéances).
3. **API et services → Écran de consentement OAuth** :
   - Type d'utilisateur : **Externe**, renseignez le nom de l'application et votre e-mail.
   - Ajoutez les champs d'application `…/auth/tasks` (Google Tasks), `…/auth/contacts.readonly` (contacts, lecture seule), `…/auth/drive.file` (Drive : uniquement les fichiers créés par NoteDock), `…/auth/calendar.events` (Agenda : événements), `openid` et `email`.
   - Ajoutez votre adresse Gmail comme **utilisateur de test**.
   - **Important** : passez ensuite l'état de publication sur **« En production »** (bouton *Publier l'application*). Tant qu'elle est en mode « Test », Google révoque l'accès **tous les 7 jours**. Une application non validée affichera « Google n'a pas validé cette application » : c'est normal pour un usage personnel (*Paramètres avancés → Accéder à NoteDock*).
4. **API et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application de bureau**.
5. Copiez l'**ID client** et le **Secret client** dans *NoteDock → Paramètres → Google*, puis cliquez sur **Se connecter à Google**.

## Ce qui est synchronisé
| NoteDock | Google Tasks |
|---|---|
| Projet | Liste de tâches (les tâches sans projet vont dans la liste par défaut) |
| Titre, description, échéance (jour), terminée | Titre, notes, date d'échéance, statut |

Restent locaux : priorité, étiquettes, statut « en cours », ordre. En cas de modification des deux côtés, la plus récente l'emporte. Une tâche supprimée d'un côté l'est de l'autre au passage suivant.

Le secret et le jeton d'accès sont chiffrés avec le trousseau du système (DPAPI sous Windows). Se déconnecter révoque l'accès chez Google.

## Contacts
Dans la fiche d'une note ou d'une tâche, « Lier un contact » cherche dans vos contacts Google (lecture seule) ; sans compte, une saisie libre reste possible. Une copie du nom, de la société, de l'e-mail et du téléphone est enregistrée avec l'élément : elle fonctionne hors ligne et n'est pas envoyée à Google Tasks.

## Notes ↔ Google Drive
Activez « Synchroniser les notes avec Google Drive » : NoteDock crée le dossier **NoteDock** à la racine de Mon Drive et y range **un fichier Markdown par note** (`Titre.md`). Un court en-tête (`---`) conserve la couleur, l'épinglage, l'archivage, les tags et le contact ; le reste du fichier est le texte de la note.

- Modifier un fichier depuis Drive (ou un autre appareil) met la note à jour ; en cas de modification des deux côtés, la plus récente l'emporte.
- Supprimer une note la met à la **corbeille** de Drive (récupérable 30 jours) ; mettre le fichier à la corbeille supprime la note ici.
- Garde-fous : si le dossier est supprimé ou si une grande partie des fichiers disparaît d'un coup, NoteDock **ne supprime rien localement** et renvoie vos notes vers Drive.
- Une note **verrouillée** est envoyée chiffrée (le fichier `.md` contient `locked: true` et le texte chiffré, illisible sur Drive). Les pièces jointes ne sont pas synchronisées.
- Le droit `drive.file` ne donne accès qu'aux fichiers **créés par NoteDock** : un fichier que vous déposez vous-même dans le dossier n'est pas vu. NoteDock n'a jamais accès au reste de votre Drive.

## Tâches → Google Agenda
Activez « Échéances dans Google Agenda » : chaque tâche **ouverte, non archivée, avec une échéance** devient un événement « journée entière » sur votre agenda principal (affiché comme *disponible*, sans notification Google). Si la tâche a un rappel à heure précise le jour de son échéance, l’événement dure 30 min à cette heure. Le titre, la description, la date et l’heure suivent la tâche ; terminer, archiver, supprimer la tâche ou retirer son échéance supprime l'événement.

- **Sens unique** : modifier ou déplacer l'événement dans Agenda ne change pas la tâche. NoteDock ne relit pas Agenda : un événement que vous supprimez est recréé seulement lorsque la tâche est modifiée (titre, description, échéance).
- NoteDock ne touche qu'aux événements qu'il a créés (identifiés par une propriété privée) ; vos autres événements ne sont jamais lus ni modifiés.
- Désactiver l'option, ou se déconnecter de Google, retire les événements créés.
- Si vous étiez déjà connecté avant cette version, cliquez sur « Autoriser » (paramètres › Google) pour accorder la nouvelle permission Agenda.
