# 🗺️ Plan de développement — Mon Brémus

## ✅ v0.1 — Le socle (fait)
- Serveur auto-hébergé (Node + SQLite), Docker, tunnel Cloudflare, page /admin
- App Android (APK via GitHub Releases, installation ADB) + version web/PC
- Assistant de premier lancement + tutoriel des règles
- Comptes, ligues privées à 8, code d'invitation, suppression de compte RGPD
- Mercato à l'aveugle par tours, compo du XV + banc, 5 cartes bonus
- Moteur de score : essais virtuels, remplacements auto, bonus, cartes (testé)
- Calendrier aller-retour, classement, feuilles de match détaillées

## ✅ v0.2 — La version complète (fait)
| # | Fonctionnalité | Pourquoi |
|---|---|---|
| 1 | 🍺 **Le Comptoir** : chat de la ligue + fil d'actu automatique (résultats, transferts, lancement de saison) | L'esprit troisième mi-temps, chambrer ses potes |
| 2 | 👤 **Fiche joueur** : notes journée par journée, moyenne, points, propriétaire dans la ligue | Mieux choisir au mercato et pour la compo |
| 3 | 📊 **Stats de la ligue** : meilleurs joueurs, homme du match de chaque journée, records des managers | Du contenu à commenter chaque semaine |
| 4 | 🏠 **Accueil intelligent** : alerte « compo à valider », enchères en cours, prochain adversaire | Ne plus oublier sa compo |
| 5 | ⬆️ **Mise à jour de l'app** : bandeau « nouvelle version » qui pointe vers la dernière APK | Mettre à jour sans câble ni ADB |
| 6 | 🛠️ **Admin** : liste des comptes, réinitialisation de mot de passe, suppression de ligue | Gérer la bêta sans SMTP |
| 7 | ⏰ **Calcul automatique** des journées (option) dès que les notes sont importées | Moins de manipulations le week-end |
| 8 | 🏪 **Fichier AAB pour le Google Play Store**, signé avec ta clé d'importation (script de création de clé fourni) | Publier sur le Play Store quand tu veux |

## 🔮 Plus tard (v0.3+)
- Notifications push Android (rappel de compo, résultats) — nécessite un projet Firebase
- Échanges de joueurs entre managers (avec validation des deux côtés)
- Coupe à élimination directe en parallèle du championnat
- Palmarès multi-saisons et trophée virtuel du « Brémus »
- Import automatique des notes depuis une source de données
- Extension basket / hand (moteur de règles déjà séparé du reste)
