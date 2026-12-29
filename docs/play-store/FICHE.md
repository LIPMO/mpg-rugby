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

Monte ta ligue privée (jusqu'à 8 équipes), recrute tes joueurs au mercato, compose ton XV et affronte un pote à chaque journée. Les vrais matchs du week-end décident du vainqueur, sans rien à saisir : scores, notes et classement arrivent tout seuls.

⚡ JOUE TOUT DE SUITE, MÊME SEUL
La partie express crée une ligue complète contre des bots en dix secondes. Tes potes arrivent plus tard ? Avec le code d'invitation, chacun prend la place d'un bot, même en pleine saison.

🔨 MERCATO À L'AVEUGLE
Enchères secrètes sur les vrais joueurs du championnat. Un joueur n'appartient qu'à une seule équipe de la ligue : à la clôture du tour, la plus grosse offre l'emporte. Échanges entre managers (même les bots négocient), liste de souhaits, comparateur de joueurs, historique des transferts.

🏉 TON XV SUR LE TERRAIN
Place tes 15 titulaires poste par poste sur la pelouse, prépare ton banc et choisis ta carte bonus. Compo automatique, compos enregistrées et conseils avant de valider.

⚔️ DUELS 1 CONTRE 1
Un championnat entre les managers de ta ligue, comme au vrai rugby : victoire 4 points, nul 2, bonus offensif et bonus défensif. Suis ton duel en direct pendant les matchs.

✨ DES RÈGLES QUI RESPECTENT LE RUGBY
• Essais virtuels : un joueur très bien noté qui domine la ligne adverse marque un essai, pour valoriser le travail des avants.
• Remplacements automatiques : un titulaire absent ou à côté de son match laisse sa place à un joueur du banc.
• 5 cartes bonus : La Chistera, Le Bus devant l'en-but, Le Carton Orange, Le Coaching de la 50e, La Troisième Mi-Temps.

🔮 PRONOS ET JEUX DE COMPTOIR
Annonce les scores du week-end pour la gloire, règle un duel express en une minute, passe des transformations, découpe le saucisson et réponds au quiz. Chaque semaine, un nouveau classement.

🍺 LE COMPTOIR ET LE BAR
Le Comptoir est le fil de ta ligue : chambrage, réactions, sondages, écusson et devise de ton équipe. Le Bar réunit tous les joueurs. Ajoute tes potes et écris-leur en privé. Tu peux signaler un message ou bloquer quelqu'un à tout moment.

📊 TOUT LE CHAMPIONNAT
Calendrier, résultats, classement, fiches des joueurs et des clubs, équipe type de la journée, records et palmarès de ta ligue.

🔔 Des rappels pour ne jamais oublier ta compo ni la clôture du mercato.

100 % GRATUIT, SANS ARGENT EN JEU
Aucun achat, aucune publicité, aucun pari. Pas d'adresse e-mail demandée : un pseudo et un mot de passe suffisent. Tu peux supprimer ton compte à tout moment depuis l'application.

Les notes des joueurs sont estimées par le jeu à partir des vrais scores et des vrais essais.

Mon Brémus est un jeu indépendant : il n'est ni affilié, ni soutenu, ni approuvé par la Ligue Nationale de Rugby (LNR), la Fédération Française de Rugby (FFR) ou les clubs.
```

**Icône** : `docs/play-store/icone-512.png` (512 × 512)
**Image de présentation** : `docs/play-store/banniere-1024x500.jpg` (1024 × 500)
**Captures d'écran du téléphone** : les 8 fichiers de `docs/play-store/captures/` (1080 × 1920), dans l'ordre 1 → 8.
Tablettes, Chromebook, appareils pliables : pas obligatoire, laisse **complètement vide** (une section à moitié remplie bloque l'enregistrement).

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
Le compte est déjà membre d'une ligue (Accueil → la ligue : Classement, Compo, Mercato, Comptoir).
Pour voir une partie complète depuis un nouveau compte : Accueil → « Partie express ».
```

> Crée ce compte et cette ligue **avant** d'envoyer l'appli en examen (voir `docs/PUBLIER-PLAY-STORE.md`, étape 6).

### Annonces
**Non**, l'application ne contient pas d'annonces.

### Classification du contenu (questionnaire IARC)
- Catégorie : **Jeu** (« Tous les autres types d'application » si demandé)
- Violence, peur, sexualité, langage grossier, drogues illicites, tabac : **Non**
- Alcool : **Oui, des références** (ambiance de bar : salon « Le Bar », chopes de bière en dessin, « troisième mi-temps »). Aucune scène de consommation, aucune incitation à boire
- Jeux d'argent simulés ou réels : **Non** (pas de mises, pas de gains, aucune monnaie réelle)
- Les utilisateurs peuvent-ils interagir ou échanger du contenu ? **Oui** (fil de la ligue « Le Comptoir », salon de tous les joueurs « Le Bar », messages privés entre amis ; filtre de mots, signalement, blocage et modération intégrés)
- Partage de la position : **Non**
- Achats numériques : **Non**
→ Résultat : l'âge affiché peut monter (PEGI 12 ou 16) à cause des références à l'alcool. C'est normal et sans conséquence : le jeu vise les 16 ans et plus. Ne réponds pas « Non » pour l'éviter, une fausse déclaration peut faire retirer l'appli.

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
| Messages → **Autres messages dans l'appli** | messages du Comptoir, du Bar et messages privés | facultatif |
| Activité dans l'appli → **Interactions avec l'appli** | enchères, compos, cartes, pronos, duels, scores aux jeux, votes | obligatoire |
| Activité dans l'appli → **Autre contenu généré par l'utilisateur** | réactions, sondages, signalements | facultatif |
| Infos et performances de l'appli → **Journaux de plantage** | message d'erreur, écran, version de l'appli, pseudo | obligatoire, finalité **Analyse** |

Non collectées : position, contacts, photos, e-mail, numéro de téléphone, données financières, santé, identifiants publicitaires. Rien n'est envoyé à un tiers : tout reste sur ton serveur. Les notifications sont **locales** (programmées sur le téléphone, aucun jeton envoyé à un serveur).

### Applis d'actualités / gouvernementales / santé / financières
**Non** à tout.

### Suppression de compte
- URL : `https://bremus.online/suppression-compte`
- Suppression possible dans l'appli : **Oui** (Réglages)

---

## Notes de version — 1.1.0 (versionCode 6)

500 caractères max par langue.

```
<fr-FR>
Mon Brémus 1.1 : joue tout de suite !
• Partie express : une ligue complète contre des bots en 10 secondes
• Vrais joueurs, vrai calendrier et vrais scores, à jour tout seuls
• Pronos, duels express et jeux de comptoir
• Ton duel en direct pendant les matchs
• Championnat : résultats, classement, fiches des clubs et des joueurs
• Échanges : même les bots négocient
</fr-FR>
```
