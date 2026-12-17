# Prompt à coller dans Open Code pour terminer Mon Brémus 1.0

Copie tout le bloc ci-dessous dans Open Code, ouvert dans le dossier du dépôt `mpg-rugby`.

```
Tu reprends le projet « Mon Brémus » (dépôt GitHub LIPMO/mpg-rugby). C'est un jeu de rugby (Top 14) entre potes : ligues privées jusqu'à 8, mercato à l'aveugle, duels 1 contre 1, cartes bonus. Je débute : explique simplement, en français, et teste toi-même avant de dire que c'est fini.

STRUCTURE
- server/ : serveur Node ≥ 22 (TypeScript lancé directement par Node), Fastify 5, zod 4, base node:sqlite. Tests : `cd server && npm test` (node:test). Typage : `npx tsc --noEmit`.
- mobile/ : appli Expo SDK 58 + expo-router (Android + web servi sous /jouer). Vérifs : `cd mobile && npx tsc --noEmit && npx expo lint && npx expo export --platform web`.
- server/public/site/ : site public ; server/public/admin.* : page admin ; server/src/site.ts : routes du site, sitemap, robots.
- docs/DESIGN.md : charte visuelle OBLIGATOIRE (verre givré façon Apple, ambiance bar du club, saucisson, ping-pong, ambre #f5a524 sur fond #120c09).
- Le serveur de production se met à jour TOUT SEUL depuis la branche `claude/charming-carson-nei7t3` : n'y pousse que du code qui passe tous les tests.

BRANCHES
- `claude/charming-carson-nei7t3` = branche principale (stable, déployée). L'interface de l'appli 1.0 (écrans Le Bar, Potes, messages privés, profils, modération) y est déjà, ainsi que les mises à jour à distance (expo-updates servi par /api/updates/manifest).
- `wip/bremus-1.0` = travail INACHEVÉ et NON RELU sur le serveur : services community.ts, adminPlus.ts, moderation.ts, journal.ts, routes community.ts et adminplus.ts, nouvelle page admin (admin.html/css/js), modifs de schema.sql, db.ts, users.ts, app.ts…

TA MISSION, dans l'ordre
1. `git fetch origin && git checkout wip/bremus-1.0`, puis `git merge origin/claude/charming-carson-nei7t3` (règle les conflits).
2. Relis tout le code de wip (sécurité : contrôle des droits sur chaque route, pas de hash de mot de passe ni de secret renvoyé, requêtes SQL paramétrées, limites de débit). Corrige.
3. Termine le serveur pour que l'appli (déjà codée dans mobile/src, voir mobile/src/lib/community.ts et types-community.ts) fonctionne avec cette API :
   - /api/me : + role ('admin'|'modo'|'membre'), permissions (string[]), mutedUntil.
   - Chat général de tous les comptes : GET/POST /api/chat/general/messages (after, before, limit ; réponse { messages, online, closed, closedMessage, slowModeSeconds }), POST /api/chat/general/read, POST /api/chat/messages/:id/reactions, PATCH et DELETE /api/chat/messages/:id, POST /api/chat/messages/:id/report.
   - Messages privés : GET /api/dm, GET/POST /api/dm/:userId/messages (entre amis, ou avec admin/modo ; champ canWrite ; lu à l'ouverture).
   - Amis : GET /api/friends, POST /api/friends/requests, POST /api/friends/requests/:id/accept|decline, DELETE /api/friends/requests/:id, DELETE /api/friends/:userId.
   - Utilisateurs : GET /api/users?q=, GET /api/users/:id (profil + stats), POST/DELETE /api/users/:id/block.
   - GET /api/notifications/summary → { dmUnread, friendRequests, chatUnread }.
   - Modération : POST/DELETE /api/mod/users/:id/mute, GET /api/mod/reports, POST /api/mod/reports/:id/resolve.
   - Présence : last_seen mis à jour (≤ 1 écriture / 30 s), en ligne = vu il y a moins de 2 min.
   - Suppression de compte : efface aussi messages du chat, messages privés, amis, blocages.
4. Admin (clé x-admin-key, page admin en verre givré, responsive) : tableau de bord (stats, uptime, version), utilisateurs (recherche, fiche, rôle et permissions, muet, suspendre, reset mot de passe, déconnecter, supprimer), joueurs du Top 14 (ajouter avec photo libre trouvée AUTOMATIQUEMENT via le code Wikimedia existant dans server/src/services/photos*, bouton « remplir toutes les photos manquantes » avec progression, modifier, supprimer, « retirer tous les joueurs » et « réinitialiser » avec confirmation forte), chat (messages, suppression, filtre de mots, mode lent, fermer le général, signalements), journal d'audit de toutes les actions, vue en lecture de la base (sans secrets) + sauvegarde, et section Serveur :
   - bouton « Redémarrer Mon Brémus » → POST /api/admin/redemarrer : répond { ok: true } puis quitte le processus après ~500 ms (Docker le relance, restart: unless-stopped) ; la page sonde /api/health puis affiche « Serveur relancé » ;
   - bouton « Mettre à jour » branché sur GET/POST /api/admin/maj (déjà existant).
5. Site public (server/public/site/) : refonte complète selon docs/DESIGN.md, niveau site produit Apple, avec de VRAIES photos libres de droits (Wikimedia Commons CC0/CC-BY/CC-BY-SA : match de rugby, planche de saucisson, bar et pinte, table de ping-pong), en WebP + JPEG avec srcset, page /credits-photos (auteur, licence, lien) liée en pied de page. Mets à jour la politique de confidentialité et la page de suppression de compte (chat général, messages privés, amis, présence en ligne, modération). SEO : Open Graph, JSON-LD, sitemap (ajoute les nouvelles pages). Jamais de logos LNR/FFR/clubs.
6. Tests node:test pour tout le nouveau serveur ; `npm test` doit passer à 100 %, tsc sans erreur, et les vérifs mobile aussi.
7. Seulement quand TOUT passe : fusionne dans `claude/charming-carson-nei7t3` et pousse (git push origin claude/charming-carson-nei7t3). Le serveur se mettra à jour tout seul.

RÈGLES
- Jamais le mot « fantasy », nulle part.
- Ne commite jamais de secret : .env, keystore (*.keystore, *.jks), cle-android/, bases *.db, data/.
- Messages de commit courts, sans justification ni signature.
- Ne change pas `runtimeVersion` (1.0.0) dans mobile/app.config.js : l'appli installée en dépend pour les mises à jour à distance.
- Ne touche pas au nom de paquet Android : com.lipmo.bremus.
- À la fin, donne-moi la liste de ce que tu as fait et de ce que je dois tester.
```
