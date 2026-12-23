# Reprendre Mon Brémus avec Open Code

Le travail de la branche `wip/bremus-1.0` a été terminé, testé et fusionné dans la branche principale `claude/charming-carson-nei7t3`. Cette branche n'est plus utile.

Pour une nouvelle tâche, ouvre Open Code dans le dossier du dépôt et colle :

```
Tu travailles sur « Mon Brémus » (dépôt GitHub LIPMO/mpg-rugby), un jeu de rugby (Top 14) entre potes. Je débute : explique simplement, en français.

STRUCTURE
- server/ : Node ≥ 22 (TypeScript lancé directement), Fastify 5, zod 4, node:sqlite. Vérifs : `cd server && npx tsc --noEmit && npm test`.
- mobile/ : Expo SDK 58 + expo-router (Android + web sous /jouer). Vérifs : `cd mobile && npx tsc --noEmit && npx expo lint && npx expo export --platform web`.
- server/public/site/ : site public ; server/public/admin.* : console admin ; server/src/site.ts : routes du site, sitemap, robots.
- docs/DESIGN.md : charte visuelle obligatoire (verre givré, ambiance bar, ambre #f5a524 sur #120c09).

RÈGLES
- Travaille sur la branche `claude/charming-carson-nei7t3`. Le serveur de production se met à jour tout seul depuis elle : ne pousse que du code qui passe tous les tests.
- Messages de commit : un titre court, sans signature ni explication.
- Ne commite jamais : .env, *.keystore, cle-android/, *.db, server/data/.
- Aucun anglicisme pour décrire le jeu : c'est un jeu de rugby entre potes.

TÂCHE
<< décris ici ce que tu veux >>
```
