# NoteDock

Notes + tâches + projets dans un panneau docké au bord de l'écran (comme Sticky Notes, en plus complet).

## Lancer
```bash
npm install
npm start
```
## Générer l'installeur (Windows : .exe installeur + portable)
```bash
npm run dist
```

## Raccourcis
- `Ctrl+Alt+N` afficher/masquer (global) · `Ctrl+Alt+Q` capture rapide (global)
- `Ctrl+N` nouveau · `Ctrl+F` recherche · `Ctrl+1/2` onglets · `Échap` fermer · `Ctrl+Entrée` fermer l'éditeur

## Capture rapide des tâches
`Migrer le NAS #stockage !2 @dem` → tag, priorité 1-3, échéance (`@auj`, `@dem`, `@+3`, `@2026-12-25`)

## Notes / tâches
Cases à cocher (`- [ ]`), blocs de code (```), titres (`##`), liens cliquables. Les cases d'une tâche = sous-tâches (progression 2/5).

## Données
JSON dans le dossier utilisateur (menu ⋯ → Ouvrir le dossier de données), écriture atomique + `.bak`.
