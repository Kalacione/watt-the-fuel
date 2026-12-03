#!/usr/bin/env bash
# Watt the Fuel : menu pour tester en local, déployer et mettre à jour.
# Usage : ./watt.sh   (aucune option à retenir)
set -uo pipefail

RACINE="$(cd "$(dirname "$0")" && pwd)"
APP="$RACINE/app"
BACK="$RACINE/backend"
PORT_LOCAL=8080
PID_LOCAL=""

# ---------- Affichage ----------
if [ -t 1 ]; then
  G=$'\e[1m'; V=$'\e[32m'; R=$'\e[31m'; J=$'\e[33m'; B=$'\e[36m'; N=$'\e[0m'
else
  G=; V=; R=; J=; B=; N=
fi
ok()    { echo "  ${V}✔${N} $*"; }
ko()    { echo "  ${R}✘${N} $*"; }
info()  { echo "  ${J}•${N} $*"; }
titre() { echo; echo "${G}${B}== $* ==${N}"; }
pause() { echo; read -rp "  Entrée pour revenir au menu… " _; }
oui()   { read -rp "  $1 [o/N] " r; [[ "$r" =~ ^[oOyY]$ ]]; }
a()     { command -v "$1" >/dev/null 2>&1; }

# ---------- Contexte ----------
env_val() { [ -f "$BACK/.env" ] && grep -E "^$1=" "$BACK/.env" | tail -1 | cut -d= -f2-; }
domaine() { local d; d="$(env_val DOMAINE)"; echo "${d:-localhost}"; }
url_prod() { echo "https://$(domaine)"; }
compose() { (cd "$BACK" && docker compose "$@"); }
docker_ok() { a docker && docker info >/dev/null 2>&1; }
port_pris() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

arreter_local() {
  if [ -n "$PID_LOCAL" ] && kill -0 "$PID_LOCAL" 2>/dev/null; then
    kill "$PID_LOCAL" 2>/dev/null; wait "$PID_LOCAL" 2>/dev/null
    PID_LOCAL=""; ok "Serveur local arrêté"
  fi
}
trap 'echo; arreter_local; echo "  Au revoir."; exit 0' INT TERM

# ---------- État ----------
etat() {
  titre "État"
  local br com
  br="$(git -C "$RACINE" branch --show-current 2>/dev/null)"
  com="$(git -C "$RACINE" log -1 --format='%h %s' 2>/dev/null)"
  [ -n "$br" ] && ok "Git : $br ($com)" || info "Pas de dépôt git"
  a node    && ok "Node $(node -v)"          || ko "Node absent (tests de l'app)"
  a cargo   && ok "Cargo présent"            || info "Cargo absent (tests Rust via Docker)"
  docker_ok && ok "Docker opérationnel"      || ko "Docker absent ou arrêté (déploiement)"
  if [ -f "$BACK/.env" ]; then
    ok ".env : DOMAINE=$(domaine), PWA=$(env_val DOSSIER_PWA)"
  else
    info "Pas de .env (créé à l'option Déployer)"
  fi
  if [ -n "$PID_LOCAL" ] && kill -0 "$PID_LOCAL" 2>/dev/null; then
    ok "PWA locale : http://localhost:$PORT_LOCAL"
  elif port_pris "$PORT_LOCAL"; then
    info "Port $PORT_LOCAL déjà pris par un autre programme"
  fi
  if docker_ok && [ -f "$BACK/.env" ]; then
    local en_route
    en_route="$(compose ps --status running --services 2>/dev/null | tr '\n' ' ')"
    if [ -n "$en_route" ]; then
      ok "Conteneurs en route : $en_route"
      local s
      s="$(curl -fsk --max-time 5 "$(url_prod)/api/sante" 2>/dev/null)"
      [ -n "$s" ] && ok "Santé api : $s" || ko "$(url_prod)/api/sante ne répond pas"
    else
      info "Aucun conteneur en route"
    fi
  fi
}

# ---------- Actions ----------
# lance "$2..." dans le dossier $1, montre le résumé, rend le code de sortie de la commande
lancer() {
  local dir=$1; shift
  local sortie code
  sortie="$(cd "$dir" && "$@" 2>&1)"; code=$?
  echo "$sortie" | grep -E '^# (pass|fail) |^test result' | sed 's/^/    /'
  [ $code = 0 ] || echo "$sortie" | tail -25 | sed 's/^/    /'
  return $code
}

tests() {
  titre "Tests"
  local echec=0
  if a node; then
    lancer "$APP" node --test && ok "App" || { ko "App"; echec=1; }
    lancer "$RACINE/docs/formules" node --test && ok "Formules" || { ko "Formules"; echec=1; }
  else
    ko "Node absent : installe Node ≥ 18 (https://nodejs.org)"; echec=1
  fi
  if a cargo; then
    info "Rust : la 1re compilation prend ~1 min"
    lancer "$BACK/api" cargo test --quiet && ok "Api Rust" || { ko "Api Rust"; echec=1; }
  elif docker_ok; then
    info "Rust via Docker (image rust:1-slim, ~1 Go au 1er lancement)"
    lancer "$BACK/api" docker run --rm -v "$BACK/api:/src" -w /src rust:1-slim cargo test --quiet \
      && ok "Api Rust" || { ko "Api Rust"; echec=1; }
  else
    ko "Ni Cargo ni Docker : tests Rust sautés"
  fi
  echo
  [ $echec = 0 ] && ok "${G}Tout est vert${N}" || ko "${G}Au moins un test échoue${N} (détail ci-dessus)"
}

servir_local() {
  titre "PWA en local"
  if [ -n "$PID_LOCAL" ] && kill -0 "$PID_LOCAL" 2>/dev/null; then
    ok "Déjà lancée : http://localhost:$PORT_LOCAL"; return
  fi
  if port_pris "$PORT_LOCAL"; then
    ko "Port $PORT_LOCAL déjà pris."; info "Plan B : ferme le programme qui l'utilise, ou ouvre $APP/index.html via un autre serveur."; return
  fi
  a python3 || { ko "python3 absent"; return; }
  (cd "$APP" && exec python3 -m http.server "$PORT_LOCAL" >/dev/null 2>&1) &
  PID_LOCAL=$!
  sleep 1
  if kill -0 "$PID_LOCAL" 2>/dev/null; then
    ok "PWA servie : ${G}http://localhost:$PORT_LOCAL${N}"
    info "Le GPS marche sur localhost. Données bornes : exemple fictif (app/data/bornes.json)."
    info "Elle reste lancée tant que le menu est ouvert (option 8 ou Ctrl+C pour arrêter)."
  else
    ko "Le serveur n'a pas démarré"; PID_LOCAL=""
  fi
}

preparer_env() {
  [ -f "$BACK/.env" ] && return 0
  info "Pas de .env : on le crée."
  local d
  read -rp "  Domaine (DNS A/AAAA vers ce serveur) ou « localhost » pour tester : " d
  d="${d:-localhost}"
  cp "$BACK/.env.example" "$BACK/.env"
  sed -i "s|^DOMAINE=.*|DOMAINE=$d|; s|^DOSSIER_PWA=.*|DOSSIER_PWA=../app|" "$BACK/.env"
  ok ".env créé (DOMAINE=$d, PWA=../app). Modifiable dans backend/.env"
}

deployer() {
  titre "Déployer (Docker)"
  docker_ok || { ko "Docker absent ou arrêté."; info "Plan B : sudo systemctl start docker, puis relance."; return; }
  preparer_env
  info "Ports 80 et 443 doivent être ouverts. 1re construction : ~3 min."
  oui "Construire et lancer maintenant ?" || return
  if compose up -d --build; then
    ok "Conteneurs lancés"
    info "1re génération de bornes.json en cours (~1 min) : option 7 pour suivre les journaux."
    sleep 3; etat
    echo; ok "URL : ${G}$(url_prod)${N}"
  else
    ko "Échec du lancement."
    info "Plan B : option 7 (journaux), vérifie le DNS et les ports, puis relance."
  fi
}

mettre_a_jour() {
  titre "Mettre à jour"
  info "Avant : $(git -C "$RACINE" log -1 --format='%h %s')"
  if git -C "$RACINE" pull --ff-only; then
    ok "Code à jour : $(git -C "$RACINE" log -1 --format='%h %s')"
  else
    ko "git pull refusé (modifs locales ?)."
    info "Plan B : git -C \"$RACINE\" status, puis git stash et relance."
    return
  fi
  info "Pense à incrémenter CACHE dans app/sw.js si la PWA a changé."
  if docker_ok && [ -f "$BACK/.env" ] && oui "Reconstruire et relancer les conteneurs ?"; then
    compose pull && compose up -d --build && ok "Conteneurs à jour" || ko "Échec : option 7 pour les journaux"
    sleep 3; etat
    echo; ok "URL : ${G}$(url_prod)${N}"
  fi
}

generer() {
  titre "Régénérer bornes.json + rapport de couverture"
  docker_ok || { ko "Docker absent ou arrêté"; return; }
  compose ps --status running --services 2>/dev/null | grep -qx api \
    || { ko "L'api ne tourne pas."; info "Plan B : option 4 (Déployer) d'abord."; return; }
  info "Téléchargement des données data.gouv (~1 min)…"
  if compose exec api api generer; then
    ok "Généré. Vérifie : $(url_prod)/data/bornes.json"
  else
    ko "Échec : l'ancien bornes.json est gardé."
    info "Plan B : réessaie plus tard (data.gouv indisponible ?) ou option 7."
  fi
}

journaux() {
  titre "Journaux de l'api (Ctrl+C pour revenir)"
  docker_ok || { ko "Docker absent"; return; }
  trap ':' INT
  compose logs -f --tail 50 api
  trap 'echo; arreter_local; echo "  Au revoir."; exit 0' INT TERM
}

stopper() {
  titre "Tout arrêter"
  arreter_local
  if docker_ok && [ -f "$BACK/.env" ] && oui "Arrêter aussi les conteneurs (le site sera hors ligne) ?"; then
    compose down && ok "Conteneurs arrêtés (données gardées dans les volumes)"
  fi
}

# ---------- Menu ----------
while true; do
  clear 2>/dev/null
  echo "${G}${V}  ⚡⛽  Watt the Fuel${N}"
  etat
  cat <<EOF

${G}Que veux-tu faire ?${N}
  1) Lancer les tests (app, formules, api Rust)
  2) Servir la PWA en local (http://localhost:$PORT_LOCAL)
  3) Rafraîchir l'état
  4) Déployer (Docker : Caddy + api)
  5) Mettre à jour (git pull + reconstruire)
  6) Régénérer bornes.json + rapport de couverture
  7) Voir les journaux de l'api
  8) Tout arrêter
  0) Quitter
EOF
  read -rp "  Choix : " c
  case "$c" in
    1) tests; pause ;;
    2) servir_local; pause ;;
    3) ;;
    4) deployer; pause ;;
    5) mettre_a_jour; pause ;;
    6) generer; pause ;;
    7) journaux ;;
    8) stopper; pause ;;
    0|q) arreter_local; echo "  Au revoir."; exit 0 ;;
    *) info "Choix inconnu"; sleep 1 ;;
  esac
done
