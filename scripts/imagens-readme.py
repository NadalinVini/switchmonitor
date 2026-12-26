"""Gera as imagens do README (docs/imagens) a partir da réplica do app em docs/tutorial/pagina.html.

Uso, na raiz do repositório:  python scripts/imagens-readme.py
Precisa do Pillow (pip install pillow) e do Google Chrome; em outro caminho, defina CHROME.
Só dados de exemplo: a réplica não fala com nenhum computador.
"""
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "docs" / "imagens"
PAGINA = (RAIZ / "docs" / "tutorial" / "pagina.html").read_text(encoding="utf-8")
CHROME = os.environ.get("CHROME") or next(
    (c for c in (
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        "/usr/bin/google-chrome",
    ) if Path(c).exists()), "chrome")

# nome do arquivo -> (tela, tema, JavaScript antes da foto)
MAC = "document.querySelector('[data-gt=\"mesa-troca\"] [data-to=\"Mac\"]').click();"
TELAS = {
    "telas": ("telas", "light", ""),
    "telas-mac": ("telas", "light", MAC),
    "telas-escuro": ("telas", "dark", ""),
    "pc-desligado": ("desligado", "light", ""),
    "modos": ("modos", "light", ""),
    "editor-de-modo": ("modo", "light", ""),
    "monitores": ("monitores", "light", ""),
    "ajustes": ("ajustes", "light", ""),
}


def fotografar(html: str, destino: Path, largura: int, altura: int, pasta: Path) -> None:
    fonte = pasta / "pagina.html"
    fonte.write_text(html, encoding="utf-8")
    subprocess.run([
        CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
        "--default-background-color=00000000", f"--user-data-dir={pasta / 'perfil'}", "--allow-file-access-from-files",
        f"--window-size={largura},{altura}", f"--screenshot={destino}", fonte.as_uri(),
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)


def celular(tela: str, tema: str, js: str) -> str:
    """A réplica só com o celular, na tela e no tema pedidos."""
    html = PAGINA
    if tema == "light":
        html = html.replace("@media (prefers-color-scheme:dark)", "@media not all")
    else:
        html = html.replace("@media (prefers-color-scheme:dark)", "@media all")
    extra = f"""<style>html,body{{background:transparent!important}}.top,#gt-dock{{display:none!important}}main{{padding:0!important}}
      .phone{{height:844px!important;flex:none}}.scr{{overflow:hidden!important}}</style>
    <script>document.querySelectorAll('[data-gt-view]').forEach(function(v){{v.hidden=v.dataset.gtView!=='{tela}'}});{js}</script>"""
    return html.replace("</body>", extra + "</body>")


def monitor(nome: str, dono: str) -> str:
    cor = {"PC": "#0a63c9", "Mac": "#1f7a35"}[dono]
    entrada = {"PC": "DisplayPort 1", "Mac": "HDMI 1"}[dono]
    return f"""<div class="m"><div class="t" style="background:{cor}"><b>{dono}</b><span>{entrada}</span></div><i></i><u></u><small>{nome}</small></div>"""


def cena(dono: str, foto: Path) -> str:
    return f"""<!DOCTYPE html><meta charset="utf-8"><style>
      body{{margin:0;width:1200px;height:640px;background:#e9edf3;font-family:-apple-system,"Segoe UI",sans-serif;color:#14171c;overflow:hidden;position:relative}}
      .mesa{{position:absolute;left:64px;top:166px;display:flex;gap:28px}}
      .m{{width:350px;display:flex;flex-direction:column;align-items:center}}
      .t{{width:326px;height:196px;border:12px solid #14171c;border-radius:14px;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center}}
      .t b{{font-size:54px;line-height:1.1}}.t span{{font-size:20px;opacity:.9}}
      .m i{{width:44px;height:44px;background:#14171c}}.m u{{width:150px;height:10px;border-radius:5px;background:#14171c}}
      .m small{{margin-top:16px;font-size:20px;color:#4a5260}}
      img{{position:absolute;right:64px;top:30px;height:580px}}</style>
      <div class="mesa">{monitor('Monitor 1', dono)}{monitor('Monitor 2', dono)}</div><img src="{foto.as_uri()}">"""


def main() -> None:
    SAIDA.mkdir(parents=True, exist_ok=True)
    pasta = Path(tempfile.mkdtemp(prefix="switchmonitor-imagens-"))
    try:
        for nome, (tela, tema, js) in TELAS.items():
            # Janela larga: o Chrome tem largura mínima, e a réplica só mostra a moldura com espaço. Depois corta no celular.
            fotografar(celular(tela, tema, js), SAIDA / f"{nome}.png", 900, 844, pasta)
            foto = Image.open(SAIDA / f"{nome}.png").convert("RGBA")
            foto.crop(foto.getbbox()).save(SAIDA / f"{nome}.png", optimize=True)
        quadros = []
        for dono, foto in (("PC", "telas"), ("Mac", "telas-mac")):
            destino = pasta / f"cena-{dono}.png"
            fotografar(cena(dono, SAIDA / f"{foto}.png"), destino, 1200, 640, pasta)
            quadros.append(Image.open(destino).convert("RGB").resize((1200, 640), Image.LANCZOS))
    finally:
        shutil.rmtree(pasta, ignore_errors=True)
    pc, mac = quadros
    meio = [Image.blend(pc, mac, x) for x in (0.33, 0.66)]
    juntos = Image.new("RGB", (1200, 1280))
    juntos.paste(pc, (0, 0))
    juntos.paste(mac, (0, 640))
    paleta = juntos.quantize(224)
    seq = [q.quantize(palette=paleta, dither=Image.Dither.NONE) for q in (pc, *meio, mac, *reversed(meio))]
    seq[0].save(SAIDA / "troca.gif", save_all=True, append_images=seq[1:], duration=[1900, 70, 70, 1900, 70, 70], loop=0, optimize=True)


if __name__ == "__main__":
    main()
