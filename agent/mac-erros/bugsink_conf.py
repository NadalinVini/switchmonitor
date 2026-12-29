"""Configuração do Bugsink para o servidor de erros do SwitchMonitor. O instalar.sh a copia para ~/.switchmonitor-erros."""
import os
from pathlib import Path
from urllib.parse import urlsplit

from bugsink.settings.default import *  # noqa: F403

PASTA = Path(__file__).resolve().parent
ENDERECO = (PASTA / "endereco").read_text().strip()

SECRET_KEY = (PASTA / "chave").read_text().strip()
# O app promete não mandar endereços, e o Bugsink guardaria o IP de quem envia. Assim ele só leria o IP de um cabeçalho que ninguém
# manda, e o campo fica vazio.
USE_X_REAL_IP = True
ALLOWED_HOSTS = [urlsplit(ENDERECO).hostname, "localhost", "127.0.0.1"]

DATABASES["default"]["NAME"] = str(PASTA / "db.sqlite3")  # noqa: F405
DATABASES["snappea"]["NAME"] = str(PASTA / "snappea.sqlite3")  # noqa: F405

# Sem processo separado para as tarefas: o volume é pequeno, e o ajudante do Bugsink só roda no Linux.
SNAPPEA = {"TASK_ALWAYS_EAGER": True}
EMAIL_BACKEND = "bugsink.email_backends.QuietConsoleEmailBackend"

# O fuso do Mac: /etc/localtime aponta para .../zoneinfo/America/Sao_Paulo.
_fuso = os.path.realpath("/etc/localtime").split("zoneinfo/")
TIME_ZONE = _fuso[1] if len(_fuso) == 2 else "UTC"

BUGSINK = {
    "BASE_URL": ENDERECO,
    "SITE_TITLE": "Erros do SwitchMonitor",
    "SINGLE_USER": True,
    "INGEST_STORE_BASE_DIR": str(PASTA / "recebidos"),
    # Guarda só os mais recentes: o disco não enche.
    "MAX_RETENTION_PER_PROJECT_EVENT_COUNT": 1000,
    # O Bugsink manda dados de uso a quem o faz. Aqui não.
    "PHONEHOME": False,
}
