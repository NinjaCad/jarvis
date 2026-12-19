#!/bin/bash
# Double-click this file in Finder to launch Jarvis.
cd "$(dirname "$0")"
if [ ! -d node_modules ]; then
  echo "First run: installing dependencies..."
  npm install || { echo "npm install failed. Is Node.js installed? https://nodejs.org"; read -n 1; exit 1; }
fi
[ -f .env ] || cp .env.example .env

# Stop an older Jarvis that is still running, so the port is free.
PORT=$(grep -E '^PORT=' .env 2>/dev/null | tail -1 | cut -d= -f2 | tr -d ' "')
PORT=${PORT:-7777}
if [ -f .jarvis/pid ] && kill -0 "$(cat .jarvis/pid)" 2>/dev/null; then
  echo "Stopping the Jarvis that was already running..."
  kill "$(cat .jarvis/pid)" 2>/dev/null
fi
# Also catch an older copy started before the pid file existed (only if it's a node server.js).
for p in $(lsof -ti tcp:"$PORT" -sTCP:LISTEN 2>/dev/null); do
  if ps -o command= -p "$p" | grep -q "node.*server/index.js"; then kill "$p" 2>/dev/null; fi
done
for i in 1 2 3 4 5 6 7 8 9 10; do
  lsof -ti tcp:"$PORT" -sTCP:LISTEN >/dev/null 2>&1 || break
  sleep 0.3
done
if lsof -ti tcp:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $PORT is used by another program. Set a different PORT in .env."
  read -n 1; exit 1
fi

# Run the server in the background and close this Terminal window.
mkdir -p .jarvis
nohup node server/index.js >> jarvis.log 2>&1 &
echo $! > .jarvis/pid
disown
osascript -e 'tell application "Terminal" to close (every window whose name contains "Jarvis.command")' >/dev/null 2>&1 &
exit 0
