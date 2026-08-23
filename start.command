#!/bin/bash
cd "$(dirname "$0")"
PORT=8080
URL="http://localhost:$PORT"

if command -v python3 >/dev/null 2>&1; then
  python3 -m http.server "$PORT" >/dev/null 2>&1 &
  SERVER_PID=$!
elif command -v npx >/dev/null 2>&1; then
  npx --yes serve -l "$PORT" . >/dev/null 2>&1 &
  SERVER_PID=$!
else
  echo "No local server was found. Open index.html directly, or install Node.js and run: npx serve ."
  read -n 1 -s -r -p "Press any key to close..."
  exit 1
fi

sleep 1
open "$URL"
trap 'kill "$SERVER_PID" 2>/dev/null' EXIT INT TERM
wait "$SERVER_PID"
