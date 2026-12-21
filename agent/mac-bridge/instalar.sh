#!/bin/bash
# Instala a ponte no Mac (Wake-on-LAN para o PC) como LaunchAgent do usuário.
# Uso: bash instalar.sh [caminho do binário switchmonitor-ponte]
set -euo pipefail

SRC="${1:-$(cd "$(dirname "$0")" && pwd)/switchmonitor-ponte}"
DEST_DIR="$HOME/.switchmonitor-ponte"
BIN="$DEST_DIR/switchmonitor-ponte"
CONF_DIR="$HOME/.switchmonitor"
CONF="$CONF_DIR/ponte.json"
LABEL="br.switchmonitor.ponte"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"

if [ ! -f "$SRC" ]; then
  echo "Não achei o binário em: $SRC"
  echo "Passe o caminho: bash instalar.sh /caminho/para/switchmonitor-ponte"
  exit 1
fi

mkdir -p "$DEST_DIR" "$CONF_DIR" "$HOME/Library/LaunchAgents"
# Para a versão antiga antes de trocar o binário.
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true

cp "$SRC" "$BIN"
chmod 755 "$BIN"
# Veio de outro computador: tira a quarentena e assina ad hoc (o binário arm64 gerado no Windows vem sem assinatura).
xattr -dr com.apple.quarantine "$BIN" 2>/dev/null || true
codesign --force -s - "$BIN"

cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>$BIN</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$CONF_DIR/ponte.log</string>
  <key>StandardErrorPath</key><string>$CONF_DIR/ponte.log</string>
</dict>
</plist>
PLIST

launchctl bootstrap "$DOMAIN" "$PLIST"
launchctl kickstart -k "$DOMAIN/$LABEL"

# A ponte cria o ponte.json (com um token novo) ao iniciar.
for _ in $(seq 1 20); do [ -f "$CONF" ] && break; sleep 0.5; done
if [ ! -f "$CONF" ]; then
  echo "A ponte não criou $CONF. Veja o log: $CONF_DIR/ponte.log"
  exit 1
fi

HOST="$(scutil --get LocalHostName 2>/dev/null || hostname -s).local"
PORT="$(/usr/bin/sed -n 's/.*"port": *\([0-9]*\).*/\1/p' "$CONF")"
TOKEN="$(/usr/bin/sed -n 's/.*"token": *"\([^"]*\)".*/\1/p' "$CONF")"

echo
echo "Ponte instalada e rodando."
echo "No app (Configurações > Atalhos > Ponte no Mac):"
echo "  Endereço: $HOST:$PORT"
echo "  Token:    $TOKEN"
echo
echo "Se o macOS perguntar se a ponte pode acessar a \"Rede Local\", permita:"
echo "sem isso o pacote de Wake-on-LAN não sai. Ajuste em Ajustes do Sistema > Privacidade e Segurança > Rede Local."
echo "Log: $CONF_DIR/ponte.log"
