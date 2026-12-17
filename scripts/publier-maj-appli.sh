#!/usr/bin/env bash
# Publie l'interface actuelle de l'appli Android comme mise à jour à distance.
# Les téléphones la téléchargent au prochain lancement, sans passer par le Play Store.
#
#   bash scripts/publier-maj-appli.sh [dossier]      (défaut : data/updates du serveur Docker)
#
# Variables : BREMUS_APP_URL (serveur intégré à l'appli, défaut https://bremus.online), BREMUS_MAJ_NOM.
# Normalement inutile : chaque mise à jour du serveur (Docker) publie déjà la nouvelle interface.
set -euo pipefail

RACINE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SORTIE="${1:-$RACINE/data/updates}"
URL="${BREMUS_APP_URL:-https://bremus.online}"
NOM="${BREMUS_MAJ_NOM:-$(date -u +%Y%m%d-%H%M%S)}"

cd "$RACINE/mobile"
[ -d node_modules ] || npm ci --no-audit --no-fund

RUNTIME="$(EXPO_PUBLIC_API_URL="$URL" npx expo config --type public --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const c=JSON.parse(s);const r=c.runtimeVersion;if(typeof r!=="string"){console.error("runtimeVersion doit être une chaîne fixe");process.exit(1)}process.stdout.write(r)})')"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

EXPO_PUBLIC_API_URL="$URL" npx expo export --platform android --output-dir "$TMP/export" >/dev/null
EXPO_PUBLIC_API_URL="$URL" npx expo config --type public --json > "$TMP/export/expoConfig.json"
rm -f "$TMP/export/offline.html" "$TMP/export/sw.js" "$TMP/export/manifest.webmanifest"

DEST="$SORTIE/$RUNTIME/$NOM"
mkdir -p "$SORTIE/$RUNTIME"
rm -rf "$DEST.tmp"
cp -r "$TMP/export" "$DEST.tmp"
touch "$DEST.tmp/metadata.json"
mv "$DEST.tmp" "$DEST"
echo "✅ Mise à jour publiée : runtime $RUNTIME → $DEST"
