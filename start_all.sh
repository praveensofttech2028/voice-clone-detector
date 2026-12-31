#!/bin/bash
# Voice Clone Detector - Start all services
# Run from the repository root or any directory.

set -e

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "[1/3] Starting ML API on port 8000..."

(
  cd "$ROOT_DIR"
  nohup python -m uvicorn api:app --host 0.0.0.0 --port 8000 \
    > /tmp/vcd_ml.log 2>&1 &
)

echo "[2/3] Starting Node.js backend on port 3000..."

(
  cd "$ROOT_DIR/backend"
  nohup node index.js > /tmp/vcd_socket.log 2>&1 &
)

echo "[3/3] Starting frontend on port 3002..."

(
  cd "$ROOT_DIR/frontend"
  if [ ! -d build ]; then
    echo "Frontend build not found. Run npm run build inside frontend first."
    exit 1
  fi
  nohup python3 -m http.server 3002 --directory build \
    > /tmp/vcd_web.log 2>&1 &
)

echo "Waiting for ML API..."

for i in $(seq 1 60); do
  if curl -sf http://localhost:8000/health >/dev/null 2>&1; then
    echo "ML API ready."
    break
  fi
  sleep 2
done

echo ""
echo "Startup commands completed."
echo "Frontend: http://localhost:3002"
echo "Backend:  http://localhost:3000"
echo "ML API:   http://localhost:8000"
echo ""
echo "Logs: /tmp/vcd_ml.log, /tmp/vcd_socket.log, /tmp/vcd_web.log"
