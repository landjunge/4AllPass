#!/bin/sh
# Open the human vault: installed 4AllPass Desk. Never a browser tab on :8788.
# Agents MUST pass --desktop. Usage: bash scripts/open-desktop.sh --desktop
set -eu

if [ "${1:-}" != "--desktop" ]; then
  echo "usage: $0 --desktop" >&2
  echo "Opens /Applications/4AllPass.app (your vault). Does not open http://127.0.0.1:8788" >&2
  exit 2
fi

APP="/Applications/4AllPass.app"
if [ ! -d "$APP" ]; then
  echo "4AllPass Desk not installed at $APP" >&2
  exit 1
fi

if [ -L "$APP" ] || [ ! -x "$APP/Contents/MacOS/fourallpass-core" ]; then
  echo "Missing or redirected 4AllPass installation." >&2
  exit 1
fi
/usr/bin/codesign --verify --deep --strict "$APP"
if pgrep -x fourallpass >/dev/null 2>&1; then
  pid=$(pgrep -x fourallpass)
  [ "$(ps -p "$pid" -o comm=)" = "$APP/Contents/MacOS/fourallpass" ] || {
    echo "Unexpected 4AllPass instance. Close it before starting." >&2
    exit 1
  }
elif lsof -nP -iTCP:8788 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Local port 8788 in use. No process stopped." >&2
  exit 1
fi
open "$APP"
