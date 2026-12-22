#!/bin/bash
# Instala o servidor do Expo no Mac como LaunchAgent do usuário: o Expo Go abre o app com o PC desligado.
# Uso: bash instalar.sh              instala ou reinicia
#      bash instalar.sh --atualizar  antes, traz a versão nova do repositório (git pull)
set -euo pipefail

REPO="$(cd "$(dirname "$0")/../.." && pwd -P)"
APP="$REPO/app"
PORT=8081
LABEL="br.switchmonitor.expo"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"
LOG_DIR="$HOME/.switchmonitor"
LOG="$LOG_DIR/expo.log"

falhar() { echo "$1" >&2; exit 1; }

# O macOS não deixa um serviço ler estas pastas sem permissão extra.
case "$REPO/" in
  "$HOME/Documents/"*|"$HOME/Desktop/"*|"$HOME/Downloads/"*)
    falhar "O repositório está em $REPO. O macOS bloqueia serviços nessa pasta: mova-o para, por exemplo, ~/Git/switchmonitor e rode de novo." ;;
esac

NODE="$(command -v node || true)"
[ -n "$NODE" ] || falhar "Não achei o Node.js. Instale a versão LTS (https://nodejs.org) e rode de novo."
"$NODE" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit((a===22&&b>=13)||(a===24&&b>=3)||a>=26?0:1)' \
  || falhar "O Node $("$NODE" -v) não serve para este app. Use o 22.13+, o 24.3+ ou o 26+."

if [ "${1:-}" = "--atualizar" ]; then
  git -C "$REPO" pull --ff-only
  exec bash "$REPO/agent/mac-expo/instalar.sh" # o pull pode ter trocado este arquivo: recomeça com o novo
fi

# Para o serviço antes de mexer nas dependências; bootout volta antes de o processo terminar.
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
for _ in $(seq 1 20); do lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1 || break; sleep 0.5; done
if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  falhar "A porta $PORT já está em uso por outro programa (veja com: lsof -nP -iTCP:$PORT). Feche-o e rode de novo."
fi

cd "$APP"
if [ ! -f node_modules/.package-lock.json ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm ci
fi

# O Expo Go no iPhone só abre o app se o Mac e ele usarem a mesma conta Expo.
CONTA="$("$NODE" node_modules/expo/bin/cli whoami 2>/dev/null || true)"
case "$CONTA" in
  ""|*"Not logged in"*) falhar "Falta entrar na conta Expo (a mesma do Expo Go no iPhone). Rode: cd \"$APP\" && npx expo login   Depois rode este script de novo." ;;
esac

mkdir -p "$LOG_DIR" "$HOME/Library/LaunchAgents"
: > "$LOG"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE</string>
    <string>$APP/node_modules/expo/bin/cli</string>
    <string>start</string>
    <string>--port</string>
    <string>$PORT</string>
  </array>
  <key>WorkingDirectory</key><string>$APP</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>CI</key><string>1</string>
    <key>PATH</key><string>$(dirname "$NODE"):/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PLIST
launchctl bootstrap "$DOMAIN" "$PLIST"

echo "Esperando o servidor do Expo..."
NO_AR=""
for _ in $(seq 1 60); do
  if curl -fs -m 2 "http://localhost:$PORT/status" 2>/dev/null | grep -q running; then NO_AR=1; break; fi
  sleep 1
done
[ -n "$NO_AR" ] || falhar "O servidor não respondeu em 60 s. Veja o log: $LOG"

# Monta o app uma vez agora: a primeira abertura no iPhone não espera (nem estoura o tempo do Expo Go).
echo "Montando o app pela primeira vez (pode levar um minuto)..."
BUNDLE="$(curl -fs -m 60 -H 'expo-platform: ios' -H 'accept: application/expo+json,application/json' "http://localhost:$PORT/" \
  | "$NODE" -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).launchAsset.url))')" \
  || falhar "O servidor subiu, mas não entregou o app. Veja o log: $LOG"
curl -fs -m 300 -o /dev/null "$BUNDLE" || falhar "O app não montou. Veja o log: $LOG"

HOST="$(scutil --get LocalHostName 2>/dev/null || hostname -s).local"
echo
echo "Pronto: o app é servido por este Mac (conta Expo: $CONTA)."
echo "No PC, com o SwitchMonitor fechado, ponha no agent.json:"
echo "  \"expoHost\": \"$HOST\""
echo "Abra o SwitchMonitor de novo e aponte a câmera do iPhone para o QR code."
echo "Log: $LOG"
