#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# kill-dev.sh
# -----------------------------------------------------------------------------
# Schliesst alle durch start-dev.sh gestarteten Terminalprozesse und entfernt
# den lokalen Postgres-Container zwangsweise (docker rm -f).
#
# Verwendung:
#   ./scripts/kill-dev.sh
# -----------------------------------------------------------------------------
set -euo pipefail

SCRIPT_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_ROOT/.." && pwd)"
TERMINAL_PID_FILE="$REPO_ROOT/.dev_terminals"
DB_CONTAINER_NAME="${DB_CONTAINER_NAME:-swp-local-postgres}"
DB_VIEWER_CONTAINER="${DB_VIEWER_CONTAINER:-swp-local-pgweb}"

log()  { printf '%s\n' "$*"; }
info() { log "[Info] $*"; }
warn() { log "[Warnung] $*" >&2; }

kill_process() {
    local pattern="$1"
    if pgrep -f "$pattern" >/dev/null 2>&1; then
        info "Beende Prozesse mit Pattern '$pattern'..."
        pkill -f "$pattern" || warn "Konnte Prozesse fuer '$pattern' nicht stoppen."
    else
        info "Keine Prozesse fuer '$pattern' gefunden."
    fi
}

kill_terminals() {
    if [[ ! -f "$TERMINAL_PID_FILE" ]]; then
        info "Keine Terminal-PID-Datei gefunden. Überspringe Terminal-Stop."
        return
    fi

    while IFS= read -r pid || [[ -n "$pid" ]]; do
        [[ -z "$pid" ]] && continue
        if kill -0 "$pid" >/dev/null 2>&1; then
            info "Beende Terminal-Prozess $pid..."
            kill "$pid" >/dev/null 2>&1 || warn "TERM für $pid fehlgeschlagen."
            sleep 0.5
            if kill -0 "$pid" >/dev/null 2>&1; then
                warn "Prozess $pid antwortet nicht - sende SIGKILL."
                kill -9 "$pid" >/dev/null 2>&1 || warn "SIGKILL für $pid fehlgeschlagen."
            fi
        fi
    done <"$TERMINAL_PID_FILE"

    rm -f "$TERMINAL_PID_FILE"
}

remove_container() {
    if ! command -v docker >/dev/null 2>&1; then
        warn "Docker nicht gefunden - Container kann nicht entfernt werden."
        return
    fi

    if docker ps -a --format '{{.Names}}' | grep -Fx "$DB_CONTAINER_NAME" >/dev/null 2>&1; then
        info "Entferne Docker-Container $DB_CONTAINER_NAME (docker rm -f)..."
        docker rm -f "$DB_CONTAINER_NAME" >/dev/null 2>&1 || warn "Konnte Container $DB_CONTAINER_NAME nicht entfernen."
    else
        info "Container $DB_CONTAINER_NAME existiert nicht."
    fi

    if docker ps -a --format '{{.Names}}' | grep -Fx "$DB_VIEWER_CONTAINER" >/dev/null 2>&1; then
        info "Entferne DB-Viewer $DB_VIEWER_CONTAINER (docker rm -f)..."
        docker rm -f "$DB_VIEWER_CONTAINER" >/dev/null 2>&1 || warn "Konnte DB-Viewer $DB_VIEWER_CONTAINER nicht entfernen."
    else
        info "DB-Viewer-Container $DB_VIEWER_CONTAINER existiert nicht."
    fi
}

kill_process "mailpit"
kill_process "uvicorn backend.app.main:app"
kill_process "npm run dev"
kill_terminals
remove_container

info "Alle bekannten Terminalprozesse beendet und Container bereinigt."
