#!/bin/bash
# Remove o servidor do Expo do Mac. O repositório e a conta Expo ficam como estão.
set -uo pipefail
LABEL="br.switchmonitor.expo"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist" "$HOME/.switchmonitor/expo.log"
echo "Servidor do Expo removido. No PC, apague o \"expoHost\" do agent.json para o app voltar a vir de lá."
