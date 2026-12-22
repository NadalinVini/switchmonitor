# Tutorial guiado do SwitchMonitor — design e plano

Aprovado pelo usuário em 2026-12-22 ("Pode instalar", em resposta à proposta com este desenho).

## Por quê

Quem nunca usou o app deve conseguir parear, trocar as telas e ligar ou desligar o PC sem alguém explicar. (O público é suposição nossa: alguém da casa.)

## O que é

`docs/tutorial/index.html`: um arquivo só, que abre no navegador, com uma réplica das telas do app em tamanho de iPhone. Tudo começa apagado; cada parte acende ao toque e um cartão explica. Tem tour em sequência, modo explorar e modo sem tutorial.

- **Tour:** parear pelo QR code → Mesa → modos → desligar e ligar o PC → Ajustes.
- **Dados fictícios** de endereço, IP, MAC, token e estado. Os modelos dos monitores são os do setup de referência, já citados no README.
- **Nada é executado:** a página não faz nenhuma chamada de rede.

## Não objetivos

- Não mudar o app nem o agente. Não publicar a página.
- Não cobrir a instalação do agente, da ponte no Mac ou da caixa da sala (já estão nos READMEs).

## Abordagens

| Abordagem | Troca |
|---|---|
| **Réplica (escolhida)** | Abre com o PC desligado e nunca troca monitor; precisa ser atualizada quando o app mudar. |
| Sobreposição na versão web do app | Fiel por definição, mas exige o servidor do Expo e um PC pareado, e um toque pode trocar as telas de verdade. |
| Manual em PDF ou vídeo (`webapp-docs-kit`) | Bom para imprimir, mas exige mais programas e não deixa a pessoa explorar. |

## Arquivos

| Arquivo | Papel |
|---|---|
| `.claude/skills/guidetour/` | a skill (v1.1.1, MIT), sem alterações; origem em `skills-lock.json` |
| `docs/tutorial/pagina.html` | a réplica das telas, com `data-gt` nos elementos (editar aqui) |
| `docs/tutorial/roteiro.json` | textos dos cartões e ordem do tour (editar aqui) |
| `docs/tutorial/index.html` | o tutorial pronto, gerado pelo `montar.py` (não editar) |

## Plano

- [x] Instalar a skill e registrar a origem.
- [x] Escrever `pagina.html` a partir dos textos de `app/src` (v0.11.2) e `roteiro.json` com fatos do código e dos docs.
- [x] `montar.py --check` sem erros; gerar `index.html`.
- [x] No navegador: percorrer o tour inteiro, o modo explorar, um link `#gt-id`, o modo sem tutorial, a largura de celular e o tema claro; sem erros no console nem chamadas de rede.
- [x] Documentar em `CLAUDE.md`, `README.md` e `docs/tutorial/README.md`.
