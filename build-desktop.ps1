# WaveLab Desktop Build Script for Windows (NSIS .exe Installer)

$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host "============================================================"
Write-Host " Building WaveLab Desktop for Windows (NSIS .exe)"
Write-Host "============================================================"

# 1. Build Frontend
Write-Host "[1/4] Building React + Vite frontend..."
Set-Location (Join-Path $ProjectRoot "frontend")
if (-not (Test-Path "node_modules")) {
    npm ci
}
npm run build

# 2. Build Python Backend Binary with PyInstaller
Write-Host "[2/4] Preparing Python environment and bundling backend..."
$BackendDir = Join-Path $ProjectRoot "backend"
Set-Location $BackendDir
if (-not (Test-Path ".venv")) {
    python -m venv .venv
}

$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$VenvPyInstaller = Join-Path $BackendDir ".venv\Scripts\pyinstaller.exe"

& $VenvPython -m pip install --upgrade pip
& $VenvPython -m pip install -r requirements.txt pyinstaller
& $VenvPyInstaller --clean --noconfirm wavelab_server.spec

# 3. Install Electron Desktop Dependencies
Write-Host "[3/4] Installing Electron desktop wrapper dependencies..."
Set-Location (Join-Path $ProjectRoot "desktop")
if (Test-Path "package-lock.json") {
    npm ci
} else {
    npm install
}

# 4. Package Windows NSIS .exe Installer
Write-Host "[4/4] Packaging Electron Windows NSIS installer..."
npm run dist:win

Write-Host ""
Write-Host "============================================================"
Write-Host " Build Complete! Installer created in: $ProjectRoot\desktop\dist"
Write-Host "============================================================"
Get-ChildItem (Join-Path $ProjectRoot "desktop\dist")
