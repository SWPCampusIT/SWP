#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# stop-dev.sh
# -----------------------------------------------------------------------------
# Stoppt lokale Entwicklungsdienste (Mailpit, Backend, Frontend) und
# exportiert den aktuellen Datenbankstand in backend/SQL/db_seed_data.sql,
# bevor der Postgres-Docker-Container gestoppt wird.
#
# Verwendung:
#   ./scripts/stop-dev.sh
#
# Konfigurierbare Variablen (Umgebung):
#   DB_CONTAINER_NAME  (Default: swp-local-postgres)
#   DB_NAME            (Default: mydb)
#   POSTGRES_SUPERUSER (Default: postgres)
#   POSTGRES_SUPERPASS (Default: postgres)
set -euo pipefail

SCRIPT_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_ROOT/.." && pwd)"
SEED_SQL="$REPO_ROOT/backend/SQL/db_seed_data.sql"
TERMINAL_PID_FILE="$REPO_ROOT/.dev_terminals"

DB_CONTAINER_NAME="${DB_CONTAINER_NAME:-swp-local-postgres}"
DB_NAME="${DB_NAME:-mydb}"
POSTGRES_SUPERUSER="${POSTGRES_SUPERUSER:-postgres}"
POSTGRES_SUPERPASS="${POSTGRES_SUPERPASS:-postgres}"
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

container_running() {
    command -v docker >/dev/null 2>&1 || return 1
    docker ps --format '{{.Names}}' | grep -Fx "$DB_CONTAINER_NAME" >/dev/null 2>&1
}

dump_seed_data() {
    if ! container_running; then
        warn "Postgres-Container ($DB_CONTAINER_NAME) laeuft nicht - Seed-Dump wird übersprungen."
        return
    fi

    mkdir -p "$(dirname "$SEED_SQL")"
    local tmp_file="${SEED_SQL}.tmp"

    info "Exportiere Datenbank ($DB_NAME) nach $SEED_SQL ..."
    docker exec -e PGPASSWORD="$POSTGRES_SUPERPASS" "$DB_CONTAINER_NAME" \
        pg_dump -U "$POSTGRES_SUPERUSER" -d "$DB_NAME" \
        --data-only --inserts --column-inserts >"$tmp_file"

    mv "$tmp_file" "$SEED_SQL"
    info "Seed-Dump aktualisiert. Bitte Datei ggf. committen: $SEED_SQL"
}

stop_container() {
    if ! container_running; then
        info "Docker-Container $DB_CONTAINER_NAME laeuft nicht."
        return
    fi

    info "Stoppe Docker-Container $DB_CONTAINER_NAME..."
    docker stop "$DB_CONTAINER_NAME" >/dev/null 2>&1 || warn "Konnte Container $DB_CONTAINER_NAME nicht stoppen."
}

stop_terminals() {
    if [[ ! -f "$TERMINAL_PID_FILE" ]]; then
        info "Keine Terminal-PID-Datei gefunden."
        return
    fi

    while IFS= read -r pid || [[ -n "$pid" ]]; do
        [[ -z "$pid" ]] && continue
        if kill -0 "$pid" >/dev/null 2>&1; then
            info "Schließe Terminal-Prozess $pid..."
            kill "$pid" >/dev/null 2>&1 || warn "Konnte Terminal-Prozess $pid nicht beenden."
        fi
    done <"$TERMINAL_PID_FILE"

    rm -f "$TERMINAL_PID_FILE"
}

kill_process "mailpit"
kill_process "uvicorn backend.app.main:app"
kill_process "npm run dev"

dump_seed_data
stop_container
if docker ps --format '{{.Names}}' | grep -Fx "$DB_VIEWER_CONTAINER" >/dev/null 2>&1; then
    info "Stoppe DB-Viewer $DB_VIEWER_CONTAINER..."
    docker stop "$DB_VIEWER_CONTAINER" >/dev/null 2>&1 || warn "Konnte DB-Viewer $DB_VIEWER_CONTAINER nicht stoppen."
fi
stop_terminals

info "Entwicklungsdienste wurden gestoppt."
