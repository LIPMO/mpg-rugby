#!/usr/bin/env bash
# Mon Brémus — installe le serveur depuis ce dossier (dépôt déjà téléchargé) :
#   bash installer.sh            installation guidée
#   bash installer.sh --aide     toutes les options
# Détecte ce qui tourne déjà sur le serveur (tunnel Cloudflare, nginx, Caddy, Apache…)
# et y branche le jeu. Le tuto complet : docs/TUTO-SERVEUR.md
exec bash "$(dirname "${BASH_SOURCE[0]}")/scripts/installer-serveur.sh" "$@"
