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
#    4. construit et lance le jeu (port 3000, ou le suivant s'il est déjà pris) ;
#    5. branche ton adresse : nouveau tunnel Cloudflare, OU ce qui existe déjà sur le
#       serveur (tunnel cloudflared, nginx, Caddy, Apache, Nginx Proxy Manager…),
#       avec le certificat https si besoin ;
#    6. active les mises à jour automatiques depuis GitHub (si tu le veux) ;
#    7. affiche (et enregistre dans INFOS-INSTALLATION.txt) l'adresse et la clé admin.
#
#  Depuis le dépôt déjà téléchargé : bash installer.sh   (installe dans ce dossier)
#
#  On peut le relancer sans risque : il garde ton .env et tes données.
#
#  Options :
#    --preparer-seulement   tout préparer (.env…) sans construire ni lancer le jeu
#    --aide                 afficher cette aide
#
#  Sans questions (installation automatisée) : passe les réponses en variables, ex.
#    BREMUS_OUI=1 BREMUS_ADRESSE=https://bremus.mondomaine.fr BREMUS_TUNNEL_TOKEN=eyJh... bash installer-bremus.sh
#  Variables : BREMUS_DIR, BREMUS_BRANCHE, BREMUS_ACCES (tunnel/cloudflared/proxy/local),
#              BREMUS_ADRESSE, BREMUS_CONTACT, BREMUS_TUNNEL_TOKEN, BREMUS_DEMO (oui/non),
#              BREMUS_HTTPS (oui/non), BREMUS_MAJ_AUTO (oui/non), BREMUS_OUI=1
# ============================================================================
set -euo pipefail
trap 'echo; echo "✖ Arrêt inattendu (ligne $LINENO). Pour voir le détail : bash -x $0 2> trace.txt ; tail -n 30 trace.txt   (ce fichier peut contenir tes clés : ne le publie pas)."' ERR

DEPOT="${BREMUS_DEPOT:-https://github.com/LIPMO/mpg-rugby.git}"
BRANCHE="${BREMUS_BRANCHE:-claude/charming-carson-nei7t3}"
DIR="${BREMUS_DIR:-$HOME/mon-bremus}"
# Lancé depuis un dépôt déjà téléchargé (bash installer.sh) : on installe sur place.
ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." 2>/dev/null && pwd || true)"
if [ -z "${BREMUS_DIR:-}" ] && [ -f "$ICI/docker-compose.yml" ] && [ -d "$ICI/.git" ]; then
  DIR="$ICI"
  BRANCHE="${BREMUS_BRANCHE:-$(git -C "$ICI" rev-parse --abbrev-ref HEAD 2>/dev/null || echo "$BRANCHE")}"
fi
LANCER=1

for arg in "$@"; do
  case "$arg" in
    --preparer-seulement) LANCER=0 ;;
    --aide | -h | --help) sed -n '3,33p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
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
etape "1/7 Vérification du système"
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
if ! "${DOCKER[@]}" info >/dev/null 2>&1; then
  info "Docker est arrêté : démarrage…"
  $SUDO systemctl start docker >/dev/null 2>&1 || $SUDO service docker start >/dev/null 2>&1 || true
  for _ in $(seq 1 10); do "${DOCKER[@]}" info >/dev/null 2>&1 && break; sleep 2; done
  "${DOCKER[@]}" info >/dev/null 2>&1 || stop "Docker ne démarre pas. Essaie : sudo systemctl start docker   (puis relance ce script)"
fi
"${DOCKER[@]}" compose version >/dev/null 2>&1 || stop "Docker Compose manquant. Réinstalle Docker : curl -fsSL https://get.docker.com | sudo sh"
ok "$("${DOCKER[@]}" --version | cut -d, -f1), $("${DOCKER[@]}" compose version --short 2>/dev/null | sed 's/^/Compose /')"

# ---------- 2. Code du jeu ----------
etape "2/7 Téléchargement du jeu"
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
etape "3/7 Configuration"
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


contact_actuel="$(env_get CONTACT_EMAIL)"; [[ "$contact_actuel" == *mondomaine.fr* ]] && contact_actuel=""
if [ -z "$contact_actuel" ] || [ -n "${BREMUS_CONTACT:-}" ]; then
  contact="$(demander "E-mail de contact pour les pages légales (facultatif)" "${BREMUS_CONTACT:-}")"
  [ -n "$contact" ] && env_set CONTACT_EMAIL "$contact"
fi
if [ -z "$(env_get LEGAL_NOM)" ] || [ -n "${BREMUS_LEGAL_NOM:-}" ]; then
  info "Les mentions légales du site doivent indiquer qui l'édite (ton nom, ou celui de ton asso)."
  legal_nom="$(demander "Nom de l'éditeur du site (facultatif, modifiable plus tard dans .env)" "${BREMUS_LEGAL_NOM:-}")"
  [ -n "$legal_nom" ] && env_set LEGAL_NOM "$legal_nom"
fi

if [ $NOUVEAU -eq 1 ]; then
  if oui_non "Créer 420 joueurs fictifs pour tester tout de suite ?" "${BREMUS_DEMO:-oui}"; then env_set SEED_DEMO true; else env_set SEED_DEMO false; fi
fi

# ---------- Ce qui tourne déjà sur le serveur (domaine, tunnel, serveur web) ----------
IP_LOCALE="$(hostname -I 2>/dev/null | awk '{print $1}')"

actif() { # service lancé sur la machine elle-même (pas dans un conteneur)
  systemctl is-active --quiet "$1" 2>/dev/null && return 0
  { command -v "$1" >/dev/null || [ -x "/usr/sbin/$1" ]; } && pgrep -x "$1" >/dev/null 2>&1
}
recharger() { # $1 = nginx | caddy | apache2
  $SUDO systemctl reload "$1" 2>/dev/null && return 0
  case "$1" in
    nginx) $SUDO nginx -s reload 2>/dev/null ;;
    caddy) $SUDO caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile ;;
    apache2) $SUDO apache2ctl graceful ;;
  esac
}

# Tunnel Cloudflare installé comme service (cloudflared service install …)
CF_SVC="$(systemctl list-units --type=service --state=running --no-legend --plain 2>/dev/null | awk '{print $1}' | grep -m1 '^cloudflared' || true)"
CF_TOKEN=0; CF_CONFIG=""; CF_CONFIGS=(); cf_exec=""
if [ -n "$CF_SVC" ]; then
  cf_exec="$(systemctl show -p ExecStart --value "$CF_SVC" 2>/dev/null || true)"
elif command -v cloudflared >/dev/null && pid="$(pgrep -xo cloudflared 2>/dev/null)"; then
  CF_SVC=cloudflared; cf_exec="$($SUDO cat "/proc/$pid/cmdline" 2>/dev/null | tr '\0' ' ' || true)"
fi
if [ -n "$CF_SVC" ]; then
  [[ "$cf_exec" == *--token* ]] && CF_TOKEN=1
  cf_opt="$(grep -oE -- '--config[= ][^ ;]+' <<<"$cf_exec" | head -1 | sed -E 's/--config[= ]//' || true)"
  for f in $cf_opt /etc/cloudflared/config.yml /etc/cloudflared/config.yaml /root/.cloudflared/config.yml /root/.cloudflared/config.yaml "$HOME/.cloudflared/config.yml"; do
    if $SUDO test -f "$f" 2>/dev/null; then
      CF_CONFIGS+=("$f")
      if [ -z "$CF_CONFIG" ] && [ $CF_TOKEN -eq 0 ] && $SUDO grep -q '^ingress:' "$f"; then CF_CONFIG="$f"; fi
    fi
  done
fi
# Tunnel Cloudflare dans un conteneur Docker (autre que celui de Mon Brémus)
CF_CONT="$("${DOCKER[@]}" ps --format '{{.Names}} {{.Image}}' 2>/dev/null | awk '$2 ~ /cloudflared/ && $1 != "bremus-tunnel" {print $1; exit}' || true)"
# Serveur web sur la machine
PROXY=""
for s in nginx caddy apache2; do actif "$s" && { PROXY="$s"; break; }; done
# Serveur web / proxy dans un conteneur Docker (Nginx Proxy Manager, Traefik, Caddy, SWAG…)
PROXY_CONT="$("${DOCKER[@]}" ps --format '{{.Names}}|{{.Image}}|{{.Ports}}' 2>/dev/null | awk -F'|' '$1 != "bremus" && $2 ~ /(nginx-proxy-manager|jc21|traefik|caddy|swag|nginx|haproxy)/ && $3 ~ /:(80|443)->/ {print $1"|"$2; exit}' || true)"
PROXY_CONT_IMG="${PROXY_CONT#*|}"; PROXY_CONT="${PROXY_CONT%%|*}"

lister_domaines() { # noms de domaine déjà servis ici, pour proposer une adresse
  {
    grep -rhoE 'server_name[^;]+' /etc/nginx 2>/dev/null | sed 's/server_name//' | tr ' \t' '\n\n'
    grep -rhoiE '^[[:space:]]*Server(Name|Alias)[[:space:]]+.+' /etc/apache2 2>/dev/null | awk '{for(i=2;i<=NF;i++)print $i}'
    grep -hoE '^[^#[:space:]][^{]*\{' /etc/caddy/Caddyfile 2>/dev/null | tr -d '{' | tr ', ' '\n\n'
    for f in "${CF_CONFIGS[@]}"; do $SUDO grep -hoE 'hostname:[[:space:]]*[^[:space:]]+' "$f" 2>/dev/null | awk '{print $2}'; done
    [ -n "$(env_get PUBLIC_URL)" ] && env_get PUBLIC_URL
  } | sed -E 's#^https?://##; s#[:/].*$##' | grep -E '^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$' \
    | grep -viE '^localhost|\.local$|^[0-9.]+$|mondomaine\.fr$|example\.(com|org)$' | awk '!vu[$0]++' || true
}
DOMAINES="$(lister_domaines | head -5 | paste -sd' ' - || true)"

decrit=()
cf_mode=""; [ $CF_TOKEN -eq 1 ] && cf_mode=", réglé sur le site Cloudflare"; [ -n "$CF_CONFIG" ] && cf_mode=", fichier $CF_CONFIG"
[ -n "$CF_SVC" ] && decrit+=("tunnel Cloudflare (service « $CF_SVC »$cf_mode)")
[ -n "$CF_CONT" ] && decrit+=("tunnel Cloudflare (conteneur « $CF_CONT »)")
[ -n "$PROXY" ] && decrit+=("serveur web $PROXY")
[ -n "$PROXY_CONT" ] && decrit+=("proxy « $PROXY_CONT » ($PROXY_CONT_IMG)")
[ -n "$DOMAINES" ] && decrit+=("domaines : $DOMAINES")

# ---------- Mode d'accès ----------
ACCES="${BREMUS_ACCES:-$(env_get BREMUS_ACCES)}"
if [ -z "$ACCES" ] && [ $NOUVEAU -eq 0 ]; then # installation d'avant ce choix
  if [ -n "$(env_get CLOUDFLARE_TUNNEL_TOKEN)" ]; then ACCES=tunnel
  elif grep -qs '"3000:3000"' docker-compose.override.yml; then ACCES=local; fi
fi
if [ -z "$ACCES" ]; then
  if [ -n "$CF_SVC$CF_CONT" ]; then def=2; elif [ -n "$PROXY$PROXY_CONT" ]; then def=3; elif [ -n "${BREMUS_TUNNEL_TOKEN:-}" ]; then def=1; else def=1; fi
  echo
  if [ ${#decrit[@]} -gt 0 ]; then
    info "🔎 Déjà sur ce serveur :"; for d in "${decrit[@]}"; do info "   • $d"; done
  else
    info "🔎 Rien trouvé de déjà installé (ni tunnel, ni serveur web)."
  fi
  info "Comment le jeu sera-t-il accessible ?"
  info "   1) Nouveau tunnel Cloudflare (je colle un jeton)"
  info "   2) Le tunnel Cloudflare déjà installé sur ce serveur"
  info "   3) Le serveur web déjà en place avec mon domaine (nginx, Caddy, Apache, Nginx Proxy Manager…)"
  info "   4) Pas de domaine : seulement chez moi, sur le réseau local"
  choix="$(demander "Ton choix (1 à 4)" "$def")"
  case "$choix" in 2) ACCES=cloudflared ;; 3) ACCES=proxy ;; 4) ACCES=local ;; *) ACCES=tunnel ;; esac
fi
case "$ACCES" in tunnel | cloudflared | proxy | local) ;; *) stop "BREMUS_ACCES doit valoir tunnel, cloudflared, proxy ou local (reçu : $ACCES)" ;; esac
env_set BREMUS_ACCES "$ACCES"

# ---------- Port local du jeu (3000, ou le suivant s'il est déjà pris) ----------
port_pris() { command -v ss >/dev/null && ss -Hltn 2>/dev/null | awk '{print $4}' | grep -qE "[:.]$1\$"; }
PORT="$(env_get BREMUS_PORT)"
p_actuel="$("${DOCKER[@]}" port bremus 3000/tcp 2>/dev/null | head -1 | sed 's/.*://' || true)"
if [ -n "$p_actuel" ]; then PORT="$p_actuel"
elif [ $NOUVEAU -eq 1 ] || [ -z "$PORT" ] || port_pris "$PORT"; then
  PORT=3000; while port_pris "$PORT" && [ "$PORT" -lt 3100 ]; do PORT=$((PORT + 1)); done
fi
env_set BREMUS_PORT "$PORT"
[ "$PORT" = 3000 ] || ok "Le port 3000 est déjà pris sur ce serveur : le jeu utilisera le port $PORT"

# ---------- Où écoute le jeu, et comment le tunnel / proxy le joint ----------
BIND=127.0.0.1; RESEAU_EXT=""; CIBLE="127.0.0.1:$PORT"
brancher_conteneur() { # $1 = conteneur existant (tunnel ou proxy) qui doit joindre le jeu
  local m; m="$("${DOCKER[@]}" inspect -f '{{.HostConfig.NetworkMode}}' "$1" 2>/dev/null || true)"
  case "$m" in
    host) CIBLE="localhost:$PORT" ;;
    default | bridge | "" | container:*)
      BIND="$("${DOCKER[@]}" network inspect bridge -f '{{range .IPAM.Config}}{{.Gateway}}{{end}}' 2>/dev/null || true)"
      BIND="${BIND:-172.17.0.1}"; CIBLE="$BIND:$PORT" ;;
    *) RESEAU_EXT="$m"; CIBLE="bremus:3000" ;;
  esac
}
HOTE=""; TUNNEL=""
case "$ACCES" in
  local) BIND=0.0.0.0; CIBLE="$IP_LOCALE:$PORT" ;;
  tunnel) CIBLE="bremus:3000" ;;
  cloudflared)
    if [ -n "$CF_SVC" ]; then CIBLE="localhost:$PORT"
    elif [ -n "$CF_CONT" ]; then brancher_conteneur "$CF_CONT"
    else avert "Je ne trouve pas cloudflared sur cette machine : s'il tourne ailleurs sur ton réseau, il joindra le jeu sur $IP_LOCALE:$PORT."; BIND=0.0.0.0; CIBLE="$IP_LOCALE:$PORT"; fi ;;
  proxy)
    if [ -n "$PROXY" ]; then CIBLE="127.0.0.1:$PORT"
    elif [ -n "$PROXY_CONT" ]; then brancher_conteneur "$PROXY_CONT"
    else avert "Je ne trouve pas de serveur web sur cette machine : s'il tourne ailleurs (NAS, box…), il joindra le jeu sur $IP_LOCALE:$PORT."; BIND=0.0.0.0; CIBLE="$IP_LOCALE:$PORT"; fi ;;
esac
env_set BREMUS_BIND "$BIND"

# ---------- Adresse publique ----------
if [ "$ACCES" = tunnel ]; then
  adresse_actuelle="$(env_get PUBLIC_URL)"; [[ "$adresse_actuelle" == *mondomaine.fr* ]] && adresse_actuelle=""
  if [ $NOUVEAU -eq 1 ] || [ -z "$adresse_actuelle" ] || [ -n "${BREMUS_ADRESSE:-}" ]; then
    [ -n "$TTY" ] && info "Adresse publique du jeu, celle que tu crées dans le tunnel Cloudflare (ex. https://bremus.mondomaine.fr)."
    adresse="$(demander "Adresse publique" "${BREMUS_ADRESSE:-$adresse_actuelle}")"
    adresse="${adresse%/}"; [ -n "$adresse" ] && [[ "$adresse" != http* ]] && adresse="https://$adresse"
    [ -n "$adresse" ] && env_set PUBLIC_URL "$adresse"
  fi
  jeton_actuel="$(env_get CLOUDFLARE_TUNNEL_TOKEN)"
  if [ -z "$jeton_actuel" ] || [ -n "${BREMUS_TUNNEL_TOKEN:-}" ]; then
    [ -n "$TTY" ] && info "Jeton du tunnel Cloudflare (Zero Trust → Networks → Tunnels → ton tunnel → Docker, le texte après --token)."
    jeton="$(demander "Jeton du tunnel (vide = pas de tunnel pour l'instant)" "${BREMUS_TUNNEL_TOKEN:-}")"
    jeton="${jeton##*--token }"; jeton="${jeton// /}"
    [ -n "$jeton" ] && env_set CLOUDFLARE_TUNNEL_TOKEN "$jeton"
  fi
  TUNNEL="$(env_get CLOUDFLARE_TUNNEL_TOKEN)"
  [ -n "$TUNNEL" ] || { avert "Pas de jeton : le jeu reste ouvert seulement sur le réseau local en attendant."; BIND=0.0.0.0; env_set BREMUS_BIND "$BIND"; }
elif [ "$ACCES" = cloudflared ] || [ "$ACCES" = proxy ]; then
  hote_actuel="$(env_get PUBLIC_URL | sed -E 's#^https?://##; s#/.*##')"; [[ "$hote_actuel" == *mondomaine.fr* ]] && hote_actuel=""
  suggestion="$hote_actuel"
  if [ -z "$suggestion" ] && [ -n "$DOMAINES" ]; then
    d="${DOMAINES%% *}"; d="$(awk -F. '{print $(NF-1)"."$NF}' <<<"$d")"; suggestion="bremus.$d"
  fi
  [ -n "$TTY" ] && info "Adresse du jeu : un sous-domaine de ton domaine, par exemple bremus.ton-domaine.fr"
  while true; do
    HOTE="$(demander "Adresse du jeu" "$(sed -E 's#^https?://##; s#/.*##' <<<"${BREMUS_ADRESSE:-$suggestion}")")"
    HOTE="$(sed -E 's#^https?://##; s#/.*$##' <<<"$HOTE" | tr 'A-Z' 'a-z')"
    if [[ "$HOTE" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]]; then break; fi
    [ -z "$TTY" ] && stop "Donne l'adresse du jeu : BREMUS_ADRESSE=bremus.ton-domaine.fr"
    avert "Adresse invalide : écris par exemple bremus.ton-domaine.fr"
  done
  env_set PUBLIC_URL "https://$HOTE"
fi
ADRESSE="$(env_get PUBLIC_URL)"; [[ "$ADRESSE" == *mondomaine.fr* ]] && ADRESSE=""
[ "$ACCES" = local ] && ADRESSE=""

# ---------- Fichier docker-compose.override.yml (réseau Docker partagé si besoin) ----------
if [ -n "$RESEAU_EXT" ]; then
  cat > docker-compose.override.yml <<EOF
# Créé par installer-serveur.sh : relie le jeu au réseau Docker « $RESEAU_EXT »
# (celui de ton tunnel / proxy existant), qui joint alors le jeu sur http://bremus:3000.
services:
  bremus:
    networks: [default, bremus_ext]
networks:
  bremus_ext:
    external: true
    name: $RESEAU_EXT
EOF
  ok "Jeu relié au réseau Docker « $RESEAU_EXT »"
elif [ -f docker-compose.override.yml ] && grep -q "installer-serveur.sh" docker-compose.override.yml; then
  rm -f docker-compose.override.yml
fi
chmod 600 .env
ok "Fichier .env prêt (protégé, lisible par toi seul)"

# Le dossier data/ doit t'appartenir (sinon Docker le crée au nom de root
# et les sauvegardes / mises à jour ne peuvent plus y écrire).
mkdir -p data 2>/dev/null || true
if [ "$(stat -c %u data)" != "$(id -u)" ]; then $SUDO chown "$(id -u):$(id -g)" data && ok "Dossier data/ rendu à $(id -un)"; fi

PROFILE=(); [ -n "$TUNNEL" ] && PROFILE=(--profile tunnel)
ADMIN_KEY="$(env_get ADMIN_KEY)"
HOTE_SANTE="$BIND"; [ "$BIND" = 0.0.0.0 ] && HOTE_SANTE=127.0.0.1
SANTE="http://$HOTE_SANTE:$PORT/api/health"

if [ $LANCER -eq 0 ]; then
  etape "Préparation terminée (--preparer-seulement)"
  info "Pour lancer :  cd $DIR && docker compose ${PROFILE[*]:+${PROFILE[*]} }up -d --build"
  exit 0
fi

# ---------- 4. Construction et lancement ----------
etape "4/7 Construction et lancement (3 à 10 minutes la première fois)"
export BREMUS_VERSION="$(git describe --tags --always 2>/dev/null || echo dev)"
export BREMUS_COMMIT="$(git rev-parse HEAD 2>/dev/null || true)"
if "${DOCKER[@]}" ps -a --format '{{.Names}}' | grep -qx bremus-tunnel; then
  # Conteneur du tunnel de Mon Brémus créé par un essai précédent : on le retire, compose le recrée avec le bon jeton.
  # Sans tunnel demandé, il ne sert plus à rien.
  "${DOCKER[@]}" rm -f bremus-tunnel >/dev/null && ok "Ancien tunnel de Mon Brémus retiré ${TUNNEL:+(il sera recréé avec le bon jeton)}"
fi
if ! "${DOCKER[@]}" compose "${PROFILE[@]}" up -d --build > installation.log 2>&1; then
  tail -20 installation.log | sed 's/^/    /'
  stop "La construction a échoué (détails complets : $DIR/installation.log). Relance le script après avoir corrigé, il reprendra où il en était."
fi
info "Démarrage du jeu…"
pret=0
for _ in $(seq 1 60); do
  if curl -fsS --max-time 3 "$SANTE" >/dev/null 2>&1; then pret=1; break; fi
  sleep 3
done
[ $pret -eq 1 ] || stop "Le jeu ne répond pas. Regarde les logs : cd $DIR && docker compose logs --tail 50 bremus"
ok "Jeu en ligne sur cette machine, port $PORT ($(curl -fsS "$SANTE"))"

# ---------- 5. Branchement de l'adresse ----------
etape "5/7 Branchement de l'adresse"
SOUS="${HOTE%%.*}"; DOM="${HOTE#*.}"

repond() { curl -fsS --max-time 10 "$@" 2>/dev/null | grep -q '"ok":true'; }
attendre_adresse() { # vérifie https://HOTE depuis Internet, et laisse le temps de finir les réglages
  local url="https://$HOTE/api/health" r
  for _ in 1 2 3; do repond "$url" && { ok "https://$HOTE répond 🎉"; return 0; }; sleep 2; done
  if [ -z "$TTY" ]; then avert "https://$HOTE ne répond pas encore. Vérifie plus tard : curl $url"; return 1; fi
  while true; do
    r="$(demander "Appuie sur Entrée quand c'est fait pour vérifier (ou tape « passer »)" "")"
    [[ "${r,,}" == p* ]] && { avert "Vérification passée. Pour tester plus tard : curl $url"; return 1; }
    repond "$url" && { ok "https://$HOTE répond 🎉"; return 0; }
    avert "Pas encore… (un nouveau DNS met parfois 1 à 5 minutes). Réessaie."
  done
}
verifier_dns() { # le sous-domaine existe-t-il dans le DNS ?
  getent ahosts "$HOTE" >/dev/null 2>&1 && return 0
  local ip; ip="$(getent ahostsv4 "$DOM" 2>/dev/null | awk 'NR==1{print $1}')"; [ -n "$ip" ] || ip="(IP publique de ce serveur)"
  avert "$HOTE n'existe pas encore dans ton DNS. Chez ton fournisseur de domaine (ou Cloudflare → DNS), ajoute :"
  info "     type A · nom « $SOUS » · valeur $ip (la même que $DOM)"
  [ -n "$TTY" ] && demander "Appuie sur Entrée quand c'est fait" "" >/dev/null
  return 0
}
instructions_cloudflare() { # tunnel géré depuis le site Cloudflare
  info "👉 Dernière étape, sur le site de Cloudflare (2 minutes) :"
  info "   1. https://one.dash.cloudflare.com → Networks → Tunnels → ton tunnel → Configure (ou Edit)"
  info "   2. Onglet « Public Hostname » (ou « Published application routes ») → Add"
  info "   3. Subdomain : ${B}$SOUS${N}    Domain : ${B}$DOM${N}"
  info "   4. Service : Type ${B}HTTP${N}    URL : ${B}$CIBLE${N}"
  info "   5. Save — Cloudflare crée le DNS et le https tout seul."
}
cloudflared_config() { # tunnel géré par fichier : on ajoute la règle nous-mêmes
  local f="$CF_CONFIG" svc="http://localhost:$PORT" tid tmp sortie
  if $SUDO grep -qE "hostname:[[:space:]]*$HOTE[[:space:]]*$" "$f"; then
    ok "Tunnel : $HOTE est déjà dans $f"
  else
    tmp="$(mktemp)"
    if ! $SUDO cat "$f" | awk -v h="$HOTE" -v s="$svc" '
        !fait && /^[[:space:]]*-[[:space:]]*service:[[:space:]]*http_status/ {
          match($0, /^[[:space:]]*/); ind = substr($0, 1, RLENGTH)
          print ind "- hostname: " h; print ind "  service: " s; fait = 1 }
        { print }
        END { if (!fait) exit 3 }' > "$tmp"; then
      rm -f "$tmp"; avert "Je ne trouve pas la règle finale « - service: http_status:404 » dans $f."; return 1
    fi
    $SUDO cp "$f" "$f.avant-bremus"
    $SUDO cp "$tmp" "$f"; rm -f "$tmp"
    if command -v cloudflared >/dev/null && ! $SUDO cloudflared tunnel --config "$f" ingress validate >/dev/null 2>&1; then
      $SUDO cp "$f.avant-bremus" "$f"; avert "Règle refusée par cloudflared : fichier remis comme avant."; return 1
    fi
    ok "Tunnel : règle $HOTE → $svc ajoutée dans $f (copie : $f.avant-bremus)"
  fi
  tid="$($SUDO awk '/^tunnel:/{print $2; exit}' "$f")"
  if sortie="$($SUDO cloudflared tunnel route dns "$tid" "$HOTE" 2>&1)" || grep -qi "already exists" <<<"$sortie"; then
    ok "DNS : $HOTE → tunnel"
  else
    avert "Crée l'entrée DNS toi-même : Cloudflare → $DOM → DNS → Add record : CNAME · $SOUS · $tid.cfargotunnel.com · nuage orange"
  fi
  if $SUDO systemctl restart "$CF_SVC" 2>/dev/null; then ok "Tunnel redémarré"; else avert "Redémarre cloudflared pour prendre en compte la nouvelle adresse."; fi
}
https_certbot() { # $1 = nginx | apache
  if $SUDO test -d "/etc/letsencrypt/live/$HOTE"; then ok "Certificat HTTPS déjà présent pour $HOTE"; return 0; fi
  oui_non "Obtenir le certificat HTTPS gratuit (Let's Encrypt) pour $HOTE ?" "${BREMUS_HTTPS:-oui}" || { info "Plus tard : sudo certbot --$1 -d $HOTE"; return 0; }
  if ! command -v certbot >/dev/null; then
    $SUDO apt-get install -y -qq certbot "python3-certbot-$1" >/dev/null 2>&1 || { avert "Installation de certbot impossible."; return 1; }
  elif dpkg -s certbot >/dev/null 2>&1 && ! dpkg -s "python3-certbot-$1" >/dev/null 2>&1; then
    $SUDO apt-get install -y -qq "python3-certbot-$1" >/dev/null 2>&1 || true
  fi
  local mail opt=(--register-unsafely-without-email); mail="$(env_get CONTACT_EMAIL)"
  [[ "$mail" == *@* && "$mail" != *mondomaine.fr ]] && opt=(-m "$mail")
  if $SUDO certbot --"$1" -d "$HOTE" --non-interactive --agree-tos --redirect "${opt[@]}" > certbot.log 2>&1; then
    ok "HTTPS activé pour $HOTE (renouvelé automatiquement)"
  else
    tail -4 certbot.log | sed 's/^/    /'
    avert "Certificat refusé : $HOTE doit pointer vers ce serveur et le port 80 être ouvert. Réessaie ensuite : sudo certbot --$1 -d $HOTE"
  fi
}
proxy_nginx() {
  local f=/etc/nginx/conf.d/mon-bremus.conf lien=""
  [ -d /etc/nginx/sites-available ] && { f=/etc/nginx/sites-available/mon-bremus.conf; lien=/etc/nginx/sites-enabled/mon-bremus.conf; }
  if grep -rlsE "server_name[^;]*[[:space:]]$HOTE([[:space:];]|$)" /etc/nginx 2>/dev/null | grep -v mon-bremus | grep -q .; then
    avert "nginx sert déjà $HOTE dans un autre site : je n'y touche pas. Relance avec une autre adresse (BREMUS_ADRESSE=jeu.$DOM)."; return 1
  fi
  if $SUDO test -f "$f" && $SUDO grep -q "server_name $HOTE;" "$f"; then
    ok "nginx : déjà configuré pour $HOTE"
  else
    $SUDO nginx -t >/dev/null 2>&1 || { avert "La configuration nginx actuelle a déjà une erreur (sudo nginx -t) : je n'y touche pas."; return 1; }
    local v6=""; [ -f /proc/net/if_inet6 ] && v6="    listen [::]:80;"
    $SUDO tee "$f" >/dev/null <<EOF
# Mon Brémus — créé par installer-serveur.sh le $(date +%F)
server {
    listen 80;
$v6
    server_name $HOTE;
    client_max_body_size 6m;

    location / {
        proxy_pass http://$CIBLE;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
    [ -n "$lien" ] && $SUDO ln -sf "$f" "$lien"
    if ! $SUDO nginx -t >/dev/null 2>&1; then
      $SUDO nginx -t 2>&1 | tail -3 | sed 's/^/    /'
      $SUDO rm -f "$f" ${lien:+"$lien"}; avert "nginx a refusé la configuration : rien n'a été changé."; return 1
    fi
    recharger nginx && ok "nginx : site $HOTE ajouté ($f)"
  fi
  sleep 2
  if repond --resolve "$HOTE:80:127.0.0.1" "http://$HOTE/api/health" -L -k; then ok "nginx transmet bien au jeu"; else avert "nginx ne transmet pas encore au jeu (sudo nginx -t, puis sudo systemctl reload nginx)"; fi
  verifier_dns; https_certbot nginx || true
}
proxy_caddy() {
  local f=/etc/caddy/Caddyfile
  if $SUDO grep -q "# Mon Brémus" "$f" && $SUDO grep -qE "^$HOTE[[:space:]]*\{" "$f"; then ok "Caddy : déjà configuré pour $HOTE"
  elif $SUDO grep -qE "(^|[[:space:],])$HOTE([[:space:],{]|$)" "$f"; then avert "Caddy sert déjà $HOTE : je n'y touche pas."; return 1
  else
    $SUDO cp "$f" "$f.avant-bremus"
    printf '\n# Mon Brémus — ajouté par installer-serveur.sh\n%s {\n\treverse_proxy %s\n}\n' "$HOTE" "$CIBLE" | $SUDO tee -a "$f" >/dev/null
    if command -v caddy >/dev/null && ! $SUDO caddy validate --config "$f" --adapter caddyfile >/dev/null 2>&1; then
      $SUDO cp "$f.avant-bremus" "$f"; avert "Caddy a refusé la configuration : fichier remis comme avant."; return 1
    fi
    verifier_dns
    recharger caddy && ok "Caddy : site $HOTE ajouté (https automatique ; copie : $f.avant-bremus)"
  fi
}
proxy_apache() {
  local f=/etc/apache2/sites-available/mon-bremus.conf
  if grep -rlsE "Server(Name|Alias)[^#]*[[:space:]]$HOTE([[:space:]]|$)" /etc/apache2/sites-enabled 2>/dev/null | grep -v mon-bremus | grep -q .; then
    avert "Apache sert déjà $HOTE : je n'y touche pas."; return 1
  fi
  if $SUDO test -f "$f" && $SUDO grep -q "ServerName $HOTE" "$f"; then ok "Apache : déjà configuré pour $HOTE"
  else
    $SUDO tee "$f" >/dev/null <<EOF
# Mon Brémus — créé par installer-serveur.sh le $(date +%F)
<VirtualHost *:80>
    ServerName $HOTE
    ProxyPreserveHost On
    ProxyPass / http://$CIBLE/
    ProxyPassReverse / http://$CIBLE/
    RequestHeader set X-Forwarded-Proto expr=%{REQUEST_SCHEME}
</VirtualHost>
EOF
    $SUDO a2enmod -q proxy proxy_http headers >/dev/null 2>&1 || true
    $SUDO a2ensite -q mon-bremus >/dev/null 2>&1 || true
    if ! $SUDO apache2ctl configtest >/dev/null 2>&1; then
      $SUDO a2dissite -q mon-bremus >/dev/null 2>&1 || true; $SUDO rm -f "$f"
      avert "Apache a refusé la configuration : rien n'a été changé."; return 1
    fi
    recharger apache2 && ok "Apache : site $HOTE ajouté ($f)"
  fi
  verifier_dns; https_certbot apache || true
}
instructions_proxy() { # proxy en conteneur (Nginx Proxy Manager, Traefik…) ou sur une autre machine
  local h="${CIBLE%:*}" p="${CIBLE##*:}"
  if [[ "$PROXY_CONT_IMG" == *nginx-proxy-manager* || "$PROXY_CONT_IMG" == *jc21* ]]; then
    info "👉 Dans Nginx Proxy Manager (http://$IP_LOCALE:81) → Hosts → Proxy Hosts → Add Proxy Host :"
    info "   Domain Names : ${B}$HOTE${N} · Scheme : ${B}http${N} · Forward Hostname / IP : ${B}$h${N} · Forward Port : ${B}$p${N}"
    info "   Onglet SSL : « Request a new SSL Certificate » + « Force SSL » → Save"
  else
    info "👉 Dans ton proxy${PROXY_CONT:+ ($PROXY_CONT)}, ajoute une redirection :"
    info "   ${B}$HOTE${N}  →  ${B}http://$CIBLE${N}   (avec https / certificat)"
  fi
  verifier_dns
}

case "$ACCES" in
  local) ok "Pas de domaine : le jeu est sur http://${IP_LOCALE:-IP-DU-SERVEUR}:$PORT (réseau local)" ;;
  tunnel)
    if [ -n "$TUNNEL" ]; then
      sleep 3
      if "${DOCKER[@]}" ps --format '{{.Names}}' | grep -qx bremus-tunnel; then ok "Tunnel Cloudflare démarré"; else avert "Le tunnel ne tourne pas : docker compose logs cloudflared"; fi
      info "Dans Cloudflare, le « Public Hostname » du tunnel doit pointer vers : HTTP → bremus:3000"
      if [ -n "$ADRESSE" ]; then HOTE="${ADRESSE#*://}"; HOTE="${HOTE%%/*}"; attendre_adresse || true; fi
    else
      info "Pas de jeton : jeu sur http://${IP_LOCALE:-IP-DU-SERVEUR}:$PORT. Relance avec BREMUS_TUNNEL_TOKEN=eyJ… pour l'ouvrir sur Internet."
    fi ;;
  cloudflared)
    if [ -n "$CF_CONFIG" ]; then cloudflared_config || instructions_cloudflare; else instructions_cloudflare; fi
    attendre_adresse || true ;;
  proxy)
    case "$PROXY" in
      nginx) proxy_nginx || true ;;
      caddy) proxy_caddy || true ;;
      apache2) proxy_apache || true ;;
      *) instructions_proxy ;;
    esac
    attendre_adresse || true ;;
esac

# ---------- 6. Mises à jour automatiques ----------
etape "6/7 Mises à jour automatiques"
if crontab -l 2>/dev/null | grep -q mon-bremus-maj-auto; then
  ok "Déjà activées"
elif oui_non "Mettre à jour le jeu automatiquement depuis GitHub (sauvegarde + retour arrière si problème) ?" "${BREMUS_MAJ_AUTO:-oui}"; then
  if bash scripts/maj-auto.sh --installer; then m="$(env_get MAJ_AUTO_MINUTES)"; ok "Activées : vérification toutes les ${m:-15} minutes"; else avert "Échec, tu pourras réessayer : bash scripts/maj-auto.sh --installer"; fi
else
  info "Plus tard : bash $DIR/scripts/maj-auto.sh --installer"
fi

# ---------- 7. Récapitulatif ----------
etape "7/7 C'est prêt ! 🏉"
URL_JEU="${ADRESSE:-http://${IP_LOCALE:-IP-DU-SERVEUR}:$PORT}"
{
  echo "Mon Brémus — installé le $(date '+%d/%m/%Y à %H:%M') dans $DIR"
  echo
  echo "Site de présentation         : $URL_JEU"
  echo "Le jeu (web, PC, téléphone)  : $URL_JEU/jouer/"
  echo "Administration               : $URL_JEU/admin"
  echo "Clé d'administration         : $ADMIN_KEY"
  echo "Adresse à taper dans l'appli : $URL_JEU"
  case "$ACCES" in
    local) echo "(Réseau local seulement. Pour l'ouvrir sur Internet, relance l'installateur et choisis un autre accès.)" ;;
    cloudflared) echo "Accès : tunnel Cloudflare existant → $CIBLE" ;;
    proxy) echo "Accès : serveur web existant${PROXY:+ ($PROXY)}${PROXY_CONT:+ ($PROXY_CONT)} → $CIBLE" ;;
    tunnel) echo "Accès : tunnel Cloudflare de Mon Brémus → bremus:3000" ;;
  esac
  echo "Port du jeu sur ce serveur   : $PORT"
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
info "Étapes suivantes : le tuto docs/TUTO-SERVEUR.md (création de la ligue, appli Android, joueurs du Top 14)."
