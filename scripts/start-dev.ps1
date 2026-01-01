#!/usr/bin/env pwsh
# -----------------------------------------------------------------------------
# start-dev.ps1
# -----------------------------------------------------------------------------
# Startet Backend (FastAPI) und Frontend (Next.js) fuer die lokale Entwicklung
# unter Windows. Verhalten entspricht start-dev.sh.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ScriptRoot = Split-Path -Parent $PSCommandPath
$RepoRoot = Split-Path -Parent $ScriptRoot
$BackendPath = Join-Path $RepoRoot 'backend'
$FrontendPath = Join-Path $RepoRoot 'frontend'
$VenvPath = Join-Path $BackendPath '.venv'
$PythonExe = Join-Path $VenvPath 'Scripts\python.exe'
$ToolsPath = Join-Path $RepoRoot 'tools'
$DbScriptName = 'setup-local-db.ps1'
$DbScript = Join-Path $ScriptRoot $DbScriptName
$TerminalPidFile = Join-Path $RepoRoot '.dev_terminals'
$MailpitDir = Join-Path $ToolsPath 'mailpit'
$MailpitBin = Join-Path $MailpitDir 'mailpit.exe'
$MailpitArchive = Join-Path $ToolsPath 'mailpit.zip'
$MailpitUrl = if ($env:MAILPIT_URL) { $env:MAILPIT_URL } else { 'https://github.com/axllent/mailpit/releases/download/v1.27.10/mailpit-windows-amd64.zip' }
$MailpitHttpPort = 8025
$MailpitSmtpPort = 1025
$TerminalProcesses = @()

$SkipInstall = $false
$DbContainerName = if ($env:DB_CONTAINER_NAME) { $env:DB_CONTAINER_NAME } else { 'swp-local-postgres' }
$LocalDatabaseUrl = if ($env:LOCAL_DATABASE_URL) { $env:LOCAL_DATABASE_URL } else { 'postgresql://swp_app_rw:coszof-nepre8-fAbqy@localhost:5433/mydb' }
$DbViewerEnabled = if ($env:DB_VIEWER_ENABLED) { $env:DB_VIEWER_ENABLED } else { 'true' }
$DbViewerPort = if ($env:DB_VIEWER_PORT) { [int]$env:DB_VIEWER_PORT } else { 8081 }
$DbViewerContainer = if ($env:DB_VIEWER_CONTAINER) { $env:DB_VIEWER_CONTAINER } else { 'swp-local-pgweb' }
$DbViewerImage = if ($env:DB_VIEWER_IMAGE) { $env:DB_VIEWER_IMAGE } else { 'sosedoff/pgweb:latest' }

function Show-Usage {
@"
Verwendung: .\start-dev.ps1 [--skip-install]

Optionen:
  --skip-install, -s   ueberspringt pip install / npm install
  -h, --help           zeigt diese Hilfe
"@
}

function Write-Info { param([string]$Message) Write-Host "[Info] $Message" }
function Write-Warn {
    param([string]$Message)
    Write-Host "[Warnung] $Message" -ForegroundColor Yellow
}
function Fail { param([string]$Message) throw "[Fehler] $Message" }

$idx = 0
while ($idx -lt $args.Count) {
    $arg = $args[$idx]
    switch ($arg) {
        '--skip-install' { $SkipInstall = $true }
        '-s' { $SkipInstall = $true }
        '-h' { Show-Usage; exit 0 }
        '--help' { Show-Usage; exit 0 }
        default { Fail "Unbekannte Option: $arg" }
    }
    $idx++
}

function Ensure-PathExists {
    param([string]$Path, [string]$Description)
    if (-not (Test-Path $Path)) {
        Fail "$Description wurde nicht gefunden: $Path"
    }
}

function Ensure-Command {
    param([string]$CommandName, [string]$Message)
    if (-not (Get-Command $CommandName -ErrorAction SilentlyContinue)) {
        if ([string]::IsNullOrWhiteSpace($Message)) {
            Fail "$CommandName wurde nicht gefunden."
        } else {
            Fail $Message
        }
    }
}

function Invoke-WebRequest-WithRetry {
    param(
        [string]$Uri,
        [string]$OutFile,
        [int]$Attempts = 3,
        [int]$DelaySeconds = 3
    )
    for ($attempt = 1; $attempt -le $Attempts; $attempt++) {
        try {
            Invoke-WebRequest -Uri $Uri -OutFile $OutFile -UseBasicParsing -ErrorAction Stop
            return $true
        } catch {
            if ($attempt -lt $Attempts) {
                Start-Sleep -Seconds $DelaySeconds
            }
        }
    }
    return $false
}

function Load-DotEnv {
    param([string]$DotEnvPath)
    if (-not (Test-Path $DotEnvPath)) { return }

    foreach ($raw in Get-Content -Path $DotEnvPath) {
        $line = $raw.Trim()
        if ([string]::IsNullOrWhiteSpace($line) -or $line.StartsWith('#')) { continue }
        $splitIndex = $line.IndexOf('=')
        if ($splitIndex -lt 0) { continue }
        $name = $line.Substring(0, $splitIndex).Trim()
        $value = $line.Substring($splitIndex + 1).Trim()
        if ($value.StartsWith('"') -and $value.EndsWith('"') -and $value.Length -ge 2) {
            $value = $value.Substring(1, $value.Length - 2)
        } elseif ($value.StartsWith("'") -and $value.EndsWith("'") -and $value.Length -ge 2) {
            $value = $value.Substring(1, $value.Length - 2)
        }
        if ($name) {
            Set-Item -Path ("Env:$name") -Value $value
        }
    }
}

function Get-TerminalExecutable {
    if (Get-Command pwsh -ErrorAction SilentlyContinue) { return 'pwsh' }
    return 'powershell'
}

function Launch-InTerminal {
    param(
        [string]$Title,
        [string]$Command,
        [string]$WorkingDirectory
    )
    $terminal = Get-TerminalExecutable
    $escapedDir = $WorkingDirectory.Replace('"','`"')
    $fullCommand = "`$host.UI.RawUI.WindowTitle = '$Title'; Set-Location -LiteralPath `"$escapedDir`"; $Command"
    $process = Start-Process -FilePath $terminal -ArgumentList @('-NoLogo','-NoExit','-Command', $fullCommand) -PassThru
    $TerminalProcesses += $process.Id
    if (-not (Test-Path $TerminalPidFile)) {
        New-Item -ItemType File -Path $TerminalPidFile -Force | Out-Null
    }
    Add-Content -Path $TerminalPidFile -Value "$($process.Id)"
    return $process.Id
}

function Wait-ForTerminals {
    if ($TerminalProcesses.Count -eq 0) { return }
    foreach ($pid in $TerminalProcesses) {
        try {
            Wait-Process -Id $pid
        } catch {
            # ignore
        }
    }
}

function Get-NpmExecutable {
    $cmd = Get-Command 'npm.cmd' -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $cmd = Get-Command 'npm' -ErrorAction SilentlyContinue
    if ($cmd) {
        $ext = [System.IO.Path]::GetExtension($cmd.Source)
        if (-not $ext -or $ext.ToLowerInvariant() -ne '.ps1') {
            return $cmd.Source
        }
    }
    return $null
}

function Start-LocalDatabase {
    Ensure-Command -CommandName 'docker' -Message 'Docker wurde nicht gefunden. Bitte installieren und starten.'
    if (-not (Test-Path $DbScript)) {
        Fail "Datenbank-Skript wurde nicht gefunden: $DbScript"
    }
    Write-Info "Initialisiere lokale PostgreSQL-Datenbank via $DbScriptName ..."
    & $DbScript
}

function Force-LocalDatabaseUrl {
    $current = $env:DATABASE_URL
    if ([string]::IsNullOrWhiteSpace($current) -or $current -like '*camput-it-swp-projekt*') {
        Write-Warn "DATABASE_URL verweist auf Prod-Instanz oder ist leer - verwende lokale URL."
        $env:DATABASE_URL = $LocalDatabaseUrl
    }
}

function Test-Truthy {
    param([string]$Value)
    switch ($Value.ToLowerInvariant()) {
        'true' { return $true }
        '1' { return $true }
        'yes' { return $true }
        'on' { return $true }
        default { return $false }
    }
}

function Ensure-DockerImage {
    param([string]$Image)
    try {
        docker image inspect $Image *> $null
        return $true
    } catch {
        Write-Info "Docker-Image $Image nicht lokal vorhanden - lade herunter..."
        try {
            docker pull $Image | Out-Null
            return $true
        } catch {
            Write-Warn "Docker-Image $Image konnte nicht geladen werden: $($_.Exception.Message)"
            return $false
        }
    }
}

function Start-DbViewer {
    if (-not (Test-Truthy -Value $DbViewerEnabled)) {
        Write-Info "DB-Viewer deaktiviert (DB_VIEWER_ENABLED=$DbViewerEnabled)."
        return
    }

    Ensure-Command -CommandName 'docker' -Message 'Docker wurde nicht gefunden. Bitte installieren und starten.'

    $normalized = $LocalDatabaseUrl.Replace('postgresql://','postgres://')
    $normalized = ($normalized -split '\?')[0]
    $normalized = $normalized.Replace('localhost','host.docker.internal')
    $normalized = "${normalized}?sslmode=disable"

    $existing = docker ps --format '{{.Names}}' 2>$null | Where-Object { $_ -eq $DbViewerContainer }
    if ($existing) {
        Write-Info "DB-Viewer ($DbViewerContainer) läuft bereits: http://localhost:$DbViewerPort"
        return
    }

    if (-not (Ensure-DockerImage -Image $DbViewerImage)) {
        Write-Warn "DB-Viewer wird uebersprungen."
        return
    }

    Write-Info "Starte DB-Viewer ($DbViewerContainer) auf http://localhost:$DbViewerPort ..."
    docker run -d --rm `
        --name $DbViewerContainer `
        --add-host=host.docker.internal:host-gateway `
        -p "$DbViewerPort`:8081" `
        -e "DATABASE_URL=$normalized" `
        $DbViewerImage *> $null
}

Ensure-PathExists -Path $BackendPath -Description 'Backend-Verzeichnis'
Ensure-PathExists -Path $FrontendPath -Description 'Frontend-Verzeichnis'
Ensure-Command -CommandName 'npm' -Message 'npm wurde nicht gefunden. Bitte Node.js inkl. npm installieren.'
$NpmExecutable = Get-NpmExecutable
if (-not $NpmExecutable) {
    Fail "npm konnte nicht gefunden werden (npm.cmd nicht vorhanden?). Bitte Node.js inkl. npm installieren."
}

New-Item -Path $TerminalPidFile -ItemType File -Force | Out-Null
Clear-Content -Path $TerminalPidFile

Start-LocalDatabase

Load-DotEnv (Join-Path $BackendPath '.env')
Force-LocalDatabaseUrl
Start-DbViewer

if (-not (Test-Path $PythonExe)) {
    Write-Info "Virtuelle Umgebung (.venv) nicht gefunden - versuche Python 3.13.7 zu verwenden..."
    $pythonCommand = $null
    $pythonArgsPrefix = @()
    if (Get-Command python3.13 -ErrorAction SilentlyContinue) {
        $pythonCommand = 'python3.13'
    } elseif (Get-Command py -ErrorAction SilentlyContinue) {
        $pythonCommand = 'py'
        $pythonArgsPrefix = @('-3.13')
    } else {
        Fail "python3.13 oder py wurde nicht gefunden. Bitte Python 3.13.7 installieren."
    }

    $versionArgs = $pythonArgsPrefix + @('-c','import platform; print(platform.python_version())')
    $pyVersion = (& $pythonCommand @versionArgs)
    if ([string]::IsNullOrWhiteSpace($pyVersion) -or (-not $pyVersion.StartsWith('3.13.7'))) {
        Fail "Gefundene Python-Version ist $pyVersion - benoetigt wird 3.13.7."
    }

    Write-Info "Erstelle virtuelle Umgebung..."
    $venvArgs = $pythonArgsPrefix + @('-m','venv',$VenvPath)
    & $pythonCommand @venvArgs | Out-Null
    Write-Info "Virtuelle Umgebung erstellt unter $VenvPath"
}

if (-not $SkipInstall) {
    Write-Info "Installiere Python-Abhaengigkeiten..."
    & $PythonExe -m pip install --upgrade pip | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail "pip install --upgrade pip ist fehlgeschlagen." }
    & $PythonExe -m pip install -r (Join-Path $BackendPath 'requirements.txt')
    if ($LASTEXITCODE -ne 0) { Fail "pip install -r requirements.txt ist fehlgeschlagen." }

    if (-not (Test-Path (Join-Path $FrontendPath 'node_modules'))) {
        Write-Info "Installiere Node-Abhaengigkeiten (npm install)..."
        Push-Location $FrontendPath
        try {
            & "$NpmExecutable" install
            if ($LASTEXITCODE -ne 0) { Fail "npm install ist fehlgeschlagen." }
        } finally {
            Pop-Location
        }
    }
}

function Ensure-Mailpit {
    if (Test-Truthy -Value $env:MAILPIT_SKIP) {
        Write-Info "Mailpit wird uebersprungen (MAILPIT_SKIP=$env:MAILPIT_SKIP)."
        return
    }

    if (Get-Process -Name 'mailpit' -ErrorAction SilentlyContinue) {
        Write-Info "Mailpit laeuft bereits."
        return
    }

    if (-not (Test-Path $MailpitBin)) {
        Write-Info "Mailpit nicht gefunden - lade $MailpitUrl ..."
        New-Item -ItemType Directory -Path $MailpitDir -Force | Out-Null
        $downloaded = Invoke-WebRequest-WithRetry -Uri $MailpitUrl -OutFile $MailpitArchive
        if (-not $downloaded) {
            Write-Warn "Mailpit konnte nicht geladen werden (z.B. 504). Bitte spaeter erneut versuchen oder MAILPIT_SKIP=true setzen."
            return
        }
        Expand-Archive -LiteralPath $MailpitArchive -DestinationPath $MailpitDir -Force
        Remove-Item $MailpitArchive -ErrorAction SilentlyContinue
        $found = Get-ChildItem -Path $MailpitDir -Recurse -Filter 'mailpit.exe' | Select-Object -First 1
        if ($found) {
            $sourcePath = [System.IO.Path]::GetFullPath($found.FullName)
            $targetPath = [System.IO.Path]::GetFullPath($MailpitBin)
            if ($sourcePath -ne $targetPath) {
                Copy-Item $sourcePath $targetPath -Force
            }
        }
        if (-not (Test-Path $MailpitBin)) {
            Write-Warn "Mailpit konnte nicht extrahiert werden. Bitte manuell installieren."
            return
        }
    }

    Write-Info "Starte Mailpit (SMTP:$MailpitSmtpPort, HTTP:$MailpitHttpPort)..."
    $mailpitCommand = "& `"$MailpitBin`" --listen 0.0.0.0:$MailpitHttpPort --smtp 0.0.0.0:$MailpitSmtpPort"
    Launch-InTerminal -Title 'Mailpit' -Command $mailpitCommand -WorkingDirectory $MailpitDir | Out-Null
}

Ensure-Mailpit

Write-Info "Starte Backend (uvicorn)..."
$backendCommand = "& `"$PythonExe`" -m uvicorn backend.app.main:app --reload --port 8000"
Launch-InTerminal -Title 'Backend' -Command $backendCommand -WorkingDirectory $RepoRoot | Out-Null

Write-Info "Starte Frontend (npm run dev)..."
$frontendCommand = "& '$NpmExecutable' run dev"
Launch-InTerminal -Title 'Frontend' -Command $frontendCommand -WorkingDirectory $FrontendPath | Out-Null

Write-Info "Backend und Frontend laufen nun in separaten Terminalfenstern (falls verfuegbar)."
Write-Info "Schliesse die Terminalfenster oder fuehre .\scripts\stop-dev.ps1 aus, um alle Dienste zu stoppen."

Wait-ForTerminals
