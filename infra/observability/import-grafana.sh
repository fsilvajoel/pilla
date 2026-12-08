#!/usr/bin/env bash
# Cria Projetos > pilla e o dashboard de logs. Só cria objetos novos; não sobrescreve o que já existe.
# Requer GRAFANA_URL e um token de service account (papel Editor) em um arquivo fora do repositório.
set -euo pipefail

: "${GRAFANA_URL:?}"
token_file="${GRAFANA_TOKEN_FILE:-$HOME/.config/pilla/grafana.token}"
dir="$(cd "$(dirname "$0")" && pwd)"

api() {
  curl --silent --show-error --fail-with-body \
    -H @<(printf 'Authorization: Bearer %s' "$(<"$token_file")") \
    -H 'Content-Type: application/json' "$@"
  echo
}

folder() { # uid título [uid-pai]
  if api "$GRAFANA_URL/api/folders/$1" >/dev/null 2>&1; then return; fi
  api "$GRAFANA_URL/api/folders" \
    -d "$(jq -n --arg u "$1" --arg t "$2" --arg p "${3:-}" '{uid:$u,title:$t} + (if $p == "" then {} else {parentUid:$p} end)')"
}

folder projetos Projetos
folder projetos-pilla pilla projetos
api "$GRAFANA_URL/api/dashboards/db" \
  -d "$(jq '{dashboard: ., folderUid: "projetos-pilla", overwrite: false}' "$dir/pilla-logs.dashboard.json")"
