"""Cria o projeto "SwitchMonitor" no Bugsink, se faltar, e grava o endereço de envio (DSN) no .env.local do app.

Uso: python preparar.py <caminho do .env.local>      cria o projeto e grava o DSN
     python preparar.py --tem-usuario                sai com 0 se já há quem entre no painel, 1 se não
"""
import os
import sys
from pathlib import Path

VARIAVEL = "EXPO_PUBLIC_ERROS_DSN"


def com_dsn(texto: str, dsn: str) -> str:
    """O .env.local com o DSN novo; as outras linhas (o e-mail do suporte) ficam como estão."""
    linhas = [linha for linha in texto.splitlines() if not linha.startswith(f"{VARIAVEL}=")]
    return "\n".join([*linhas, f"{VARIAVEL}={dsn}"]) + "\n"


def main() -> int:
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "bugsink_conf")
    import django

    django.setup()
    from django.contrib.auth import get_user_model
    from projects.models import Project
    from teams.models import Team

    if sys.argv[1] == "--tem-usuario":
        return 0 if get_user_model().objects.exists() else 1

    projeto = Project.objects.filter(name="SwitchMonitor", is_deleted=False).first()
    if projeto is None:
        equipe = Team.objects.first() or Team.objects.create(name="SwitchMonitor")
        projeto = Project.objects.create(name="SwitchMonitor", team=equipe)

    env = Path(sys.argv[1])
    env.write_text(com_dsn(env.read_text(encoding="utf-8") if env.exists() else "", projeto.dsn), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
