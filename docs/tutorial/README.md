# Tutorial guiado

[index.html](index.html) ensina a usar o app: abra no navegador (dois cliques bastam, sem internet nem servidor). É uma réplica das telas do **app 0.11.2** com dados de exemplo; nada nela fala com o PC.

- **Tour guiado:** 26 paradas, do pareamento aos Ajustes. **Explorar:** toque em qualquer parte (58 itens). **Sem tutorial:** a réplica responde ao toque.
- `index.html#gt-ligar` abre direto num item (os ids estão no `roteiro.json`).

## Atualizar quando o app mudar

Não edite o `index.html`: ele é gerado. Mude a réplica em `pagina.html` e os textos ou a ordem em `roteiro.json`, com fatos conferidos em `app/src`, e monte de novo na raiz do repositório:

```powershell
python -I .claude/skills/guidetour/scripts/montar.py docs/tutorial/pagina.html docs/tutorial/roteiro.json -o docs/tutorial/index.html
```

Precisa do Python 3. Para o Claude fazer isso, peça "atualiza o tutorial" ou chame `/guidetour`. Nunca ponha endereço, MAC ou token reais aqui.
