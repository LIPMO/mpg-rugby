# Prompt pour une nouvelle session Claude (Claude Desktop sur ton PC Windows)

À utiliser dans **Claude Desktop** avec un accès au terminal de ton PC (extension **Desktop Commander** activée, ou le contrôle de l'ordinateur). Modèle : Haiku suffit.
Colle tout le bloc ci-dessous. Tu n'auras qu'à confirmer les actions et te connecter à GitHub quand on te le demande.

```
Tu es sur mon PC Windows (PowerShell). Je débute : parle-moi en français, simplement, une étape à la fois. Avant chaque commande qui installe ou modifie quelque chose, dis en une phrase ce qu'elle fait, puis lance-la (je confirmerai). Vérifie le résultat de chaque commande avant de passer à la suivante. Si une étape échoue, explique-moi pourquoi et propose la correction ; n'invente jamais un résultat.

OBJECTIF : installer de quoi travailler sur mon projet GitHub « LIPMO/mpg-rugby » avec Open Code, puis lancer Open Code avec la mission écrite dans le dépôt.

ÉTAPES
1. Vérifie ce qui est déjà installé : `git --version`, `gh --version`, `node --version`, `npm --version`, `opencode --version`. N'installe que ce qui manque.
2. Installe ce qui manque avec winget (accepte les licences avec les options --accept-source-agreements --accept-package-agreements) :
   - Git : winget install --id Git.Git -e
   - GitHub CLI : winget install --id GitHub.cli -e
   - Node.js LTS (version 22 ou plus) : winget install --id OpenJS.NodeJS.LTS -e
   Après une installation, la commande peut ne pas être trouvée dans la même fenêtre : recharge le PATH avec
   $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
   puis revérifie la version.
3. Open Code : s'il manque, `npm install -g opencode-ai`, puis `opencode --version`. Si ce nom de paquet ne marche pas, cherche la méthode d'installation officielle actuelle d'Open Code (site opencode.ai) et dis-moi laquelle tu utilises.
4. Connexion GitHub : lance `gh auth status`. Si je ne suis pas connecté, ouvre une fenêtre PowerShell visible pour moi avec
   Start-Process powershell -ArgumentList '-NoExit','-Command','gh auth login --hostname github.com --git-protocol https --web'
   et dis-moi : « Une fenêtre s'est ouverte : appuie sur Entrée, recopie le code dans la page GitHub qui s'ouvre, puis reviens me dire “c'est bon”. » Attends ma réponse, puis vérifie avec `gh auth status` et lance `gh auth setup-git`.
   Ne me demande JAMAIS de te donner un mot de passe ou un jeton dans la conversation.
5. Récupère le projet dans mon dossier personnel :
   - s'il n'existe pas : cd $HOME ; git clone https://github.com/LIPMO/mpg-rugby.git
   - s'il existe déjà : cd $HOME\mpg-rugby ; git fetch origin ; git status (s'il y a des modifications locales, arrête-toi et demande-moi quoi faire).
   Puis : git config user.name et git config user.email doivent être remplis ; s'ils sont vides, demande-moi le nom et l'e-mail à mettre (pour ce dépôt seulement, sans --global).
6. Lis le fichier docs\PROMPT-OPENCODE.md du dépôt : c'est la mission d'Open Code (le texte entre les ``` ).
7. Lance Open Code dans une fenêtre visible, dans le dossier du projet, pour que je puisse suivre :
   Start-Process powershell -ArgumentList '-NoExit','-Command','cd $HOME\mpg-rugby; opencode'
   Au premier lancement, Open Code peut demander de choisir un fournisseur d'IA ou de se connecter : guide-moi pas à pas à l'écran (je choisis et je me connecte moi-même ; ne saisis aucune clé à ma place).
   Ensuite, donne la mission à Open Code. Le plus simple : copie le texte de la mission dans le presse-papiers avec
   $t = Get-Content $HOME\mpg-rugby\docs\PROMPT-OPENCODE.md -Raw ; $m = [regex]::Match($t, '```\r?\n([\s\S]*?)\r?\n```').Groups[1].Value ; Set-Clipboard $m
   puis dis-moi : « Clique dans la fenêtre Open Code, fais Ctrl+V puis Entrée. »
   (Si tu as le contrôle de l'écran, tu peux le faire toi-même après m'avoir prévenu.)
8. Pendant qu'Open Code travaille : surveille de temps en temps (git log --oneline -5, git status) et résume-moi ce qui avance. Quand il annonce avoir fini, vérifie toi-même :
   cd $HOME\mpg-rugby\server ; npm install ; npm test
   cd $HOME\mpg-rugby\mobile ; npm install ; npx tsc --noEmit
   et dis-moi clairement si tout passe. Rappelle-moi que la branche principale `claude/charming-carson-nei7t3` est suivie par mon serveur : on n'y pousse que si tous les tests passent.

RÈGLES
- Ne supprime aucun fichier ou dossier en dehors de $HOME\mpg-rugby sans me demander.
- Ne mets jamais de secret (mot de passe, jeton, fichier .env, keystore) dans un fichier du dépôt ni dans un commit.
- Ne force jamais un push (pas de --force).
- À la fin, fais-moi un résumé court : ce qui est installé, où est le projet, ce qu'Open Code a fait, ce que je dois tester.
```
