#!/usr/bin/env bash
# Mon Brémus — commandes de gestion du serveur (à lancer dans le dossier du jeu).
#   bash scripts/bremus.sh <commande>
# Commandes :
#   etat          état des conteneurs + version + santé
#   logs          journal du jeu en direct (Ctrl+C pour quitter)
#   redemarrer    redémarre le jeu (et le tunnel)
#   arreter       arrête tout
#   demarrer      démarre tout
#   maj           met à jour tout de suite depuis GitHub (sauvegarde + retour arrière auto)
#   sauvegarde    copie la base dans data/sauvegardes/
#   restaurer F   remet la sauvegarde F (le jeu est arrêté pendant l'opération)
#   apk F         propose l'APK F au téléchargement sur le site (ex. mon-bremus-1.1.0.apk)
#   cle-admin     affiche la clé de la page /admin
#   infos         affiche les adresses et la clé (INFOS-INSTALLATION.txt)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

envval() { grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2- | sed -E 's/^"(.*)"$/\1/' || true; }
PROFILE=(); [ -n "$(envval CLOUDFLARE_TUNNEL_TOKEN)" ] && PROFILE=(--profile tunnel)
SUDO=""; [ "$(id -u)" -eq 0 ] || SUDO="sudo"
if docker info >/dev/null 2>&1; then DOCKER=(docker); else DOCKER=($SUDO docker); fi
dc() { "${DOCKER[@]}" compose "${PROFILE[@]}" "$@"; }
HOTE="$(envval BREMUS_BIND)"; case "$HOTE" in "" | 0.0.0.0) HOTE=127.0.0.1 ;; esac
SANTE="http://$HOTE:$(envval BREMUS_PORT | grep . || echo 3000)/api/health"

sauvegarde() {
  local f="sauvegardes/manuelle-$(date +%Y%m%d-%H%M%S).db"
  "${DOCKER[@]}" exec bremus node -e "require('node:fs').mkdirSync('/data/sauvegardes',{recursive:true}); new (require('node:sqlite').DatabaseSync)('/data/bremus.db').exec(\"VACUUM INTO '/data/$f'\")"
  echo "✔ Sauvegarde : data/$f"
  # Photos des joueurs (data/photos) : archive à côté de la base
  if "${DOCKER[@]}" exec bremus sh -c '[ -n "$(ls -A /data/photos 2>/dev/null)" ]'; then
    local p="${f%.db}-photos.tar.gz"
    "${DOCKER[@]}" exec bremus tar czf "/data/$p" -C /data photos && echo "✔ Photos : data/$p"
  fi
}

case "${1:-aide}" in
  etat)
    dc ps
    echo
    echo "Santé : $(curl -fsS --max-time 5 "$SANTE" 2>/dev/null || echo '❌ le jeu ne répond pas (bash scripts/bremus.sh logs)')"
    echo "Code  : $(git rev-parse --short HEAD) ($(git log -1 --format=%cd --date=format:'%d/%m/%Y %H:%M'))"
    crontab -l 2>/dev/null | grep -q mon-bremus-maj-auto && echo "Mises à jour automatiques : ✔ activées" || echo "Mises à jour automatiques : désactivées (bash scripts/maj-auto.sh --installer)"
    ;;
  logs) dc logs -f --tail 100 bremus ;;
  redemarrer) dc up -d --force-recreate && echo "✔ Redémarré (réglages du .env relus)" ;;
  arreter) dc down && echo "✔ Arrêté" ;;
  demarrer) BREMUS_VERSION="$(git describe --tags --always)" BREMUS_COMMIT="$(git rev-parse HEAD)" dc up -d --build && echo "✔ Démarré" ;;
  maj) bash scripts/maj-auto.sh --forcer ;;
  sauvegarde) sauvegarde ;;
  restaurer)
    f="${2:-}"
    [ -n "$f" ] && [ -f "$f" ] || { echo "Usage : bash scripts/bremus.sh restaurer data/sauvegardes/xxx.db"; ls -1t data/sauvegardes 2>/dev/null | head -10 | sed 's#^#  data/sauvegardes/#'; exit 1; }
    sauvegarde
    dc stop bremus
    $SUDO cp "$f" data/bremus.db && $SUDO rm -f data/bremus.db-wal data/bremus.db-shm
    dc up -d && echo "✔ Sauvegarde $f restaurée"
    ;;
  apk)
    f="${2:-}"
    [ -f "$f" ] && [[ "$(basename "$f")" =~ ^mon-bremus-[0-9]+\.[0-9]+\.[0-9]+\.apk$ ]] || { echo "Usage : bash scripts/bremus.sh apk mon-bremus-1.1.0.apk"; exit 1; }
    "${DOCKER[@]}" exec bremus mkdir -p /data/apk
    "${DOCKER[@]}" cp "$f" "bremus:/data/apk/$(basename "$f")" && echo "✔ $(basename "$f") est proposé au téléchargement sur $(envval PUBLIC_URL)/installer"
    ;;
  cle-admin) echo "Clé admin : $(envval ADMIN_KEY)" ;;
  infos) cat INFOS-INSTALLATION.txt 2>/dev/null || echo "Pas de fichier INFOS-INSTALLATION.txt (relance scripts/installer-serveur.sh)." ;;
  aide | -h | --help | *) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//' ;;
esac
