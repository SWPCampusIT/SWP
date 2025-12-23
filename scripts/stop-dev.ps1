#!/usr/bin/env pwsh
# -----------------------------------------------------------------------------
# stop-dev.ps1
# -----------------------------------------------------------------------------
# Stoppt lokale Dev-Dienste (Mailpit, Backend, Frontend) und exportiert Seed-Daten.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ScriptRoot = Split-Path -Parent $PSCommandPath
$RepoRoot   = Split-Path -Parent $ScriptRoot
$SeedSql    = Join-Path $RepoRoot 'backend\SQL\db_seed_data.sql'
$TerminalPidFile = Join-Path $RepoRoot '.dev_terminals'
$ManagedTerminalTitles = @('Mailpit','Backend','Frontend')

$DbContainerName = if ($env:DB_CONTAINER_NAME) { $env:DB_CONTAINER_NAME } else { 'swp-local-postgres' }
$DbName          = if ($env:DB_NAME) { $env:DB_NAME } else { 'mydb' }
$PostgresUser    = if ($env:POSTGRES_SUPERUSER) { $env:POSTGRES_SUPERUSER } else { 'postgres' }
$PostgresPass    = if ($env:POSTGRES_SUPERPASS) { $env:POSTGRES_SUPERPASS } else { 'postgres' }
$DbViewerContainer = if ($env:DB_VIEWER_CONTAINER) { $env:DB_VIEWER_CONTAINER } else { 'swp-local-pgweb' }

function Write-Info  { param([string]$Message) Write-Host "[Info] $Message" }
function Write-Warn  { param([string]$Message) Write-Host "[Warnung] $Message" -ForegroundColor Yellow }

function Stop-ProcessTree {
    param([int]$ProcessId)
    if ($ProcessId -le 0) { return }

    $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $ProcessId" -ErrorAction SilentlyContinue
    if (-not $proc) { return }

    $children = Get-CimInstance Win32_Process -Filter "ParentProcessId = $ProcessId" -ErrorAction SilentlyContinue
    foreach ($child in $children) {
        Stop-ProcessTree -ProcessId $child.ProcessId
    }

    try {
        Stop-Process -Id $ProcessId -Force -ErrorAction Stop
    } catch {
        try {
            Start-Process -FilePath taskkill.exe -ArgumentList @('/PID', "$ProcessId", '/T', '/F') -NoNewWindow -Wait -ErrorAction Stop | Out-Null
        } catch {
            Write-Warn "Konnte Prozess $ProcessId nicht schliessen: $_"
        }
    }
}

function Stop-ProcessesByPattern {
    param([string]$Pattern,[string]$Description)
    try {
        $procs = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine -match $Pattern }
    } catch {
        Write-Warn "Konnte Prozesse fuer '$Description' nicht ermitteln: $_"
        return
    }
    if (-not $procs) {
        Write-Info "Keine Prozesse fuer '$Description' gefunden."
        return
    }
    Write-Info "Beende Prozesse fuer '$Description'..."
    foreach ($p in $procs) {
        Stop-ProcessTree -ProcessId $p.ProcessId
    }
}

function Container-Running {
    docker ps --format '{{.Names}}' 2>$null | Where-Object { $_ -eq $DbContainerName }
}

function Normalize-SeedFile {
    param([string]$Path)
    if (-not (Test-Path $Path)) { return }
    $content = Get-Content -LiteralPath $Path -Raw -Encoding UTF8
    $content = $content -replace '(?m)^\s*\\restrict.*\n', ''
    $content = $content -replace '(?m)^\s*\\unrestrict.*\n', ''
    Set-Content -LiteralPath $Path -Value $content -Encoding UTF8
}

function Dump-SeedData {
    if (-not (Container-Running)) {
        Write-Warn "Postgres-Container ($DbContainerName) laeuft nicht - Seed-Dump wird uebersprungen."
        return
    }
    $seedDir = Split-Path -Parent $SeedSql
    New-Item -ItemType Directory -Path $seedDir -Force | Out-Null
    $tmpFile = "$SeedSql.tmp"
    Write-Info "Exportiere Datenbank ($DbName) nach $SeedSql ..."
    docker exec -e "PGPASSWORD=$PostgresPass" $DbContainerName `
        pg_dump -U $PostgresUser -d $DbName --data-only --inserts --column-inserts |
        Set-Content -Path $tmpFile -Encoding UTF8
    Move-Item -Path $tmpFile -Destination $SeedSql -Force
    Normalize-SeedFile -Path $SeedSql
    Write-Info "Seed-Dump aktualisiert."
}

function Stop-Container {
    if (Container-Running) {
        Write-Info "Stoppe Docker-Container $DbContainerName..."
        docker stop $DbContainerName *> $null
    } else {
        Write-Info "Docker-Container $DbContainerName laeuft nicht."
    }
}

function Stop-DbViewer {
    $running = docker ps --format '{{.Names}}' 2>$null | Where-Object { $_ -eq $DbViewerContainer }
    if ($running) {
        Write-Info "Stoppe DB-Viewer $DbViewerContainer..."
        docker stop $DbViewerContainer *> $null
    }
}

function Stop-Terminals {
    if (Test-Path $TerminalPidFile) {
        foreach ($line in Get-Content $TerminalPidFile) {
            $trim = $line.Trim()
            if (-not $trim) { continue }
            $parsed = 0
            if ([int]::TryParse($trim, [ref]$parsed)) {
                Stop-ProcessTree -ProcessId $parsed
            }
        }
        Remove-Item $TerminalPidFile -ErrorAction SilentlyContinue
    }

    foreach ($title in $ManagedTerminalTitles) {
        $procs = Get-Process | Where-Object { $_.MainWindowTitle -eq $title }
        foreach ($p in $procs) {
            Stop-ProcessTree -ProcessId $p.Id
        }
        try {
            $filterArg = "WINDOWTITLE eq $title"
            $psi = New-Object System.Diagnostics.ProcessStartInfo
            $psi.FileName = "taskkill.exe"
            $psi.Arguments = "/FI `"$filterArg`" /T /F"
            $psi.CreateNoWindow = $true
            $psi.UseShellExecute = $false
            $proc = [System.Diagnostics.Process]::Start($psi)
            $proc.WaitForExit()
        } catch {
            # ignorieren
        }
    }
}

Stop-ProcessesByPattern 'mailpit' 'Mailpit'
Stop-ProcessesByPattern 'uvicorn backend\.app\.main:app' 'Backend'
Stop-ProcessesByPattern 'npm run dev' 'Frontend'

Dump-SeedData
Stop-Container
Stop-DbViewer
Stop-Terminals

Write-Info "Entwicklungsdienste wurden gestoppt."
