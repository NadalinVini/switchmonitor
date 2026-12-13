# Descobertas e testes no hardware real

Registro do que foi **medido** (não só pesquisado). Acrescente uma entrada a cada teste, com data, comando e resultado.

## Resumo do que já sabemos

| Pergunta | Resposta | Evidência |
|---|---|---|
| O AW2518HF responde DDC/CI pela DP da RTX 5070 Ti? | **Sim** | 2026-12-13, leitura de 0x60 e 0x10 |
| Quais entradas o AW2518HF anuncia em 0x60? | 0x0F (DP1), 0x11 (HDMI1), 0x12 (HDMI2) | capabilities string |
| O PC consegue mandar o AW2518HF para o Mac? | **Sim** (0x11, Mac está no HDMI1) | 2026-12-13, confirmado visualmente |
| O Windows "perde" o monitor quando ele mostra o HDMI? | **Não**: continua enumerado e respondendo DDC | 2026-12-13 |
| O PC consegue trazer o AW2518HF de volta estando na DP inativa? | **Sim** (0x0F) | 2026-12-13 |
| O AW2518HF volta sozinho para a DP (auto-select)? | Não em 10 s com o Mac ligado | 2026-12-13 |
| P2419H responde DDC pela DP? | **Não testado**: cabo DP ainda não chegou | — |
| O Mac mini M4 passa DDC pelo HDMI? | **Não testado** | — |
| O Mac consegue puxar um monitor de volta estando no HDMI inativo? | **Não testado** | — |

## Peculiaridades observadas

- **AW2518HF**: a leitura de 0x60 devolve o código repetido em 2 bytes (`0x0F0F`, `0x0F11`) e o máximo `0x1212`. O byte baixo é a entrada real. A gravação aceita 1 byte (`0x11`).
- **AW2518HF**: o brilho (0x10) é guardado por entrada: 85 na DP, 75 no HDMI1. Útil como prova indireta de que a troca aconteceu.
- O PC também tem uma TV LG (`LG TV SSCR2`) na saída HDMI; ela não tem DDC (erro `0xC0262582`). O agente deve ignorar monitores sem DDC sem quebrar.

## Log de testes

### 2026-12-13 — AW2518HF, ida e volta pelo PC
- Ferramenta: `scripts/ddc-probe.ps1` (Dxva2 `SetVCPFeature`), RTX 5070 Ti, driver 32.0.16.1088.
- Sequência: ler (0x0F) → gravar 0x11 → ler em 2 s, 5 s, 10 s (0x11, monitor ainda enumerado) → gravar 0x0F → ler após 8 s (0x0F).
- Usuário confirmou: a tela do Mac apareceu durante a troca e o PC voltou depois.

### 2026-12-13 — Agente .NET + app (versão web)
- Agente (`agent/windows`) identificou o AW2518HF pela série do EDID (`ABC1234567XY`), conexão DisplayPort, entrada 15, entradas 15/17/18; a TV LG apareceu com `ddc: false`. Sem token → 401.
- App (Expo web, 393×852) conectou ao agente por `http://192.168.1.27:7480`, descobriu o monitor e sugeriu PC = DP 1, Mac = HDMI 1. Tela principal mostra "PC — Na tela agora".
- **Botão de troca pelo app (web) funcionou de ponta a ponta**: "Mac mini M4" → agente gravou 0x11 na 1ª tentativa → app mostrou "Mostrando Mac mini M4 (HDMI 1)", "ok via PC"; "PC" → 0x0F na 1ª tentativa → "Mostrando PC (DisplayPort 1)". Cerca de 10 s entre os dois comandos.
- **iPhone (Expo Go) funcionou**: trocou para o Mac e voltou para o PC pelo celular. Expo Go 57+ exige a mesma conta Expo logada no PC (`npx expo login`) e no app.
- Bug visto no iPhone: depois de voltar para o PC, o indicador do PC ficava apagado. Causa provável: a leitura feita ~1,5 s após trocar para a DP vinha vazia ou antiga, e o app sobrescrevia o estado. Correção: o app mostra o resultado da troca na hora e relê em 2,5 s e 6,5 s sem apagar o valor gravado; o agente mantém `ddc: true` para monitores que já responderam antes. **Confirmado no iPhone**: o indicador do PC acende ao voltar.
- Rede do PC está como **Pública**; o Windows já criou regras de entrada liberando `SwitchMonitor.Agent` e `Node.js` nesse perfil. Um executável publicado em outro caminho precisará de regra nova.

### 2026-12-13 — Launcher de bandeja + pareamento por QR code
- Launcher (`SwitchMonitor.Agent.exe` sem argumentos) subiu o agente na 7480 e o Expo na 8081 sozinho (Metro pronto em ~4 s), abriu a janela com os dois QR codes na primeira execução e gravou o início automático em `HKCU\...\Run`. O token antigo foi mantido; `id` do agente foi criado.
- Matar o launcher pelo processo encerrou o Expo junto (Job Object). Sem isso, o node ficava órfão segurando a 8081.
- App web: abrir `http://localhost:8081/pair?...` pareou sem digitar nada. Com o app zerado, um único link criou o PC, o destino "Mac" e o AW2518HF já com PC = DP 1 e Mac = HDMI 1. Com o PC já cadastrado, o pareamento só atualizou o existente (casou pela URL).
- **Ainda não testado no iPhone**: o QR pela câmera (Expo Go) e pelo scanner do app. Nenhuma troca de entrada foi feita neste teste.
- Depois a janela passou a ter um QR code só (o scanner do app já lê o link `exp://`, então o segundo era redundante).

## Próximos testes (em ordem)

0. **Pareamento no iPhone**: Configurações → Avançado → Restaurar app; depois câmera do iPhone no QR code do launcher. Testar também o scanner (Computadores → Escanear QR code, mesmo QR) e uma troca ida e volta.

1. **Mac mini M4 pelo HDMI** com `m1ddc` (`brew install m1ddc`): `display list`, `get input`, depois `set input 15` no AW2518HF e, com ele mostrando o PC, `set input 17`. Não gravar no P2419H antes do cabo DP chegar.
2. **P2419H pelo PC** quando o cabo DP chegar: mesmo teste de ida e volta do AW2518HF.
3. Efeitos no Windows com jogo em tela cheia/HDR durante a troca.
