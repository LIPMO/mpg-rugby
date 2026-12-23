#!/usr/bin/env bash
# Mise à jour automatique du serveur Mon Brémus depuis GitHub.
#
#   bash scripts/maj-auto.sh              → met à jour maintenant si une nouvelle version existe
#   bash scripts/maj-auto.sh --installer  → vérifie toutes les 15 minutes (tâche cron)
#   bash scripts/maj-auto.sh --desinstaller
#   bash scripts/maj-auto.sh --si-demande → (cron, chaque minute) met à jour si l'appli l'a demandé
#   bash scripts/maj-auto.sh --forcer     → reconstruit même sans nouveauté
#
# Réglages (facultatifs, dans .env à côté de docker-compose.yml) :
#   MAJ_AUTO_MODE=branche   → suit chaque nouveau commit de la branche (par défaut)
#   MAJ_AUTO_MODE=release   → n'installe que les versions publiées (tags vX.Y.Z), plus prudent
#   MAJ_AUTO_BRANCHE=...    → branche suivie (par défaut : la branche actuelle)
#   MAJ_AUTO_MINUTES=15     → fréquence de vérification utilisée par --installer
#
# À chaque mise à jour : sauvegarde de la base (data/sauvegardes/), reconstruction de l'image,
# redémarrage, test de santé. Si le nouveau serveur ne répond pas, retour automatique à l'ancienne version.
set -euo pipefail

ROOT="${BREMUS_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
cd "$ROOT"
SELF="$ROOT/scripts/maj-auto.sh"
LOG="$ROOT/maj-auto.log"

envval() { [ -f .env ] && grep -E "^$1=" .env | tail -1 | cut -d= -f2- | tr -d '"' || true; }
MODE="${MAJ_AUTO_MODE:-$(envval MAJ_AUTO_MODE)}"; MODE="${MODE:-branche}"
MINUTES="${MAJ_AUTO_MINUTES:-$(envval MAJ_AUTO_MINUTES)}"; MINUTES="${MINUTES:-15}"
BRANCH="${MAJ_AUTO_BRANCHE:-$(envval MAJ_AUTO_BRANCHE)}"
BRANCH="${BRANCH:-$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo main)}"
[ "$BRANCH" = "HEAD" ] && BRANCH="$(git config --get bremus.branche || echo main)"
HOTE_SANTE="$(envval BREMUS_BIND)"; case "$HOTE_SANTE" in "" | 0.0.0.0) HOTE_SANTE=127.0.0.1 ;; esac
PORT_SANTE="$(envval BREMUS_PORT)"
HEALTH_URL="${HEALTH_URL:-http://$HOTE_SANTE:${PORT_SANTE:-3000}/api/health}"
KEEP_BACKUPS=10

log() { echo "[$(date '+%F %T')] $*"; }

# Fin du journal copiée dans les données du jeu : lisible depuis la page admin et le MCP.
publier_journal() {
  [ -f "$LOG" ] || return 0
  tail -n 60 "$LOG" | docker exec -i bremus sh -c 'cat > /data/maj-journal.txt' 2>/dev/null \
    || tail -n 60 "$LOG" > "$ROOT/data/maj-journal.txt" 2>/dev/null || true
}
# Témoin « mise à jour en cours » : affiché par la page admin, l'appli et le MCP jusqu'au résultat.
debut_maj() { docker exec bremus sh -c 'rm -f /data/maj-demandee; date -u +%Y-%m-%dT%H:%M:%SZ > /data/maj-en-cours' 2>/dev/null || rm -f "$ROOT/data/maj-demandee" 2>/dev/null || true; }
fin_maj() { docker exec bremus rm -f /data/maj-en-cours 2>/dev/null || rm -f "$ROOT/data/maj-en-cours" 2>/dev/null || true; publier_journal; }

case "${1:-}" in
  --installer)
    command -v crontab >/dev/null || { log "❌ cron n'est pas installé : sudo apt install -y cron   (puis relance --installer)"; exit 1; }
    command -v flock >/dev/null || { log "❌ flock manque : sudo apt install -y util-linux"; exit 1; }
    git config bremus.branche "$BRANCH"
    LINE="*/$MINUTES * * * * $SELF >> $LOG 2>&1 # mon-bremus-maj-auto"
    LINE2="* * * * * $SELF --si-demande >> $LOG 2>&1 # mon-bremus-maj-demande"
    ( crontab -l 2>/dev/null | grep -v 'mon-bremus-maj-' || true; echo "$LINE"; echo "$LINE2" ) | crontab -
    log "✅ Mise à jour auto installée : vérification toutes les $MINUTES min (mode $MODE, branche $BRANCH)."
    log "   Le bouton « Mettre à jour le serveur » de l'appli (mode développeur) est pris en compte en moins d'une minute."
    log "   Journal : $LOG"
    exit 0 ;;
  --si-demande)
    # Demande déposée par le bouton de l'appli (POST /api/admin/maj) : on met à jour et on écrit le résultat.
    [ -f "$ROOT/data/maj-demandee" ] || exit 0
    ecrire() {
      local m="[$(date '+%F %T')] $1"
      printf '%s\n' "$m" | docker exec -i bremus sh -c 'cat > /data/maj-dernier.txt' 2>/dev/null \
        || printf '%s\n' "$m" > "$ROOT/data/maj-dernier.txt" 2>/dev/null || true
    }
    debut_maj
    trap fin_maj EXIT
    log "📲 Mise à jour demandée (page admin, appli ou Claude)"
    if out="$(MAJ_DEMANDEE=1 bash "$SELF" 2>&1)"; then
      [ -n "$out" ] && echo "$out"
      case "$out" in
        *"✅"*) ecrire "✅ Serveur mis à jour : $(git describe --tags --always)" ;;
        *"déjà en cours"*) ecrire "⏳ Une mise à jour était déjà en cours" ;;
        *) ecrire "ℹ️ Déjà à jour : rien de nouveau sur GitHub" ;;
      esac
    else
      echo "$out"
      ecrire "❌ Échec : $(echo "$out" | grep '❌' | head -1 | sed 's/^\[[^]]*\] //') (voir maj-auto.log)"
    fi
    exit 0 ;;
  --desinstaller)
    ( crontab -l 2>/dev/null | grep -v 'mon-bremus-maj-' || true ) | crontab -
    log "🛑 Mise à jour auto désinstallée."
    exit 0 ;;
esac
FORCE=false; [ "${1:-}" = "--forcer" ] && FORCE=true

# Un seul passage à la fois
exec 9>"$ROOT/.maj-auto.lock"
flock -n 9 || { log "Une mise à jour est déjà en cours."; exit 0; }

# Profil du tunnel : seulement si un jeton est configuré, ou si le conteneur bremus-tunnel
# appartient à ce projet compose (un tunnel lancé à part, hors compose, n'est jamais touché).
PROFILE=()
PROJET="$(basename "$ROOT" | tr '[:upper:]' '[:lower:]')"
TUNNEL_PROJET="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' bremus-tunnel 2>/dev/null || true)"
if [ -n "$(envval CLOUDFLARE_TUNNEL_TOKEN)" ] || { [ -n "$TUNNEL_PROJET" ] && [ "$TUNNEL_PROJET" = "${COMPOSE_PROJECT_NAME:-$PROJET}" ]; }; then PROFILE=(--profile tunnel); fi

# 1) Y a-t-il du nouveau ?
if [ "$MODE" = "release" ]; then
  git fetch --quiet --tags --force origin
  TARGET="$(git tag -l 'v*' --sort=-v:refname | head -1)"
  [ -n "$TARGET" ] || { log "Aucune version publiée (tag v*) pour l'instant."; exit 0; }
  TARGET_SHA="$(git rev-list -n1 "$TARGET")"
else
  git fetch --quiet origin "$BRANCH"
  TARGET="origin/$BRANCH"
  TARGET_SHA="$(git rev-parse FETCH_HEAD)"
fi
PREV_SHA="$(git rev-parse HEAD)"
if [ "$PREV_SHA" = "$TARGET_SHA" ] && ! $FORCE; then exit 0; fi   # rien de neuf : on reste silencieux
# Version déjà essayée et en échec : on attend la suivante (ou --forcer)
if [ "$(cat "$ROOT/.maj-auto.echec" 2>/dev/null)" = "$TARGET_SHA" ] && ! $FORCE; then exit 0; fi

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  log "❌ Des fichiers du projet ont été modifiés à la main sur le serveur (git status) : mise à jour annulée."
  log "   Annule tes modifications (git checkout -- .) ou range-les avant (git stash)."
  exit 1
fi

if [ "$MODE" != "release" ] && ! git merge-base --is-ancestor HEAD "$TARGET_SHA"; then
  echo "$TARGET_SHA" > "$ROOT/.maj-auto.echec"
  log "❌ L'historique du serveur a divergé de GitHub (commit fait directement sur le serveur ?)."
  log "   Pour repartir de GitHub : git fetch origin && git reset --hard origin/$BRANCH"
  exit 1
fi

log "⬆️ Nouvelle version : $(git log -1 --format='%h %s' "$TARGET_SHA")"
[ -n "${MAJ_DEMANDEE:-}" ] || { debut_maj; trap fin_maj EXIT; }

# 2) Sauvegarde de la base (copie cohérente même serveur allumé)
mkdir -p data/sauvegardes 2>/dev/null || true
STAMP="$(date +%F_%H%M%S)-${PREV_SHA:0:7}"
if docker ps --format '{{.Names}}' | grep -qx bremus; then
  docker exec bremus node -e "require('node:fs').mkdirSync('/data/sauvegardes',{recursive:true}); new (require('node:sqlite').DatabaseSync)(process.env.DATABASE_PATH).exec(\"VACUUM INTO '/data/sauvegardes/avant-maj-$STAMP.db'\")" \
    && log "💾 Sauvegarde : data/sauvegardes/avant-maj-$STAMP.db" \
    || log "⚠️ Sauvegarde impossible, on continue quand même."
  # Ménage fait dans le conteneur : les fichiers de data/ appartiennent à root.
  docker exec bremus sh -c "ls -1t /data/sauvegardes/avant-maj-*.db 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f" || true
  # Sauvegardes manuelles de plus de 6 mois : effacées (engagement de la politique de confidentialité).
  docker exec bremus sh -c "find /data/sauvegardes -name 'manuelle-*.db' -mtime +180 -delete" 2>/dev/null || true
fi

deploy() {
  export BREMUS_VERSION BREMUS_COMMIT
  BREMUS_VERSION="$(git describe --tags --always 2>/dev/null || git rev-parse --short HEAD)"
  BREMUS_COMMIT="$(git rev-parse HEAD)"
  local out
  if ! out="$(docker compose "${PROFILE[@]}" build --quiet bremus 2>&1)"; then
    log "❌ Échec de la construction de l'image :"; echo "$out" | tail -20; return 1
  fi
  if ! out="$(docker compose "${PROFILE[@]}" up -d --quiet-pull 2>&1)"; then
    log "❌ Échec du redémarrage :"; echo "$out" | tail -20; return 1
  fi
  sleep 3   # laisse l'ancien conteneur s'arrêter avant de tester la santé du nouveau
}
healthy() {
  for _ in $(seq 1 30); do
    curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null 2>&1 && return 0
    sleep 3
  done
  return 1
}
checkout() { if [ "$MODE" = "release" ]; then git checkout --quiet --detach "$1"; else git merge --quiet --ff-only "$1"; fi; }

# 3) Mise à jour du code, reconstruction, redémarrage
if ! checkout "$TARGET_SHA"; then
  log "❌ Impossible d'avancer sur $TARGET (historique divergent ?). Rien n'a été changé."
  exit 1
fi
if deploy && healthy; then
  log "✅ Serveur à jour ($(git describe --tags --always)) et en bonne santé."
  rm -f "$ROOT/.maj-auto.echec"
  docker image prune -f >/dev/null 2>&1 || true
  exit 0
fi

# 4) Échec : retour à la version précédente
log "❌ Le nouveau serveur ne répond pas. Ses dernières lignes de journal :"
docker logs --tail 15 bremus 2>&1 | grep -v '^    at ' || true
echo "$TARGET_SHA" > "$ROOT/.maj-auto.echec"
log "↩️ Retour à la version précédente (${PREV_SHA:0:7}). Cette version ne sera pas réessayée (sauf --forcer)."
if [ "$MODE" = "release" ]; then git checkout --quiet --detach "$PREV_SHA"; else git reset --quiet --hard "$PREV_SHA"; fi
if deploy && healthy; then log "↩️ Ancienne version restaurée. Regarde le journal pour comprendre l'erreur."; else log "🆘 L'ancienne version ne démarre pas non plus : docker compose logs bremus"; fi
exit 1
