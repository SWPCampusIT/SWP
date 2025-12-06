<#
    start-dev.ps1
    -----------------
    Dieses Skript startet Backend (FastAPI) und Frontend (Next.js) fuer die lokale Entwicklung.

    Ausfuehrung:
      1. PowerShell oeffnen (ggf. Ausfuehrungsrichtlinie erlauben !!!NUR BEIM ERSTEN MAL!!!:

         Set-ExecutionPolicy -Scope CurrentUser RemoteSigned

      2. Ins Projektverzeichnis wechseln.
      
      3. Skript starten: .\scripts\start-dev.ps1
         - Optional:     .\scripts\start-dev.ps1 -SkipInstall (ueberspringt pip/npm install)

    Voraussetzungen:
      - Python 3.13.7 (ueber den Windows Python Launcher `py`).
      - Node.js inkl. npm.

    Wird eine Voraussetzung nicht gefunden, bricht das Skript ab und zeigt einen Hinweis.
#>

param(
    [switch]$SkipInstall
)

$scriptRoot   = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot     = Split-Path $scriptRoot
$backendPath  = Join-Path $repoRoot "backend"
$frontendPath = Join-Path $repoRoot "frontend"
$venvPath     = Join-Path $backendPath ".venv"
$pythonExe    = Join-Path $venvPath "Scripts\python.exe"
$toolsPath    = Join-Path $repoRoot "tools"
$mailpitDir   = Join-Path $toolsPath "mailpit"
$mailpitExe   = Join-Path $mailpitDir "mailpit.exe"
$mailpitZip   = Join-Path $toolsPath "mailpit.zip"
$mailpitUrl   = "https://github.com/axllent/mailpit/releases/download/v1.27.10/mailpit-windows-amd64.zip"

function Load-DotEnv($path) {
    if (-not (Test-Path $path)) { return }

    Get-Content $path | ForEach-Object {
        $line = $_.Trim()
        if (-not $line -or $line.StartsWith("#")) { return }

        $eqIndex = $line.IndexOf("=")
        if ($eqIndex -lt 0) { return }

        $name  = $line.Substring(0, $eqIndex).Trim()
        $value = $line.Substring($eqIndex + 1).Trim().Trim('"').Trim("'")

        if ($name) {
            [System.Environment]::SetEnvironmentVariable($name, $value, "Process")
        }
    }
}

Load-DotEnv (Join-Path $backendPath ".env")

function Fail($message) {
    Write-Host "[Fehler] $message" -ForegroundColor Red
    exit 1
}

if (-not (Test-Path $backendPath)) { Fail "Backend-Verzeichnis wurde nicht gefunden: $backendPath" }
if (-not (Test-Path $frontendPath)) { Fail "Frontend-Verzeichnis wurde nicht gefunden: $frontendPath" }

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Fail "npm wurde nicht gefunden. Installiere Node.js (inkl. npm) und starte das Skript erneut."
}

if (-not (Test-Path $venvPath)) {
    Write-Host "Virtuelle Umgebung (.venv) nicht gefunden - versuche Python 3.13.7 zu verwenden..." -ForegroundColor Yellow

    try {
        $pyVersion = (& py -3.13 -c "import sys; print(sys.version)" 2>$null).Trim()
    } catch {
        $pyVersion = $null
    }

    if (-not $pyVersion) {
        Fail "Python 3.13.7 wurde nicht gefunden. Installiere Python 3.13.7 und starte das Skript erneut."
    }

    if (-not $pyVersion.StartsWith("3.13.7")) {
        Fail "Gefundene Python-Version ist $pyVersion - benoetigt wird 3.13.7."
    }

    Write-Host "Erstelle virtuelle Umgebung..." -ForegroundColor Yellow
    & py -3.13 -m venv $venvPath
    if ($LASTEXITCODE -ne 0) {
        Fail "Erstellen der virtuellen Umgebung ist fehlgeschlagen."
    }
    Write-Host "Virtuelle Umgebung erstellt unter $venvPath" -ForegroundColor Green
}

if (-not $SkipInstall) {
    Write-Host "Installiere Python-Abhaengigkeiten..." -ForegroundColor Yellow
    & $pythonExe -m pip install --upgrade pip | Out-Null
    & $pythonExe -m pip install -r (Join-Path $backendPath "requirements.txt")
    if ($LASTEXITCODE -ne 0) { Fail "pip install ist fehlgeschlagen." }

    $nodeModulesPath = Join-Path $frontendPath "node_modules"
    if (-not (Test-Path $nodeModulesPath)) {
        Write-Host "Installiere Node-Abhaengigkeiten (npm install)..." -ForegroundColor Yellow
        Push-Location $frontendPath
        npm install
        $exitCode = $LASTEXITCODE
        Pop-Location
        if ($exitCode -ne 0) { Fail "npm install ist fehlgeschlagen." }
    }
}

if (-not (Get-Process -Name mailpit -ErrorAction SilentlyContinue)) {
    if (-not (Test-Path $mailpitExe)) {
        Write-Host "Mailpit nicht gefunden - lade $mailpitUrl ..." -ForegroundColor Yellow
        if (-not (Test-Path $toolsPath)) { New-Item -ItemType Directory -Path $toolsPath | Out-Null }
        if (-not (Test-Path $mailpitDir)) { New-Item -ItemType Directory -Path $mailpitDir | Out-Null }
        try {
            Invoke-WebRequest -Uri $mailpitUrl -OutFile $mailpitZip -UseBasicParsing
            Expand-Archive -Path $mailpitZip -DestinationPath $mailpitDir -Force
            if (-not (Test-Path $mailpitExe)) {
                $extractedExe = Get-ChildItem -Path $mailpitDir -Filter "mailpit.exe" -Recurse | Select-Object -First 1
                if ($extractedExe) {
                    Move-Item -Path $extractedExe.FullName -Destination $mailpitExe -Force
                }
            }
        } catch {
            Write-Host "Mailpit konnte nicht heruntergeladen werden: $($_.Exception.Message)" -ForegroundColor Yellow
        } finally {
            if (Test-Path $mailpitZip) { Remove-Item $mailpitZip -Force }
        }
    }

    if (Test-Path $mailpitExe) {
        Write-Host "Starte Mailpit (SMTP:1025, HTTP:8025)..." -ForegroundColor Cyan
        $mailpitCommand = "Push-Location `"$mailpitDir`"; & `"$mailpitExe`" --listen 0.0.0.0:8025 --smtp 0.0.0.0:1025"
        Start-Process powershell -ArgumentList "-NoExit", "-Command", $mailpitCommand
    } else {
        Write-Host "Mailpit konnte nicht gestartet werden. Bitte manuell installieren." -ForegroundColor Yellow
    }
} else {
    Write-Host "Mailpit laeuft bereits." -ForegroundColor Green
}

Write-Host "Starte Backend (uvicorn)..." -ForegroundColor Cyan
$backendCommand = "Push-Location `"$repoRoot`"; & `"$pythonExe`" -m uvicorn backend.app.main:app --reload --port 8000; Pop-Location"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $backendCommand

Write-Host "Starte Frontend (npm run dev)..." -ForegroundColor Cyan
$frontendCommand = "cd `"$frontendPath`"; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $frontendCommand

Write-Host "Backend und Frontend laufen nun in separaten PowerShell-Fenstern." -ForegroundColor Green
