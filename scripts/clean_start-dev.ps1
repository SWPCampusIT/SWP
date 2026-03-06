#!/usr/bin/env pwsh
# -----------------------------------------------------------------------------
# clean_start-dev.ps1
# -----------------------------------------------------------------------------
# Frischer Start:
# 1) DB neu aufsetzen via setup-local-db.ps1
# 2) Schema aus db_backup_script.sql laden
# 3) Konstanten aus db_constants_data.sql laden
# 4) Backend/Frontend starten

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ScriptRoot = Split-Path -Parent $PSCommandPath
$RepoRoot = Split-Path -Parent $ScriptRoot

$SetupDbScript = Join-Path $ScriptRoot 'setup-local-db.ps1'
$BackendPath = Join-Path $RepoRoot 'backend'
$FrontendPath = Join-Path $RepoRoot 'frontend'
$VenvPath = Join-Path $BackendPath '.venv'
$PythonExe = Join-Path $VenvPath 'Scripts\python.exe'
$ToolsPath = Join-Path $RepoRoot 'tools'
$MailpitDir = Join-Path $ToolsPath 'mailpit'
$MailpitBin = Join-Path $MailpitDir 'mailpit.exe'
$MailpitArchive = Join-Path $ToolsPath 'mailpit.zip'
$MailpitUrl = if ($env:MAILPIT_URL) { $env:MAILPIT_URL } else { 'https://github.com/axllent/mailpit/releases/download/v1.27.10/mailpit-windows-amd64.zip' }
$MailpitHttpPort = 8025
$MailpitSmtpPort = 1025
$SchemaSql = Join-Path $RepoRoot 'backend\SQL\db_backup_script.sql'
$ConstantsSql = Join-Path $RepoRoot 'backend\SQL\db_constants_data.sql'
$TerminalPidFile = Join-Path $RepoRoot '.dev_terminals'

$SkipInstall = $false

function Show-Usage {
@"
Verwendung: .\clean_start-dev.ps1 [--skip-install]

Optionen:
  --skip-install, -s   ueberspringt pip install / npm install
  -h, --help           zeigt diese Hilfe
"@
}

function Write-Info { param([string]$Message) Write-Host "[Info] $Message" }
function Write-Warn { param([string]$Message) Write-Host "[Warnung] $Message" -ForegroundColor Yellow }
function Fail { param([string]$Message) throw "[Fehler] $Message" }
function Test-Truthy {
    param([string]$Value)
    if ([string]::IsNullOrWhiteSpace($Value)) { return $false }
    switch ($Value.ToLowerInvariant()) {
        'true' { return $true }
        '1' { return $true }
        'yes' { return $true }
        'on' { return $true }
        default { return $false }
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
            if ($attempt -lt $Attempts) { Start-Sleep -Seconds $DelaySeconds }
        }
    }
    return $false
}
function Ensure-Command {
    param([string]$CommandName, [string]$Message)
    if (-not (Get-Command $CommandName -ErrorAction SilentlyContinue)) {
        if ([string]::IsNullOrWhiteSpace($Message)) { Fail "$CommandName wurde nicht gefunden." }
        Fail $Message
    }
}
function Get-NpmExecutable {
    $cmd = Get-Command 'npm.cmd' -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $cmd = Get-Command 'npm' -ErrorAction SilentlyContinue
    if ($cmd) {
        $ext = [System.IO.Path]::GetExtension($cmd.Source)
        if (-not $ext -or $ext.ToLowerInvariant() -ne '.ps1') { return $cmd.Source }
    }
    return $null
}
function Get-TerminalExecutable {
    if (Get-Command pwsh -ErrorAction SilentlyContinue) { return 'pwsh' }
    return 'powershell'
}
function Launch-InTerminal {
    param([string]$Title,[string]$Command,[string]$WorkingDirectory)
    $terminal = Get-TerminalExecutable
    $escapedDir = $WorkingDirectory.Replace('"','`"')
    $fullCommand = "`$host.UI.RawUI.WindowTitle = '$Title'; Set-Location -LiteralPath `"$escapedDir`"; $Command"
    $process = Start-Process -FilePath $terminal -ArgumentList @('-NoLogo','-NoExit','-Command', $fullCommand) -PassThru
    Add-Content -Path $TerminalPidFile -Value "$($process.Id)"
}
function Wait-ForTerminals {
    if (-not (Test-Path $TerminalPidFile)) { return }
    foreach ($line in Get-Content -Path $TerminalPidFile) {
        $pidParsed = 0
        if ([int]::TryParse($line, [ref]$pidParsed)) {
            try { Wait-Process -Id $pidParsed } catch { }
        }
    }
}
function Ensure-BackendVenv {
    if (Test-Path $PythonExe) { return }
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
            Write-Warn "Mailpit konnte nicht geladen werden. Bitte spaeter erneut versuchen oder MAILPIT_SKIP=true setzen."
            return
        }
        Expand-Archive -LiteralPath $MailpitArchive -DestinationPath $MailpitDir -Force
        Remove-Item $MailpitArchive -ErrorAction SilentlyContinue
        $found = Get-ChildItem -Path $MailpitDir -Recurse -Filter 'mailpit.exe' | Select-Object -First 1
        if ($found) {
            $sourcePath = [System.IO.Path]::GetFullPath($found.FullName)
            $targetPath = [System.IO.Path]::GetFullPath($MailpitBin)
            if ($sourcePath -ne $targetPath) { Copy-Item $sourcePath $targetPath -Force }
        }
        if (-not (Test-Path $MailpitBin)) {
            Write-Warn "Mailpit konnte nicht extrahiert werden."
            return
        }
    }
    Write-Info "Starte Mailpit (SMTP:$MailpitSmtpPort, HTTP:$MailpitHttpPort)..."
    $mailpitCommand = "& `"$MailpitBin`" --listen 0.0.0.0:$MailpitHttpPort --smtp 0.0.0.0:$MailpitSmtpPort"
    Launch-InTerminal -Title 'Mailpit' -Command $mailpitCommand -WorkingDirectory $MailpitDir
}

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

if (-not (Test-Path $SetupDbScript)) { Fail "Nicht gefunden: $SetupDbScript" }
if (-not (Test-Path $SchemaSql)) { Fail "Nicht gefunden: $SchemaSql" }
if (-not (Test-Path $ConstantsSql)) { Fail "Nicht gefunden: $ConstantsSql" }
if (-not (Test-Path $BackendPath)) { Fail "Nicht gefunden: $BackendPath" }
if (-not (Test-Path $FrontendPath)) { Fail "Nicht gefunden: $FrontendPath" }
Ensure-Command -CommandName 'npm' -Message 'npm wurde nicht gefunden. Bitte Node.js inkl. npm installieren.'
$NpmExecutable = Get-NpmExecutable
if (-not $NpmExecutable) { Fail "npm konnte nicht gefunden werden (npm.cmd nicht vorhanden?)." }

Write-Info "Setze lokale DB frisch auf (Schema + Konstanten)..."
& $SetupDbScript --recreate --schema-file $SchemaSql --seed-file $ConstantsSql

Ensure-BackendVenv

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

New-Item -Path $TerminalPidFile -ItemType File -Force | Out-Null
Clear-Content -Path $TerminalPidFile

Ensure-Mailpit

Write-Info "Starte Backend (uvicorn)..."
$backendCommand = "& `"$PythonExe`" -m uvicorn backend.app.main:app --reload --port 8000"
Launch-InTerminal -Title 'Backend' -Command $backendCommand -WorkingDirectory $RepoRoot

Write-Info "Starte Frontend (npm run dev)..."
$frontendCommand = "& '$NpmExecutable' run dev"
Launch-InTerminal -Title 'Frontend' -Command $frontendCommand -WorkingDirectory $FrontendPath

Write-Info "Backend und Frontend laufen nun in separaten Terminalfenstern."
Write-Info "Zum Beenden ohne Speichern: .\scripts\kill-dev.ps1"
Write-Info "Zum Beenden mit Seed-Update: .\scripts\safe_stop-dev.ps1"
