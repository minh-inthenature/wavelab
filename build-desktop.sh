#!/usr/bin/env bash
# WaveLab Desktop Build Script for Ubuntu Linux (.AppImage & .deb)

set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PATH="$HOME/.local/bin:$PATH"

echo "============================================================"
echo " Building WaveLab Desktop for Linux (Ubuntu)"
echo "============================================================"

# 1. Build Frontend
echo "[1/4] Building React + Vite frontend..."
cd "$PROJECT_ROOT/frontend"
if [ ! -d node_modules ]; then
  npm ci
fi
npm run build

# 2. Build Python Backend Binary with PyInstaller
echo "[2/4] Preparing Python environment and bundling backend..."
cd "$PROJECT_ROOT/backend"
if [ ! -d .venv ]; then
  python3 -m venv .venv
fi

if command -v uv >/dev/null 2>&1; then
  uv pip install --python .venv/bin/python -r requirements.txt pyinstaller
else
  .venv/bin/pip install --upgrade pip
  .venv/bin/pip install -r requirements.txt pyinstaller
fi

.venv/bin/pyinstaller --clean --noconfirm wavelab_server.spec

# 3. Install Electron Desktop Dependencies
echo "[3/4] Installing Electron desktop wrapper dependencies..."
cd "$PROJECT_ROOT/desktop"
if [ -f package-lock.json ]; then
  npm ci
else
  npm install
fi

# 4. Package Linux AppImage & .deb
echo "[4/4] Packaging Electron Linux installers (AppImage + deb)..."
npm run dist:linux

echo ""
echo "============================================================"
echo " Build Complete! Installers created in: $PROJECT_ROOT/desktop/dist"
echo "============================================================"
ls -lh "$PROJECT_ROOT/desktop/dist"
