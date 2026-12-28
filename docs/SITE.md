# Site de présentation — conventions

Le serveur de jeu sert aussi le site public. Le jeu (appli web) est sous `/jouer/`, l'administration sous `/admin`.

## Où sont les fichiers

| Quoi | Où |
|---|---|
| Une page du site | `server/public/site/pages/<slug>.html` (un « fragment », voir plus bas) |
| Styles communs | `server/public/site/style.css` (servi sous `/site/style.css`) |
| Images | `server/public/site/img/` (servies sous `/site/img/...`) |
| Gabarit (en-tête, menu, pied de page, balises SEO) | `server/src/site.ts` |

## Adresses des pages

| Adresse | Fichier | Contenu |
|---|---|---|
| `/` | `accueil.html` | Page de présentation |
| `/regles` | `regles.html` | Règles complètes |
| `/faq` | `faq.html` | Questions fréquentes |
| `/installer` | `installer.html` | Installer et jouer (Google Play si l'appli y est, APK, PC/navigateur, iPhone via navigateur) |
| `/a-propos` | `a-propos.html` | Le projet, l'esprit, l'auto-hébergement, code ouvert |
| `/mentions-legales` | `mentions-legales.html` | Mentions légales (LCEN) |
| `/cgu` | `cgu.html` | Conditions générales d'utilisation |
| `/confidentialite` | `confidentialite.html` | Politique de confidentialité (RGPD) |
| `/cookies` | `cookies.html` | Cookies et stockage local |
| `/suppression-compte` | `suppression-compte.html` | Supprimer son compte et ses données |
| `/credits-photos` | `credits-photos.html` | Auteurs et licences des photos |
| (toute adresse inconnue) | `404.html` | Page introuvable |

Anciennes adresses redirigées (301) : `/legal/terms.html` → `/cgu`, `/legal/privacy.html` → `/confidentialite`, `/legal/delete-account.html` → `/suppression-compte`.

## Format d'un fragment de page

```html
<!--
titre: Règles du jeu — Mon Brémus
description: Phrase de 140 à 160 caractères pour Google, unique pour chaque page.
-->
<section class="page-titre">
  <div class="conteneur">
    <nav class="fil" aria-label="Fil d'Ariane"><a href="/">Accueil</a> › Règles</nav>
    <h1>Règles du jeu</h1>
    <p>Sous-titre.</p>
  </div>
</section>
<div class="conteneur">…</div>
```

- Le commentaire de tête est obligatoire (`titre:` et `description:`). Facultatif : `image:` (chemin d'une image de partage), `robots: noindex`.
- Le fragment ne contient **ni** `<html>`, `<head>`, `<body>`, **ni** en-tête ou pied de page : le gabarit les ajoute, et met le fragment dans `<main id="contenu">`.
- **Un seul `<h1>` par page.** Titres dans l'ordre (h2 puis h3).
- Données structurées : un bloc `<script type="application/ld+json">…</script>` est autorisé dans le fragment. Celles de la FAQ sont **générées par le serveur** à partir des `<details>` : ne les écris pas à la main.
- Pas de JavaScript (sauf JSON-LD), pas de police, d'image ou de script chargés depuis un autre site, pas de traceur.
- Un petit bloc `<style>` propre à la page est toléré ; utiliser d'abord les classes ci-dessous.
- Liens internes sans `.html` : `/regles`, `/cgu`, `/jouer/`…
- Texte en français, tutoiement côté joueur (ton convivial « club amateur / troisième mi-temps ») ; pages légales au vouvoiement et sobres.

## Variables (remplacées par le serveur)

| Variable | Valeur |
|---|---|
| `{{SITE_URL}}` | Adresse publique, sans `/` final (ex. `https://bremus.mondomaine.fr`) |
| `{{APP_URL}}` | `/jouer/` |
| `{{APK_URL}}` / `{{APK_NOM}}` | Fichier APK de la dernière version publiée sur GitHub, et son nom (à défaut : la page des versions) |
| `{{TWA_URL}}` / `{{TWA_NOM}}` | Pareil pour l'appli légère (TWA), quand elle est jointe à la version |
| `{{VERSIONS_URL}}` | Page des versions sur GitHub |
| `{{PLAY_URL}}` | Page de l'appli sur Google Play (vide tant qu'elle n'y est pas) |
| `{{DEPOT_URL}}` | Dépôt du code source |
| `{{CONTACT_EMAIL}}` | Adresse de contact |
| `{{EDITEUR_NOM}}` | Nom de l'éditeur (personne qui héberge le jeu) |
| `{{EDITEUR_ADRESSE}}` | Adresse postale de l'éditeur (ou mention de dispense) |
| `{{HEBERGEUR}}` | Hébergeur (nom, adresse, téléphone) |
| `{{DATE_MAJ}}` | Date de dernière mise à jour des pages légales : à changer dans `DATE_MAJ_LEGAL` (`server/src/site.ts`) à chaque modification de ces pages |
| `{{VERSION}}` | Version du serveur |
| `{{ANNEE}}` | Année en cours |

Passages conditionnels : `{{#PLAY}}…{{/PLAY}}` s'affiche seulement si l'appli est sur Google Play, `{{^PLAY}}…{{/PLAY}}` seulement si elle n'y est pas. Pareil avec `TWA` (appli légère publiée) et `A_COMPLETER` (mentions légales incomplètes). Le serveur vérifie ces liens tout seul, toutes les heures.

## Classes CSS disponibles (`style.css`)

- Mise en page : `conteneur`, `etroit`, `section`, `section-alt`, `centre`, `grille grille-2|grille-3|grille-4`, `mise-en-page` (sommaire à gauche + texte), `sommaire`, `prose`, `page-titre`, `fil`, `mise-a-jour`.
- Texte : `sur-titre`, `intro`, `doux`, `petit`.
- Composants : `carte`, `carte-lien`, `icone` (emoji), `badge`, `badge-vert|badge-or|badge-rouge`, `btn btn-primaire|btn-secondaire|btn-vert|btn-petit`, `boutons` (rangée de boutons), `etapes` (liste `<ol>` numérotée), `encadre`, `encadre-vert|encadre-alerte|encadre-or`, `tableau` (dans un `div.tableau-defile`), `faq` (`<details><summary>…</summary><div>…</div></details>`), `captures` (galerie `<figure><img><figcaption>`), `chiffres` / `chiffre` (`<strong>` + `<span>`), `appel` (bandeau final), `heros`, `heros-grille`, `heros-visuel`.

## Images disponibles (`/site/img/`)

- `logo.png` (512 × 512), `logo-192.png`, `icone-180.png`, `favicon-32.png`, `favicon.ico`
- `partage.jpg` : image de partage 1200 × 630 (réseaux sociaux)
- Captures (WebP, 520 × 1125 ; `compo` 520 × 1313 ; `pc-feuille-de-match` 1200 × 750) :
  `bienvenue`, `assistant-serveur`, `connexion`, `accueil`, `mes-ligues`, `classement`, `compo`, `matchs`,
  `feuille-de-match`, `mercato`, `invitation`, `reglages`, `comptoir`, `stats`, `fiche-joueur`, `bar`, `duel`, `jouer`,
  `pronos`, `top14`, `pc-feuille-de-match` → `/site/img/captures/<nom>.webp`. Toujours mettre `width`, `height`, `alt` et `loading="lazy"` (sauf image du haut de page).

## Faits sur le jeu (à respecter partout)

- **Gratuit**, sans argent réel, sans pari, sans publicité, sans achat intégré. Pas un jeu d'argent.
- Ligues **privées** entre amis, jusqu'à **8 managers**, rejointes avec un **code d'invitation**. Des **bots** complètent le tableau ; le président peut aussi **ouvrir** sa ligue à tous.
- Comptes avec **nom d'utilisateur + mot de passe uniquement** (pas d'e-mail). Mot de passe oublié : on demande à l'administrateur du serveur, qui donne un mot de passe provisoire à changer.
- **Auto-hébergé** : chaque instance est installée par une personne sur son propre serveur (souvent derrière un tunnel Cloudflare). L'éditeur est cette personne. Code source ouvert sur GitHub.
- Plateformes : **Android** (APK installé à la main, par ADB ou téléchargement ; ou appli « TWA » = le site en plein écran), **PC/navigateur** (installable en appli, PWA). **Pas d'appli iOS** : sur iPhone on joue dans Safari (et « Sur l'écran d'accueil »).
- Notifications locales sur le téléphone (aucun service Google/Firebase), et centre de notifications 🔔 dans le jeu (gardées 180 jours).
- Pas de cookie : seul le **stockage local** de l'appareil garde l'adresse du serveur, le jeton de connexion, les préférences et une **copie hors ligne** des derniers écrans, effacée à la déconnexion.
- Données stockées : nom d'utilisateur, empreinte du mot de passe (scrypt), ligues, équipes, enchères, compositions, pronos, duels express, scores aux jeux, messages (Comptoir, Bar, privés), potes, notifications, rapports de plantage (sans adresse IP), journaux techniques (adresse IP pour la limitation anti-abus).
- **Indépendant** de la LNR, de la FFR, du Top 14 et des clubs : aucun partenariat, aucun logo officiel. Les noms des joueurs sont des faits publics ; les notes sont **estimées par le jeu** à partir du vrai score et des vrais essais, ou saisies par l'administrateur : toujours le dire.
- Règles : voir `README.md` §7 et `server/src/rules/` (barème, cartes bonus, essais virtuels, remplacements).
