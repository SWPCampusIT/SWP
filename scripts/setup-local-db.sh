#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# setup-local-db.sh
# -----------------------------------------------------------------------------
# Erstellt eine lokale PostgreSQL-Instanz via Docker, legt (falls noetig) eine
# Datenbank an und importiert backend/SQL/db_backup_script.sql als Schema/
# Seed-Daten. Ziel ist eine replizierte Umgebung der Prod-Datenbank.
#
# Verwendung:
#   ./scripts/setup-local-db.sh
#       --recreate           # (optional) Volume neu anlegen
#       --skip-import        # ueberspringt Schema/Seed-Import
#       --schema-file <pfad> # alternatives Schema-SQL
#       --seed-file <pfad>   # alternative Seed-Daten
#       --skip-seed          # nur Schema, keine Seed-Daten
#
# Konfigurierbare Umgebungsvariablen (mit Defaults):
#   POSTGRES_VERSION=15
#   DB_CONTAINER_NAME=swp-local-postgres
#   DB_VOLUME_NAME=swp-local-postgres-data
#   DB_PORT=5433                # Host-Port -> 5432 im Container
#   DB_NAME=mydb
#   POSTGRES_SUPERUSER=postgres
#   POSTGRES_SUPERPASS=postgres
#
# Voraussetzung: Docker (Linux/Mac/Windows via Docker Desktop) und Zugriff auf
#   backend/SQL/db_backup_script.sql.
set -euo pipefail

SCRIPT_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_ROOT/.." && pwd)"
DEFAULT_SCHEMA_SQL="$REPO_ROOT/backend/SQL/db_backup_script.sql"
DEFAULT_SEED_SQL="$REPO_ROOT/backend/SQL/db_seed_data.sql"

POSTGRES_VERSION="${POSTGRES_VERSION:-15}"
DB_CONTAINER_NAME="${DB_CONTAINER_NAME:-swp-local-postgres}"
DB_VOLUME_NAME="${DB_VOLUME_NAME:-swp-local-postgres-data}"
DB_PORT="${DB_PORT:-5433}"
DB_NAME="${DB_NAME:-mydb}"
POSTGRES_SUPERUSER="${POSTGRES_SUPERUSER:-postgres}"
POSTGRES_SUPERPASS="${POSTGRES_SUPERPASS:-postgres}"
SCHEMA_SQL="$DEFAULT_SCHEMA_SQL"
SEED_SQL="$DEFAULT_SEED_SQL"
RECREATE_CONTAINER=false
SKIP_IMPORT=false
SKIP_SEED=false

usage() {
    cat <<EOF
Verwendung: $(basename "$0") [Optionen]

Optionen:
  --recreate              Volume entfernen und neu aufsetzen
  --skip-import           Schema-/Seed-Import überspringen (nur Container starten)
  --schema-file <pfad>    alternatives Schema-SQL verwenden (Default: $DEFAULT_SCHEMA_SQL)
  --seed-file <pfad>      alternative Seed-Daten verwenden (Default: $DEFAULT_SEED_SQL)
  --skip-seed             Seed-Datei nicht importieren, nur Schema
  --sql-file <pfad>       (veraltet) Alias für --schema-file
  -h, --help            zeigt diese Hilfe
EOF
}

while [[ $# -gt 0 ]]; do
    case "$1" in
        --recreate)
            RECREATE_CONTAINER=true
            shift
            ;;
        --skip-import)
            SKIP_IMPORT=true
            shift
            ;;
        --schema-file|--sql-file)
            [[ $# -ge 2 ]] || { echo "$1 benötigt einen Pfad" >&2; exit 1; }
            SCHEMA_SQL="$2"
            shift 2
            ;;
        --seed-file)
            [[ $# -ge 2 ]] || { echo "--seed-file benötigt einen Pfad" >&2; exit 1; }
            SEED_SQL="$2"
            shift 2
            ;;
        --skip-seed)
            SKIP_SEED=true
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

log()  { printf '%s\n' "$*"; }
info() { log "[Info] $*"; }
warn() { log "[Warnung] $*" >&2; }
fail() { log "[Fehler] $*" >&2; exit 1; }

ensure_command() {
    command -v "$1" >/dev/null 2>&1 || fail "$1 wurde nicht gefunden. Bitte installieren und im PATH bereitstellen."
}

ensure_command docker

[[ -f "$SCHEMA_SQL" ]] || fail "Schema-Datei $SCHEMA_SQL wurde nicht gefunden."
if [[ ! -f "$SEED_SQL" ]]; then
    warn "Seed-Datei $SEED_SQL wurde nicht gefunden. Seed-Import wird übersprungen."
    SKIP_SEED=true
fi

volume_exists() {
    docker volume ls -q | grep -Fx "$DB_VOLUME_NAME" >/dev/null 2>&1
}

remove_volume() {
    if volume_exists; then
        info "Entferne Volume $DB_VOLUME_NAME..."
        docker volume rm "$DB_VOLUME_NAME" >/dev/null 2>&1 || true
    fi
}

if [[ "$RECREATE_CONTAINER" == true ]]; then
    remove_volume
fi

info "Erstelle Docker-Volume $DB_VOLUME_NAME (falls nicht vorhanden)..."
docker volume create "$DB_VOLUME_NAME" >/dev/null

if docker ps --format '{{.Names}}' | grep -Fx "$DB_CONTAINER_NAME" >/dev/null 2>&1; then
    info "Container $DB_CONTAINER_NAME läuft bereits."
else
    if docker ps -a --format '{{.Names}}' | grep -Fx "$DB_CONTAINER_NAME" >/dev/null 2>&1; then
        warn "Ein gestoppter Container mit dem Namen $DB_CONTAINER_NAME wurde gefunden und entfernt."
        docker rm "$DB_CONTAINER_NAME" >/dev/null 2>&1 || true
    fi

    info "Starte neuen PostgreSQL-Container ($DB_CONTAINER_NAME)..."
    docker run -d --rm \
        --name "$DB_CONTAINER_NAME" \
        -e POSTGRES_USER="$POSTGRES_SUPERUSER" \
        -e POSTGRES_PASSWORD="$POSTGRES_SUPERPASS" \
        -e POSTGRES_DB=postgres \
        -p "${DB_PORT}:5432" \
        -v "${DB_VOLUME_NAME}:/var/lib/postgresql/data" \
        "postgres:${POSTGRES_VERSION}" >/dev/null
fi

wait_for_postgres() {
    local retries=30
    local attempt=1
    while (( attempt <= retries )); do
        if docker exec "$DB_CONTAINER_NAME" pg_isready -U "$POSTGRES_SUPERUSER" -d postgres >/dev/null 2>&1; then
            return 0
        fi
        sleep 2
        ((attempt++))
    done
    return 1
}

info "Warte auf PostgreSQL..."
wait_for_postgres || fail "PostgreSQL im Container wurde nicht bereit."

if [[ "$SKIP_IMPORT" == false ]]; then
    info "Setze Datenbank $DB_NAME zurueck..."
    docker exec -e PGPASSWORD="$POSTGRES_SUPERPASS" "$DB_CONTAINER_NAME" psql -v ON_ERROR_STOP=1 -U "$POSTGRES_SUPERUSER" -d postgres \
        -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${DB_NAME}' AND pid <> pg_backend_pid();" >/dev/null 2>&1 || true
    docker exec -e PGPASSWORD="$POSTGRES_SUPERPASS" "$DB_CONTAINER_NAME" psql -v ON_ERROR_STOP=1 -U "$POSTGRES_SUPERUSER" -d postgres \
        -c "DROP DATABASE IF EXISTS ${DB_NAME};" >/dev/null
    docker exec -e PGPASSWORD="$POSTGRES_SUPERPASS" "$DB_CONTAINER_NAME" psql -v ON_ERROR_STOP=1 -U "$POSTGRES_SUPERUSER" -d postgres \
        -c "CREATE DATABASE ${DB_NAME};" >/dev/null

    info "Bereinige vorhandene Rollen..."
    docker exec -e PGPASSWORD="$POSTGRES_SUPERPASS" "$DB_CONTAINER_NAME" psql -v ON_ERROR_STOP=1 -U "$POSTGRES_SUPERUSER" -d postgres \
        -c "DO \$\$BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swp_app_rw') THEN EXECUTE 'DROP ROLE swp_app_rw'; END IF; END\$\$;" >/dev/null

    info "Importiere Schema ($SCHEMA_SQL) ..."
    docker exec -i -e PGPASSWORD="$POSTGRES_SUPERPASS" "$DB_CONTAINER_NAME" \
        psql -v ON_ERROR_STOP=1 -U "$POSTGRES_SUPERUSER" -d "$DB_NAME" <"$SCHEMA_SQL"
    info "Schema-Import abgeschlossen."

    info "Bereinige Tabellen fuer Seed-Import..."
    docker exec -e PGPASSWORD="$POSTGRES_SUPERPASS" "$DB_CONTAINER_NAME" \
        psql -v ON_ERROR_STOP=1 -U "$POSTGRES_SUPERUSER" -d "$DB_NAME" \
        -c "DO \$\$DECLARE r record; BEGIN FOR r IN SELECT schemaname, tablename FROM pg_tables WHERE schemaname='public' LOOP EXECUTE 'TRUNCATE TABLE ' || quote_ident(r.schemaname) || '.' || quote_ident(r.tablename) || ' RESTART IDENTITY CASCADE'; END LOOP; END\$\$;"

    if [[ "$SKIP_SEED" == false ]]; then
        info "Importiere Seed-Daten ($SEED_SQL) ..."
        docker exec -i -e PGPASSWORD="$POSTGRES_SUPERPASS" "$DB_CONTAINER_NAME" \
            psql -v ON_ERROR_STOP=1 -U "$POSTGRES_SUPERUSER" -d "$DB_NAME" <"$SEED_SQL"
        info "Seed-Import abgeschlossen."
    fi
else
    info "Import wurde ausgelassen (--skip-import)."
fi

cat <<EOF
------------------------------------------------------------------------------
Lokale PostgreSQL-Instanz laeuft.

  Container:   $DB_CONTAINER_NAME
  Host-Port:   $DB_PORT (weitergeleitet auf Container-Port 5432)
  DB-Name:     $DB_NAME
  Superuser:   $POSTGRES_SUPERUSER / $POSTGRES_SUPERPASS

Verbinden (psql):
  PGPASSWORD=$POSTGRES_SUPERPASS psql -h localhost -p $DB_PORT -U $POSTGRES_SUPERUSER -d $DB_NAME

Container stoppen/starten:
  docker stop $DB_CONTAINER_NAME
  docker start $DB_CONTAINER_NAME
------------------------------------------------------------------------------
EOF
