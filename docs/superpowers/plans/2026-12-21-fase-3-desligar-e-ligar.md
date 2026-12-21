# Fase 3: desligar pelo SwitchMonitor, regra "ao desligar" e ligar pela rede — plano

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** o PC desliga de verdade por qualquer gatilho (app, tecla, bandeja, comando), passando antes a mesa para o Mac, e volta pela rede (Wake-on-LAN) com login automático.

**Arquitetura:** a regra "ao desligar" é uma função pura sobre o cadastro e as telas ligadas no Windows. O agente ganha `POST /power/shutdown`, que aplica a regra, grava o histórico, responde e chama `shutdown /s`. O launcher escuta o desligamento vindo de fora (`SystemEvents.SessionEnding`), lê o evento 1074 para não agir num reinício e aplica a regra com limite de 2 s. Ligar não tem código no PC: é configuração do usuário (BIOS, login automático), documentada e testada.

**Tecnologia:** .NET 10 (WinForms + ASP.NET minimal API), xUnit, Expo/React Native.

**Spec:** [docs/superpowers/specs/2026-12-20-modos-gatilhos-e-ligar-pc-design.md](../specs/2026-12-20-modos-gatilhos-e-ligar-pc-design.md), Parte 3, Parte 2 (tecla e menu de desligar) e testes 1 a 6 da seção 8.

**Base:** branch da fase 2 (`fase-2-teclas-bandeja-comando`), porque a tecla, a bandeja e o comando de desligar ficaram para esta fase.

## Restrições globais

- Textos em português do Brasil.
- Cadastro: `Setup` ganha `power: { deskToMacOnShutdown: bool, shutdownHotkey: string | null }`. Ausente = `{ true, null }`. `shutdownHotkey` segue as regras de tecla da fase 2 e não pode repetir a tecla de um modo (400 `A tecla de desligar é a mesma do modo "<nome>".`).
- Regra "ao desligar": só monitores do cadastro **ativos no Windows** naquele momento, com código para o primeiro computador `kind = mac` do cadastro; não liga tela nenhuma. Sem Mac no cadastro ou regra desligada → nada.
- Desligamento: `shutdown.exe /s /f /t 5 /d p:0:0 /c "SwitchMonitor: desligamento pedido (<origem>)"`, nunca `/hybrid`. O agente responde antes de chamar.
- Histórico: entrada com `modeId: "desligar"`, `modeName: "Desligar o PC"`, a origem e um passo `input` por monitor trocado.
- Tecla de desligar: sem padrão; primeiro toque mostra o aviso `Aperte de novo em 3 s para desligar o PC.`, segundo toque em até 3 s desliga.
- Bandeja: item "Desligar o PC…" com confirmação (`Desligar o PC agora? Programas abertos serão fechados.`).
- Comando: `switchmonitor desligar`, sem confirmação; código 0 se o agente aceitou, 2 se não.
- Desligar por fora: limite de 2 s; reinício (evento 1074 mais recente, dos últimos 2 min, com tipo `restart`) → não aplica; sem evento legível → aplica (decisão 10 da spec).
- **Nunca** chamar `/power/shutdown` nem `shutdown.exe` em teste automatizado ou sem o usuário pedir na hora.
- Versões ao fim: agente `0.7.0`, app `0.5.0`.

## Pontos de atenção da revisão

1. Pedido de desligar com um modo em andamento: espera a vez na fila do `ModeRunner` (não troca entradas ao mesmo tempo).
2. Desligar com a mesa já no Mac ou com os monitores desligados no Windows: nenhuma troca, desligamento normal.
3. `SessionEnding` com DDC lento: o launcher não segura o desligamento além de 2 s.
4. App antigo (0.4.0) salvando o cadastro sem `power`: mantém o `power` guardado no PC (não volta ao padrão).
5. Dois toques na tecla de desligar com mais de 3 s entre eles: só mostra o aviso de novo.

---

### Tarefa 1: cadastro e regra "ao desligar"

**Arquivos:** `agent/windows/Setup.cs`, `agent/windows/SetupRules.cs`, `agent/windows/ShutdownRule.cs` (novo), testes `ShutdownRuleTests.cs`, `SetupRulesTests.cs`.

**Interfaces:**
- `public sealed record PowerSettings(bool DeskToMacOnShutdown = true, string? ShutdownHotkey = null)`; `Setup` ganha `PowerSettings? Power` (null = padrão).
- `public static class ShutdownRule { IReadOnlyList<(string MonitorId, int Code)> Plan(Setup setup, IReadOnlyCollection<string> activeDisplayIds); }`

- [ ] **Passo 1: testes:** regra ligada, AW e P2419H ativos → os dois com 0x11; só AW ativo → só AW; regra desligada → vazio; sem Mac → vazio; monitor com código Mac `null` → fica de fora; `PUT` sem `power` mantém o guardado; tecla de desligar igual à de um modo → 400 com o texto das restrições.
- [ ] **Passo 2:** `dotnet test agent/tests/SwitchMonitor.Agent.Tests` → falha.
- [ ] **Passo 3:** implementar (o `PUT` que chega sem `power` herda o atual, ponto de atenção 4).
- [ ] **Passo 4:** testes passam. Commit `Agente: regra ao desligar no cadastro`.

### Tarefa 2: `POST /power/shutdown`

**Arquivos:** `agent/windows/PowerService.cs` (novo), `agent/windows/ModeRunner.cs` (fila compartilhada), `agent/windows/AgentHost.cs`, testes `PowerServiceTests.cs`.

**Interfaces:** `public interface IShutdown { void Start(string origin); }` (a real chama `shutdown.exe`; os testes usam um falso). `PowerService.ShutdownAsync(string origin) -> ModeRunResult` usa a mesma fila do `ModeRunner`, aplica `ShutdownRule.Plan` pelo `IModeHardware`, grava o histórico e chama `IShutdown.Start`. Rota `POST /power/shutdown?origin=` → `200 ModeRunResult`; o desligamento começa depois da resposta.

- [ ] **Passo 1: testes** com hardware e shutdown falsos: troca só os ativos; grava histórico `desligar`; chama `Start` uma vez mesmo se uma troca falhar; espera um modo em andamento (ponto 1).
- [ ] **Passo 2–3:** falha → implementar → passa.
- [ ] **Passo 4:** commit `Agente: desligar pelo SwitchMonitor`.

### Tarefa 3: desligar por fora

**Arquivos:** `agent/windows/ExternalShutdown.cs` (novo), `agent/windows/Tray.cs`, testes `ExternalShutdownTests.cs`.

**Interfaces:** `public static class ShutdownKind { string? FromEvent1074(string message); }` → `"restart"`, `"power off"`, `"shutdown"` ou `null`; leitor do evento atrás de uma interface para teste.

- [ ] **Passo 1: testes** de `FromEvent1074` com mensagens em pt-BR e en-US (o tipo vem como texto em inglês no evento) e da decisão: reinício → não aplica; desligamento ou desconhecido → aplica.
- [ ] **Passo 2:** implementar. No `SessionEnding` (e `WM_QUERYENDSESSION`), se o desligamento não veio do próprio agente, aplica a regra com `Task.Wait(2000)` e não cancela o desligamento. Loga o tipo lido e o tempo gasto (para o teste 6 da spec).
- [ ] **Passo 3:** testes passam. Commit `Agente: regra ao desligar por fora`.

### Tarefa 4: tecla, bandeja e comando de desligar

**Arquivos:** `agent/windows/HotkeyService.cs`, `agent/windows/Tray.cs`, `agent/cli/Program.cs`, `agent/cli/CliOutput.cs`, testes.

- [ ] **Passo 1:** `HotkeyPlan` inclui `power.shutdownHotkey` (id especial `desligar`); `ShutdownConfirm` (classe pura com relógio injetado) decide aviso × desligar (ponto 5) — testar.
- [ ] **Passo 2:** item "Desligar o PC…" na bandeja, com a confirmação das restrições; origem `tray`.
- [ ] **Passo 3:** `switchmonitor desligar` → `POST /power/shutdown?origin=cli`; mensagem `O PC vai desligar em 5 s.` (+ linha por monitor que foi para o Mac); testar `CliOutput`.
- [ ] **Passo 4:** `dotnet test`, `dotnet build agent/windows`. Commit `Desligar por tecla, bandeja e comando`.

### Tarefa 5: app

**Arquivos:** `app/src/types.ts`, `app/src/api.ts`, `app/src/store.tsx`, `app/src/screens/HomeScreen.tsx`, `app/src/screens/SettingsScreen.tsx`.

- [ ] **Passo 1:** Configurações ganha a seção "Ao desligar o PC": interruptor `Passar a mesa para o Mac` e a tecla de desligar (mesmos chips da fase 2, mais `Nenhuma`).
- [ ] **Passo 2:** Início, no grupo do PC: botão "Desligar o PC" com confirmação na tela (`Desligar o PC agora? Programas abertos serão fechados.`), origem `app`; depois mostra `O PC está desligando.` e o PC aparece como desligado quando parar de responder.
- [ ] **Passo 3:** `npx tsc --noEmit` limpo. Commit `App: desligar o PC e regra ao desligar`.

### Tarefa 6: docs, versão e testes no hardware

- [ ] **Passo 1:** novo `docs/ligar-o-pc.md` com a configuração única do usuário (Parte 3, itens 1 a 7, e os riscos aceitos). Atualizar `docs/arquitetura.md`, READMEs e `CLAUDE.md`; versões `0.7.0` e `0.5.0`. Commit `v0.7.0: docs e versão`.
- [ ] **Passo 2: com o usuário, na hora** (ele desliga e liga o PC; a sessão do Claude cai junto):
  1. Desligar pelo app → a mesa vai para o Mac? O PC desliga por completo?
  2. WoL (app de WoL no iPhone) → liga? Tempo até `/health`. Entra sozinho na conta?
  3. Desligar pelo menu Iniciar → regra aplicada? WoL funciona com a Inicialização Rápida ligada?
  4. Reiniciar pelo menu Iniciar → a regra **não** se aplica? (log do evento 1074)
  5. "Jogar na TV" no primeiro minuto depois do login.
- [ ] **Passo 3:** registrar em `docs/descobertas.md`. Commit `Descobertas: desligar e ligar o PC`.
- [ ] **Passo 4:** superpowers:finishing-a-development-branch.

## Decisões minhas (para o usuário conferir)

1. Esta fase parte da fase 2 (ainda sem teste no hardware), porque a tecla e o menu de desligar dependem dela.
2. O app não manda Wake-on-LAN: o Expo Go não envia pacotes UDP. Ligar fica com um app de WoL nos Atalhos do iPhone (fase 4) ou com a caixa da sala.
3. "Mac" da regra é o primeiro computador do tipo Mac no cadastro.
4. Desligar por fora só é distinguido de reinício pelo evento 1074; sem ele, a regra vale.
