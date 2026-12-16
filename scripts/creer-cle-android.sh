#!/usr/bin/env bash
# Crée ta clé d'importation Android (« upload key ») pour publier Mon Brémus sur le Google Play Store,
# puis l'ajoute (si tu le veux) aux secrets GitHub du dépôt pour que l'AAB soit compilé automatiquement.
#
#   bash scripts/creer-cle-android.sh
#
# Besoin de : keytool (fourni avec Java) OU Docker. gh (GitHub CLI) est facultatif.
# ⚠️ GARDE PRÉCIEUSEMENT le fichier .keystore et son mot de passe (clé USB, gestionnaire de mots de passe…).
#    Ne le mets JAMAIS dans le dépôt Git (le .gitignore l'exclut déjà).
set -euo pipefail

OUT_DIR="${OUT_DIR:-cle-android}"
ALIAS="upload"
KEYSTORE="$OUT_DIR/mon-bremus-upload.keystore"

mkdir -p "$OUT_DIR"
if [ -e "$KEYSTORE" ]; then
  echo "❌ $KEYSTORE existe déjà. Ne recrée pas ta clé : Google n'accepte que celle déjà enregistrée."
  exit 1
fi

echo "🔐 Choisis un mot de passe pour la clé (au moins 8 caractères, note-le bien !)"
read -rsp "Mot de passe : " PASS; echo
read -rsp "Confirme     : " PASS2; echo
[ "$PASS" = "$PASS2" ] || { echo "❌ Les mots de passe ne correspondent pas."; exit 1; }
[ "${#PASS}" -ge 8 ] || { echo "❌ 8 caractères minimum."; exit 1; }

ARGS=(-genkeypair -v -storetype PKCS12 -keyalg RSA -keysize 4096 -validity 10000
      -alias "$ALIAS" -dname "CN=Mon Bremus, O=Mon Bremus, C=FR")

if command -v keytool >/dev/null 2>&1; then
  keytool "${ARGS[@]}" -keystore "$KEYSTORE" -storepass "$PASS" -keypass "$PASS"
elif command -v docker >/dev/null 2>&1; then
  echo "ℹ️ keytool introuvable : utilisation de Docker (image eclipse-temurin)…"
  docker run --rm -v "$(cd "$OUT_DIR" && pwd)":/out -e P="$PASS" eclipse-temurin:17-jdk \
    sh -c "keytool $(printf '%q ' "${ARGS[@]}") -keystore /out/mon-bremus-upload.keystore -storepass \"\$P\" -keypass \"\$P\" && chown $(id -u):$(id -g) /out/mon-bremus-upload.keystore"
else
  echo "❌ Il faut Java (keytool) ou Docker. Sur Debian/Ubuntu : sudo apt install -y openjdk-17-jre-headless"
  exit 1
fi

base64 -w0 "$KEYSTORE" > "$KEYSTORE.base64.txt" 2>/dev/null || base64 "$KEYSTORE" | tr -d '\n' > "$KEYSTORE.base64.txt"
chmod 600 "$KEYSTORE" "$KEYSTORE.base64.txt"

echo
echo "✅ Clé créée : $KEYSTORE"
echo
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  read -rp "Ajouter automatiquement les 4 secrets au dépôt GitHub avec gh ? [o/N] " OK
  if [[ "$OK" =~ ^[oOyY]$ ]]; then
    gh secret set ANDROID_KEYSTORE_BASE64 < "$KEYSTORE.base64.txt"
    printf '%s' "$PASS" | gh secret set ANDROID_KEYSTORE_PASSWORD
    printf '%s' "$ALIAS" | gh secret set ANDROID_KEY_ALIAS
    printf '%s' "$PASS" | gh secret set ANDROID_KEY_PASSWORD
    echo "✅ Secrets ajoutés. Relance le workflow « APK Android » : la Release contiendra aussi le .aab."
    exit 0
  fi
fi
cat <<MSG
Ajoute maintenant ces 4 secrets sur GitHub :
  Dépôt → Settings → Secrets and variables → Actions → « New repository secret »

  ANDROID_KEYSTORE_BASE64   = tout le contenu du fichier $KEYSTORE.base64.txt
  ANDROID_KEYSTORE_PASSWORD = ton mot de passe
  ANDROID_KEY_ALIAS         = $ALIAS
  ANDROID_KEY_PASSWORD      = ton mot de passe (le même)

Puis relance le workflow « APK Android » : la Release contiendra aussi mon-bremus-<version>.aab.
MSG
