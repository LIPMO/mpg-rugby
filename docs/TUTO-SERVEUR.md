# 🏉 Tuto complet : installer le serveur Mon Brémus

Ce guide part de zéro. À la fin, tu as :

- le jeu en ligne sur **ton** serveur, à une adresse du type `https://bremus.ton-domaine.fr` ;
- la page d'administration ;
- les mises à jour automatiques depuis GitHub, avec sauvegarde de la base ;
- l'appli Android installée sur les téléphones de tes potes.

⏱️ Compte **30 minutes** la première fois, dont 10 minutes d'attente pendant la construction.

---

## Sommaire

1. [Ce qu'il te faut](#1-ce-quil-te-faut)
2. [Créer le tunnel Cloudflare (adresse https)](#2-créer-le-tunnel-cloudflare)
3. [Installer le serveur en une commande](#3-installer-le-serveur-en-une-commande)
   - [3 bis. Tu as déjà un domaine sur ce serveur](#3-bis-tu-as-déjà-un-domaine-sur-ce-serveur)
4. [Vérifier que tout marche](#4-vérifier-que-tout-marche)
5. [Créer la ligue et inviter les potes](#5-créer-la-ligue-et-inviter-les-potes)
6. [Installer l'appli sur les téléphones](#6-installer-lappli-sur-les-téléphones)
7. [Passer aux vrais joueurs du Top 14](#7-passer-aux-vrais-joueurs-du-top-14)
8. [Le quotidien : commandes utiles](#8-le-quotidien--commandes-utiles)
9. [Sauvegardes et restauration](#9-sauvegardes-et-restauration)
10. [Mises à jour](#10-mises-à-jour)
    - [10 bis. Piloter le serveur depuis Claude (MCP)](#10-bis-piloter-le-serveur-depuis-claude-mcp)
11. [Dépannage](#11-dépannage)
12. [Pour aller plus loin](#12-pour-aller-plus-loin)

---

## 1. Ce qu'il te faut

| Quoi | Détail |
|---|---|
| 🖥️ Un serveur **Linux** allumé en permanence | Vieux PC, mini-PC, Raspberry Pi 4/5 ou VPS. 1 Go de RAM et 2 Go de disque suffisent. |
| ⌨️ Un terminal sur ce serveur | Directement sur la machine, ou à distance depuis ton PC Windows avec `ssh utilisateur@IP-DU-SERVEUR` (PowerShell). |
| 🐧 Système conseillé | **Ubuntu Server 22.04 ou 24.04** (testé), ou Debian 12 / Raspberry Pi OS. |
| 🌐 Un nom de domaine sur Cloudflare | **Facultatif mais conseillé.** Environ 10 €/an, le compte Cloudflare est gratuit. Sans domaine, le jeu marche seulement chez toi, sur ton Wi-Fi (voir [§12](#12-pour-aller-plus-loin)). |

> 💡 **Ton serveur est sous Windows ?** Ouvre PowerShell **en administrateur** et tape `wsl --install -d Ubuntu`, puis redémarre. Ouvre ensuite l'appli « Ubuntu » : c'est un vrai terminal Linux, et tu suis ce tuto dedans. Le PC doit rester allumé pour que le jeu reste en ligne.

> 🐧 **Spécial Ubuntu** : lance le script avec **ton compte habituel** (pas besoin de `sudo` devant : il le demande quand il faut). Si Docker a été installé via **snap** (`snap list | grep docker`), retire-le d'abord avec `sudo snap remove docker`. Le script installe alors la version officielle. Après l'installation, **déconnecte-toi puis reconnecte-toi** une fois en SSH, pour pouvoir utiliser `docker` sans `sudo`.

**Pourquoi Cloudflare ?** Le tunnel relie ton serveur à Internet **sans ouvrir de port sur ta box**. Il donne aussi le **https** (le cadenas) automatiquement. Il est gratuit.

---

## 2. Créer le tunnel Cloudflare

> ⏭️ **Ton serveur a déjà un nom de domaine qui marche** (tunnel Cloudflare déjà installé, nginx, Caddy, Apache, Nginx Proxy Manager…) ? **Saute cette étape** et va directement au [§3](#3-installer-le-serveur-en-une-commande) : le script détecte ce qui tourne et y branche le jeu (voir [§3 bis](#3-bis-tu-as-déjà-un-domaine-sur-ce-serveur)).
>
> Pas de domaine du tout ? Saute aussi à l'étape 3 et choisis « réseau local ».

### 2.1 — Mettre ton domaine sur Cloudflare (une seule fois)

1. Crée un compte sur https://dash.cloudflare.com.
2. Clique **Add a domain** (ou achète-le directement chez Cloudflare : *Domain Registration*).
3. Si ton domaine est acheté ailleurs (OVH, Gandi…), Cloudflare te donne 2 adresses « nameservers ». Remplace celles de ton registrar par ces 2 adresses. L'activation prend de quelques minutes à quelques heures.

### 2.2 — Créer le tunnel

1. Va sur https://one.dash.cloudflare.com (Zero Trust). La première fois, il demande un nom d'équipe et le plan **Free** (0 $).
2. Menu **Networks** → **Tunnels** → **Create a tunnel**.
3. Choisis **Cloudflared**, nomme-le `bremus`, puis **Save tunnel**.
4. Écran « Install and run a connector » : clique sur **Docker**. Une commande s'affiche, du type :
   ```
   docker run cloudflare/cloudflared:latest tunnel --no-autoupdate run --token eyJhIjoiNmQ...
   ```
   👉 **Copie tout le long texte après `--token`** (il commence par `eyJ`). C'est ton **jeton**. Garde-le dans un bloc-notes, **ne lance pas** cette commande.
5. Clique **Next**. Dans l'onglet **Public Hostname**, remplis :

   | Champ | Valeur |
   |---|---|
   | Subdomain | `bremus` |
   | Domain | ton domaine (ex. `ton-domaine.fr`) |
   | Path | *(vide)* |
   | Service → Type | `HTTP` |
   | Service → URL | `bremus:3000` |

6. **Save hostname**. Ton adresse de jeu sera `https://bremus.ton-domaine.fr`.

> ⚠️ C'est bien `bremus:3000` et pas `localhost:3000`. Le tunnel tourne dans son propre conteneur Docker et il appelle le conteneur du jeu par son nom, `bremus`.

---

## 3. Installer le serveur en une commande

Connecte-toi à ton serveur et colle ces deux lignes :

> Tu as déjà téléchargé le projet (`git clone`) ? Lance simplement `bash installer.sh` dans son dossier : c'est le même script, et il installe le jeu sur place.

```bash
curl -fsSL https://raw.githubusercontent.com/LIPMO/mpg-rugby/claude/charming-carson-nei7t3/scripts/installer-serveur.sh -o installer-bremus.sh
```

```bash
bash installer-bremus.sh
```

> Si `curl` n'existe pas : `sudo apt update && sudo apt install -y curl`, puis recommence.

Le script te guide en 7 étapes. Appuie sur **Entrée** pour garder la réponse proposée entre crochets.

| Question | Quoi répondre |
|---|---|
| **E-mail de contact** (facultatif) | Une adresse affichée dans les pages légales. Peut rester vide. |
| **Créer 420 joueurs fictifs ?** | `oui` pour tester tout de suite. On passera aux vrais joueurs plus tard ([§7](#7-passer-aux-vrais-joueurs-du-top-14)). |
| **Comment le jeu sera-t-il accessible ?** | Le script affiche d'abord ce qu'il a trouvé sur ton serveur (🔎) et propose le bon choix :<br>**1** nouveau tunnel Cloudflare (étape 2) · **2** tunnel Cloudflare déjà installé · **3** serveur web déjà en place (nginx, Caddy, Apache, Nginx Proxy Manager…) · **4** réseau local seulement |
| **Adresse publique / Adresse du jeu** | `bremus.ton-domaine.fr`. Le script propose `bremus.` + le domaine qu'il a trouvé sur ton serveur. |
| **Jeton du tunnel** (choix 1 seulement) | Colle le jeton `eyJ…` de l'étape 2.2. Tu peux coller la commande entière, le script retrouve le jeton tout seul. |
| **Certificat HTTPS ?** (nginx / Apache seulement) | `oui` : certificat Let's Encrypt gratuit, renouvelé tout seul |
| **Mises à jour automatiques ?** | `oui` (conseillé) |

Ce que fait le script, dans l'ordre :

1. **Vérifications** : installe ce qui manque (`git`, `curl`, `openssl`, `cron`, Docker) et démarre Docker s'il est arrêté. Il peut demander ton mot de passe `sudo`.
2. **Téléchargement** du jeu dans `~/mon-bremus`.
3. **Configuration** : crée le fichier `.env` avec des **secrets générés au hasard** (clé de connexion et clé admin), que toi seul peux lire. Détecte ce qui tourne déjà sur le serveur. Si le **port 3000 est déjà pris**, il choisit tout seul le suivant (3001, 3002…).
4. **Construction et lancement** : 3 à 10 minutes la première fois. Ensuite, le script vérifie que le jeu répond.
5. **Branchement de l'adresse** : relie ton domaine au jeu (détails au [§3 bis](#3-bis-tu-as-déjà-un-domaine-sur-ce-serveur)), puis teste `https://bremus.ton-domaine.fr`.
6. **Mises à jour automatiques** : vérification sur GitHub toutes les 15 minutes.
7. **Récapitulatif** : l'adresse du jeu, l'adresse admin et la **clé d'administration**.

Le récapitulatif est aussi enregistré dans `~/mon-bremus/INFOS-INSTALLATION.txt`. Pour le revoir :

```bash
cat ~/mon-bremus/INFOS-INSTALLATION.txt
```

> 🔁 **Tu peux relancer le script autant de fois que tu veux.** Il garde ton `.env` et tes données. C'est aussi la façon d'**ajouter le tunnel plus tard** : lance `BREMUS_TUNNEL_TOKEN=eyJ... bash installer-bremus.sh`.

> 🔒 La **clé d'administration** est le mot de passe de la page `/admin`. Ne la donne à personne.

---

## 3 bis. Tu as déjà un domaine sur ce serveur

Le script ne casse rien de ce qui existe : il **ajoute** seulement un site pour le jeu, sur un sous-domaine (ex. `bremus.ton-domaine.fr`). Avant chaque modification, il garde une copie du fichier d'origine. Si un test de configuration échoue, il remet tout comme avant.

| Ce que tu as déjà | Ce que fait le script | Ce qui te reste à faire |
|---|---|---|
| **Tunnel Cloudflare réglé par fichier** (`/etc/cloudflared/config.yml` avec `ingress:`) | Ajoute la règle `bremus.ton-domaine.fr → http://localhost:PORT`, crée le DNS et redémarre cloudflared | Rien |
| **Tunnel Cloudflare réglé sur le site Cloudflare** (installé avec un jeton, en service ou en conteneur Docker) | Lance le jeu et affiche **exactement** quoi remplir (sous-domaine, type `HTTP`, URL), puis attend que tu aies fini pour vérifier | 2 minutes sur one.dash.cloudflare.com → ton tunnel → **Public Hostname** → Add |
| **nginx** | Ajoute `/etc/nginx/sites-available/mon-bremus.conf`, teste (`nginx -t`), recharge, puis demande le certificat HTTPS (certbot) | Créer le sous-domaine dans ton DNS si le script te le demande |
| **Caddy** | Ajoute un bloc à la fin de `/etc/caddy/Caddyfile` (HTTPS automatique) | Idem (DNS) |
| **Apache** | Ajoute le site `mon-bremus` (`a2ensite`), active `proxy`, puis certbot | Idem (DNS) |
| **Nginx Proxy Manager / Traefik / autre proxy en Docker** | Relie le jeu au réseau Docker de ton proxy, puis affiche quoi remplir (pour NPM : `bremus` port `3000`, onglet SSL) | Ajouter le « Proxy Host » dans ton proxy |

**Le DNS du sous-domaine** : avec Cloudflare Tunnel, il est créé tout seul. Avec nginx, Caddy ou Apache, ajoute chez ton fournisseur de domaine un enregistrement **A** `bremus` vers la même IP que ton domaine. Le script te le rappelle s'il ne le trouve pas.

**Forcer un choix sans question**, par exemple avec ton tunnel existant :

```bash
BREMUS_ACCES=cloudflared BREMUS_ADRESSE=bremus.ton-domaine.fr bash installer-bremus.sh
```

(`BREMUS_ACCES` : `tunnel`, `cloudflared`, `proxy` ou `local`.)

**Revenir en arrière** : supprime le fichier ajouté (`sudo rm /etc/nginx/sites-enabled/mon-bremus.conf` puis `sudo systemctl reload nginx`), ou remets la copie `….avant-bremus` créée à côté du fichier modifié (Cloudflare, Caddy).

---

## 4. Vérifier que tout marche

Depuis ton PC ou ton téléphone :

| Adresse | Tu dois voir |
|---|---|
| `https://bremus.ton-domaine.fr/api/health` | `{"ok":true,"version":"…"}` |
| `https://bremus.ton-domaine.fr` | Le site de présentation de Mon Brémus |
| `https://bremus.ton-domaine.fr/jouer/` | Le jeu : l'assistant de bienvenue |
| `https://bremus.ton-domaine.fr/admin` | La page d'administration (colle ta clé admin) |

Sans domaine, remplace l'adresse par `http://IP-DU-SERVEUR:3000` (l'IP s'affiche à la fin de l'installation).

Sur le serveur, `bash scripts/bremus.sh etat` donne un résumé (depuis le dossier `~/mon-bremus`) :

```bash
cd ~/mon-bremus && bash scripts/bremus.sh etat
```

Ça ne marche pas ? Va au [§11 Dépannage](#11-dépannage).

**Les pages légales.** Le site contient les CGU, la politique de confidentialité, les cookies, les mentions légales et la page de suppression de compte. Il te reste à indiquer qui édite le site. Ouvre `.env` (`nano ~/mon-bremus/.env`), remplis les lignes suivantes, puis relance avec `bash scripts/bremus.sh redemarrer` :

- `LEGAL_NOM` : ton nom, ou celui de ton asso ;
- `LEGAL_ADRESSE` : ton adresse postale ; `|` sert à aller à la ligne ;
- `LEGAL_HEBERGEUR` : qui héberge le serveur. Chez toi, c'est encore ton nom et ton adresse ;
- `CONTACT_EMAIL` : l'adresse où on peut te joindre.

Tant que ces lignes sont vides, la page « Mentions légales » affiche « à compléter ».

---

## 5. Créer la ligue et inviter les potes

1. Ouvre `https://bremus.ton-domaine.fr`. Le **mini-assistant** explique le jeu en 4 écrans.
2. **Crée ton compte** : un nom d'utilisateur et un mot de passe, **pas d'e-mail**.
3. Bouton **➕ Créer une ligue**. Tu en es le **président**.
4. Onglet **👥 Ligue** : copie le **code d'invitation** et envoie-le à tes potes (WhatsApp, SMS…).
5. Tes potes installent l'appli ([§6](#6-installer-lappli-sur-les-téléphones)), saisissent l'adresse du serveur, créent leur compte, puis **Rejoindre une ligue** avec le code.
6. **Mercato** : chacun pose ses enchères secrètes. Le président clique **Clôturer le tour**, puis recommence jusqu'à ce que chacun ait au moins 15 joueurs.
7. **🚀 Lancer la saison** : il faut un nombre **pair** de managers (2, 4, 6 ou 8).

Un pote a oublié son mot de passe ? Page **/admin** → **Comptes** → **🔑 Mot de passe provisoire**. Envoie-lui le mot de passe affiché. Il devra en choisir un nouveau à sa connexion.

---

## 6. Installer l'appli sur les téléphones

Il y a **3 façons de jouer**, toutes connectées au même serveur :

| Façon | Pour qui | Comment |
|---|---|---|
| 📱 **Appli Android (APK)** | Les potes sur Android. Recommandé : notifications de rappel. | Fichier `.apk` installé via **ADB** ou en direct (ci-dessous) |
| 💻 **Site web / PC** | Tout le monde : PC, Mac, iPhone, tablette | Ouvrir `https://bremus.ton-domaine.fr`. Dans Chrome ou Edge, bouton **📲 Installer** pour avoir une icône sur le bureau. |
| 🧩 **Appli TWA** | Android, appli très légère (le site en plein écran) | Voir README §5 bis |

### 6.1 — Récupérer l'APK

Sur GitHub : **Releases** (à droite sur la page du projet). Télécharge le dernier `mon-bremus-X.Y.Z.apk`.

### 6.2 — Méthode A : par câble avec ADB (depuis ton PC Windows)

**Préparer le téléphone (une seule fois) :**
1. **Paramètres** → **À propos du téléphone** → touche **7 fois** « Numéro de build ». Tu es maintenant développeur.
2. **Paramètres** → **Système** → **Options pour les développeurs** → active **Débogage USB**.

**Installer ADB sur le PC (une seule fois)**, dans PowerShell :

```powershell
winget install Google.PlatformTools
```

Ferme puis rouvre PowerShell.

**Installer l'appli :** branche le téléphone en USB et accepte la fenêtre « Autoriser le débogage USB ». Puis :

```powershell
adb devices
```

Ton téléphone doit apparaître avec `device` à côté. Ensuite :

```powershell
adb install -r "$HOME\Downloads\mon-bremus-0.3.0.apk"
```

(remplace par le vrai nom du fichier). `Success` = c'est installé ✅

### 6.3 — Méthode B : sans PC

Envoie le fichier `.apk` au pote (WhatsApp, Drive…). Il l'ouvre sur son téléphone, puis Android demande d'**autoriser l'installation d'applis inconnues** pour cette source : il accepte, puis **Installer**.

### 6.4 — Premier lancement de l'appli

1. L'appli demande **l'adresse du serveur** : tape `https://bremus.ton-domaine.fr` puis **Tester**. Un ✅ doit apparaître.
2. Le mini-tutoriel se lance, puis la création du compte.
3. Accepte les **notifications** : rappels de compo, résultats, messages du Comptoir.

Quand une nouvelle version sort, un bandeau vert **⬆️ Mise à jour** apparaît dans l'appli.

---

## 7. Passer aux vrais joueurs du Top 14

Les 420 joueurs de démo sont **fictifs**. Avant la vraie saison :

**1. Repartir d'une base vide.** ⚠️ Cela efface comptes, ligues et joueurs de test. Fais une sauvegarde avant ([§9](#9-sauvegardes-et-restauration)).

```bash
cd ~/mon-bremus && bash scripts/bremus.sh sauvegarde
```

```bash
sed -i 's/^SEED_DEMO=.*/SEED_DEMO=false/' .env
```

```bash
bash scripts/bremus.sh arreter && sudo rm -f data/bremus.db data/bremus.db-wal data/bremus.db-shm && bash scripts/bremus.sh demarrer
```

**2. Importer les joueurs.** Page **/admin** → **Importer les joueurs**. Colle un CSV (préparé dans Excel puis « Enregistrer sous → CSV ») :

```
prenom;nom;club;poste;prix
Antoine;Dupont;Stade Toulousain;DM;45
```

Postes : `PIL`, `TAL`, `2L`, `3L`, `DM`, `DO`, `CEN`, `AIL`, `ARR`.

**Photos des joueurs (facultatif).** Sur /admin → **Joueurs**, le bouton **📷 Photo** d'un joueur permet de **téléverser** une image (JPEG, PNG ou WebP, 2 Mo maximum, idéalement un carré d'environ 256 px), d'indiquer un **crédit / licence**, ou de **supprimer** la photo. Le bouton **📷 Chercher des photos libres (Wikimedia)** cherche tout seul, pour les joueurs qui n'en ont pas, une photo sous licence libre sur Wikidata / Wikimedia Commons (le serveur doit avoir accès à Internet) : l'auteur et la licence sont enregistrés en crédit, et les homonymes sont laissés de côté (à faire à la main). Le CSV des joueurs accepte aussi deux colonnes facultatives, `photo` (adresse http(s) d'une image, téléchargée par le serveur) et `credit_photo`. Les photos sont rangées dans `data/photos/` et s'affichent dans l'appli (terrain, équipe type, fiche joueur, mercato) ; sans photo, l'appli garde les initiales.

> ⚠️ **N'utilise que des photos dont tu as le droit** : les tiennes, celles qu'on t'a autorisé à utiliser, ou celles sous licence libre (en citant l'auteur). Les photos officielles des clubs et de la LNR sont protégées par le droit d'auteur : ne les copie pas.

**3. Chaque week-end.** Sur /admin, importe les **notes** de la journée en CSV :

```
journee;prenom;nom;club;minutes;note;essais;transformations;penalites;drops
```

Puis clique **⚙️ Calculer**. Le détail est dans le README §6.

> Astuce : mets `AUTO_CLOSE_HOURS=36` dans `.env`. Le serveur calcule alors tout seul chaque journée 36 h après le 1er coup d'envoi, si les notes sont importées.

---

## 8. Le quotidien : commandes utiles

Toutes les commandes se lancent **dans le dossier du jeu** :

```bash
cd ~/mon-bremus
```

| Commande | Effet |
|---|---|
| `bash scripts/bremus.sh etat` | État du jeu, du tunnel et de la version installée |
| `bash scripts/bremus.sh logs` | Journal en direct (`Ctrl+C` pour quitter) |
| `bash scripts/bremus.sh redemarrer` | Redémarre le jeu |
| `bash scripts/bremus.sh arreter` | Arrête tout |
| `bash scripts/bremus.sh demarrer` | Relance tout |
| `bash scripts/bremus.sh maj` | Mise à jour immédiate depuis GitHub |
| `bash scripts/bremus.sh sauvegarde` | Copie de la base dans `data/sauvegardes/` |
| `bash scripts/bremus.sh restaurer FICHIER` | Remet une sauvegarde en place |
| `bash scripts/bremus.sh cle-admin` | Réaffiche la clé d'administration |
| `bash scripts/bremus.sh infos` | Réaffiche le récapitulatif d'installation |

**Modifier un réglage** (adresse, jeton…) :

```bash
nano .env
```

Pour enregistrer : `Ctrl+O`, `Entrée`, puis `Ctrl+X`. Ensuite :

```bash
bash scripts/bremus.sh redemarrer
```

Le jeu **redémarre tout seul** après une coupure de courant ou un redémarrage du serveur (Docker le relance).

---

## 9. Sauvegardes et restauration

- **Automatique** : avant chaque mise à jour, la base est copiée dans `data/sauvegardes/` (les 10 dernières sont gardées).
- **À la main**, quand tu veux :

```bash
bash scripts/bremus.sh sauvegarde
```

- **Copier les sauvegardes sur ton PC Windows** (PowerShell, depuis le PC) :

```powershell
scp -r utilisateur@IP-DU-SERVEUR:mon-bremus/data/sauvegardes "$HOME\Documents\bremus-sauvegardes"
```

- **Restaurer** : liste les sauvegardes, puis choisis-en une :

```bash
ls data/sauvegardes
```

```bash
bash scripts/bremus.sh restaurer data/sauvegardes/manuelle-20261216-121000.db
```

> Tout le jeu tient dans **un seul fichier** : `data/bremus.db`, plus les photos des joueurs dans `data/photos/` (`bash scripts/bremus.sh sauvegarde` les archive à côté de la base, dans un fichier `…-photos.tar.gz` ; les sauvegardes automatiques avant mise à jour ne contiennent que la base). Copier le dossier `data/` et le fichier `.env` suffit pour déménager sur un autre serveur. Lance l'installateur sur le nouveau serveur, arrête le jeu, remets `data/` et `.env`, puis démarre.

---

## 10. Mises à jour

Si tu as répondu `oui` aux mises à jour automatiques, **tu n'as rien à faire**. Toutes les 15 minutes, le serveur regarde GitHub. Quand il y a du nouveau, il :

1. sauvegarde la base ;
2. reconstruit et redémarre le jeu ;
3. vérifie que le jeu répond, et **revient tout seul à l'ancienne version** si la nouvelle plante.

| Besoin | Commande |
|---|---|
| Voir ce qui s'est passé | `tail -n 30 maj-auto.log` |
| Mettre à jour tout de suite | `bash scripts/bremus.sh maj` |
| Seulement les versions publiées (plus prudent en pleine saison) | ajouter `MAJ_AUTO_MODE=release` dans `.env` |
| Activer plus tard | `bash scripts/maj-auto.sh --installer` |
| Désactiver | `bash scripts/maj-auto.sh --desinstaller` |

La version installée s'affiche sur **/admin** et dans `bash scripts/bremus.sh etat`.

### L'appli Android se met à jour toute seule

Depuis la version **1.0.0**, l'appli télécharge sa nouvelle interface **directement depuis ton serveur**, sans passer par le Play Store ni réinstaller l'APK :

1. chaque mise à jour du serveur publie aussi la nouvelle interface de l'appli (adresse `/api/updates/manifest`) ;
2. au lancement (et au retour dans l'appli, au plus toutes les 30 minutes), le téléphone la télécharge en arrière-plan ;
3. un bandeau **« ✨ Nouvelle version prête — Redémarrer »** s'affiche ; sinon elle s'applique au prochain lancement.

Ce qui passe ainsi : tout l'affichage, les écrans, les textes, les images, les règles côté appli. Ce qui demande **une nouvelle version** (Play Store / APK) : l'ajout d'un module natif (appareil photo, paiement…), un changement d'icône ou de nom de l'appli. Dans ce cas, le numéro `RUNTIME_VERSION` de `mobile/app.config.js` change et les anciennes applis ne reçoivent plus les mises à jour tant qu'elles n'ont pas installé la nouvelle version.

> ℹ️ Sur un serveur à processeur ARM (Raspberry Pi…), cette publication est impossible (le compilateur de l'appli n'existe qu'en x86-64) : le jeu marche, mais l'appli ne se met plus à jour à distance. Tu peux publier depuis un PC Linux x86 avec `bash scripts/publier-maj-appli.sh /chemin/vers/data/updates` puis copier le dossier dans `data/updates/` du serveur.

> ⚠️ Ne modifie pas les fichiers du projet sur le serveur : la mise à jour s'arrêterait pour ne pas écraser tes changements. Seuls `.env` et `data/` t'appartiennent.

### Mettre à jour depuis ton téléphone (mode développeur)

1. Active la mise à jour auto une fois sur le serveur : `bash scripts/maj-auto.sh --installer`.
2. Dans l'appli : **Réglages**, tout en bas, **touche 7 fois « Version 0.x.x »**.
3. Entre la **clé admin** (dans `INFOS-INSTALLATION.txt`, ou `bash scripts/bremus.sh cle-admin`).
4. Tu vois la version du serveur et la dernière sur GitHub. **« ⬆️ Mettre à jour le serveur »** lance la mise à jour (1 à 5 minutes).

La clé reste enregistrée sur ton téléphone ; **« Quitter le mode développeur »** l'efface.

---

## 10 bis. Piloter le serveur depuis Claude (MCP)

Le serveur du jeu contient son propre **MCP** : tu demandes « mets à jour Mon Brémus » ou « il y a un problème sur le serveur ? » à Claude, et il s'en occupe.

**Le brancher (une seule fois) :**

1. Dans Claude (site ou appli) : **Réglages → Connecteurs → Ajouter un connecteur personnalisé**.
2. Nom : `Mon Brémus`. Adresse : `https://ton-adresse/mcp` (affichée aussi sur **/admin**, onglet « Mises à jour & serveur »).
3. Claude ouvre une page de **ton** serveur : tape ta **clé admin** et touche **Autoriser**. Claude ne voit jamais cette clé.
4. Ouvre une nouvelle conversation, active le connecteur et demande par exemple « résume l'état de Mon Brémus ».

| Outil | Ce qu'il fait |
|---|---|
| `resume`, `sante`, `alertes`, `statistiques` | état du serveur, problèmes, activité |
| `mise_a_jour`, `lancer_mise_a_jour`, `nouveautes` | version installée, installation de la dernière version, changements |
| `joueurs_en_ligne`, `ligues`, `journal`, `signalements` | qui joue, où en sont les ligues, tout ce qui s'est passé |
| `sauvegarder`, `redemarrer`, `maintenance`, `annonce` | actions sur le jeu |

**Sécurité :** il faut la clé admin pour se connecter (8 essais par quart d'heure). Aucun outil n'exécute de commande libre sur la machine, ne supprime un compte ni ne montre les mots de passe, les adresses IP ou les messages privés. Pour couper un accès : **/admin → Mises à jour & serveur → Couper l'accès**. Changer `ADMIN_KEY` coupe tous les accès d'un coup.

## 11. Dépannage

| Problème | Solution |
|---|---|
| `permission denied` avec docker | Déconnecte-toi et reconnecte-toi au serveur, pour que ton compte rejoigne le groupe `docker`. Le script utilise `sudo` en attendant. |
| La construction échoue | Regarde `installation.log` (`tail -n 40 installation.log`). Souvent, c'est le disque plein (`df -h`) ou une coupure réseau. Relance alors `bash installer-bremus.sh`. |
| « Le jeu ne répond pas » à la fin de l'installation | `bash scripts/bremus.sh logs`. Le message d'erreur du serveur dit quoi corriger dans `.env`. |
| `https://bremus…` affiche une **erreur 502 / 1033** | Le tunnel ou le proxy ne trouve pas le jeu. L'adresse à mettre dans Cloudflare ou dans ton proxy est écrite dans `INFOS-INSTALLATION.txt` (ligne « Accès »). Avec le tunnel de Mon Brémus, c'est `HTTP` + `bremus:3000`, et la ligne `bremus-tunnel` de `bash scripts/bremus.sh etat` doit être « Up ». |
| Le port 3000 est déjà utilisé par une autre appli | Rien à faire : l'installateur a choisi un autre port (`BREMUS_PORT` dans `.env`, rappelé dans `INFOS-INSTALLATION.txt`). |
| « Arrêt inattendu (ligne …) » | Relance avec `bash -x installer-bremus.sh 2> trace.txt`, puis regarde la fin : `tail -n 30 trace.txt`. ⚠️ Ce fichier peut contenir ta clé admin et ton jeton de tunnel : efface ces valeurs avant de l'envoyer à quelqu'un, et ne le publie jamais. |
| Erreur Cloudflare « tunnel inactif » | Jeton faux ou incomplet. Relance `BREMUS_TUNNEL_TOKEN=eyJ... bash installer-bremus.sh` avec le bon jeton. |
| L'appli dit « Serveur injoignable » | Teste `https://bremus.ton-domaine.fr/api/health` dans le navigateur du téléphone. Vérifie que l'adresse commence par `https://` (ou `http://` en local). |
| `adb devices` vide | Change de câble USB (certains ne font que la charge) et accepte la fenêtre sur le téléphone. |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | Désinstalle l'ancienne version : `adb uninstall com.lipmo.bremus`, puis réinstalle. |
| J'ai perdu la clé admin | `bash scripts/bremus.sh cle-admin` |
| Le serveur a redémarré, le jeu ne revient pas | `bash scripts/bremus.sh demarrer` |

Toujours bloqué ? Envoie la sortie de ces deux commandes à la personne qui t'aide. ⚠️ Ne publie jamais le fichier `.env`.

```bash
bash scripts/bremus.sh etat
```

```bash
docker compose logs --tail 50 bremus
```

---

## 12. Pour aller plus loin

**Sans domaine (réseau local uniquement).** Laisse vides l'adresse et le jeton pendant l'installation. Le jeu est alors sur `http://IP-DU-SERVEUR:3000`, accessible seulement sur ton Wi-Fi. Pour le passer sur Internet plus tard, fais l'étape 2, puis :

```bash
BREMUS_ADRESSE=https://bremus.ton-domaine.fr BREMUS_TUNNEL_TOKEN=eyJ... bash installer-bremus.sh
```

**Installation sans aucune question** (pour un script ou un VPS) :

```bash
BREMUS_OUI=1 BREMUS_ADRESSE=https://bremus.ton-domaine.fr BREMUS_TUNNEL_TOKEN=eyJ... BREMUS_DEMO=non bash installer-bremus.sh
```

| Variable | Rôle | Défaut |
|---|---|---|
| `BREMUS_DIR` | Dossier d'installation | `~/mon-bremus` |
| `BREMUS_BRANCHE` | Branche GitHub suivie | branche principale du projet |
| `BREMUS_ADRESSE` | Adresse publique | *(question)* |
| `BREMUS_CONTACT` | E-mail des pages légales | *(vide)* |
| `BREMUS_ACCES` | `tunnel` / `cloudflared` / `proxy` / `local` | *(question, choix détecté)* |
| `BREMUS_TUNNEL_TOKEN` | Jeton du tunnel Cloudflare (accès `tunnel`) | *(vide = pas de tunnel)* |
| `BREMUS_HTTPS` | Certificat Let's Encrypt avec nginx / Apache `oui` / `non` | `oui` |
| `BREMUS_DEMO` | Joueurs fictifs `oui` / `non` | `oui` |
| `BREMUS_MAJ_AUTO` | Mises à jour auto `oui` / `non` | `oui` |
| `BREMUS_OUI=1` | Répond « oui » / la valeur par défaut partout | — |

**Tout préparer sans lancer** (pour relire le `.env` avant) :

```bash
bash installer-bremus.sh --preparer-seulement
```

**Installation à la main, sans le script** : voir README §3.

**Les autres réglages de `.env`** sont commentés dans le fichier lui-même : calcul automatique des journées, TWA, fréquence des mises à jour…
