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

function Stop-ProcessTree {
    param([int]$RootPid)
    $children = Get-CimInstance Win32_Process -Filter "ParentProcessId=$RootPid" -ErrorAction SilentlyContinue
    foreach ($child in $children) {
        Stop-ProcessTree -RootPid $child.ProcessId
    }
    if (Get-Process -Id $RootPid -ErrorAction SilentlyContinue) {
        try {
            Stop-Process -Id $RootPid -Force -ErrorAction SilentlyContinue
        } catch {
            Write-Warn "Konnte Prozess $RootPid nicht beenden."
        }
    }
}

function Stop-Terminals {
    if (-not (Test-Path $TerminalPidFile)) {
        Write-Info "Keine Terminal-PID-Datei gefunden. Überspringe Terminal-Stop."
        return
    }

    $pids = Get-Content -Path $TerminalPidFile | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    foreach ($terminalPid in $pids) {
        if ([int]::TryParse($terminalPid, [ref]$null)) {
            if ([int]$terminalPid -ne $PID) {
                Write-Info "Beende Terminal-Prozessbaum $terminalPid..."
                Stop-ProcessTree -RootPid $terminalPid
            }
        }
    }

    Remove-Item -Path $TerminalPidFile -ErrorAction SilentlyContinue
}

function Stop-DevWindows {
    $currentPid = $PID
    $patterns = @('Backend','Frontend','Mailpit')
    $processes = Get-Process -ErrorAction SilentlyContinue | Where-Object {
        $_.MainWindowHandle -ne 0 -and $_.Id -ne $currentPid
    }
    foreach ($pattern in $patterns) {
        foreach ($proc in $processes | Where-Object { $_.MainWindowTitle -like "*$pattern*" }) {
            Write-Info "Beende Terminal-Fenster '$($proc.MainWindowTitle)' (PID $($proc.Id))..."
            try {
                Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
            } catch {
                Write-Warn "Konnte Terminal-Prozess $($proc.Id) nicht beenden."
            }
        }
    }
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

function Stop-DevTerminalsByCommandLine {
    $patterns = @("WindowTitle = 'Backend'","WindowTitle = 'Frontend'","WindowTitle = 'Mailpit'")
    foreach ($pattern in $patterns) {
        $matches = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
            $_.CommandLine -and $_.CommandLine -like "*$pattern*"
        }
        foreach ($proc in $matches) {
            if ($proc.ProcessId -ne $PID) {
                Write-Info "Beende Terminal-Prozess $($proc.ProcessId) via CommandLine..."
                Stop-ProcessTree -RootPid $proc.ProcessId
            }
        }
    }
}

Stop-Terminals
Stop-DevTerminalsByCommandLine
Stop-DevWindows
Remove-Container

Write-Info "Alle bekannten Terminalprozesse beendet und Container bereinigt."
