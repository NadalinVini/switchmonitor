#!/bin/bash
# Instala no Mac o servidor que recebe os relatórios de erro do app (Bugsink), como LaunchAgent do usuário.
# Uso: bash instalar.sh      instala, atualiza ou reinicia; os erros já recebidos ficam
set -euo pipefail
umask 077

VERSAO="2.7.4"
PORT=7483
AQUI="$(cd "$(dirname "$0")" && pwd -P)"
ENV_APP="$(cd "$AQUI/../../app" && pwd -P)/.env.local"
DIR="$HOME/.switchmonitor-erros"
BIN="$DIR/venv/bin"
LABEL="br.switchmonitor.erros"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"
LOG_DIR="$HOME/.switchmonitor"
LOG="$LOG_DIR/erros.log"

falhar() { echo "$1" >&2; exit 1; }

# O python3 da Apple (/usr/bin) é antigo demais, e sem as ferramentas de linha de comando ele só abre uma janela de instalação.
PYTHON=""
for nome in python3.14 python3.13 python3.12 python3.11 python3; do
  achado="$(command -v "$nome" || true)"
  if [ -n "$achado" ] && [ "$achado" != /usr/bin/python3 ] && "$achado" -c 'import sys; sys.exit(sys.version_info < (3, 11))'; then
    PYTHON="$achado"
    break
  fi
done
[ -n "$PYTHON" ] || falhar "Não achei o Python 3.11 ou mais novo. Instale o Python em https://www.python.org/downloads/ , abra um Terminal novo e rode de novo."

# Para o serviço antes de mexer nele; bootout volta antes de o processo terminar.
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
for _ in $(seq 1 20); do lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1 || break; sleep 0.5; done
if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  falhar "A porta $PORT já está em uso por outro programa (veja com: lsof -nP -iTCP:$PORT). Feche-o e rode de novo."
fi

mkdir -p "$DIR" "$LOG_DIR" "$HOME/Library/LaunchAgents"
if [ "$("$BIN/python" -c 'from importlib.metadata import version; print(version("bugsink"))' 2>/dev/null || true)" != "$VERSAO" ]; then
  echo "Baixando o Bugsink $VERSAO (pode levar alguns minutos)..."
  "$PYTHON" -m venv --clear "$DIR/venv"
  "$BIN/python" -m pip install --quiet --disable-pip-version-check "bugsink==$VERSAO"
fi

HOST="$(scutil --get LocalHostName 2>/dev/null || hostname -s).local"
echo "http://$HOST:$PORT" > "$DIR/endereco"
[ -s "$DIR/chave" ] || "$BIN/python" -c 'import secrets; print(secrets.token_urlsafe(60))' > "$DIR/chave"
cp "$AQUI/bugsink_conf.py" "$AQUI/preparar.py" "$DIR/"

cd "$DIR"
"$BIN/bugsink-manage" migrate --verbosity 0
"$BIN/bugsink-manage" migrate snappea --database=snappea --verbosity 0
if ! "$BIN/python" preparar.py --tem-usuario; then
  echo
  echo "Crie o seu acesso ao painel de erros. A senha não aparece enquanto você digita."
  "$BIN/bugsink-manage" createsuperuser
fi
"$BIN/python" preparar.py "$ENV_APP"

: > "$LOG"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$BIN/gunicorn</string>
    <string>--bind</string>
    <string>0.0.0.0:$PORT</string>
    <string>--workers</string>
    <string>2</string>
    <string>bugsink.wsgi</string>
  </array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PYTHONPATH</key><string>$DIR</string>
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

echo "Esperando o servidor de erros..."
NO_AR=""
for _ in $(seq 1 60); do
  if curl -fs -m 2 -o /dev/null "http://localhost:$PORT/health/ready"; then NO_AR=1; break; fi
  sleep 1
done
[ -n "$NO_AR" ] || falhar "O servidor não respondeu em 60 s. Veja o log: $LOG"

echo
echo "Pronto: este Mac recebe os relatórios de erro do app."
echo "Painel, aqui no Mac: http://localhost:$PORT"
echo "Falta reiniciar o app para ele usar o servidor novo:"
echo "  bash agent/mac-expo/instalar.sh"
echo "Log: $LOG"
