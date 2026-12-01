#!/usr/bin/env bash
# WaveLab - Digital Signal Processing Studio
# All-in-one startup script for Linux/macOS

set -e
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Ensure ~/.local/bin is in PATH for node/npm if needed
export PATH="$HOME/.local/bin:$PATH"

echo "============================================================"
echo " Starting WaveLab — Digital Signal Processing Studio"
echo "============================================================"

# Check backend venv
if [ ! -d "$PROJECT_ROOT/backend/.venv" ]; then
    echo "❌ Error: Virtual environment not found at $PROJECT_ROOT/backend/.venv"
    echo "Please create it using: cd backend && python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt"
    exit 1
fi

# Function to kill child processes on exit
cleanup() {
    echo ""
    echo "Shutting down WaveLab servers..."
    kill "$BACKEND_PID" 2>/dev/null || true
    kill "$FRONTEND_PID" 2>/dev/null || true
    wait "$BACKEND_PID" 2>/dev/null || true
    wait "$FRONTEND_PID" 2>/dev/null || true
    echo "WaveLab stopped."
    exit 0
}
trap cleanup SIGINT SIGTERM EXIT

# 1. Start Backend
echo "Starting Backend (FastAPI on http://127.0.0.1:8000)..."
cd "$PROJECT_ROOT/backend"
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 &
BACKEND_PID=$!

# Wait briefly for backend to initialize
sleep 2

# 2. Start Frontend
echo "Starting Frontend (Vite on http://127.0.0.1:5173)..."
cd "$PROJECT_ROOT/frontend"
npm run dev -- --host 127.0.0.1 --port 5173 &
FRONTEND_PID=$!

echo ""
echo "============================================================"
echo " WaveLab is running!"
echo " Web UI:     http://127.0.0.1:5173 (or http://localhost:5173)"
echo " API Docs:   http://127.0.0.1:8000/docs"
echo " Press Ctrl+C in this terminal to stop both servers."
echo "============================================================"
echo ""

# Wait on background processes
wait "$BACKEND_PID" "$FRONTEND_PID"
