'use strict';

/**
 * Traductions du processus principal : seulement les textes qui n'atteignent jamais la page (menu de la zone de
 * notification, filtres des boîtes de dialogue, page de retour de la connexion Google). Les messages d'erreur et
 * d'état envoyés à la page restent en français et sont traduits par elle (renderer/js/core/maintexts.js).
 * Même principe que la page : le texte français est la clé ; sans traduction, le français s'affiche.
 * Traductions automatiques, à faire relire par des locuteurs natifs.
 */
const LANGS = ['fr', 'en', 'es', 'de', 'pt', 'it', 'nl', 'pl', 'ru'];

const K = [
  'Afficher / masquer', 'Nouvelle note', 'Nouvelle tâche', 'Capture rapide',
  'Docker à gauche', 'Docker à droite', 'Fenêtre flottante', 'Écran suivant', 'Quitter NoteDock',
  'Images et documents', 'Export Google Keep (Takeout)', 'Archive ZIP', 'Sauvegarde NoteDock',
  'Lien invalide', 'Cette demande ne correspond pas à une connexion en cours.',
  'Connexion refusée', 'Vous pouvez fermer cet onglet et réessayer depuis NoteDock.',
  'NoteDock est connecté ✓', 'Vous pouvez fermer cet onglet et revenir à l’application.',
  'Échec de la connexion', 'Retournez dans NoteDock pour voir le détail.'
];

// une ligne par langue, dans l'ordre de K
const ROWS = {
  en: ['Show / hide', 'New note', 'New task', 'Quick capture',
    'Dock to the left', 'Dock to the right', 'Floating window', 'Next screen', 'Quit NoteDock',
    'Images and documents', 'Google Keep export (Takeout)', 'ZIP archive', 'NoteDock backup',
    'Invalid link', 'This request does not match a sign-in in progress.',
    'Sign-in refused', 'You can close this tab and try again from NoteDock.',
    'NoteDock is connected ✓', 'You can close this tab and return to the app.',
    'Sign-in failed', 'Go back to NoteDock to see the details.'],
  es: ['Mostrar / ocultar', 'Nueva nota', 'Nueva tarea', 'Captura rápida',
    'Acoplar a la izquierda', 'Acoplar a la derecha', 'Ventana flotante', 'Pantalla siguiente', 'Salir de NoteDock',
    'Imágenes y documentos', 'Exportación de Google Keep (Takeout)', 'Archivo ZIP', 'Copia de seguridad de NoteDock',
    'Enlace no válido', 'Esta solicitud no corresponde a ningún inicio de sesión en curso.',
    'Inicio de sesión rechazado', 'Puedes cerrar esta pestaña y volver a intentarlo desde NoteDock.',
    'NoteDock está conectado ✓', 'Puedes cerrar esta pestaña y volver a la aplicación.',
    'Error al iniciar sesión', 'Vuelve a NoteDock para ver los detalles.'],
  de: ['Anzeigen / ausblenden', 'Neue Notiz', 'Neue Aufgabe', 'Schnellerfassung',
    'Links andocken', 'Rechts andocken', 'Schwebendes Fenster', 'Nächster Bildschirm', 'NoteDock beenden',
    'Bilder und Dokumente', 'Google Keep-Export (Takeout)', 'ZIP-Archiv', 'NoteDock-Sicherung',
    'Ungültiger Link', 'Diese Anfrage gehört zu keiner laufenden Anmeldung.',
    'Anmeldung abgelehnt', 'Sie können diesen Tab schließen und es in NoteDock erneut versuchen.',
    'NoteDock ist verbunden ✓', 'Sie können diesen Tab schließen und zur App zurückkehren.',
    'Anmeldung fehlgeschlagen', 'Kehren Sie zu NoteDock zurück, um die Details zu sehen.'],
  pt: ['Mostrar / ocultar', 'Nova nota', 'Nova tarefa', 'Captura rápida',
    'Encaixar à esquerda', 'Encaixar à direita', 'Janela flutuante', 'Próxima tela', 'Sair do NoteDock',
    'Imagens e documentos', 'Exportação do Google Keep (Takeout)', 'Arquivo ZIP', 'Backup do NoteDock',
    'Link inválido', 'Esta solicitação não corresponde a um login em andamento.',
    'Login recusado', 'Você pode fechar esta aba e tentar novamente pelo NoteDock.',
    'NoteDock está conectado ✓', 'Você pode fechar esta aba e voltar ao aplicativo.',
    'Falha no login', 'Volte ao NoteDock para ver os detalhes.'],
  it: ['Mostra / nascondi', 'Nuova nota', 'Nuova attività', 'Acquisizione rapida',
    'Ancora a sinistra', 'Ancora a destra', 'Finestra mobile', 'Schermo successivo', 'Esci da NoteDock',
    'Immagini e documenti', 'Esportazione Google Keep (Takeout)', 'Archivio ZIP', 'Backup di NoteDock',
    'Link non valido', 'Questa richiesta non corrisponde a un accesso in corso.',
    'Accesso rifiutato', 'Puoi chiudere questa scheda e riprovare da NoteDock.',
    'NoteDock è connesso ✓', 'Puoi chiudere questa scheda e tornare all’app.',
    'Accesso non riuscito', 'Torna a NoteDock per vedere i dettagli.'],
  nl: ['Tonen / verbergen', 'Nieuwe notitie', 'Nieuwe taak', 'Snel vastleggen',
    'Links vastzetten', 'Rechts vastzetten', 'Zwevend venster', 'Volgend scherm', 'NoteDock afsluiten',
    'Afbeeldingen en documenten', 'Google Keep-export (Takeout)', 'ZIP-archief', 'NoteDock-back-up',
    'Ongeldige link', 'Dit verzoek hoort niet bij een lopende aanmelding.',
    'Aanmelding geweigerd', 'Je kunt dit tabblad sluiten en het opnieuw proberen vanuit NoteDock.',
    'NoteDock is verbonden ✓', 'Je kunt dit tabblad sluiten en teruggaan naar de app.',
    'Aanmelden mislukt', 'Ga terug naar NoteDock voor de details.'],
  pl: ['Pokaż / ukryj', 'Nowa notatka', 'Nowe zadanie', 'Szybkie dodawanie',
    'Przypnij z lewej', 'Przypnij z prawej', 'Okno pływające', 'Następny ekran', 'Zamknij NoteDock',
    'Obrazy i dokumenty', 'Eksport Google Keep (Takeout)', 'Archiwum ZIP', 'Kopia zapasowa NoteDock',
    'Nieprawidłowy link', 'To żądanie nie odpowiada żadnemu trwającemu logowaniu.',
    'Logowanie odrzucone', 'Możesz zamknąć tę kartę i spróbować ponownie w NoteDock.',
    'NoteDock jest połączony ✓', 'Możesz zamknąć tę kartę i wrócić do aplikacji.',
    'Logowanie nie powiodło się', 'Wróć do NoteDock, aby zobaczyć szczegóły.'],
  ru: ['Показать / скрыть', 'Новая заметка', 'Новая задача', 'Быстрая запись',
    'Закрепить слева', 'Закрепить справа', 'Плавающее окно', 'Следующий экран', 'Выйти из NoteDock',
    'Изображения и документы', 'Экспорт Google Keep (Takeout)', 'Архив ZIP', 'Резервная копия NoteDock',
    'Недействительная ссылка', 'Этот запрос не соответствует текущему входу.',
    'Вход отклонён', 'Можно закрыть эту вкладку и повторить попытку в NoteDock.',
    'NoteDock подключён ✓', 'Можно закрыть эту вкладку и вернуться в приложение.',
    'Не удалось войти', 'Вернитесь в NoteDock, чтобы увидеть подробности.']
};
const DICTS = Object.fromEntries(Object.entries(ROWS).map(([l, row]) => [l, Object.fromEntries(K.map((k, i) => [k, row[i]]))]));

let lang = 'fr';
/** Langue d'une liste de balises (« pt-BR », « en_US ») : la première traduite, sinon l'anglais. */
const detect = (list = []) => {
  for (const tag of list) { const id = String(tag || '').toLowerCase().split(/[-_]/)[0]; if (LANGS.includes(id)) return id; }
  return 'en';
};
/** Change la langue ; vrai si elle a changé. Une valeur inconnue est ignorée. */
const setLang = id => { if (!LANGS.includes(id) || id === lang) return false; lang = id; return true; };
const getLang = () => lang;
const t = key => (DICTS[lang] && DICTS[lang][key]) || key;

module.exports = { LANGS, KEYS: K, DICTS, detect, setLang, getLang, t };
