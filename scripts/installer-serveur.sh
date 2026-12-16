#!/usr/bin/env bash
# ============================================================================
#  Mon Brémus — installation complète du serveur en une commande
#
#  Sur ton serveur Linux (Ubuntu / Debian / Raspberry Pi OS), lance :
#
#    curl -fsSL https://raw.githubusercontent.com/LIPMO/mpg-rugby/claude/charming-carson-nei7t3/scripts/installer-serveur.sh -o installer-bremus.sh
#    bash installer-bremus.sh
#
#  Le script :
#    1. installe ce qui manque (git, curl, openssl, cron, Docker) ;
#    2. télécharge le jeu dans ~/mon-bremus (ou met à jour s'il y est déjà) ;
#    3. crée le fichier .env (secrets générés automatiquement, questions simples) ;
#    4. construit et lance le jeu (+ le tunnel Cloudflare si tu donnes son jeton) ;
#    5. active les mises à jour automatiques depuis GitHub (si tu le veux) ;
#    6. affiche (et enregistre dans INFOS-INSTALLATION.txt) l'adresse et la clé admin.
#
#  On peut le relancer sans risque : il garde ton .env et tes données.
#
#  Options :
#    --preparer-seulement   tout préparer (.env…) sans construire ni lancer le jeu
#    --aide                 afficher cette aide
#
#  Sans questions (installation automatisée) : passe les réponses en variables, ex.
#    BREMUS_OUI=1 BREMUS_ADRESSE=https://bremus.mondomaine.fr BREMUS_TUNNEL_TOKEN=eyJh... bash installer-bremus.sh
#  Variables : BREMUS_DIR, BREMUS_BRANCHE, BREMUS_ADRESSE, BREMUS_CONTACT, BREMUS_TUNNEL_TOKEN,
#              BREMUS_DEMO (oui/non), BREMUS_MAJ_AUTO (oui/non), BREMUS_OUI=1
# ============================================================================
set -euo pipefail

DEPOT="${BREMUS_DEPOT:-https://github.com/LIPMO/mpg-rugby.git}"
BRANCHE="${BREMUS_BRANCHE:-claude/charming-carson-nei7t3}"
DIR="${BREMUS_DIR:-$HOME/mon-bremus}"
LANCER=1

for arg in "$@"; do
  case "$arg" in
    --preparer-seulement) LANCER=0 ;;
    --aide | -h | --help) sed -n '3,27p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Option inconnue : $arg (essaie --aide)"; exit 2 ;;
  esac
done

# ---------- Affichage ----------
if [ -t 1 ]; then B=$'\e[1m'; V=$'\e[32m'; J=$'\e[33m'; R=$'\e[31m'; C=$'\e[36m'; N=$'\e[0m'; else B= V= J= R= C= N=; fi
etape() { echo; echo "${B}${C}▶ $*${N}"; }
ok() { echo "  ${V}✔${N} $*"; }
info() { echo "  $*"; }
avert() { echo "  ${J}⚠${N} $*"; }
stop() { echo; echo "${R}${B}✖ $*${N}"; exit 1; }

# Questions : lues depuis le clavier même si le script arrive par un tuyau (curl | bash).
TTY=/dev/tty
[ -n "${BREMUS_OUI:-}" ] && TTY=""
[ -n "$TTY" ] && ! { : < "$TTY"; } 2>/dev/null && TTY=""
demander() { # demander "Question" "valeur par défaut" → réponse
  local q="$1" def="${2:-}" rep=""
  if [ -z "$TTY" ]; then echo "$def"; return; fi
  if [ -n "$def" ]; then printf '  %s [%s] : ' "$q" "$def" > "$TTY"; else printf '  %s : ' "$q" > "$TTY"; fi
  IFS= read -r rep < "$TTY" || true
  echo "${rep:-$def}"
}
oui_non() { # oui_non "Question" "oui|non" → code retour 0 si oui
  local r
  r="$(demander "$1 (oui/non)" "$2")"
  case "${r,,}" in o | oui | y | yes) return 0 ;; *) return 1 ;; esac
}

echo "${B}"
echo "  🏉  Mon Brémus — installation du serveur"
echo "${N}  Dossier : $DIR"

# ---------- 1. Vérifications et logiciels ----------
etape "1/6 Vérification du système"
[ "$(uname -s)" = "Linux" ] || stop "Ce script est prévu pour Linux (Ubuntu, Debian…). Sous Windows, utilise WSL ou suis le README."
if [ "$(id -u)" -eq 0 ]; then SUDO=""; else
  command -v sudo >/dev/null || stop "« sudo » est introuvable. Relance ce script en root (su -) ou installe sudo."
  SUDO="sudo"
fi
ok "Linux $(uname -m), utilisateur $(id -un)"

manque=()
for cmd in git curl openssl crontab flock; do command -v "$cmd" >/dev/null || manque+=("$cmd"); done
if [ ${#manque[@]} -gt 0 ]; then
  if command -v apt-get >/dev/null; then
    info "Installation de : ${manque[*]}"
    $SUDO apt-get update -qq
    $SUDO apt-get install -y -qq git curl openssl cron util-linux ca-certificates >/dev/null
    $SUDO systemctl enable --now cron >/dev/null 2>&1 || true
  else
    stop "Installe d'abord : ${manque[*]} (ton système n'utilise pas apt)."
  fi
fi
ok "git, curl, openssl, cron présents"

if ! command -v docker >/dev/null; then
  info "Installation de Docker (2 à 5 minutes)…"
  curl -fsSL https://get.docker.com | $SUDO sh >/dev/null
  $SUDO systemctl enable --now docker >/dev/null 2>&1 || true
fi
case "$(readlink -f "$(command -v docker)")" in
  /snap/*) avert "Docker vient de « snap » (Ubuntu) : il marche mal avec ce jeu. Conseillé : sudo snap remove docker, puis relance ce script." ;;
esac
if [ -n "$SUDO" ] && ! id -nG | grep -qw docker; then
  $SUDO usermod -aG docker "$(id -un)"
  avert "Tu as été ajouté au groupe « docker » : valable à ta prochaine connexion SSH."
fi
# Pendant ce script, on passe par sudo si le groupe n'est pas encore actif.
if docker info >/dev/null 2>&1; then DOCKER=(docker); else DOCKER=($SUDO docker); fi
"${DOCKER[@]}" compose version >/dev/null 2>&1 || stop "Docker Compose manquant. Réinstalle Docker : curl -fsSL https://get.docker.com | sudo sh"
ok "$("${DOCKER[@]}" --version | cut -d, -f1), $("${DOCKER[@]}" compose version --short 2>/dev/null | sed 's/^/Compose /')"

# ---------- 2. Code du jeu ----------
etape "2/6 Téléchargement du jeu"
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" fetch -q origin "$BRANCHE"
  if git -C "$DIR" merge-base --is-ancestor HEAD FETCH_HEAD 2>/dev/null; then
    git -C "$DIR" merge -q --ff-only FETCH_HEAD
    ok "Déjà installé : mis à jour ($(git -C "$DIR" rev-parse --short HEAD))"
  else
    avert "Le dossier contient des modifications locales : je n'y touche pas."
  fi
elif [ -e "$DIR" ] && [ -n "$(ls -A "$DIR" 2>/dev/null)" ]; then
  stop "$DIR existe déjà et n'est pas une installation de Mon Brémus. Choisis un autre dossier : BREMUS_DIR=~/autre bash $0"
else
  git clone -q --branch "$BRANCHE" "$DEPOT" "$DIR"
  ok "Téléchargé dans $DIR"
fi
cd "$DIR"

# ---------- 3. Configuration (.env) ----------
etape "3/6 Configuration"
env_get() { grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2- | sed -E 's/^"(.*)"$/\1/'; }
env_set() { # remplace (ou ajoute) KEY=VALEUR sans souci de caractères spéciaux
  local k="$1" v="$2"
  if grep -qE "^$k=" .env; then
    K="$k" VAL="$v" awk 'BEGIN{k=ENVIRON["K"]; v=ENVIRON["VAL"]} index($0, k"=")==1 {print k"="v; next} {print}' .env > .env.tmp && mv .env.tmp .env
  else
    printf '%s=%s\n' "$k" "$v" >> .env
  fi
}
NOUVEAU=0
if [ ! -f .env ]; then cp .env.example .env; NOUVEAU=1; fi
chmod 600 .env

jwt="$(env_get JWT_SECRET)"
if [ ${#jwt} -lt 32 ] || [[ "$jwt" == change-moi* ]]; then env_set JWT_SECRET "$(openssl rand -hex 32)"; ok "Secret de connexion généré"; fi
admin="$(env_get ADMIN_KEY)"
if [ ${#admin} -lt 16 ] || [[ "$admin" == change-moi* ]]; then env_set ADMIN_KEY "$(openssl rand -hex 16)"; ok "Clé d'administration générée"; fi

adresse_actuelle="$(env_get PUBLIC_URL)"
[[ "$adresse_actuelle" == *mondomaine.fr* ]] && adresse_actuelle=""
if [ $NOUVEAU -eq 1 ] || [ -z "$adresse_actuelle" ] || [ -n "${BREMUS_ADRESSE:-}" ]; then
  [ -n "$TTY" ] && info "Adresse publique du jeu, celle que tu vas créer dans le tunnel Cloudflare (ex. https://bremus.mondomaine.fr)."
  info "Pas encore de domaine ? Laisse vide : le jeu sera sur http://IP-DU-SERVEUR:3000 dans ton réseau."
  adresse="$(demander "Adresse publique" "${BREMUS_ADRESSE:-$adresse_actuelle}")"
  adresse="${adresse%/}"
  if [ -n "$adresse" ] && [[ "$adresse" != http* ]]; then adresse="https://$adresse"; fi
  [ -n "$adresse" ] && env_set PUBLIC_URL "$adresse"
fi
ADRESSE="$(env_get PUBLIC_URL)"; [[ "$ADRESSE" == *mondomaine.fr* ]] && ADRESSE=""

contact_actuel="$(env_get CONTACT_EMAIL)"; [[ "$contact_actuel" == *mondomaine.fr* ]] && contact_actuel=""
if [ -z "$contact_actuel" ] || [ -n "${BREMUS_CONTACT:-}" ]; then
  contact="$(demander "E-mail de contact pour les pages légales (facultatif)" "${BREMUS_CONTACT:-}")"
  [ -n "$contact" ] && env_set CONTACT_EMAIL "$contact"
fi

jeton_actuel="$(env_get CLOUDFLARE_TUNNEL_TOKEN)"
if [ -z "$jeton_actuel" ] || [ -n "${BREMUS_TUNNEL_TOKEN:-}" ]; then
  [ -n "$TTY" ] && info "Jeton du tunnel Cloudflare (Zero Trust → Networks → Tunnels → ton tunnel → Docker, le texte après --token)."
  jeton="$(demander "Jeton du tunnel (vide = pas de tunnel pour l'instant)" "${BREMUS_TUNNEL_TOKEN:-}")"
  jeton="${jeton##*--token }"; jeton="${jeton// /}"
  [ -n "$jeton" ] && env_set CLOUDFLARE_TUNNEL_TOKEN "$jeton"
fi
TUNNEL="$(env_get CLOUDFLARE_TUNNEL_TOKEN)"

if [ $NOUVEAU -eq 1 ]; then
  if oui_non "Créer 420 joueurs fictifs pour tester tout de suite ?" "${BREMUS_DEMO:-oui}"; then env_set SEED_DEMO true; else env_set SEED_DEMO false; fi
fi

# Sans tunnel : le jeu doit être joignable depuis le réseau local (port 3000 ouvert).
if [ -z "$TUNNEL" ]; then
  if ! [ -f docker-compose.override.yml ]; then
    cat > docker-compose.override.yml <<'EOF'
# Créé par installer-serveur.sh : sans tunnel Cloudflare, le jeu est ouvert sur le réseau local (port 3000).
# Supprime ce fichier quand tu utilises le tunnel (le jeu redevient accessible uniquement via Cloudflare).
services:
  bremus:
    ports: !override
      - "3000:3000"
EOF
    ok "Pas de tunnel : jeu ouvert sur le port 3000 du réseau local"
  fi
elif [ -f docker-compose.override.yml ] && grep -q "installer-serveur.sh" docker-compose.override.yml; then
  rm -f docker-compose.override.yml
  ok "Tunnel configuré : le port 3000 n'est plus ouvert sur le réseau"
fi
chmod 600 .env
ok "Fichier .env prêt (protégé, lisible par toi seul)"

# Le dossier data/ doit t'appartenir (sinon Docker le crée au nom de root
# et les sauvegardes / mises à jour ne peuvent plus y écrire).
mkdir -p data 2>/dev/null || true
if [ "$(stat -c %u data)" != "$(id -u)" ]; then $SUDO chown "$(id -u):$(id -g)" data && ok "Dossier data/ rendu à $(id -un)"; fi

PROFILE=(); [ -n "$TUNNEL" ] && PROFILE=(--profile tunnel)
IP_LOCALE="$(hostname -I 2>/dev/null | awk '{print $1}')"
ADMIN_KEY="$(env_get ADMIN_KEY)"

if [ $LANCER -eq 0 ]; then
  etape "Préparation terminée (--preparer-seulement)"
  info "Pour lancer :  cd $DIR && docker compose ${PROFILE[*]:+${PROFILE[*]} }up -d --build"
  exit 0
fi

# ---------- 4. Construction et lancement ----------
etape "4/6 Construction et lancement (3 à 10 minutes la première fois)"
export BREMUS_VERSION="$(git describe --tags --always 2>/dev/null || echo dev)"
if ! "${DOCKER[@]}" compose "${PROFILE[@]}" up -d --build > installation.log 2>&1; then
  tail -20 installation.log | sed 's/^/    /'
  stop "La construction a échoué (détails complets : $DIR/installation.log). Relance le script après avoir corrigé, il reprendra où il en était."
fi
info "Démarrage du jeu…"
pret=0
for _ in $(seq 1 60); do
  if curl -fsS --max-time 3 http://127.0.0.1:3000/api/health >/dev/null 2>&1; then pret=1; break; fi
  sleep 3
done
[ $pret -eq 1 ] || stop "Le jeu ne répond pas. Regarde les logs : cd $DIR && docker compose logs --tail 50 bremus"
ok "Jeu en ligne sur cette machine ($(curl -fsS http://127.0.0.1:3000/api/health))"
if [ -n "$TUNNEL" ]; then
  sleep 3
  if "${DOCKER[@]}" ps --format '{{.Names}}' | grep -qx bremus-tunnel; then ok "Tunnel Cloudflare démarré"; else avert "Le tunnel ne tourne pas : docker compose logs cloudflared"; fi
fi

# ---------- 5. Mises à jour automatiques ----------
etape "5/6 Mises à jour automatiques"
if crontab -l 2>/dev/null | grep -q mon-bremus-maj-auto; then
  ok "Déjà activées"
elif oui_non "Mettre à jour le jeu automatiquement depuis GitHub (sauvegarde + retour arrière si problème) ?" "${BREMUS_MAJ_AUTO:-oui}"; then
  if bash scripts/maj-auto.sh --installer; then m="$(env_get MAJ_AUTO_MINUTES)"; ok "Activées : vérification toutes les ${m:-15} minutes"; else avert "Échec, tu pourras réessayer : bash scripts/maj-auto.sh --installer"; fi
else
  info "Plus tard : bash $DIR/scripts/maj-auto.sh --installer"
fi

# ---------- 6. Récapitulatif ----------
etape "6/6 C'est prêt ! 🏉"
URL_JEU="${ADRESSE:-http://${IP_LOCALE:-IP-DU-SERVEUR}:3000}"
{
  echo "Mon Brémus — installé le $(date '+%d/%m/%Y à %H:%M') dans $DIR"
  echo
  echo "Le jeu (web, PC, téléphone)  : $URL_JEU"
  echo "Administration               : $URL_JEU/admin"
  echo "Clé d'administration         : $ADMIN_KEY"
  echo "Adresse à taper dans l'appli : $URL_JEU"
  [ -n "$TUNNEL" ] || echo "(Pas de tunnel : accessible uniquement depuis ton réseau local. Relance ce script avec ton jeton pour l'ouvrir sur Internet.)"
  echo
  echo "Commandes utiles (dans $DIR) :"
  echo "  bash scripts/bremus.sh etat        état du jeu"
  echo "  bash scripts/bremus.sh logs        journal en direct"
  echo "  bash scripts/bremus.sh sauvegarde  sauvegarde de la base"
  echo "  bash scripts/bremus.sh maj         mise à jour immédiate"
  echo "  bash scripts/bremus.sh aide        toutes les commandes"
} > INFOS-INSTALLATION.txt
chmod 600 INFOS-INSTALLATION.txt
echo
sed 's/^/  /' INFOS-INSTALLATION.txt
echo
info "${B}Ces infos sont gardées dans $DIR/INFOS-INSTALLATION.txt${N} (garde la clé admin pour toi)."
if [ -n "$TUNNEL" ] && [ -n "$ADRESSE" ]; then
  info "Dans Cloudflare, le « Public Hostname » du tunnel doit pointer vers : HTTP → bremus:3000"
fi
info "Étapes suivantes : le tuto docs/TUTO-SERVEUR.md (création de la ligue, appli Android, joueurs du Top 14)."
