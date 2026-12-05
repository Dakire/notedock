# Synchroniser NoteDock avec Google Tasks

NoteDock utilise **vos propres identifiants OAuth** : vos données passent directement entre votre PC et Google, sans serveur intermédiaire. Compter 5 minutes, une seule fois.

1. Ouvrez la [console Google Cloud](https://console.cloud.google.com/) et créez un projet (ex. « NoteDock »).
2. **API et services → Bibliothèque** : activez **Google Tasks API** et **People API** (contacts).
3. **API et services → Écran de consentement OAuth** :
   - Type d'utilisateur : **Externe**, renseignez le nom de l'application et votre e-mail.
   - Ajoutez les champs d'application `…/auth/tasks` (Google Tasks), `…/auth/contacts.readonly` (contacts, lecture seule), `openid` et `email`.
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
