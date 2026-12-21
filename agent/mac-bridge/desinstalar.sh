#!/bin/bash
# Remove a ponte no Mac. A configuração (~/.switchmonitor/ponte.json) fica, a não ser que passe --tudo.
set -uo pipefail
LABEL="br.switchmonitor.ponte"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
rm -rf "$HOME/.switchmonitor-ponte"
if [ "${1:-}" = "--tudo" ]; then
  rm -f "$HOME/.switchmonitor/ponte.json" "$HOME/.switchmonitor/ponte.log"
  echo "Ponte removida, com a configuração e o log."
else
  echo "Ponte removida. A configuração ficou em ~/.switchmonitor/ponte.json (use --tudo para apagar)."
fi
