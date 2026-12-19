#!/bin/bash
# Builds /Applications/Jarvis.app (with icon) and pins it to the Dock.
# Clicking it starts Jarvis in the background (no Terminal window) and opens
# the dashboard in its own Chrome window. If Jarvis is already running it just
# opens a new window.
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
NODE="$(command -v node || true)"
[ -n "$NODE" ] || { echo "node not found on PATH"; exit 1; }
APP="/Applications/Jarvis.app"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Jarvis</string>
  <key>CFBundleDisplayName</key><string>Jarvis</string>
  <key>CFBundleIdentifier</key><string>local.jarvis.hub</string>
  <key>CFBundleVersion</key><string>1.0</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>Jarvis</string>
  <key>CFBundleIconFile</key><string>Jarvis</string>
  <key>LSUIElement</key><false/>
  <key>NSAppleEventsUsageDescription</key><string>Jarvis shows and edits your Apple Reminders.</string>
  <key>NSRemindersUsageDescription</key><string>Jarvis shows and edits your Apple Reminders.</string>
</dict></plist>
PLIST

cat > "$APP/Contents/MacOS/Jarvis" <<SCRIPT
#!/bin/bash
DIR="$DIR"
NODE="$NODE"
cd "\$DIR" || exit 1
export PATH="\$(dirname "\$NODE"):\$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:\$PATH"
MODE=\$(grep -E '^OPEN_MODE=' .env 2>/dev/null | tail -1 | cut -d= -f2 | tr -d ' "')
openwin() {
  if [ "\${MODE:-app}" = "app" ] && [ -d "/Applications/Google Chrome.app" ]; then
    open -na "Google Chrome" --args --app="\$1" --new-window --window-size=1600,1000
  else
    open "\$1"
  fi
}
# If Jarvis was updated or its settings changed since it started, stop the old
# copy so this click starts the new one.
if [ -f .jarvis/pid ]; then
  OLD="\$(cat .jarvis/pid)"
  if [ -n "\$(find server .env package.json -newer .jarvis/pid -name '[!.]*' -print -quit; find .env -newer .jarvis/pid -print -quit)" ] && ps -o command= -p "\$OLD" | grep -q "server/index.js"; then
    kill "\$OLD" 2>/dev/null
    for i in 1 2 3 4 5 6 7 8 9 10; do kill -0 "\$OLD" 2>/dev/null || break; sleep 0.3; done
    rm -f .jarvis/pid .jarvis/url
  fi
fi
if [ -f .jarvis/pid ] && kill -0 "\$(cat .jarvis/pid)" 2>/dev/null; then
  # Already running (or still starting): wait briefly for its link, then open a window.
  for i in 1 2 3 4 5 6 7 8 9 10; do [ -f .jarvis/url ] && break; sleep 0.5; done
  [ -f .jarvis/url ] && openwin "\$(cat .jarvis/url)"
  exit 0
fi
rm -f .jarvis/pid .jarvis/url
[ -d node_modules ] || "\$(dirname "\$NODE")/npm" install >> jarvis.log 2>&1
[ -f .env ] || cp .env.example .env
nohup "\$NODE" server/index.js >> jarvis.log 2>&1 &
mkdir -p .jarvis && echo \$! > .jarvis/pid
SCRIPT
chmod +x "$APP/Contents/MacOS/Jarvis"

# Icon: render the SVG, build an .icns
TMP="$(mktemp -d)"
if qlmanage -t -s 1024 -o "$TMP" "$DIR/scripts/icon.svg" >/dev/null 2>&1 && [ -f "$TMP/icon.svg.png" ]; then
  SET="$TMP/Jarvis.iconset"; mkdir -p "$SET"
  for s in 16 32 128 256 512; do
    sips -z $s $s "$TMP/icon.svg.png" --out "$SET/icon_${s}x${s}.png" >/dev/null
    sips -z $((s*2)) $((s*2)) "$TMP/icon.svg.png" --out "$SET/icon_${s}x${s}@2x.png" >/dev/null
  done
  iconutil -c icns "$SET" -o "$APP/Contents/Resources/Jarvis.icns" && echo "Icon built."
else
  echo "Couldn't render the icon; the app will use the default icon."
fi
rm -rf "$TMP"
touch "$APP"

# Pin to the Dock (once).
if ! defaults read com.apple.dock persistent-apps 2>/dev/null | grep -q "Applications/Jarvis.app"; then
  defaults write com.apple.dock persistent-apps -array-add "<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>$APP</string><key>_CFURLStringType</key><integer>0</integer></dict></dict></dict>"
  killall Dock
  echo "Added Jarvis to the Dock."
fi
echo "Built $APP"
