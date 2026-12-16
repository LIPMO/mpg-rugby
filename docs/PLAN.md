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
| 6 | 🛠️ **Admin** : liste des comptes, réinitialisation de mot de passe, suppression de ligue | Gérer la bêta sans e-mail |
| 7 | ⏰ **Calcul automatique** des journées (option) dès que les notes sont importées | Moins de manipulations le week-end |
| 8 | 🏪 **Fichier AAB pour le Google Play Store**, signé avec ta clé d'importation (script de création de clé fourni) | Publier sur le Play Store quand tu veux |

## ✅ v0.3 — Confort et installation (fait)
| # | Fonctionnalité | Pourquoi |
|---|---|---|
| 1 | 🔔 **Notifications Android** sans Firebase : rappel de compo (24 h / 2 h avant), résultats, mercato, messages du Comptoir — réglables | Ne plus rater une journée |
| 2 | 👤 **Comptes sans e-mail** : nom d'utilisateur + mot de passe ; mot de passe oublié → mot de passe provisoire donné par l'admin, changement obligatoire ensuite | Rien à configurer (pas de SMTP), aucune donnée perso |
| 3 | 📲 **Appli web installable (PWA)** : bandeau « Installer », plein écran, page hors ligne | Une vraie icône sur PC et téléphone |
| 4 | 🤖 **Appli TWA** (site en appli Android) compilée sur GitHub + `assetlinks.json` servi par le serveur | Appli légère toujours à jour, publiable sur le Play Store |
| 5 | 🎨 Nouvelle icône, barres de défilement aux couleurs du jeu | Finitions |
| 6 | 🔄 Mise à jour automatique du serveur depuis GitHub (sauvegarde + retour arrière auto) | Zéro maintenance |

## 🔮 Plus tard (v0.4+)
- Échanges de joueurs entre managers (avec validation des deux côtés)
- Coupe à élimination directe en parallèle du championnat
- Palmarès multi-saisons et trophée virtuel du « Brémus »
- Import automatique des notes depuis une source de données
- Extension basket / hand (moteur de règles déjà séparé du reste)
