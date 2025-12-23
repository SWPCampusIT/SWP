#!/usr/bin/env pwsh
# -----------------------------------------------------------------------------
# kill-dev.ps1
# -----------------------------------------------------------------------------
# Schliesst alle durch start-dev.ps1 gestarteten Terminalfenster und entfernt
# den lokalen Postgres-Container zwangsweise (docker rm -f).
#
# Verwendung:
#   .\scripts\kill-dev.ps1
# -----------------------------------------------------------------------------
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ScriptRoot = Split-Path -Parent $PSCommandPath
$RepoRoot = Split-Path -Parent $ScriptRoot
$TerminalPidFile = Join-Path $RepoRoot '.dev_terminals'
$DbContainerName = if ($env:DB_CONTAINER_NAME) { $env:DB_CONTAINER_NAME } else { 'swp-local-postgres' }
$DbViewerContainer = if ($env:DB_VIEWER_CONTAINER) { $env:DB_VIEWER_CONTAINER } else { 'swp-local-pgweb' }

function Write-Info { param([string]$Message) Write-Host "[Info] $Message" }
function Write-Warn { param([string]$Message) Write-Host "[Warnung] $Message" -ForegroundColor Yellow }

function Stop-Terminals {
    if (-not (Test-Path $TerminalPidFile)) {
        Write-Info "Keine Terminal-PID-Datei gefunden. Überspringe Terminal-Stop."
        return
    }

    $pids = Get-Content -Path $TerminalPidFile | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    foreach ($pid in $pids) {
        if ([int]::TryParse($pid, [ref]$null)) {
            if (Get-Process -Id $pid -ErrorAction SilentlyContinue) {
                Write-Info "Beende Terminal-Prozess $pid..."
                try {
                    Stop-Process -Id $pid -Force -ErrorAction SilentlyContinue
                } catch {
                    Write-Warn "Konnte Terminal-Prozess $pid nicht beenden."
                }
            }
        }
    }

    Remove-Item -Path $TerminalPidFile -ErrorAction SilentlyContinue
}

function Remove-Container {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        Write-Warn "Docker wurde nicht gefunden. Überspringe Container-Entfernung."
        return
    }

    $exists = docker ps -a --format '{{.Names}}' | Where-Object { $_ -eq $DbContainerName }
    if ($exists) {
        Write-Info "Entferne Docker-Container $DbContainerName (docker rm -f)..."
        docker rm -f $DbContainerName | Out-Null
    } else {
        Write-Info "Container $DbContainerName existiert nicht."
    }

    $viewerExists = docker ps -a --format '{{.Names}}' | Where-Object { $_ -eq $DbViewerContainer }
    if ($viewerExists) {
        Write-Info "Entferne DB-Viewer $DbViewerContainer (docker rm -f)..."
        docker rm -f $DbViewerContainer | Out-Null
    } else {
        Write-Info "DB-Viewer-Container $DbViewerContainer existiert nicht."
    }
}

Stop-Terminals
Remove-Container

Write-Info "Alle bekannten Terminalprozesse beendet und Container bereinigt."
