#!/usr/bin/env bash
# Schedules `pnpm runner tick` every N minutes with launchd (macOS).
# Usage: scripts/launchd/install.sh [minutes]     Remove: scripts/launchd/install.sh --uninstall
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
project="$(sed -n 's/^project:[[:space:]]*//p' "$root/factory.yaml" | tr -d '"' | head -1)"
label="com.factory.${project:?project missing in factory.yaml}.runner"
plist="$HOME/Library/LaunchAgents/$label.plist"

if [ "${1:-}" = "--uninstall" ]; then
  launchctl bootout "gui/$(id -u)" "$plist" 2>/dev/null || true
  rm -f "$plist"
  echo "removed $label"
  exit 0
fi

minutes="${1:-10}"
logs="$HOME/.factory/$project"
mkdir -p "$logs" "$(dirname "$plist")"

# launchd starts with a minimal environment: keep the PATH that finds node, pnpm, gh, git, claude and codex.
cat > "$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array><string>/bin/sh</string><string>-c</string><string>cd "$root/runner" &amp;&amp; pnpm runner tick</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$PATH</string></dict>
  <key>StartInterval</key><integer>$((minutes * 60))</integer>
  <key>StandardOutPath</key><string>$logs/launchd.out.log</string>
  <key>StandardErrorPath</key><string>$logs/launchd.err.log</string>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)" "$plist" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$plist"
echo "scheduled $label every $minutes min; logs in $logs"
