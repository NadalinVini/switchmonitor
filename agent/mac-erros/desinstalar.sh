#!/bin/bash
# Para e remove do Mac o servidor de erros. Os erros recebidos ficam em ~/.switchmonitor-erros até você apagar a pasta.
set -uo pipefail
LABEL="br.switchmonitor.erros"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist" "$HOME/.switchmonitor/erros.log"
echo "Servidor de erros removido. Para apagar também os erros guardados: rm -r ~/.switchmonitor-erros"
echo "Para o app parar de enviar, apague a linha EXPO_PUBLIC_ERROS_DSN de app/.env.local e rode: bash agent/mac-expo/instalar.sh"
