# Fase 4: Atalhos do iPhone e caixa da sala — plano

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** aplicar modos, ligar e desligar o PC sem abrir o app: por Atalhos do iPhone (Siri, widget, NFC, Tocar Atrás) e por uma caixa de 3 botões na sala (ESP32).

**Arquitetura:** o agente não muda: os gatilhos usam a API que já existe (`POST /modes/{chave}/apply?origin=iphone|box`, `POST /power/shutdown`, `GET /health`). O app ganha uma tela que mostra e copia o que os atalhos e a caixa precisam. A caixa é um programa Arduino (PlatformIO) em `devices/caixa-sala/`, com a lógica pura separada do hardware para testar no PC.

**Tecnologia:** Expo/React Native (TypeScript), PlatformIO + Arduino para ESP32, testes Unity no ambiente `native` do PlatformIO.

**Spec:** [docs/superpowers/specs/2026-12-20-modos-gatilhos-e-ligar-pc-design.md](../specs/2026-12-20-modos-gatilhos-e-ligar-pc-design.md), Parte 4, hardware sugerido e testes 1 e 8 da seção 8.

**Base:** branch da fase 3 (`fase-3-desligar-e-ligar`).

## Restrições globais

- Textos em português do Brasil.
- O token só aparece no app depois de tocar em "Mostrar o token"; nunca vai para logs, docs ou o repositório. A configuração da caixa (`devices/caixa-sala/include/config.h`) fica fora do git; o repositório tem só `config.example.h`.
- Origens: atalhos usam `origin=iphone`, a caixa usa `origin=box` (já aceitas pelo agente).
- Caixa, modo do PC: WoL 3 vezes (pacote mágico, broadcast UDP porta 9), depois `GET /health` a cada 2 s por até 180 s, aceitando só a resposta com o `id` configurado; então `POST /modes/{id}/apply?origin=box`.
- Caixa, modo do Mac com o PC desligado (sem `/health` em 3 s): não faz nada; LED amarelo 3 s.
- Caixa, desligar: só depois de segurar o botão 2 s; `POST /power/shutdown?origin=box`.
- LED: pisca azul trabalhando, verde 3 s se deu certo (`ok: true`), vermelho 5 s se falhou ou não achou o PC.
- Rota da caixa para o iPhone: `POST /botao/{1|2|3}` com o header `X-Switch-Token` (o mesmo token do PC); responde `202` na hora e trabalha em segundo plano; `409` se já estiver trabalhando.
- Nunca aplicar modo, mandar WoL ou desligar o PC em teste automatizado; os testes da caixa rodam só a lógica pura com falsos.
- Versão ao fim: app `0.6.0`; caixa `0.1.0`.

## Pontos de atenção da revisão

1. Dois botões apertados seguidos: o segundo é ignorado enquanto a caixa trabalha (LED azul), sem fila.
2. PC já ligado: a caixa não espera, aplica direto (o primeiro `/health` responde).
3. Outro aparelho responde no IP do PC (IP mudou): `id` diferente → continua procurando até o tempo; termina em vermelho.
4. Wi-Fi caiu: a caixa reconecta sozinha; botão apertado sem Wi-Fi → vermelho na hora.
5. Atalho "Ligar e <modo>" com o PC já ligado: a espera fixa só atrasa; o modo é aplicado.

---

### Tarefa 1: receitas dos Atalhos do iPhone

**Arquivos:** `docs/atalhos-iphone.md` (novo).

- [ ] **Passo 1:** receitas passo a passo, com os nomes das ações em pt-BR do app Atalhos:
  - "<Modo>": "Obter Conteúdo do URL", método POST, URL `http://<hostname>.local:7480/modes/<id>/apply?origin=iphone`, cabeçalho `X-Switch-Token`; mostrar o resultado (`ok`) numa notificação.
  - "Ligar e <modo>": ação de WoL do app escolhido no teste 8, "Esperar" o tempo medido, depois o POST.
  - "Desligar o PC": "Pedir Confirmação" e `POST /power/shutdown?origin=iphone`.
  - Como disparar: Siri, widget, automação com adesivo NFC ("Executar Imediatamente"), Tocar Atrás.
  - Com a caixa pronta: trocar tudo por `POST http://<ip da caixa>/botao/<n>`.
  - Atalho no Mac (opcional), com tecla de atalho do app Atalhos do macOS.
- [ ] **Passo 2:** commit `Docs: receitas dos Atalhos do iPhone`.

### Tarefa 2: tela "Atalhos do iPhone e botões" no app

**Arquivos:** `app/src/screens/ShortcutsSection.tsx` (novo), `app/src/screens/SettingsScreen.tsx`, `app/src/shortcuts.ts` (novo, funções puras).

**Interfaces:** `export function shortcutInfo(agent, setup, health): { host: string; ip: string; port: number; mac: string | null; modes: { id: string; name: string; url: string }[]; shutdownUrl: string }`.

- [ ] **Passo 1:** nova aba "Atalhos" em Configurações (só para o PC Windows pareado): endereço (`<hostname>.local` e o IP), porta, MAC, a lista de modos com id e URL pronta, a URL de desligar. Cada linha com "Copiar" (`expo-clipboard`, instalado com `npx expo install expo-clipboard`). Token oculto com o botão "Mostrar o token" e "Copiar". Texto: `Use estes dados nos Atalhos do iPhone e na caixa da sala. O token dá acesso ao PC: não compartilhe.` Link para as receitas (texto com o caminho `docs/atalhos-iphone.md`).
- [ ] **Passo 2:** `cd app; npx tsc --noEmit` limpo. Conferência na web pelo controlador (sem aplicar modo). Commit `App: tela dos atalhos e botões`.

### Tarefa 3: lógica da caixa (testável no PC)

**Arquivos:** `devices/caixa-sala/platformio.ini`, `devices/caixa-sala/lib/caixa/` (`Caixa.h/.cpp`: lógica pura), `devices/caixa-sala/test/test_caixa/test_main.cpp`.

**Interfaces:** `struct ButtonConfig { const char* action; /* id do modo ou "desligar" */ bool wakePc; };` `class Caixa` com dependências injetadas (`IClock`, `INet` com `sendWol()`, `health() -> optional<string id>`, `applyMode(id) -> bool`, `shutdown() -> bool`, `ILed`), e `void press(int button, uint32_t heldMs)`, `void loop()`.

- [ ] **Passo 1: testes (Unity, ambiente `native`):** modo do PC com PC desligado → 3 WoL, espera, aplica quando o `id` bate (verde); PC já ligado → aplica sem WoL; `id` errado até 180 s → vermelho; modo do Mac sem PC → amarelo, nada chamado; desligar solto antes de 2 s → nada; segurado 2 s → shutdown; botão durante trabalho → ignorado; sem Wi-Fi → vermelho.
- [ ] **Passo 2:** `pio test -e native` (em `devices/caixa-sala`) → falha; implementar; passa. Se o PlatformIO não estiver instalado, instalar com `pip install platformio` só com o OK do usuário; sem ele, a tarefa termina com os testes escritos e o aviso no relatório.
- [ ] **Passo 3:** commit `Caixa da sala: lógica dos botões`.

### Tarefa 4: programa da caixa no ESP32

**Arquivos:** `devices/caixa-sala/src/main.cpp`, `devices/caixa-sala/include/config.example.h`, `devices/caixa-sala/.gitignore` (`include/config.h`), `devices/caixa-sala/README.md`.

- [ ] **Passo 1:** `main.cpp` liga a `Caixa` ao hardware: Wi-Fi com reconexão, `WiFiUDP` para o WoL, `HTTPClient` para o PC, `WebServer` com `POST /botao/{n}` (token), 3 botões com `INPUT_PULLUP` e debounce, LED RGB (ou WS2812). `config.example.h`: Wi-Fi, IP do PC (ou `<hostname>.local`), porta, token, MAC, id do agente, os 3 botões (padrão: `jogar-na-tv` liga o PC, `trabalhando` liga o PC, `desligar`), pinos.
- [ ] **Passo 2:** `pio run -e esp32dev` compila (se o PlatformIO existir).
- [ ] **Passo 3:** `README.md`: lista de compras (ESP32 DevKit ou ESP32-C3, 3 botões grandes de 16 mm, LED RGB ou WS2812, caixinha, fonte USB, fios), esquema de ligação pino a pino, como gravar (`pio run -t upload`), como achar o IP da caixa. Commit `Caixa da sala: programa do ESP32`.

### Tarefa 5: docs, versão e testes no hardware

- [ ] **Passo 1:** `docs/arquitetura.md` (gatilhos iPhone e caixa, rota da caixa), `CLAUDE.md` (pasta `devices/`, comando de teste da caixa), `app/app.json` `0.6.0`. Commit `v0.6.0 do app: docs e versão`.
- [ ] **Passo 2: com o usuário:** atalho "<Modo>" pela Siri e por um adesivo NFC; teste 8 da spec (qual app de WoL funciona nos Atalhos e qual espera vale, depois de a fase 3 ter o tempo até `/health`); a caixa, quando ele montar.
- [ ] **Passo 3:** registrar em `docs/descobertas.md`. Commit `Descobertas: atalhos e caixa`.
- [ ] **Passo 4:** superpowers:finishing-a-development-branch.

## Decisões minhas (para o usuário conferir)

1. O agente não muda nesta fase: a caixa e os atalhos usam a API da fase 1 a 3.
2. A caixa usa PlatformIO + Arduino (não ESPHome), para a lógica de "ligar, esperar e aplicar" ficar num programa testável.
3. A caixa responde ao iPhone com `202` na hora e trabalha sozinha, porque um atalho que espera 2 min pode ser cortado pelo iOS.
4. O padrão dos botões usa os seus modos: Jogar na TV, Trabalhando e Desligar.
5. O token fica gravado na caixa, em texto, no `config.h` fora do git: quem tiver a caixa na mão consegue lê-lo pela USB.
