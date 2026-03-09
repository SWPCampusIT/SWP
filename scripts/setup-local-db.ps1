#!/usr/bin/env pwsh
# -----------------------------------------------------------------------------
# setup-local-db.ps1
# -----------------------------------------------------------------------------
# Erstellt eine lokale PostgreSQL-Instanz via Docker, legt (falls noetig) eine
# Datenbank an und importiert backend/SQL/db_backup_script.sql als Schema/
# Seed-Daten. Verhalten entspricht setup-local-db.sh, nur fuer Windows.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Show-Usage {
    @"
Verwendung: .\setup-local-db.ps1 [Optionen]

Optionen:
  --recreate              Volume entfernen und neu aufsetzen
  --skip-import           Schema-/Seed-Import ueberspringen
  --schema-file <pfad>    alternatives Schema-SQL
  --seed-file <pfad>      alternative Seed-Daten
  --skip-seed             Seed-Datei nicht importieren, nur Schema
  --sql-file <pfad>       (veraltet) Alias fuer --schema-file
  -h, --help              zeigt diese Hilfe
"@
}

function Write-Info { param([string]$Message) Write-Host "[Info] $Message" }
function Write-Warn {
    param([string]$Message)
    Write-Host "[Warnung] $Message" -ForegroundColor Yellow
}
function Fail { param([string]$Message) throw "[Fehler] $Message" }

function New-NormalizedSqlFile {
    param([string]$SqlPath)
    $content = Get-Content -LiteralPath $SqlPath -Raw -Encoding UTF8
    $content = $content.Replace("`r","")
    $content = $content -replace '(?m)^\s*\\restrict.*\n', ''
    $content = $content -replace '(?m)^\s*\\unrestrict.*\n', ''
    $tempPath = Join-Path ([System.IO.Path]::GetTempPath()) ("psql_" + [System.IO.Path]::GetRandomFileName() + ".sql")
    Set-Content -LiteralPath $tempPath -Value $content -Encoding UTF8
    return $tempPath
}

function Ensure-Command {
    param([string]$CommandName, [string]$ErrorMessage)
    if (-not (Get-Command $CommandName -ErrorAction SilentlyContinue)) {
        if ([string]::IsNullOrWhiteSpace($ErrorMessage)) {
            Fail "$CommandName wurde nicht gefunden. Bitte im PATH bereitstellen."
        } else {
            Fail $ErrorMessage
        }
    }
}

$ScriptRoot = Split-Path -Parent $PSCommandPath
$RepoRoot = Split-Path -Parent $ScriptRoot
$DefaultSchemaSql = Join-Path $RepoRoot 'backend\SQL\db_backup_script.sql'
$DefaultSeedSql = Join-Path $RepoRoot 'backend\SQL\db_seed_data.sql'

$PostgresVersion = if ($env:POSTGRES_VERSION) { $env:POSTGRES_VERSION } else { '15' }
$DbContainerName = if ($env:DB_CONTAINER_NAME) { $env:DB_CONTAINER_NAME } else { 'swp-local-postgres' }
$DbVolumeName = if ($env:DB_VOLUME_NAME) { $env:DB_VOLUME_NAME } else { 'swp-local-postgres-data' }
$DbPort = if ($env:DB_PORT) { $env:DB_PORT } else { '5433' }
$DbName = if ($env:DB_NAME) { $env:DB_NAME } else { 'mydb' }
$PostgresSuperUser = if ($env:POSTGRES_SUPERUSER) { $env:POSTGRES_SUPERUSER } else { 'postgres' }
$PostgresSuperPass = if ($env:POSTGRES_SUPERPASS) { $env:POSTGRES_SUPERPASS } else { 'postgres' }

$SchemaSql = $DefaultSchemaSql
$SeedSql = $DefaultSeedSql
$RecreateContainer = $false
$SkipImport = $false
$SkipSeed = $false

$idx = 0
while ($idx -lt $args.Count) {
    $arg = $args[$idx]
    switch ($arg) {
        '--recreate' { $RecreateContainer = $true }
        '--skip-import' { $SkipImport = $true }
        '--skip-seed' { $SkipSeed = $true }
        '--schema-file' { 
            if ($idx + 1 -ge $args.Count) { Fail "--schema-file benoetigt einen Pfad." }
            $SchemaSql = $args[$idx + 1]; $idx++
        }
        '--sql-file' {
            if ($idx + 1 -ge $args.Count) { Fail "--sql-file benoetigt einen Pfad." }
            $SchemaSql = $args[$idx + 1]; $idx++
        }
        '--seed-file' {
            if ($idx + 1 -ge $args.Count) { Fail "--seed-file benoetigt einen Pfad." }
            $SeedSql = $args[$idx + 1]; $idx++
        }
        '-h' { Show-Usage; exit 0 }
        '--help' { Show-Usage; exit 0 }
        default {
            Fail "Unbekannte Option: $arg"
        }
    }
    $idx++
}

Ensure-Command -CommandName 'docker' -ErrorMessage 'docker wurde nicht gefunden. Bitte installieren und im PATH bereitstellen.'

if (-not (Test-Path $SchemaSql)) {
    Fail "Schema-Datei $SchemaSql wurde nicht gefunden."
}
if (-not (Test-Path $SeedSql)) {
    Write-Warn "Seed-Datei $SeedSql wurde nicht gefunden. Seed-Import wird uebersprungen."
    $SkipSeed = $true
}

function Volume-Exists {
    param([string]$Name)
    $volumes = docker volume ls -q 2>$null
    return $volumes -contains $Name
}

function Remove-Volume {
    param([string]$Name)
    if (Volume-Exists -Name $Name) {
        $attachedContainers = docker ps -a --filter "volume=$Name" --format "{{.ID}}" 2>$null
        if ($attachedContainers) {
            Write-Warn "Volume $Name wird von vorhandenen Containern genutzt. Entferne diese zuerst..."
            foreach ($containerId in $attachedContainers) {
                if (-not [string]::IsNullOrWhiteSpace($containerId)) {
                    docker rm -f $containerId *> $null
                }
            }
        }
        Write-Info "Entferne Volume $Name..."
        docker volume rm $Name *> $null
    }
}

if ($RecreateContainer) {
    Remove-Volume -Name $DbVolumeName
}

Write-Info "Erstelle Docker-Volume $DbVolumeName (falls nicht vorhanden)..."
docker volume create $DbVolumeName *> $null

$containerRunning = docker ps --format '{{.Names}}' 2>$null | Where-Object { $_ -eq $DbContainerName }
if ($containerRunning) {
    Write-Info "Container $DbContainerName laeuft bereits."
} else {
    $existingContainer = docker ps -a --format '{{.Names}}' 2>$null | Where-Object { $_ -eq $DbContainerName }
    if ($existingContainer) {
        Write-Warn "Gestoppter Container $DbContainerName gefunden und entfernt."
        docker rm $DbContainerName *> $null
    }

    Write-Info "Starte neuen PostgreSQL-Container ($DbContainerName)..."
    docker run -d --rm `
        --name $DbContainerName `
        -e "POSTGRES_USER=$PostgresSuperUser" `
        -e "POSTGRES_PASSWORD=$PostgresSuperPass" `
        -e "POSTGRES_DB=postgres" `
        -p "$DbPort`:5432" `
        -v "$DbVolumeName`:/var/lib/postgresql/data" `
        "postgres:$PostgresVersion" *> $null
}

function Wait-ForPostgres {
    param(
        [string]$ContainerName,
        [string]$UserName
    )
    $retries = 30
    for ($attempt = 1; $attempt -le $retries; $attempt++) {
        $ready = docker exec $ContainerName pg_isready -U $UserName -d postgres 2>$null
        if ($LASTEXITCODE -eq 0) {
            return $true
        }
        Start-Sleep -Seconds 2
    }
    return $false
}

Write-Info "Warte auf PostgreSQL..."
if (-not (Wait-ForPostgres -ContainerName $DbContainerName -UserName $PostgresSuperUser)) {
    Fail "PostgreSQL im Container wurde nicht bereit."
}

if (-not $SkipImport) {
    Write-Info "Setze Datenbank $DbName zurueck..."
    docker exec -e "PGPASSWORD=$PostgresSuperPass" $DbContainerName `
        psql -v ON_ERROR_STOP=1 -U $PostgresSuperUser -d postgres `
        -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${DbName}' AND pid <> pg_backend_pid();" | Out-Null
    docker exec -e "PGPASSWORD=$PostgresSuperPass" $DbContainerName `
        psql -v ON_ERROR_STOP=1 -U $PostgresSuperUser -d postgres `
        -c "DROP DATABASE IF EXISTS ${DbName};" | Out-Null
    docker exec -e "PGPASSWORD=$PostgresSuperPass" $DbContainerName `
        psql -v ON_ERROR_STOP=1 -U $PostgresSuperUser -d postgres `
        -c "CREATE DATABASE ${DbName};" | Out-Null

    Write-Info "Bereinige vorhandene Rollen..."
    docker exec -e "PGPASSWORD=$PostgresSuperPass" $DbContainerName `
        psql -v ON_ERROR_STOP=1 -U $PostgresSuperUser -d postgres `
        -c 'DO $$BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ''swp_app_rw'') THEN EXECUTE ''DROP ROLE swp_app_rw''; END IF; END$$;' | Out-Null

    Write-Info "Importiere Schema ($SchemaSql) ..."
    $tmpSchema = New-NormalizedSqlFile -SqlPath $SchemaSql
    try {
        cmd.exe /c type "$tmpSchema" |
            docker exec -i -e "PGPASSWORD=$PostgresSuperPass" $DbContainerName `
                psql -v ON_ERROR_STOP=1 -U $PostgresSuperUser -d $DbName
        if ($LASTEXITCODE -ne 0) {
            Fail "Schema-Import ist fehlgeschlagen."
        }
    } finally {
        Remove-Item -LiteralPath $tmpSchema -ErrorAction SilentlyContinue
    }
    Write-Info "Schema-Import abgeschlossen."

    Write-Info "Bereinige Tabellen fuer Seed-Import..."
    docker exec -e "PGPASSWORD=$PostgresSuperPass" $DbContainerName `
        psql -v ON_ERROR_STOP=1 -U $PostgresSuperUser -d $DbName `
        -c 'DO $$DECLARE r record; BEGIN FOR r IN SELECT schemaname, tablename FROM pg_tables WHERE schemaname=''public'' LOOP EXECUTE ''TRUNCATE TABLE '' || quote_ident(r.schemaname) || ''.'' || quote_ident(r.tablename) || '' RESTART IDENTITY CASCADE''; END LOOP; END$$;' | Out-Null

    if (-not $SkipSeed) {
        Write-Info "Importiere Seed-Daten ($SeedSql) ..."
        $tmpSeed = New-NormalizedSqlFile -SqlPath $SeedSql
        try {
            cmd.exe /c type "$tmpSeed" |
                docker exec -i -e "PGPASSWORD=$PostgresSuperPass" $DbContainerName `
                    psql -v ON_ERROR_STOP=1 -U $PostgresSuperUser -d $DbName
            if ($LASTEXITCODE -ne 0) {
                Fail "Seed-Import ist fehlgeschlagen."
            }
        } finally {
            Remove-Item -LiteralPath $tmpSeed -ErrorAction SilentlyContinue
        }
        Write-Info "Seed-Import abgeschlossen."
    } else {
        Write-Info "Seed-Import wurde ausgelassen."
    }
} else {
    Write-Info "Import wurde ausgelassen (--skip-import)."
}

@"
------------------------------------------------------------------------------
Lokale PostgreSQL-Instanz laeuft.

  Container:   $DbContainerName
  Host-Port:   $DbPort (weitergeleitet auf Container-Port 5432)
  DB-Name:     $DbName
  Superuser:   $PostgresSuperUser / $PostgresSuperPass

Verbinden (psql):
  PGPASSWORD=$PostgresSuperPass psql -h localhost -p $DbPort -U $PostgresSuperUser -d $DbName

Container stoppen/starten:
  docker stop $DbContainerName
  docker start $DbContainerName
------------------------------------------------------------------------------
"@ | Write-Host
