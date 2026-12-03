#!/usr/bin/env bash
# Watt the Fuel : menu de dev (tests, PWA en local). Mise en ligne : README, « Mise en ligne ».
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
a()     { command -v "$1" >/dev/null 2>&1; }

# ---------- Contexte ----------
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
  docker_ok && ok "Docker opérationnel"      || info "Docker absent (tests Rust sans cargo)"
  if [ -n "$PID_LOCAL" ] && kill -0 "$PID_LOCAL" 2>/dev/null; then
    ok "PWA locale : http://localhost:$PORT_LOCAL"
  elif port_pris "$PORT_LOCAL"; then
    info "Port $PORT_LOCAL déjà pris par un autre programme"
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
    info "Elle reste lancée tant que le menu est ouvert (option 4 ou Ctrl+C pour arrêter)."
  else
    ko "Le serveur n'a pas démarré"; PID_LOCAL=""
  fi
}

stopper() {
  titre "Arrêter la PWA locale"
  arreter_local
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
  4) Arrêter la PWA locale
  0) Quitter
EOF
  read -rp "  Choix : " c
  case "$c" in
    1) tests; pause ;;
    2) servir_local; pause ;;
    3) ;;
    4) stopper; pause ;;
    0|q) arreter_local; echo "  Au revoir."; exit 0 ;;
    *) info "Choix inconnu"; sleep 1 ;;
  esac
done
