#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# start-dev.sh
# -----------------------------------------------------------------------------
# Startet Backend (FastAPI) und Frontend (Next.js) fuer die lokale Entwicklung
# unter Linux. Verhalten entspricht dem PowerShell-Skript start-dev.ps1.
#
# Verwendung:
#   ./scripts/start-dev.sh            # Fuehrt Installationen durch (pip/npm)
#   ./scripts/start-dev.sh --skip-install
#
# Voraussetzungen:
#   - Python 3.13.7 (python3.13 im PATH, erstellt via altinstall)
#   - Node.js inkl. npm
#   - curl, tar (fuer Mailpit-Download)
#
# Das Skript legt automatisch backend/.venv an und startet Mailpit, Backend und
# Frontend (moeglichst in separaten Terminalfenstern).
set -euo pipefail

SKIP_INSTALL=false
DB_SCRIPT_NAME="setup-local-db.sh"
DB_CONTAINER_NAME="${DB_CONTAINER_NAME:-swp-local-postgres}"
LOCAL_DATABASE_URL="${LOCAL_DATABASE_URL:-postgresql://swp_app_rw:coszof-nepre8-fAbqy@localhost:5433/mydb}"
DB_VIEWER_ENABLED="${DB_VIEWER_ENABLED:-true}"
DB_VIEWER_PORT="${DB_VIEWER_PORT:-8081}"
DB_VIEWER_CONTAINER="${DB_VIEWER_CONTAINER:-swp-local-pgweb}"
DB_VIEWER_IMAGE="${DB_VIEWER_IMAGE:-sosedoff/pgweb:latest}"
TERMINAL_PIDS=()

usage() {
    cat <<EOF
Verwendung: $(basename "$0") [--skip-install]

Optionen:
  --skip-install   ueberspringt pip install / npm install
  -h, --help       zeigt diese Hilfe
EOF
}

while [[ $# -gt 0 ]]; do
    case "$1" in
        --skip-install|-s)
            SKIP_INSTALL=true
            shift
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            echo "Unbekannte Option: $1" >&2
            usage
            exit 1
            ;;
    esac
done

SCRIPT_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_ROOT/.." && pwd)"
BACKEND_PATH="$REPO_ROOT/backend"
FRONTEND_PATH="$REPO_ROOT/frontend"
VENV_PATH="$BACKEND_PATH/.venv"
PYTHON_EXE="$VENV_PATH/bin/python"
TOOLS_PATH="$REPO_ROOT/tools"
DB_SCRIPT="$SCRIPT_ROOT/$DB_SCRIPT_NAME"
TERMINAL_PID_FILE="$REPO_ROOT/.dev_terminals"
> "$TERMINAL_PID_FILE"
MAILPIT_DIR="$TOOLS_PATH/mailpit"
MAILPIT_BIN="$MAILPIT_DIR/mailpit"
MAILPIT_ARCHIVE="$TOOLS_PATH/mailpit.tar.gz"
MAILPIT_URL="https://github.com/axllent/mailpit/releases/download/v1.27.10/mailpit-linux-amd64.tar.gz"

log()  { printf '%s\n' "$*"; }
info() { log "[Info] $*"; }
warn() { log "[Warnung] $*" >&2; }
fail() { log "[Fehler] $*" >&2; exit 1; }

trim() {
    local var="$*"
    # shellcheck disable=SC2001
    echo "$(sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' <<<"$var")"
}

load_dotenv() {
    local dotenv_file="$1"
    [[ -f "$dotenv_file" ]] || return

    while IFS= read -r line || [[ -n "$line" ]]; do
        line="$(trim "$line")"
        [[ -z "$line" || "${line:0:1}" == "#" ]] && continue

        if [[ "$line" =~ ^([^=]+)=(.*)$ ]]; then
            local name
            local value
            name="$(trim "${BASH_REMATCH[1]}")"
            value="$(trim "${BASH_REMATCH[2]}")"

            local first_char="${value:0:1}"
            local last_char="${value: -1}"
            if [[ "$first_char" == "\"" && "$last_char" == "\"" ]] || [[ "$first_char" == "'" && "$last_char" == "'" ]]; then
                value="${value:1:${#value}-2}"
            fi

            if [[ -n "$name" ]]; then
                export "$name=$value"
            fi
        fi
    done <"$dotenv_file"
}

ensure_path_exists() {
    local path="$1"
    local desc="$2"
    [[ -d "$path" ]] || fail "$desc wurde nicht gefunden: $path"
}

ensure_command() {
    local cmd="$1"
    local message="$2"
    command -v "$cmd" >/dev/null 2>&1 || fail "$message"
}

launch_in_terminal() {
    local title="$1"
    local command="$2"

    if command -v gnome-terminal >/dev/null 2>&1; then
        env START_DEV_CMD="$command" gnome-terminal --title="$title" -- bash -c 'eval "$START_DEV_CMD"' &
    elif command -v xfce4-terminal >/dev/null 2>&1; then
        env START_DEV_CMD="$command" xfce4-terminal --title="$title" --command="bash -c 'eval \"$START_DEV_CMD\"'" &
    elif command -v konsole >/dev/null 2>&1; then
        env START_DEV_CMD="$command" konsole --new-tab -p tabtitle="$title" -e bash -c 'eval "$START_DEV_CMD"' &
    elif command -v xterm >/dev/null 2>&1; then
        env START_DEV_CMD="$command" xterm -T "$title" -e bash -c 'eval "$START_DEV_CMD"' &
    else
        warn "Kein bekanntes Terminalprogramm gefunden - starte '$title' im Hintergrund."
        env START_DEV_CMD="$command" bash -c 'eval "$START_DEV_CMD"' &
    fi

    TERMINAL_PIDS+=("$!")
    echo "$!" >>"$TERMINAL_PID_FILE"
}

wait_for_terminals() {
    if [[ "${#TERMINAL_PIDS[@]}" -eq 0 ]]; then
        return
    fi
    wait "${TERMINAL_PIDS[@]}" || true
}

start_local_database() {
    [[ -f "$DB_SCRIPT" ]] || fail "Datenbank-Skript wurde nicht gefunden: $DB_SCRIPT"
    ensure_command docker "Docker wurde nicht gefunden. Bitte installieren und im PATH bereitstellen."
    info "Initialisiere lokale PostgreSQL-Datenbank via $DB_SCRIPT_NAME ..."
    DB_CONTAINER_NAME="$DB_CONTAINER_NAME" bash "$DB_SCRIPT"
}

force_local_database_url() {
    local current="${DATABASE_URL:-}"
    if [[ -z "$current" || "$current" == *"camput-it-swp-projekt"* ]]; then
        warn "DATABASE_URL verweist auf die Prod-Instanz oder ist leer - verwende lokale URL."
        export DATABASE_URL="$LOCAL_DATABASE_URL"
    fi
}

start_db_viewer() {
    case "${DB_VIEWER_ENABLED,,}" in
        true|1|yes|on) ;;
        *) info "DB-Viewer deaktiviert (DB_VIEWER_ENABLED=$DB_VIEWER_ENABLED)."; return ;;
    esac

    ensure_command docker "Docker wurde nicht gefunden. Bitte installieren und im PATH bereitstellen."
    local normalized_url="${LOCAL_DATABASE_URL/postgresql:\/\//postgres:\/\/}"
    normalized_url="${normalized_url%%\?*}"
    normalized_url="${normalized_url}?sslmode=disable"

    if docker ps --format '{{.Names}}' | grep -Fx "$DB_VIEWER_CONTAINER" >/dev/null 2>&1; then
        info "DB-Viewer ($DB_VIEWER_CONTAINER) läuft bereits: http://localhost:${DB_VIEWER_PORT}"
        return
    fi

    info "Starte DB-Viewer ($DB_VIEWER_CONTAINER) auf http://localhost:${DB_VIEWER_PORT} ..."
    docker run -d --rm \
        --name "$DB_VIEWER_CONTAINER" \
        --network host \
        -e "DATABASE_URL=$normalized_url" \
        "$DB_VIEWER_IMAGE" >/dev/null 2>&1 || warn "DB-Viewer konnte nicht gestartet werden."
}
ensure_path_exists "$BACKEND_PATH" "Backend-Verzeichnis"
ensure_path_exists "$FRONTEND_PATH" "Frontend-Verzeichnis"
ensure_command npm "npm wurde nicht gefunden. Bitte Node.js inkl. npm installieren."

start_local_database

load_dotenv "$BACKEND_PATH/.env"
force_local_database_url
start_db_viewer

if [[ ! -x "$PYTHON_EXE" ]]; then
    info "Virtuelle Umgebung (.venv) nicht gefunden - versuche Python 3.13.7 zu verwenden..."
    ensure_command python3.13 "python3.13 wurde nicht gefunden. Bitte Python 3.13.7 installieren."

    PY_VERSION="$(python3.13 -c 'import platform; print(platform.python_version())' 2>/dev/null || true)"
    [[ -n "$PY_VERSION" ]] || fail "Python 3.13.7 wurde nicht gefunden."
    [[ "$PY_VERSION" == 3.13.7* ]] || fail "Gefundene Python-Version ist $PY_VERSION - benötigt wird 3.13.7."

    info "Erstelle virtuelle Umgebung..."
    python3.13 -m venv "$VENV_PATH" || fail "Erstellen der virtuellen Umgebung ist fehlgeschlagen."
    info "Virtuelle Umgebung erstellt unter $VENV_PATH"
fi

if [[ "$SKIP_INSTALL" == false ]]; then
    info "Installiere Python-Abhängigkeiten..."
    "$PYTHON_EXE" -m pip install --upgrade pip >/dev/null
    "$PYTHON_EXE" -m pip install -r "$BACKEND_PATH/requirements.txt" || fail "pip install ist fehlgeschlagen."

    if [[ ! -d "$FRONTEND_PATH/node_modules" ]]; then
        info "Installiere Node-Abhängigkeiten (npm install)..."
        (cd "$FRONTEND_PATH" && npm install) || fail "npm install ist fehlgeschlagen."
    fi
fi

if ! pgrep -x mailpit >/dev/null 2>&1; then
    if [[ ! -x "$MAILPIT_BIN" ]]; then
        info "Mailpit nicht gefunden - lade $MAILPIT_URL ..."
        mkdir -p "$MAILPIT_DIR"
        curl -fsSL "$MAILPIT_URL" -o "$MAILPIT_ARCHIVE" || warn "Mailpit konnte nicht heruntergeladen werden."
        if [[ -f "$MAILPIT_ARCHIVE" ]]; then
            tar -xzf "$MAILPIT_ARCHIVE" -C "$MAILPIT_DIR"
            rm -f "$MAILPIT_ARCHIVE"

            if [[ ! -x "$MAILPIT_BIN" ]]; then
                found_bin="$(find "$MAILPIT_DIR" -maxdepth 2 -type f -name mailpit | head -n 1 || true)"
                if [[ -n "$found_bin" ]]; then
                    mv "$found_bin" "$MAILPIT_BIN"
                fi
            fi
            chmod +x "$MAILPIT_BIN" 2>/dev/null || true
        fi
    fi

    if [[ -x "$MAILPIT_BIN" ]]; then
        info "Starte Mailpit (SMTP:1025, HTTP:8025)..."
        launch_in_terminal "Mailpit" "cd \"$MAILPIT_DIR\" && ./mailpit --listen 0.0.0.0:8025 --smtp 0.0.0.0:1025"
    else
        warn "Mailpit konnte nicht gestartet werden. Bitte manuell installieren (mailpit im PATH)."
    fi
else
    info "Mailpit läuft bereits."
fi

info "Starte Backend (uvicorn)..."
launch_in_terminal "Backend" "cd \"$REPO_ROOT\" && \"$PYTHON_EXE\" -m uvicorn backend.app.main:app --reload --port 8000"

info "Starte Frontend (npm run dev)..."
launch_in_terminal "Frontend" "cd \"$FRONTEND_PATH\" && npm run dev"

info "Backend und Frontend laufen nun in separaten Terminalfenstern (falls verfügbar)."
info "Schließe die Terminalfenster oder beende Prozesse, um alle Dienste zu stoppen."

wait_for_terminals
