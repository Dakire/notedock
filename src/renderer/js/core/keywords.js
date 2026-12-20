// Mots-clés de saisie dans toutes les langues de l'interface. Ils sont tous compris quelle que soit la langue choisie
// (le français l'est donc toujours) : changer de langue ne casse pas une habitude de saisie. Les aides affichent ceux
// de la langue choisie (dans les traductions). Pur (sans DOM).

/** Saisie rapide et sous-tâches : @auj, @dem… (formes avec et sans accents). */
export const TODAY_WORDS = ['auj', 'aujourdhui', 'today', 'tod', 'hoy', 'heute', 'hoje', 'oggi', 'vandaag', 'dzis', 'dziś', 'сегодня', 'сег'];
export const TOMORROW_WORDS = ['dem', 'demain', 'tom', 'tomorrow', 'manana', 'mañana', 'morgen', 'amanha', 'amanhã', 'domani', 'jutro', 'завтра', 'зав'];
const alt = list => [...list].sort((a, b) => b.length - a.length).join('|');
/** Groupe d'expression régulière : un mot « aujourd'hui » ou « demain » de n'importe quelle langue. */
export const REL_WORDS = `${alt(TODAY_WORDS)}|${alt(TOMORROW_WORDS)}`;
/** Décalage en jours d'un mot relatif (0, 1), ou null. Insensible à la casse. */
export function relDays(word) {
  const w = String(word || '').toLowerCase();
  return TODAY_WORDS.includes(w) ? 0 : TOMORROW_WORDS.includes(w) ? 1 : null;
}

/** Recherche « is: » (valeurs repliées : minuscules sans accents). */
export const IS_WORDS = {
  archived: ['archived', 'archive', 'archivee', 'archivees', 'archives', 'archivada', 'archivadas', 'archiviert', 'arquivada', 'arquivadas',
    'archiviata', 'archiviate', 'gearchiveerd', 'zarchiwizowane', 'archiwum', 'архив', 'архивные'],
  done: ['done', 'fait', 'faite', 'faites', 'termine', 'terminee', 'terminees', 'hecha', 'hechas', 'terminada', 'terminadas', 'erledigt',
    'feita', 'feitas', 'concluida', 'concluidas', 'fatta', 'fatte', 'completata', 'completate', 'klaar', 'gedaan', 'zrobione', 'wykonane',
    'сделано', 'выполнено'],
  open: ['open', 'ouvert', 'ouverte', 'ouvertes', 'active', 'actives', 'afaire', 'todo', 'abierta', 'abiertas', 'pendiente', 'offen', 'aberta',
    'abertas', 'pendente', 'aperta', 'aperte', 'otwarte', 'открыто', 'открытые'],
  pinned: ['pinned', 'epingle', 'epinglee', 'epinglees', 'fijada', 'fijadas', 'angeheftet', 'fixada', 'fixadas', 'fissata', 'fissate',
    'vastgezet', 'przypiete', 'закреплено', 'закреплённые', 'закрепленные']
};

/** Recherche « due: » (valeurs repliées). */
export const DUE_WORDS_BY_KIND = {
  today: ['auj', 'aujourdhui', 'today', 'hoy', 'heute', 'hoje', 'oggi', 'vandaag', 'dzis', 'сегодня'],
  tomorrow: ['demain', 'dem', 'tomorrow', 'manana', 'morgen', 'amanha', 'domani', 'jutro', 'завтра'],
  late: ['retard', 'overdue', 'late', 'retraso', 'atrasada', 'atrasadas', 'uberfallig', 'atraso', 'ritardo', 'scadute', 'achterstallig', 'telaat',
    'zalegle', 'zaległe', 'просрочено', 'просроченные'],
  none: ['aucune', 'sans', 'none', 'ninguna', 'sin', 'keine', 'ohne', 'nenhuma', 'sem', 'nessuna', 'senza', 'geen', 'zonder', 'brak', 'bez',
    'нет', 'без'],
  '<7': ['semaine', 'week', 'semana', 'woche', 'settimana', 'tydzien', 'неделя']
};
