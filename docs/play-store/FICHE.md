# Fiche Play Store — textes prêts à copier-coller

Tout ce qu'il faut coller dans la **Google Play Console**, champ par champ. Les limites de caractères de Google sont respectées.

---

## Fiche principale (Croissance → Présence sur le Store → Fiche principale)

**Nom de l'application** (30 caractères max)

```
Mon Brémus – Rugby entre potes
```

**Description courte** (80 caractères max)

```
Le rugby entre potes : mercato à l'aveugle, duels 1 contre 1, chambrage.
```

**Description complète** (4 000 caractères max)

```
Mon Brémus, c'est le rugby du championnat de France entre copains, esprit club et troisième mi-temps.

Monte ta ligue privée (jusqu'à 8 managers), recrute tes joueurs au mercato, compose ton XV chaque journée et affronte un pote en duel. Les notes des vrais matchs du week-end décident du vainqueur.

🔨 MERCATO À L'AVEUGLE
Enchères secrètes sur les vrais joueurs du championnat. Chaque joueur n'appartient qu'à un seul manager de la ligue : à la clôture du tour, la plus grosse offre l'emporte. Coups de poker garantis. Échanges entre managers, liste de souhaits, comparateur de joueurs, historique des transferts.

🏉 COMPOSE TON XV SUR LE TERRAIN
Place tes 15 titulaires poste par poste sur le terrain, prépare ton banc et choisis ta carte bonus. Compos enregistrées, vérification avant validation, conseils et face-à-face avec ton adversaire.

⚔️ DUELS 1 CONTRE 1
Championnat aller-retour entre les managers de ta ligue, comme au vrai rugby : victoire 4 points, nul 2, bonus offensif et bonus défensif.

✨ DES RÈGLES QUI RESPECTENT LE RUGBY
• Essais virtuels : un joueur très bien noté qui domine la ligne adverse marque un essai, pour valoriser le travail des avants.
• Remplacements automatiques : un titulaire absent ou à côté de son match est remplacé par un joueur du banc.
• 5 cartes bonus : La Chistera, Le Bus devant l'en-but, Le Carton Orange, Le Coaching de la 50e, La Troisième Mi-Temps.

🍺 LE COMPTOIR
Le fil de discussion de ta ligue : chambrage, réactions, sondages, écusson et devise de ton équipe, et 15 badges à débloquer.

📊 STATS ET PALMARÈS
Équipe type de la journée, courbe du classement, records, meilleurs joueurs, palmarès des saisons.

🔔 Notifications pour ne jamais oublier ta compo ni la clôture du mercato.

100 % GRATUIT, SANS ARGENT EN JEU
Aucun achat, aucune publicité, aucun pari. Pas d'adresse e-mail demandée : un pseudo et un mot de passe suffisent. Tu peux supprimer ton compte à tout moment depuis l'application.

Mon Brémus est un jeu indépendant : il n'est ni affilié, ni soutenu, ni approuvé par la Ligue Nationale de Rugby (LNR), la Fédération Française de Rugby (FFR) ou les clubs.
```

**Icône** : `docs/play-store/icone-512.png` (512 × 512)
**Image de présentation** : `docs/play-store/banniere-1024x500.png` (1024 × 500)
**Captures d'écran du téléphone** : les 8 fichiers de `docs/play-store/captures/` (1080 × 1920), dans l'ordre 1 → 8.
Tablettes : pas obligatoire, laisse vide.

---

## Paramètres de l'application

| Champ | Réponse |
|---|---|
| Application ou jeu | **Jeu** |
| Catégorie | **Sport** |
| Tags | Sport, Rugby, Multijoueur |
| Gratuite ou payante | **Gratuite** |
| Adresse e-mail de contact | ton adresse de contact (Google l'affiche publiquement : utilise une adresse dédiée) |
| Site Web | `https://bremus.online/` |
| Règles de confidentialité | `https://bremus.online/confidentialite` |

---

## Contenu de l'application (Règles → Contenu de l'application)

### Accès à l'application
**Tout ou partie des fonctionnalités sont limitées** → Ajouter des instructions :

```
Créer un compte n'exige aucune adresse e-mail. Vous pouvez aussi utiliser ce compte de test :
Nom d'utilisateur : google-test
Mot de passe : (celui que tu as choisi)
Adresse du serveur (déjà pré-remplie dans l'appli) : https://bremus.online
Le compte est déjà membre d'une ligue (onglets Classement, Compo, Mercato, Comptoir, Stats).
```

> Crée ce compte et cette ligue **avant** d'envoyer l'appli en examen (voir `docs/PUBLIER-PLAY-STORE.md`, étape 6).

### Annonces
**Non**, l'application ne contient pas d'annonces.

### Classification du contenu (questionnaire IARC)
- Catégorie : **Jeu** (« Tous les autres types d'application » si demandé)
- Violence, peur, sexualité, langage grossier, drogues : **Non**
- Jeux d'argent simulés ou réels : **Non** (pas de mises, pas de gains, aucune monnaie réelle)
- Les utilisateurs peuvent-ils interagir ou échanger du contenu ? **Oui** (messagerie privée de la ligue « Le Comptoir », modérée par l'administrateur)
- Partage de la position : **Non**
- Achats numériques : **Non**
→ Résultat attendu : PEGI 3 / Tout public (Google peut ajouter la mention « Interactions entre utilisateurs »).

### Public cible et contenu
- Tranches d'âge : **16-17 ans** et **18 ans et plus** (les CGU fixent un minimum de 15 ans : ne coche pas les tranches de moins de 13 ans pour éviter les règles « Familles »).
- L'appli peut-elle attirer les enfants ? **Non**

### Sécurité des données
| Question | Réponse |
|---|---|
| L'appli collecte-t-elle ou partage-t-elle des données ? | **Oui** (elle collecte, elle ne partage pas) |
| Toutes les données sont-elles chiffrées en transit ? | **Oui** (HTTPS) |
| Les utilisateurs peuvent-ils demander la suppression de leurs données ? | **Oui** (Réglages → Supprimer mon compte, ou `https://bremus.online/suppression-compte`) |

Types de données collectées (pour chacune : **collectée**, **non partagée**, **traitement non éphémère**, **obligatoire** sauf mention, finalité **Fonctionnalité de l'application** + **Gestion de compte**) :

| Catégorie Google | Donnée | Détail |
|---|---|---|
| Infos personnelles → **ID utilisateur** | nom d'utilisateur | obligatoire |
| Infos personnelles → **Autres infos** | nom d'équipe, devise, écusson | facultatif |
| Messages → **Autres messages dans l'appli** | messages du Comptoir | facultatif |
| Activité dans l'appli → **Interactions avec l'appli** | enchères, compos, cartes, votes | obligatoire |
| Activité dans l'appli → **Autre contenu généré par l'utilisateur** | réactions, sondages | facultatif |

Non collectées : position, contacts, photos, e-mail, numéro de téléphone, données financières, santé, identifiants publicitaires, journaux de plantage envoyés à un tiers. Les notifications sont **locales** (programmées sur le téléphone, aucun jeton envoyé à un serveur).

### Applis d'actualités / gouvernementales / santé / financières
**Non** à tout.

### Suppression de compte
- URL : `https://bremus.online/suppression-compte`
- Suppression possible dans l'appli : **Oui** (Réglages)

---

## Notes de version — 1.0.0 (versionCode 5)

```
<fr-FR>
Mon Brémus 1.0 : le Bar est ouvert !
• Nouvelle interface façon verre, ambiance bar du club
• Le Bar : chat de tous les joueurs, réponses et réactions
• Potes : demandes d'amis, présence en ligne, messages privés
• Profils, blocage, signalement et modération
• Nouveau terrain de compo et accueil repensé
• Mises à jour de l'appli automatiques, sans repasser par le Store
</fr-FR>
```

## Notes de version — première version (0.4.0)

```
<fr-FR>
Première version de Mon Brémus !
• Ligues privées jusqu'à 8 potes, avec code ou QR code d'invitation
• Mercato à l'aveugle : enchères secrètes sur les joueurs du Top 14
• Compo sur le terrain, duels 1 contre 1 chaque journée
• 5 cartes bonus, essais virtuels et remplacements automatiques
• Le Comptoir pour chambrer, stats, palmarès et notifications
</fr-FR>
```
