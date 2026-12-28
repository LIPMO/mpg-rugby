# 🏉 Mon Brémus

Jeu de **rugby du Top 14** entre potes : ligues privées de 8 managers maximum, mercato à l'aveugle, duels 1 contre 1 chaque week-end, essais virtuels, remplacements automatiques et cartes bonus.

Le jeu marche sur **téléphone Android** (APK installé avec ADB, sans Play Store), sur **PC** et sur **le web** (n'importe quel navigateur, iPhone compris). Tu héberges tout toi-même sur ton serveur, derrière un **tunnel Cloudflare**.

| Accueil | Compo du XV | Mercato | Feuille de match |
|:-:|:-:|:-:|:-:|
| <img src="server/public/site/img/captures/accueil.webp" width="190"> | <img src="server/public/site/img/captures/compo.webp" width="190"> | <img src="server/public/site/img/captures/mercato.webp" width="190"> | <img src="server/public/site/img/captures/feuille-de-match.webp" width="190"> |

| Jouer | Pronos | Le Bar | Classement |
|:-:|:-:|:-:|:-:|
| <img src="server/public/site/img/captures/jouer.webp" width="190"> | <img src="server/public/site/img/captures/pronos.webp" width="190"> | <img src="server/public/site/img/captures/bar.webp" width="190"> | <img src="server/public/site/img/captures/classement.webp" width="190"> |

### Nouveautés de la version 1.1

- **Jouable tout de suite** : la **partie express** crée une ligue complète contre des **bots** en dix secondes. Un pote qui arrive prend la place d'un bot, même en pleine saison.
- **Le vrai Top 14** : effectifs des 14 clubs, calendrier, scores et classement, mis à jour tout seuls. Notes calculées après chaque match, duels 3 heures après le dernier. Photos libres des joueurs, visage dessiné pour les autres.
- **En direct** : ton duel de la journée se suit pendant les matchs.
- **🎮 Jouer** : pronos du week-end, **duel express** contre un bot, jeux de comptoir (transformation, découpe du saucisson, quiz) avec leurs classements.
- **Mercato** : horloge automatique, draft express, échanges entre managers — les bots répondent aussitôt et négocient.
- **Le Bar** et **Potes** : salon de tous les joueurs, amis, messages privés, profils, blocage et signalement.
- **Admin** : console complète, avec journal, base de données, modération, mises à jour, et un **MCP** pour piloter le serveur depuis Claude.
- **Confort** : copie hors ligne, appli qui se met à jour toute seule, rapports de plantage dans le journal admin, données effacées de l'appareil à la déconnexion.

---

## Sommaire

1. [Comment c'est construit](#1-comment-cest-construit)
2. [Tester sur ton PC Windows (10 minutes)](#2-tester-sur-ton-pc-windows-10-minutes)
3. [Mettre en ligne sur ton serveur (Docker + tunnel Cloudflare)](#3-mettre-en-ligne-sur-ton-serveur-docker--tunnel-cloudflare)
   - 📖 [Tuto complet serveur (installation en une commande)](docs/TUTO-SERVEUR.md)
4. [Installer l'application Android avec ADB](#4-installer-lapplication-android-avec-adb)
5. [Jouer sur PC / navigateur (et appli installable)](#5-jouer-sur-pc--navigateur-et-appli-installable)
   - [5 bis. L'appli « TWA » : le site en appli Android](#5-bis-lappli-twa--le-site-en-appli-android)
6. [Organiser une saison (page admin)](#6-organiser-une-saison-page-admin)
7. [Règles du jeu](#7-règles-du-jeu)
8. [Compiler une nouvelle version de l'APK (GitHub)](#8-compiler-une-nouvelle-version-de-lapk-github)
   - [8 bis. Publier sur le Google Play Store (fichier AAB)](#8-bis-publier-sur-le-google-play-store-fichier-aab)
9. [Sauvegardes et mises à jour](#9-sauvegardes-et-mises-à-jour)
10. [Dépannage](#10-dépannage)

---

## 1. Comment c'est construit

```
mpg-rugby/
├── server/          ← le serveur de jeu (Node.js + base SQLite dans un seul fichier)
│   ├── src/rules/   ← le moteur de score (essais virtuels, remplacements, cartes…) + tests
│   ├── public/      ← page /admin et pages légales (CGU, confidentialité, suppression de compte)
│   └── test/        ← tests automatiques (npm test)
├── mobile/          ← l'application (Expo / React Native) : Android + version web
├── Dockerfile       ← construit le serveur + la version web en une seule image
├── docker-compose.yml
└── .github/workflows/  ← GitHub compile l'APK et le publie dans les Releases
```

- **Un seul serveur** sert l'API du jeu, le site web et la page d'administration.
- **Pas de Supabase ni de service payant** : tout tient dans un fichier `data/bremus.db` sur ton serveur.
- **L'APK publié se connecte à https://bremus.online.** Pour ton propre serveur, compile l'appli avec ton adresse (section 8) : c'est GitHub qui travaille.
- Au premier lancement, chaque joueur voit un **assistant façon « installation Windows »** : il rejoint le serveur en un bouton, un tuto explique les règles, puis il crée son compte.

---

## 2. Tester sur ton PC Windows (10 minutes)

### Prérequis

1. **Node.js 24 LTS** (ou plus récent) → https://nodejs.org (bouton « LTS »). Pendant l'installation, garde les options par défaut.
2. **Git** → https://git-scm.com/download/win
3. Vérifie dans PowerShell :
   ```powershell
   node -v
   git --version
   ```
   Il faut au moins `v22.18` pour Node.

### Récupérer le projet

```powershell
cd $HOME
git clone https://github.com/LIPMO/mpg-rugby.git
cd mpg-rugby
```

### Lancer le serveur (fenêtre PowerShell n°1)

```powershell
cd $HOME\mpg-rugby\server
npm install
npm run dev
```

Tu dois voir `Server listening at http://0.0.0.0:3000`. Laisse cette fenêtre ouverte.
Au premier démarrage, les **vrais joueurs du Top 14**, le calendrier et les scores de la saison sont chargés.

### Lancer l'application (fenêtre PowerShell n°2)

```powershell
cd $HOME\mpg-rugby\mobile
npm install
npx expo start --web
```

Le navigateur s'ouvre sur http://localhost:8081 : l'assistant de bienvenue démarre, suis les étapes.

> 💡 **Remplir une ligue de démo à 8 joueurs** (avec une journée déjà jouée), dans une 3ᵉ fenêtre :
> ```powershell
> cd $HOME\mpg-rugby\server
> node scripts/demo-league.ts
> ```
> Connecte-toi ensuite avec `demo1` / `motdepasse`.

### Tester sur ton téléphone avec Expo Go (facultatif)

1. Installe **Expo Go** sur le téléphone (ou passe directement à l'APK, section 4).
2. Le téléphone et le PC doivent être **sur le même Wi-Fi**.
3. Lance `npx expo start` (sans `--web`) et scanne le QR code avec Expo Go.
4. Pour que le téléphone trouve ton PC, lance plutôt `$env:EXPO_PUBLIC_API_URL="http://192.168.X.X:3000"; npx expo start`. Ton adresse : tape `ipconfig` et regarde « Adresse IPv4 ».
5. Si Windows demande d'autoriser Node.js dans le pare-feu → **Autoriser** (réseaux privés).

> Si le QR code ne marche pas (Wi-Fi d'entreprise, partage de connexion…) : `npx expo login` puis `npx expo start --tunnel`.

---

## 3. Mettre en ligne sur ton serveur (Docker + tunnel Cloudflare)

Le serveur peut être un vieux PC, un mini-PC ou un VPS sous **Linux** (Ubuntu ou Debian conseillé). Avec le tunnel Cloudflare, **aucun port à ouvrir sur ta box** et le HTTPS est automatique.

**Tu as besoin de :**
- un nom de domaine géré par Cloudflare (gratuit à ajouter sur https://dash.cloudflare.com, le domaine coûte ~10 €/an) ;
- un accès SSH ou un terminal sur le serveur.

### ⚡ Installation en une commande (recommandé)

📖 **Tuto complet pas à pas : [docs/TUTO-SERVEUR.md](docs/TUTO-SERVEUR.md)** (Cloudflare, installation, appli, sauvegardes, dépannage).

Sur ton serveur Ubuntu / Debian, avec ton compte habituel :

```bash
curl -fsSL https://raw.githubusercontent.com/LIPMO/mpg-rugby/claude/charming-carson-nei7t3/scripts/installer-serveur.sh -o installer-bremus.sh
```

```bash
bash installer-bremus.sh
```

Déjà téléchargé avec `git clone` ? Lance `bash installer.sh` dans le dossier du projet.

**Ton serveur a déjà un nom de domaine** (tunnel Cloudflare, nginx, Caddy, Apache, Nginx Proxy Manager…) ? Le script le détecte et y branche le jeu sur un sous-domaine, sans toucher à tes autres sites. Si le port 3000 est déjà pris, il en choisit un autre (voir [tuto §3 bis](docs/TUTO-SERVEUR.md#3-bis-tu-as-déjà-un-domaine-sur-ce-serveur)).

Le script installe Docker si besoin, télécharge le jeu dans `~/mon-bremus` et génère les secrets. Il pose 5 questions simples (adresse, jeton du tunnel…), lance le jeu, active les mises à jour automatiques, puis affiche l'adresse et la clé admin. Ensuite, tout se gère avec `bash scripts/bremus.sh` (`etat`, `logs`, `sauvegarde`, `maj`…).

Les étapes ci-dessous font la même chose **à la main**, si tu préfères comprendre chaque étape.

### Étape 1 — Installer Docker

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
```

Déconnecte-toi puis reconnecte-toi, et vérifie avec `docker --version`.

### Étape 2 — Récupérer le projet

```bash
git clone https://github.com/LIPMO/mpg-rugby.git
cd mpg-rugby
cp .env.example .env
```

### Étape 3 — Remplir le fichier `.env`

Génère deux secrets :

```bash
echo "JWT_SECRET=$(openssl rand -hex 32)"
```

```bash
echo "ADMIN_KEY=$(openssl rand -hex 16)"
```

Ouvre le fichier avec `nano .env`, colle les deux valeurs, puis remplis :
- `PUBLIC_URL=https://bremus.ton-domaine.fr` (l'adresse que tu vas créer à l'étape 4) ;
- `CONTACT_EMAIL=` ton adresse de contact (elle apparaît dans les pages légales).

Pour enregistrer : `Ctrl+O`, `Entrée`, puis `Ctrl+X`.

> 🔒 Garde `ADMIN_KEY` pour toi : c'est le mot de passe de la page d'administration.

### Étape 4 — Créer le tunnel Cloudflare

1. Va sur https://one.dash.cloudflare.com → **Networks** → **Tunnels** → **Create a tunnel**.
2. Choisis **Cloudflared**, donne-lui le nom `bremus`, puis **Save tunnel**.
3. Sur l'écran « Install and run a connector », choisis **Docker**. Copie le **long jeton** qui suit `--token` dans la commande affichée. Ne lance pas cette commande.
4. Colle ce jeton dans `.env` : `CLOUDFLARE_TUNNEL_TOKEN=eyJh...`
5. Clique **Next**, puis dans **Public Hostname** :
   - **Subdomain** : `bremus`
   - **Domain** : ton domaine
   - **Service** : Type `HTTP`, URL `bremus:3000`
6. **Save**.

### Étape 5 — Lancer

```bash
docker compose --profile tunnel up -d --build
```

La première construction prend 3 à 5 minutes. Ensuite :
- https://bremus.ton-domaine.fr → le jeu (version web)
- https://bremus.ton-domaine.fr/admin → l'administration (clé = `ADMIN_KEY`)

Commandes utiles :

| Action | Commande |
|---|---|
| Voir l'état des conteneurs | `docker compose ps` |
| Voir les logs | `docker compose logs -f bremus` |
| Redémarrer | `docker compose restart bremus` |
| Arrêter | `docker compose --profile tunnel down` |

> **Sans tunnel Cloudflare** (test sur ton réseau local) : dans `docker-compose.yml`, remplace `"127.0.0.1:3000:3000"` par `"3000:3000"`, puis lance `docker compose up -d --build`. Le jeu est alors sur `http://IP-DU-SERVEUR:3000`.

> **Sans Docker** : installe Node 24, puis :
> ```bash
> cd mobile && npm ci && npx expo export --platform web
> ```
> ```bash
> cd ../server && npm ci --omit=dev && NODE_ENV=production npm start
> ```
> Dans ce cas, mets le `.env` dans `server/`. Le tunnel s'installe alors avec `cloudflared service install <jeton>`.

### Étape 6 — Les vrais joueurs du Top 14

**Rien à faire.** Au premier démarrage, le jeu charge les vrais effectifs des 14 clubs, le vrai calendrier et les scores de la saison. Ensuite, le serveur les met à jour tout seul :

- les **scores** toutes les 10 minutes pendant les matchs ;
- les **effectifs** (transferts, nouveaux joueurs) deux fois par jour ;
- les **photos** libres des joueurs (Wikimedia Commons, auteur crédité) ;
- les **duels** de toutes les ligues, 3 heures après le dernier match de la journée.

Le suivi est dans **/admin → 🏟️ Top 14 en direct**. Pour tout gérer à la main, mets `TOP14_AUTO=false` dans `.env`.

> Les **notes individuelles** n'existent dans aucune source libre : le jeu les estime à partir du vrai score et des vrais essais. Tu peux corriger une note, un match, ou enregistrer une vraie feuille de match.

---

## 4. Installer l'application Android avec ADB

### Récupérer l'APK

Va dans l'onglet **[Releases](https://github.com/LIPMO/mpg-rugby/releases)** du dépôt et télécharge le dernier fichier `mon-bremus-X.Y.Z.apk`.

### Préparer le téléphone (une seule fois)

1. **Paramètres → À propos du téléphone** → appuie **7 fois** sur « Numéro de build ». Le message « Vous êtes développeur » s'affiche.
2. **Paramètres → Système → Options pour les développeurs** → active **Débogage USB**.

### Installer ADB sur le PC Windows (une seule fois)

1. Télécharge **SDK Platform-Tools for Windows** : https://developer.android.com/tools/releases/platform-tools
2. Dézippe-le, par exemple dans `C:\platform-tools`.

### Installer l'APK

Branche le téléphone en USB, puis dans PowerShell :

```powershell
cd C:\platform-tools
.\adb devices
```

Sur le téléphone, accepte « Autoriser le débogage USB ? ». La commande doit afficher ton appareil suivi de `device`. Ensuite :

```powershell
.\adb install -r "$HOME\Downloads\mon-bremus-1.1.0.apk"
```

`Success` = c'est installé ! L'option `-r` permet de **mettre à jour** par-dessus une ancienne version sans perdre tes réglages.

**ADB sans câble (Android 11+)** : Options pour les développeurs → **Débogage sans fil** → « Associer avec un code ». Ensuite :

```powershell
.\adb pair 192.168.1.42:37000
```

Tape le code affiché sur le téléphone, puis connecte-toi au port affiché sur l'écran principal de « Débogage sans fil » :

```powershell
.\adb connect 192.168.1.42:41234
```

Enfin, lance `adb install -r` comme plus haut.

**Sans PC** : télécharge l'APK directement depuis le téléphone, ouvre-le et autorise « Installer des applis inconnues » pour ton navigateur.

### Premier lancement

L'assistant propose le serveur de l'appli : touche **Rejoindre ce serveur**, puis suis le tuto. L'appli publiée se connecte à `https://bremus.online` ; pour la tienne, l'adresse se choisit à la compilation (section 8).

**Compte** : juste un **nom d'utilisateur** et un mot de passe, **aucune adresse e-mail**. Mot de passe oublié ? L'admin (toi) génère un mot de passe provisoire depuis `/admin` (section 6) ; à la connexion, l'appli demande d'en choisir un nouveau.

### Notifications 🔔

Après la connexion, Android demande l'autorisation d'afficher des notifications (accepte !). L'appli prévient alors :

| Notification | Quand |
|---|---|
| ⏰ **Compo à valider** | 24 h puis 2 h avant le 1er coup d'envoi de la journée, si ton XV n'est pas validé |
| 🔮 **Pronos à faire** | Avant le 1er match de la journée, s'il t'en manque |
| 📣 **Annonces du speaker** | Résultats de la journée, fin d'un tour de mercato, nouveau manager… |
| 🍺 **Comptoir et messages** | Messages de ta ligue, messages privés, demandes d'amis |

Pas besoin de Firebase ni de compte Google : les rappels sont programmés dans le téléphone, et les nouveautés sont relevées en arrière-plan toutes les ~15 minutes (Android choisit le moment exact). Chaque type se coupe dans **Réglages → Notifications** (touche ton avatar, en haut à droite de l'accueil), qui propose aussi une notification d'essai. Si rien n'arrive, retire Mon Brémus de l'« optimisation de la batterie » (Paramètres Android → Applis → Mon Brémus → Batterie → Sans restriction).

---

## 5. Jouer sur PC / navigateur (et appli installable)

**https://bremus.ton-domaine.fr** ouvre le **site de présentation** (accueil, règles, installation, FAQ, pages légales). Le jeu lui-même est à **https://bremus.ton-domaine.fr/jouer/** (bouton « Jouer » en haut du site) : ouvre-le dans Chrome, Firefox, Edge ou Safari. Ça marche aussi sur iPhone, sans App Store. L'adresse du serveur est automatique.

Le site est prêt pour Google (titres, descriptions, `sitemap.xml`, `robots.txt`, aperçus de partage). Avant de l'ouvrir au public, remplis dans `.env` : `LEGAL_NOM`, `LEGAL_ADRESSE`, `LEGAL_HEBERGEUR` (mentions légales obligatoires) et `CONTACT_EMAIL`, puis `bash scripts/bremus.sh redemarrer`. Pour une ligue discrète : `SITE_INDEXABLE=false` (pas de référencement) ou `SITE_ENABLED=false` (l'adresse principale ouvre directement le jeu). Le détail est dans [docs/SITE.md](docs/SITE.md).

Le site est une **appli web installable** (PWA) : dans Chrome ou Edge, un bandeau **📲 Installer Mon Brémus** apparaît sur l'accueil (ou menu ⋮ → **« Installer Mon Brémus »**). Tu obtiens une icône sur le bureau / l'écran d'accueil et une fenêtre plein écran, sans barre d'adresse. Sans réseau, une page « Pas de réseau » s'affiche au lieu de l'erreur du navigateur.

## 5 bis. L'appli « TWA » : le site en appli Android

Une **TWA** (*Trusted Web Activity*) est une vraie appli Android (fichier `.apk` / `.aab`) qui affiche **ton site** en plein écran avec Chrome. Avantages : toujours à jour dès que le serveur l'est (pas besoin de réinstaller), appli très légère (~1 Mo), et publiable sur le Play Store. Elle s'installe **à côté** de l'appli classique (nom de paquet différent : `com.lipmo.bremus.twa`).

> L'appli classique (section 4) reste recommandée pour les **notifications** et le jeu sans Chrome. La TWA a besoin de Chrome (ou Edge, Samsung Internet…) sur le téléphone.

1. Sur GitHub : onglet **Actions** → **« Appli TWA (site web en appli) »** → **Run workflow**.
2. **Adresse** : celle de ton serveur, en `https://` (ex. `https://bremus.ton-domaine.fr`). **Version** : facultatif (ex. `1.1.0` → fichiers ajoutés à la Release `v1.1.0`).
3. Après ~5 minutes, ouvre le run : le **résumé** donne la ligne à copier, et les fichiers sont en bas dans **Artifacts** (`mon-bremus-twa-….apk` et `.aab`).
4. Pour que l'appli s'ouvre **sans barre d'adresse**, le serveur doit « prouver » qu'il connaît l'appli. Dans `.env` sur le serveur :
   ```
   TWA_SHA256=FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C
   ```
   (c'est la valeur par défaut de `.env.example`, valable tant que tu n'as pas créé ta propre clé ; sinon copie celle du résumé), puis `docker compose up -d`. Vérifie en ouvrant `https://bremus.ton-domaine.fr/.well-known/assetlinks.json` : la ligne doit apparaître.
5. Installe : `adb install -r mon-bremus-twa-1.1.0.apk`.

Si la barre d'adresse reste visible : vérifie l'étape 4, puis désinstalle/réinstalle l'appli (Android vérifie le lien à l'installation). Pour le **Play Store**, crée d'abord ta clé (section 8 bis) : le workflow l'utilise automatiquement, et le `.aab` produit est accepté par la Play Console. Avec « signature des applis par Google Play », ajoute aussi dans `TWA_SHA256` l'empreinte affichée dans Play Console → *Intégrité de l'appli* (les deux séparées par une virgule).

---

## 6. Organiser une saison (page admin)

### Dans l'application (le président de la ligue)

**Le plus rapide** : **🎮 Jouer → Partie express**. Une ligue de 8 équipes contre des bots, effectifs compris, démarre en dix secondes. Envoie ensuite le code d'invitation (onglet 👥 Ligue) : chaque pote prend la place d'un bot.

**Une vraie ligue, avec un vrai mercato :**

1. **Créer la ligue** (bouton ➕), puis partager le **code d'invitation** (onglet 👥 Ligue).
2. Les potes **rejoignent** avec le code. Il manque du monde ? Ajoute des **bots**, ou **ouvre la ligue** à tous les joueurs.
3. **Mercato** : chacun pose ses enchères secrètes. À la fin du tour, les plus grosses offres gagnent et un nouveau tour s'ouvre. Clôture les tours toi-même, ou règle l'**horloge** (1 à 48 heures) qui le fait à ta place. Pressé ? La **draft express** remplit tous les effectifs d'un coup.
4. **🚀 Lancer la saison** (onglet 👥 Ligue), complète ou courte : le calendrier des duels est calé sur les vraies journées du Top 14.
5. Avant le 1er coup d'envoi de chaque journée, chaque manager aligne son XV + 8 remplaçants et choisit éventuellement une carte bonus. Le reste est automatique.

**Ce qu'on trouve aussi dans l'application :**

- **🍺 Le Comptoir** : le chat de la ligue, pour chambrer. Le « speaker du stade » y annonce tout seul les arrivées, les résultats de chaque tour de mercato, les scores de la journée, l'homme du match et le champion. Une pastille signale les nouveaux messages.
- **📊 Fiche joueur** : touche un joueur (effectif, feuille de match, stats, ou « Voir la fiche » au mercato) pour voir sa note moyenne, sa forme sur les 3 derniers matchs, son historique et qui le possède. Tu peux enchérir depuis la fiche.
- **📊 Stats de la ligue** (sous le classement) : meilleurs marqueurs, meilleures notes, rois de l'essai virtuel, hommes de la journée, records.
- **Accueil** : chaque ligue indique ce qui t'attend (⚠️ compo à valider avant telle heure, ✅ compo prête, enchères en cours, nouveaux messages) et ton rang.
- **🏟️ Top 14** : calendrier, résultats, classement, clubs et meilleurs joueurs du vrai championnat.
- **✨ Mise à jour** : l'appli récupère sa nouvelle interface toute seule. Un bandeau propose de redémarrer quand elle est prête.

### Sur la page /admin (toi, l'hébergeur)

<img src="docs/captures/admin.webp" width="700">

La page a **11 onglets** : 📊 Tableau de bord, 🧑‍🤝‍🧑 Utilisateurs (rôles, sourdine, suspension, mot de passe provisoire), 💬 Chat & modération, 🏟️ Top 14 en direct (effectifs, scores, classement réel), 🏉 Joueurs (photos, prix, indisponibles, CSV), 🏆 Ligues, 📅 Journées & notes, 📜 Journal, 🗄️ Base de données (et sauvegardes), ⬆️ Mises à jour & serveur, ⚙️ Réglages (maintenance, annonce, permissions).

**Chaque week-end : rien à faire.** Les scores arrivent tout seuls, les notes sont calculées après chaque match et les duels 3 heures après le dernier. Tu peux suivre et corriger dans **🏟️ Top 14 en direct** (✏️ sur un match).

**Tu préfères mettre tes propres notes ?** Importe-les en CSV dans **📅 Journées & notes** (elles passent avant les estimations), puis clique **⚙️ Calculer** :

```
journee;prenom;nom;club;minutes;note;essais;transformations;penalites;drops
1;Antoine;Dupont;Toulouse;80;8.5;1;0;0;0
```

- La note est sur 10. Avec au moins 15 joueurs saisis pour un club, seuls ceux-là sont notés ; en dessous, le jeu complète l'équipe.
- Le président d'une ligue peut aussi lancer le calcul depuis l'onglet 🏆 Classement, une fois tous les matchs terminés.

**Comptes** : la section 🧑‍🤝‍🧑 liste les inscrits. Il n'y a **pas d'e-mail** dans Mon Brémus : chaque joueur a juste un **nom d'utilisateur** et un mot de passe. Un pote a oublié son mot de passe ? Clique **🔑 Mot de passe provisoire**, puis envoie-lui le mot de passe affiché (SMS, WhatsApp…). À sa connexion, l'appli lui demande aussitôt d'en choisir un nouveau (colonne « Mot de passe » : ⏳ tant qu'il ne l'a pas fait). Chacun peut aussi changer son mot de passe dans ses Réglages.
**Ligues** : le bouton 🗑️ supprime une ligue de test (il faut taper `SUPPRIMER` pour confirmer).

**Ajouter ou modifier des joueurs en CSV** (facultatif, la mise à jour automatique ne touche plus aux joueurs modifiés à la main) :

```
prenom;nom;club;poste;prix
Antoine;Dupont;Toulouse;DM;45
```

- Postes : `PIL` (pilier), `TAL` (talonneur), `2L` (2ᵉ ligne), `3L` (3ᵉ ligne), `DM` (demi de mêlée), `DO` (demi d'ouverture), `CEN` (centre), `AIL` (ailier), `ARR` (arrière).
- Les mots « pilier », « ailier »… sont aussi acceptés.
- Le prix est l'enchère minimum, avec un budget de 500 par manager.

---

## 7. Règles du jeu

| | |
|---|---|
| **Mercato à l'aveugle** | Enchères secrètes. La plus haute offre gagne (à égalité, la plus ancienne). Un joueur n'appartient qu'à un seul manager. Budget 500, 25 joueurs max. Libérer un joueur rembourse 50 % de son prix. |
| **Points d'un joueur** | Essai 5, transformation 2, pénalité 3, drop 3. |
| **Essai virtuel** | Note ≥ 7,5 **et** supérieure à la moyenne défensive de la ligne adverse (avants contre avants, trois-quarts contre trois-quarts) → +5 points (si pas déjà d'essai réel). |
| **Remplacement auto** | Titulaire absent ou noté < 4,5 → remplacé par le meilleur remplaçant de la même ligne (s'il a mieux fait). |
| **Classement** | Victoire 4, nul 2. Bonus offensif +1 (vainqueur avec 3 essais d'écart ou plus). Bonus défensif +1 (défaite de 5 points ou moins). |

**Cartes bonus** (1 par journée, 2 utilisations de chaque par saison) :

| Carte | Effet |
|---|---|
| 🌀 La Chistera | Double les points de la charnière (n°9 et n°10) |
| 🚌 Le Bus devant l'en-but | +1,0 à ta moyenne défensive (bloque les essais virtuels adverses) |
| 🟧 Le Carton Orange | −1,5 à la note du meilleur joueur adverse |
| ⏱️ Le Coaching de la 50ᵉ | Seuil de remplacement auto relevé à 5,5 |
| 🍻 La Troisième Mi-Temps | +1 point au classement en cas de victoire |

Les cartes sont révélées au coup d'envoi. Si les deux adversaires jouent **la même carte**, elles s'annulent et sont remboursées.

---

## 8. Compiler une nouvelle version de l'APK (GitHub)

GitHub compile l'APK tout seul, sans Android Studio et sans compte Expo :

- **Publier une version** : onglet **Actions** → **APK Android** → **Run workflow** → mets une version (ex. `1.2.0`) → **Run**. Au bout d'environ 15 minutes, l'APK apparaît dans **Releases**.
- Ou crée un tag :
  ```bash
  git tag v1.2.0
  ```
  ```bash
  git push origin v1.2.0
  ```
- Sans version, l'APK est simplement disponible en « artifact » en bas de la page du run (pour tester).
- Erreur **« HTTP 403: Resource not accessible by integration »** à l'étape *Publication de la Release* : sur GitHub, **Settings → Actions → General → Workflow permissions → « Read and write permissions » → Save**, puis relance le workflow toi-même.

**Mettre ton serveur par défaut dans l'APK** : au moment du **Run workflow**, remplis la case **serveur** (ex. `https://bremus.ton-domaine.fr`). L'appli se connecte alors directement à ton serveur, sans rien taper. Ou, une fois pour toutes : sur GitHub, **Settings → Secrets and variables → Actions → onglet Variables → New repository variable**. Nom `BREMUS_SERVER_URL`, valeur `https://bremus.ton-domaine.fr`. Les APK suivants proposeront directement cette adresse.

**Signature de l'APK** : avec tes 4 secrets (section suivante), GitHub signe l'APK avec **ta clé**, comme les APK 1.0.0 et 1.1.0 : ils s'installent par-dessus sans rien désinstaller. Sans ces secrets, l'APK est signé avec la clé standard d'Android, et un téléphone qui a la 1.0.0 ou la 1.1.0 le refusera (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`).

---

## 8 bis. Publier sur le Google Play Store (fichier AAB)

> 📘 **Guide complet, du compte développeur jusqu'à la publication : [docs/PUBLIER-PLAY-STORE.md](docs/PUBLIER-PLAY-STORE.md)**. Les textes de la fiche, les réponses aux questionnaires et les captures sont prêts dans [docs/play-store/](docs/play-store/FICHE.md).

Le Play Store n'accepte pas les APK : il demande un **AAB** (*Android App Bundle*), signé avec **ta clé d'importation**. GitHub le compile en même temps que l'APK, dès que tu lui as donné ta clé.

### Étape 1 — Créer ta clé (une seule fois dans ta vie !)

Sur ton **serveur Linux** (Java ou Docker suffit), à la racine du projet :

```bash
bash scripts/creer-cle-android.sh
```

**Ou** sur ton **PC Windows** (installe d'abord Java avec `winget install EclipseAdoptium.Temurin.17.JDK`) :

```powershell
powershell -ExecutionPolicy Bypass -File scripts\creer-cle-android.ps1
```

Le script te demande un mot de passe, puis crée `cle-android/mon-bremus-upload.keystore`.

> ⚠️ **Sauvegarde ce fichier et son mot de passe** (clé USB, gestionnaire de mots de passe…). Sans lui, tu ne pourras plus publier de mise à jour sans passer par le support Google. Ne le mets **jamais** dans Git : le `.gitignore` l'exclut déjà.

### Étape 2 — Donner la clé à GitHub

Si `gh` (GitHub CLI) est installé et connecté, le script Linux propose d'ajouter les secrets tout seul. Sinon, ajoute-les à la main : dépôt GitHub → **Settings → Secrets and variables → Actions → New repository secret** :

| Secret | Valeur |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | le contenu du fichier `cle-android/mon-bremus-upload.keystore.base64.txt` (déjà copié dans le presse-papiers sous Windows) |
| `ANDROID_KEYSTORE_PASSWORD` | ton mot de passe |
| `ANDROID_KEY_ALIAS` | `upload` |
| `ANDROID_KEY_PASSWORD` | ton mot de passe (le même) |

### Étape 3 — Compiler

**Actions → APK Android → Run workflow**, avec une version (ex. `1.2.0`). La Release contiendra :

- `mon-bremus-1.2.0.apk`, à installer sur les téléphones (ADB) ;
- `mon-bremus-1.2.0.aab`, à envoyer sur la Play Console (il ne s'installe **pas** directement sur un téléphone).

Le workflow vérifie que l'AAB n'est pas signé avec la clé de debug, sinon il s'arrête en erreur.

### Étape 4 — Play Console

1. Crée un compte développeur sur [play.google.com/console](https://play.google.com/console) : 25 $ une seule fois, avec une pièce d'identité.
2. **Créer une application** → nom « Mon Brémus », langue française, **Jeu**, **Gratuit**.
3. Laisse activée la **signature d'application par Google Play** (proposée par défaut) : Google garde la clé finale, et la tienne sert seulement à « importer ».
4. Remplis les fiches obligatoires du tableau de bord :
   - **Règles de confidentialité** : `https://ton-domaine/confidentialite`
   - **Suppression du compte** : `https://ton-domaine/suppression-compte` (et la suppression existe aussi dans l'app : Réglages)
   - **Accès à l'application** : l'app demande un compte → fournis un compte de test (pseudo + mot de passe) et l'adresse du serveur
   - **Sécurité des données** : ce qui est collecté est listé dans [FICHE.md](docs/play-store/FICHE.md) (pas d'e-mail), aucune donnée partagée avec des tiers, chiffrement en transit (HTTPS via Cloudflare), suppression possible
   - **Classification du contenu** : jeu, sans violence, sans argent réel (pas de pari, pas d'achat)
   - **Public cible** : 16 ans et plus (les CGU prévoient 15 ans minimum)
5. **Tests → Tests internes** (jusqu'à 100 testeurs, sans validation longue par Google) → **Créer une version** → glisse le fichier `.aab` → enregistre et publie. Ajoute les adresses Gmail de tes potes à la liste de testeurs : ils reçoivent un lien d'installation depuis le Play Store.
6. Pour une publication **publique** avec un compte personnel récent, Google exige d'abord un **test fermé avec au moins 12 testeurs pendant 14 jours**. Ensuite, demande l'accès à la production.

**Mises à jour** : relance le workflow avec une version plus grande (ex. `1.2.1`), puis glisse le nouvel `.aab` dans une nouvelle version sur la Play Console. Le numéro de build (`versionCode`) augmente tout seul.

> ℹ️ Une version installée par le Play Store et une version installée avec l'APK n'ont pas la même signature. Pour passer de l'une à l'autre, il faut désinstaller (`adb uninstall com.lipmo.bremus`). Les données du jeu sont sur le serveur : on ne perd rien, il suffit de se reconnecter.

---

## 9. Sauvegardes et mises à jour

> Installé avec le script ? Raccourcis : `bash scripts/bremus.sh sauvegarde`, `bash scripts/bremus.sh restaurer FICHIER`, `bash scripts/bremus.sh maj` (voir [le tuto](docs/TUTO-SERVEUR.md#8-le-quotidien--commandes-utiles)).

**Sauvegarde** : toute la partie est dans le dossier `data/` à côté de `docker-compose.yml`. Pour en faire une copie datée :

```bash
docker compose stop bremus
```

```bash
tar czf bremus-$(date +%F).tar.gz data
```

```bash
docker compose start bremus
```

Copie ensuite le fichier `.tar.gz` ailleurs.

**Mettre à jour le serveur automatiquement depuis GitHub** (recommandé) :

```bash
bash scripts/maj-auto.sh --installer
```

C'est tout. Toutes les 15 minutes, le serveur regarde s'il y a du nouveau sur GitHub. S'il y en a, il :

1. sauvegarde la base dans `data/sauvegardes/` (il garde les 10 dernières sauvegardes) ;
2. récupère le code, reconstruit l'image Docker et redémarre (le tunnel Cloudflare reste en place) ;
3. vérifie que le serveur répond. **Si la nouvelle version plante, il revient tout seul à l'ancienne** et ne réessaie pas cette version cassée.

Pour suivre ce qui se passe :

```bash
tail -f maj-auto.log
```

Réglages facultatifs dans `.env` :

| Réglage | Effet |
|---|---|
| `MAJ_AUTO_MODE=branche` | (par défaut) installe chaque nouveau commit poussé sur GitHub |
| `MAJ_AUTO_MODE=release` | installe seulement les versions publiées (tags `v1.1.0`…) : plus prudent pendant la saison |
| `MAJ_AUTO_MINUTES=15` | fréquence de vérification (relance `--installer` après l'avoir changée) |

Autres commandes :

- `bash scripts/maj-auto.sh` : vérifie et met à jour tout de suite.
- `bash scripts/maj-auto.sh --forcer` : reconstruit même s'il n'y a rien de neuf, ou réessaie une version en échec.
- `bash scripts/maj-auto.sh --desinstaller` : arrête les mises à jour automatiques.

> Si `cron` manque : `sudo apt install -y cron`. Ne modifie pas les fichiers du projet directement sur le serveur : la mise à jour s'arrête alors pour ne pas écraser tes changements. Seuls `.env` et `data/` t'appartiennent.

La version installée s'affiche sur la page **/admin** (« version du serveur »).

**Mettre à jour à la main** (si tu préfères) :

```bash
git pull
```

```bash
docker compose --profile tunnel up -d --build
```

Tes données sont conservées.

**Mettre à jour l'app Android** : depuis la 1.0.0, l'appli récupère toute seule sa nouvelle interface sur ton serveur (bandeau « Nouvelle version prête — Redémarrer »), à chaque mise à jour du serveur. Une nouvelle APK / version Play Store n'est nécessaire que si un module natif change (`RUNTIME_VERSION` dans `mobile/app.config.js`) : `adb install -r mon-bremus-X.Y.Z.apk`. La version web se met à jour avec le serveur. Détails : [docs/TUTO-SERVEUR.md](docs/TUTO-SERVEUR.md#lappli-android-se-met-à-jour-toute-seule).

---

## 10. Dépannage

| Problème | Solution |
|---|---|
| `npx expo start` est très long puis plante | Vide le cache avec `npx expo start -c`. Vérifie `node -v` (≥ 22.18). Supprime `node_modules` puis relance `npm install`. Teste d'abord `npx expo start --web`. |
| `--tunnel` refuse de démarrer | Il faut un compte Expo : `npx expo login`. Sinon, mets PC et téléphone sur le même Wi-Fi. |
| L'app dit « Serveur injoignable » | Vérifie l'adresse (avec `https://`). Ouvre-la dans le navigateur du téléphone : `https://…/api/health` doit afficher `{"ok":true}`. |
| `adb devices` n'affiche rien | Essaie un autre câble USB (certains ne font que la charge). Accepte la fenêtre sur le téléphone. Sous Windows, installe le pilote USB du fabricant si besoin. |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | L'ancienne version est signée avec une autre clé : `adb uninstall com.lipmo.bremus`, puis réinstalle. |
| Un joueur a oublié son mot de passe | Page `/admin` → Comptes → **🔑 Mot de passe provisoire**, puis envoie-le lui. À sa connexion, l'appli lui fait choisir un nouveau mot de passe. |
| Pas de notifications | Réglages → Notifications → « Envoyer une notification d'essai ». Rien ? Autorise les notifications dans Android et mets la batterie de l'appli en « Sans restriction ». (Les notifications n'existent que dans l'appli Android classique.) |
| L'appli TWA affiche une barre d'adresse | `TWA_SHA256` manquant ou faux dans `.env` (voir section 5 bis), puis réinstalle l'appli TWA. |
| Le conteneur redémarre en boucle | `docker compose logs bremus`. Souvent, `JWT_SECRET` ou `ADMIN_KEY` sont trop courts (le serveur le dit). |
| « Il faut un nombre pair de managers » | Le calendrier en duels 1 contre 1 demande 2, 4, 6 ou 8 managers. |

---

## Développement

```bash
cd server
npm test
```

Lance les tests du moteur de score et un scénario complet de ligue à 8.

```bash
cd server
npm run typecheck
```

```bash
cd mobile
npx tsc --noEmit
```

---

*Mon Brémus est un jeu indépendant, sans aucun lien avec la Ligue Nationale de Rugby (LNR), la Fédération Française de Rugby (FFR) ou les clubs du Top 14.*
