#!/usr/bin/env bash
set -u

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER="$DIR/server.py"
LOG_FILE="$DIR/server.log"
PORT="$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1])).get("port") or 8080)' "$DIR/config.json" 2>/dev/null || echo 8080)"
URL="http://127.0.0.1:${PORT}"

find_pid() {
  local pid escaped_server
  escaped_server="$(printf '%s' "$SERVER" | sed 's/[][\.^$*+?(){}|]/\\&/g')"
  pid="$(pgrep -f "[p]ython[^ ]* .*${escaped_server}" | head -n 1 || true)"
  if [ -z "$pid" ]; then
    pid="$(pgrep -f "[p]ython[^ ]* server\.py$" | head -n 1 || true)"
  fi
  [ -n "$pid" ] && echo "$pid"
}

PID="$(find_pid || true)"

echo "=================================="
echo "  🦆 Offline Mallards Launcher"
echo "=================================="
if [ -n "$PID" ]; then
  echo "  Status: RUNNING (PID $PID)"
  echo "  URL:    $URL"
else
  echo "  Status: STOPPED"
fi
echo ""
echo "  1) Start Offline Mallards"
echo "  2) Stop Offline Mallards"
echo ""
read -rp "Choose an option (1 or 2): " CHOICE

case "$CHOICE" in
  1)
    if [ -n "$PID" ]; then
      echo ""
      echo "Offline Mallards is already running at $URL (PID $PID)."
      exit 0
    fi
    echo ""
    echo "Starting Offline Mallards..."
    nohup python3 "$SERVER" >"$LOG_FILE" 2>&1 &
    sleep 1
    NEW_PID="$(find_pid || true)"
    if [ -n "$NEW_PID" ]; then
      echo "Started! (PID $NEW_PID)"
      echo "Open: $URL"
    else
      echo "Could not start Offline Mallards. Check $LOG_FILE for details:"
      cat "$LOG_FILE"
      exit 1
    fi
    ;;
  2)
    if [ -z "$PID" ]; then
      echo ""
      echo "Offline Mallards is not currently running."
      exit 0
    fi
    echo ""
    echo "Stopping Offline Mallards (PID $PID)..."
    kill "$PID"
    for _ in 1 2 3 4 5; do
      if ! kill -0 "$PID" 2>/dev/null; then
        echo "Stopped!"
        exit 0
      fi
      sleep 0.5
    done
    echo "Still shutting down—try running this again in a moment."
    ;;
  *)
    echo ""
    echo "Invalid option. Please enter 1 or 2."
    exit 1
    ;;
esac
