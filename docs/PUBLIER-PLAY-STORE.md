# 🚀 Publier Mon Brémus sur le Google Play Store — pas à pas

Ce guide part de zéro et va jusqu'à l'appli visible sur le Play Store. Compte environ **1 h de clics** répartie sur plusieurs jours, plus **14 jours de test obligatoire** imposés par Google.

Tout ce qui peut être préparé à l'avance l'est déjà dans le dépôt :

| Quoi | Où |
|---|---|
| Textes de la fiche, réponses aux questionnaires | [`docs/play-store/FICHE.md`](play-store/FICHE.md) |
| Icône 512 × 512 | `docs/play-store/icone-512.png` |
| Bannière 1024 × 500 | `docs/play-store/banniere-1024x500.jpg` |
| 8 captures 1080 × 1920 | `docs/play-store/captures/` |
| Règles de confidentialité, CGU, suppression de compte | pages du site : `/confidentialite`, `/cgu`, `/suppression-compte` |
| Fichier AAB signé | déjà compilé pour la 1.1.0 ; les suivants par GitHub (étape 3) |
| Envoi automatique des mises à jour | GitHub → Google Play (étape 9, facultatif) |

> ❓ **Un outil peut-il tout faire à ma place ?** Non, pas entièrement. Google exige que **toi** tu crées le compte développeur (paiement et pièce d'identité), que tu valides les déclarations légales et que tu appuies sur « Publier ». Aucun outil ne peut le faire à ta place, et c'est voulu. Par contre, une fois le premier envoi fait à la main, **GitHub peut envoyer chaque nouvelle version sur Google Play tout seul** (étape 9).
>
> 🤖 **Claude Desktop peut faire les clics pour toi** dans la Play Console (formulaires, fiche, envoi de l'AAB) : utilise le prompt de [PROMPT-CLAUDE-DESKTOP.md](PROMPT-CLAUDE-DESKTOP.md).

---

## ⚠️ À savoir avant de commencer

1. **Il faut un téléphone Android avec le Play Store.** Google demande de vérifier le compte développeur avec l'appli *Google Play Console* installée sur un vrai téléphone, et tes testeurs installent l'appli depuis le Play Store. Si ton téléphone n'a pas le Play Store, emprunte celui d'un proche pour la vérification. Les potes sans Play Store continuent avec l'APK, qui marche toujours.
2. **25 $ une seule fois**, payés par carte, et une **pièce d'identité** (vérification par Google, de quelques heures à quelques jours).
3. **Compte personnel = test fermé obligatoire** : avant de pouvoir publier pour tout le monde, Google exige un **test fermé avec au moins 12 testeurs inscrits pendant 14 jours d'affilée**. Tes 8 potes ne suffisent pas : ajoute de la famille ou des collègues (il suffit qu'ils acceptent l'invitation et installent l'appli).
4. **Ton serveur doit être en ligne en HTTPS** (voir [TUTO-SERVEUR.md](TUTO-SERVEUR.md)). Google teste l'appli pour de vrai : si le serveur ne répond pas, l'appli est refusée.

---

## Étape 1 — Vérifier le serveur et les pages légales (5 min)

Sur ton serveur, ouvre `.env` et remplis (sans guillemets superflus) :

```
CONTACT_EMAIL=une-adresse-dediee@exemple.fr
LEGAL_NOM=Ton prénom et nom
LEGAL_ADRESSE=Numéro et rue, code postal, ville, France
LEGAL_HEBERGEUR=Hébergé par l'éditeur sur son serveur personnel (France)
```

Puis :

```bash
bash scripts/bremus.sh redemarrer
```

Vérifie dans un navigateur que ces pages s'affichent **sans « à compléter »** :

- `https://bremus.online/confidentialite`
- `https://bremus.online/cgu`
- `https://bremus.online/suppression-compte`
- `https://bremus.online/mentions-legales`

> Le site doit rester **public** : Google doit pouvoir ouvrir ces pages. `SITE_INDEXABLE=false` n'empêche pas cela (ça cache seulement le site des résultats de recherche).

---

## Étape 2 — Créer ta clé de signature (10 min, une seule fois dans ta vie)

Suis la section **« 8 bis » du [README](../README.md#8-bis-publier-sur-le-google-play-store-fichier-aab)**, étapes 1 et 2 :

1. `bash scripts/creer-cle-android.sh` (serveur Linux) ou `scripts\creer-cle-android.ps1` (Windows).
2. Ajoute les 4 secrets GitHub : `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (= `upload`), `ANDROID_KEY_PASSWORD`.

> 🔐 **Sauvegarde le fichier `.keystore` et son mot de passe à deux endroits.** Ne l'envoie jamais à personne, pas même à une IA.

---

## Étape 3 — Compiler l'AAB avec ton serveur intégré (15 min d'attente)

Sur GitHub : **Actions → APK Android → Run workflow** :

- **version** : `1.2.0` (à chaque nouvelle publication, un numéro plus grand)
- **serveur** : `https://bremus.online` ← l'appli s'y connectera toute seule
- **play** : laisse `internal` (ça ne fait rien tant que l'étape 9 n'est pas faite)

À la fin, la Release `v1.2.0` contient `mon-bremus-1.2.0.apk` **et** `mon-bremus-1.2.0.aab`. Télécharge le `.aab` sur ton PC.

> L'AAB de la **1.1.0** est déjà compilé et signé avec ta clé : pour la première publication, passe directement à l'étape 4.

> Depuis la 1.0.0, l'interface de l'appli se met à jour **toute seule depuis ton serveur**. Une nouvelle version sur le Store ne sert que si une fonction du téléphone change (appareil photo, icône…).

> Pas de `.aab` ? Le résumé du run affiche « ⚠️ Pas de fichier AAB » : un des 4 secrets de l'étape 2 manque.

---

## Étape 4 — Créer le compte développeur (15 min + attente de Google)

1. Va sur **https://play.google.com/console/signup** avec un compte Google (idéalement un compte dédié).
2. Choisis **« Pour vous-même »** (compte personnel).
3. Remplis ton nom, ton adresse et le numéro de téléphone, paie les 25 $.
4. Vérifie ton identité (photo de la pièce d'identité) et ton téléphone Android (appli *Google Play Console*).
5. Attends l'e-mail de confirmation de Google.

---

## Étape 5 — Créer l'application (10 min)

Play Console → **Créer une application** :

| Champ | Réponse |
|---|---|
| Nom | `Mon Brémus – Rugby entre potes` |
| Langue par défaut | Français (France) – fr-FR |
| Application ou jeu | Jeu |
| Gratuite ou payante | Gratuite |
| Déclarations | coche les deux (règlement et lois américaines sur l'export) |

Puis, dans **Configuration → Intégrité de l'application → Signature de l'application**, garde **« Signature d'application par Google Play »** (proposée par défaut). Google garde la clé finale ; la tienne sert seulement à envoyer les fichiers.

> 🔗 **Pour que tes liens d'invitation ouvrent directement l'appli du Play Store** (et pas le navigateur) : après ton premier envoi, copie sur cette même page l'**empreinte du certificat SHA-256** de la *clé de signature d'application*. Sur ton serveur, mets-la dans `~/mon-bremus/.env` sur la ligne `APP_SHA256=`, puis lance `bash scripts/bremus.sh redemarrer`. L'APK de GitHub n'a pas besoin de ce réglage.

---

## Étape 6 — Préparer le compte de test pour Google (5 min)

Les testeurs de Google doivent pouvoir se connecter. Dans l'appli (ou sur `https://bremus.online/jouer/`) :

1. Crée un compte **`google-test`** avec un mot de passe solide (note-le).
2. Ajoute-le à une ligue où il y a déjà de l'activité (donne-lui le code d'invitation de ta ligue de test), pour que les testeurs voient un classement, des matchs et le Comptoir.

> Si tu préfères ne pas le mêler à ta vraie ligue : crée une ligue « Démo » avec 2 ou 3 comptes à toi.

---

## Étape 7 — Remplir les fiches obligatoires (30 min)

Play Console → ton appli → **Tableau de bord → « Configurer votre application »**. Chaque ligne s'ouvre, tu remplis, tu enregistres. **Toutes les réponses sont dans [`docs/play-store/FICHE.md`](play-store/FICHE.md)** :

- Règles de confidentialité → URL `https://bremus.online/confidentialite`
- Accès à l'application → compte `google-test` (étape 6)
- Annonces → Non
- Classification du contenu → questionnaire (réponses dans FICHE.md)
- Public cible → 16 ans et plus
- Sécurité des données → tableau dans FICHE.md
- Suppression de compte → `https://bremus.online/suppression-compte`
- Applis gouvernementales, financières, santé, actualités → Non
- Fiche du Store → textes, icône, bannière et 8 captures de `docs/play-store/`

Ton adresse : `https://bremus.online` (déjà remplie partout).

---

## Étape 8 — Les tests, puis la production

### 8a. Test interne (tout de suite, sans examen long)

**Tester → Tests internes → Testeurs** : crée une liste avec les adresses Gmail de tes potes. Puis **Créer une version** → glisse `mon-bremus-1.1.0.aab` → **Suivant → Enregistrer → Publier**.
Copie le **lien d'inscription** et envoie-le à tes potes : ils acceptent, puis installent depuis le Play Store.

> Un pote qui avait l'APK installé par ADB doit d'abord le désinstaller (les signatures sont différentes). Rien n'est perdu : les données sont sur le serveur.

### 8b. Test fermé (14 jours, 12 testeurs minimum)

**Tester → Tests fermés → Alpha → Gérer la piste** :
- **Testeurs** : une liste d'au moins **12 adresses Gmail** (tes 8 potes + 4 personnes de plus).
- **Pays** : France (+ Belgique, Suisse si besoin).
- **Créer une version** : reprends le même `.aab` (bouton « Ajouter depuis la bibliothèque »).
- **Envoyer pour examen.** Google valide en quelques jours.

Chaque testeur doit accepter l'invitation **et** installer l'appli. Le compteur de 14 jours démarre quand 12 testeurs sont inscrits. Pendant ce temps, publie une ou deux mises à jour : Google regarde si l'appli est vraiment testée.

### 8c. Production (pour tout le monde)

Au bout de 14 jours : **Tableau de bord → Demander l'accès à la production**. Google pose quelques questions sur ton test (réponds simplement : « 12 amis ont joué une ligue pendant 2 semaines, j'ai corrigé X et Y »). Une fois l'accès accordé : **Production → Créer une version → .aab → Envoyer pour examen**. L'examen prend en général de 1 à 7 jours.

🎉 L'appli est sur le Play Store.

---

## Étape 9 (facultatif) — GitHub envoie les mises à jour tout seul

Après le **premier envoi manuel** (étape 8a), tu peux laisser GitHub publier chaque nouvelle version sur Google Play :

1. **Google Cloud** : https://console.cloud.google.com → crée un projet « mon-bremus » → **IAM et administration → Comptes de service → Créer** (nom `github-play`) → ouvre-le → **Clés → Ajouter une clé → JSON**. Un fichier `.json` se télécharge.
2. Toujours dans Google Cloud : **API et services → Bibliothèque → « Google Play Android Developer API » → Activer**.
3. **Play Console → Utilisateurs et autorisations → Inviter des utilisateurs** : colle l'adresse du compte de service (`github-play@…iam.gserviceaccount.com`), donne-lui l'accès à **Mon Brémus** avec les droits **« Publier dans les pistes de test »** (et « Publier en production » si tu veux).
4. **GitHub → Settings → Secrets and variables → Actions → New repository secret** : nom `PLAY_SERVICE_ACCOUNT_JSON`, valeur = **tout le contenu** du fichier `.json`. Supprime ensuite le fichier de ton PC.

Désormais, **Run workflow** avec une nouvelle version → l'AAB part tout seul sur la piste choisie dans la case **play** (`internal`, `alpha`, `beta`, `production` ou `non`). Pousser un tag `v1.2.0` l'envoie sur `internal`.

---

## Mettre à jour l'appli plus tard

1. Run workflow avec une **version plus grande** (`1.2.0`, `1.3.0`…) et ton **serveur**. Le numéro de build interne augmente tout seul.
2. Sans l'étape 9 : Play Console → la piste voulue → **Créer une version** → glisse le nouveau `.aab`.
3. Le serveur, lui, se met à jour tout seul (voir les mises à jour automatiques dans le TUTO).

---

## En cas de refus de Google

| Message de Google | Quoi faire |
|---|---|
| « Impossible d'accéder à l'application » | Le serveur était coupé ou le compte `google-test` ne marche pas : vérifie et renvoie pour examen. |
| « Règles de confidentialité » | La page `/confidentialite` doit être accessible sans connexion et indiquer le nom de l'appli (c'est déjà le cas) ; vérifie que `LEGAL_NOM` et `CONTACT_EMAIL` sont remplis. |
| « Propriété intellectuelle / usurpation d'identité » | N'utilise pas de logo de club, de la LNR ou de la FFR dans l'icône, les captures ou les photos des joueurs. Les textes fournis le précisent déjà : jeu indépendant. |
| « Sécurité des données incohérente » | Reprends exactement le tableau de FICHE.md. |
| « Test fermé insuffisant » | Il faut 12 testeurs actifs pendant 14 jours d'affilée : relance tes potes pour qu'ils ouvrent l'appli. |
