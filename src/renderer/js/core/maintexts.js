import { tk } from '../i18n/index.js';
// Messages fixes du processus principal (erreurs, état des mises à jour) : ils arrivent en français et sont traduits ici,
// à l'affichage (errMsg, réglages). La liste sert au relevé des clés (scripts/i18n-keys.js) ; le test lot0221 vérifie
// qu'elle suit les textes de src/main. Les messages qui contiennent une valeur (extension, code d'erreur) restent en français.
export const MAIN_TEXTS = [
  // pièces jointes
  tk('Identifiant invalide'), tk('Fichier introuvable : il a été supprimé du dossier « attachments ». Retirez-le de la fiche.'),
  tk('Fichier vide'), tk('Fichier trop volumineux (10 Mo maximum)'), tk('Le contenu ne correspond pas à une image'),
  tk('Espace des pièces jointes plein (1 Go)'), tk('Pas une image'), tk('Image illisible'), tk('Type non autorisé'),
  // échanges avec la page
  tk('Fichier invalide'), tk('Opération inconnue'), tk('Contenu invalide'),
  tk('Archive trop volumineuse (1 Go maximum) : extrayez-la et importez les fichiers .json du dossier Keep'), tk('Trop de données'),
  tk('Liste de pièces jointes invalide'), tk('Fichier trop volumineux'), tk('Archive trop volumineuse'),
  tk('Archive sans data.json : ce n’est pas une sauvegarde NoteDock'),
  tk('Archive trop volumineuse (200 Mo maximum) : utilisez Paramètres → Importer'), tk('Raccourcis indisponibles'), tk('Raccourci invalide'),
  // archives ZIP
  tk('Archive ZIP invalide'), tk('Archive ZIP64 non prise en charge (importez les fichiers .json)'), tk('Archive ZIP corrompue'),
  tk('Archive ZIP chiffrée non prise en charge'), tk('Trop de fichiers pour une archive'), tk('Nom de fichier invalide dans l’archive'),
  // données et sauvegardes
  tk('Sauvegarde inconnue'), tk('Sauvegarde introuvable'), tk('Sauvegarde trop volumineuse'), tk('Sauvegarde illisible'), tk('Copie de l’état actuel impossible : restauration annulée'),
  tk('Disque plein : libérez de l’espace'), tk('Fichier de données verrouillé par un autre programme (antivirus ?)'),
  tk('Données invalides (type)'), tk('Données trop volumineuses'), tk('Données invalides (JSON)'),
  // notes chiffrées
  tk('Mot de passe invalide'), tk('Texte invalide'), tk('Note chiffrée invalide'), tk('Mot de passe incorrect'),
  // Google
  tk('ID client ou secret client invalide'), tk('Renseignez d’abord l’ID client et le secret'), tk('Connexion expirée (5 min) : réessayez'),
  tk('Autorisation refusée'), tk('Non connecté à Google'), tk('Google injoignable (réseau) : nouvel essai plus tard'),
  tk('Google n’a pas fourni de jeton durable : retirez NoteDock de votre compte Google (myaccount.google.com/permissions) puis réessayez'),
  tk('Accès Google révoqué : reconnectez-vous'), tk('Date invalide'), tk('Heure invalide'), tk('Événement invalide'), tk('Nom invalide'), tk('Corps invalide'),
  // mises à jour
  tk('Désactivé par la configuration'), tk('Indisponible en mode développement'), tk('Indisponible pour la version portable'),
  tk('Aucune version publiée trouvée'), tk('Connexion impossible (réseau)'), tk('Vérification d’intégrité échouée'),
  tk('Échec de la vérification'), tk('Module de mise à jour indisponible')
];
