#!/usr/bin/env python3
"""Monta um tutorial guidetour: embute o motor (CSS + JS) e o roteiro numa página.

Uso:
  python3 -I montar.py pagina.html roteiro.json -o saida.html    # página pronta (réplica, apresentação ou HTML existente)
  python3 -I montar.py --snippet roteiro.json -o guidetour.html  # bloco para colar num app (modo sobreposição)
  python3 -I montar.py pagina.html roteiro.json --check          # só confere, não grava

Confere antes de gravar: campos obrigatórios, ids do tour, telas citadas e se cada item
sem `target` tem um elemento data-gt="id" na página. Erros interrompem; avisos não.
"""
import argparse, json, re, sys
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent / "assets" / "engine"
NOTE_TYPES = {"cost", "privacy", "req", "tip"}


def check(roteiro, page):
    errors, warns = [], []
    tips = roteiro.get("tips") or {}
    if not tips:
        errors.append("roteiro sem itens em `tips`.")
    page_ids = set(re.findall(r'data-gt="([^"]+)"', page)) if page is not None else None
    page_views = set(re.findall(r'data-gt-view="([^"]+)"', page)) if page is not None else set()
    declared = {v["id"] for v in roteiro.get("views") or []} | page_views
    for tid, t in tips.items():
        if not t.get("title"):
            errors.append(f"{tid}: falta `title`.")
        if not t.get("body"):
            warns.append(f"{tid}: sem `body`; o cartão fica só com o título.")
        for n in t.get("notes") or []:
            if not (isinstance(n, list) and len(n) == 2 and n[0] in NOTE_TYPES):
                errors.append(f"{tid}: nota inválida {n!r}; use [tipo, texto] com tipo em {sorted(NOTE_TYPES)}.")
        for k in ("view", "go"):
            if t.get(k) and declared and t[k] not in declared:
                errors.append(f"{tid}: `{k}` aponta para a tela '{t[k]}', que não existe.")
        if page_ids is not None and not t.get("target") and tid not in page_ids:
            errors.append(f"{tid}: nenhum elemento com data-gt=\"{tid}\" na página (ou defina `target`).")
        if t.get("target"):
            warns.append(f"{tid}: usa seletor `{t['target']}`; confira no navegador se ele encontra o elemento.")
        if len(re.sub(r"<[^>]+>", "", t.get("body", ""))) > 420:
            warns.append(f"{tid}: `body` longo; mova detalhes para `steps` ou `notes`.")
    for tid in roteiro.get("tour") or []:
        if tid not in tips:
            errors.append(f"tour cita '{tid}', que não está em `tips`.")
    if page_ids is not None:
        orphans = sorted(page_ids - set(tips))
        if orphans:
            warns.append("elementos data-gt sem item no roteiro: " + ", ".join(orphans))
    return errors, warns


def block(roteiro):
    css = (ENGINE / "guidetour.css").read_text(encoding="utf-8")
    js = (ENGINE / "guidetour.js").read_text(encoding="utf-8")
    cfg = json.dumps(roteiro, ensure_ascii=False).replace("</", "<\\/")
    return (f'\n<style id="guidetour-css">\n{css}</style>\n<script id="guidetour-js">\n{js}</script>\n'
            f'<script id="guidetour-roteiro">\nwindow.guidetour = GuideTour.init({cfg});\n</script>\n')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("pagina", nargs="?", help="HTML da página (omitido com --snippet)")
    ap.add_argument("roteiro", help="roteiro .json")
    ap.add_argument("-o", "--saida")
    ap.add_argument("--snippet", action="store_true", help="gera só o bloco do motor + roteiro")
    ap.add_argument("--check", action="store_true", help="só confere")
    ap.add_argument("--force", action="store_true", help="grava mesmo com erros")
    a = ap.parse_args()
    if a.snippet and a.pagina and not a.roteiro:
        a.roteiro = a.pagina
    roteiro = json.loads(Path(a.roteiro).read_text(encoding="utf-8"))
    page = None if a.snippet else Path(a.pagina).read_text(encoding="utf-8")
    errors, warns = check(roteiro, page)
    for w in warns:
        print("aviso:", w)
    for e in errors:
        print("ERRO:", e)
    n = len(roteiro.get("tips") or {})
    print(f"{n} itens · {len(roteiro.get('tour') or [])} paradas no tour · {len(errors)} erros · {len(warns)} avisos")
    if a.check:
        sys.exit(1 if errors else 0)
    if errors and not a.force:
        sys.exit("Corrija os erros (ou use --force).")
    if not a.saida:
        sys.exit("Informe -o saida.html.")
    out = block(roteiro) if a.snippet else (
        re.sub(r"</body>", lambda m: block(roteiro) + m.group(0), page, count=1, flags=re.I)
        if re.search(r"</body>", page, re.I) else page + block(roteiro))
    Path(a.saida).write_text(out, encoding="utf-8")
    print("gravado:", a.saida)


if __name__ == "__main__":
    main()
