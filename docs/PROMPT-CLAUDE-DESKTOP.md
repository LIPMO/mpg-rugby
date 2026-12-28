# Prompt pour publier avec Claude Desktop

Ce prompt sert à faire faire les clics de la Play Console par **Claude Desktop**, avec l'extension **Claude in Chrome** ou le **contrôle de l'ordinateur** (computer use) activé. Claude remplit les formulaires et envoie les fichiers. **Toi**, tu gardes la main sur ce que Google réserve au propriétaire du compte : le paiement, la pièce d'identité, les mots de passe et les validations finales.

## Avant de lancer (5 min)

1. **Connecte-toi** dans Chrome à la Play Console (https://play.google.com/console) avec ton compte Google. Si tu n'as pas encore de compte développeur, crée-le toi-même jusqu'au paiement (étape 4 de [PUBLIER-PLAY-STORE.md](PUBLIER-PLAY-STORE.md)).
2. **Crée un dossier** `Mon-Bremus-PlayStore` sur ton PC, et mets-y :
   - le fichier `mon-bremus-1.1.0.aab` ;
   - le dossier `docs/play-store/` du dépôt : sur GitHub, **Code → Download ZIP**, puis copie `docs/play-store/` (icône, bannière, captures, FICHE.md).
3. **Crée le compte de test** `google-test` dans l'appli et lance une **partie express** avec lui (étape 6 du guide).
4. Remplace les 3 valeurs entre `<< >>` dans le prompt ci-dessous, puis colle-le dans Claude Desktop.

## Le prompt à copier

```text
Tu vas m'aider à publier mon jeu Android « Mon Brémus » sur le Google Play Store, en pilotant mon navigateur Chrome (Claude in Chrome) ou mon ordinateur (computer use). Je suis débutant : explique en une phrase simple ce que tu fais à chaque étape.

INFOS
- Dépôt GitHub (public) : https://github.com/LIPMO/mpg-rugby (branche claude/charming-carson-nei7t3)
- Guide de référence à lire en premier : https://github.com/LIPMO/mpg-rugby/blob/claude/charming-carson-nei7t3/docs/PUBLIER-PLAY-STORE.md
- Textes et réponses à recopier : https://github.com/LIPMO/mpg-rugby/blob/claude/charming-carson-nei7t3/docs/play-store/FICHE.md
- Adresse de mon serveur : https://bremus.online
- Adresse e-mail de contact à afficher sur le Store : <<contact@mon-domaine.fr>>
- Compte de test pour Google : nom d'utilisateur google-test, mot de passe <<MOT-DE-PASSE-DU-COMPTE-TEST>>
- Dossier local avec l'AAB, l'icône, la bannière, les 8 captures et FICHE.md : <<C:\chemin\vers\Mon-Bremus-PlayStore>>
- Identifiant du paquet : com.lipmo.bremus

CE QUE TU FAIS
1. Lis le guide et FICHE.md.
2. Ouvre mon adresse de serveur + /confidentialite, /cgu et /suppression-compte, et vérifie que les pages s'affichent sans « à compléter ». Si ce n'est pas le cas, arrête-toi et dis-moi quoi corriger.
3. Dans la Play Console, l'application existe déjà (com.lipmo.bremus) : ouvre-la et regarde ce qui est déjà rempli. Ne recrée rien, garde la signature d'application par Google Play.
4. Remplis toutes les sections de « Configurer votre application » avec les réponses de FICHE.md : règles de confidentialité, accès à l'application (compte de test), annonces, classification du contenu, public cible, sécurité des données, suppression de compte, déclarations gouvernementales, financières, santé et actualités, catégorie et coordonnées.
5. Remplis la fiche principale du Store : nom, description courte, description complète, icône, bannière et les 8 captures « Téléphone » dans l'ordre 1 → 8. Remplace les anciennes images et les anciens textes. Laisse vides les captures pour tablette, Chromebook et appareils pliables.
6. Tests internes : crée une version avec le fichier mon-bremus-1.1.0.aab du dossier (versionCode 6), avec les notes de version de FICHE.md. Crée la liste de testeurs avec les adresses que je te donnerai.
7. Ensuite, prépare le test fermé (piste Alpha, pays : France), avec les testeurs que je te donnerai.

RÈGLES
- Ne saisis JAMAIS de mot de passe de compte Google, de numéro de carte, de code de vérification, ni de pièce d'identité : si une page en demande, arrête-toi et laisse-moi faire.
- Ne touche jamais à la clé de signature (.keystore) ni aux secrets GitHub.
- Avant chaque bouton qui engage quelque chose (Enregistrer une déclaration, Publier, Envoyer pour examen, Démarrer le déploiement, accepter des conditions), montre-moi ce que tu vas valider et attends que je réponde « oui ».
- Si une question de Google n'est pas couverte par FICHE.md, ne devine pas : pose-la-moi.
- Ne modifie rien d'autre dans mon compte Google ou dans la Play Console.
- À la fin, fais-moi la liste de ce qui est fait, de ce qui reste à faire, et du lien d'inscription des testeurs.
```

## Après

- Envoie le lien d'inscription à tes testeurs (il en faut **12** pour le test fermé, pendant **14 jours**).
- Au bout de 14 jours, relance Claude Desktop avec : « Aide-moi à demander l'accès à la production pour Mon Brémus dans la Play Console, puis à créer la version de production avec le dernier .aab. Mêmes règles qu'avant : tu t'arrêtes avant chaque validation. »
