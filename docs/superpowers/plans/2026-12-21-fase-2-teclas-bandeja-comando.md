# Fase 2: teclas de atalho, menu da bandeja e comando `switchmonitor` — plano

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`) para acompanhar.

**Objetivo:** aplicar os modos guardados no PC sem o celular, por tecla de atalho global, pelo menu da bandeja e pelo comando `switchmonitor`.

**Arquitetura:** o modo ganha um campo opcional `hotkey` no cadastro (`setup.json`). O launcher registra as teclas com `RegisterHotKey` numa janela escondida da thread da bandeja, refaz o registro a cada gravação do cadastro e aplica pelo mesmo `ModeRunner` da fase 1 (origens `hotkey` e `tray`, que já existem). O comando é um executável de console separado que fala com o agente local por HTTP, usando a porta e o token do `agent.json`.

**Tecnologia:** .NET 10 (WinForms + ASP.NET minimal API), xUnit, Expo/React Native (TypeScript).

**Spec:** [docs/superpowers/specs/2026-12-20-modos-gatilhos-e-ligar-pc-design.md](../specs/2026-12-20-modos-gatilhos-e-ligar-pc-design.md), Parte 2 e seção 7, item 2.

## Restrições globais

- Textos do app, do agente, do comando e das docs em português do Brasil.
- Teclas aceitas: modificadores `Ctrl`, `Alt`, `Shift`, `Win` mais uma tecla entre `0`–`9`, `A`–`Z`, `F1`–`F24`. Formato canônico: `Ctrl+Alt+Shift+1` (modificadores nessa ordem, separados por `+`). **`Ctrl+Alt+tecla` sem `Shift` é recusado** (AltGr do ABNT2 = Ctrl+Alt). Sem modificador, só `F13`–`F24`.
- Padrão de um modo novo, criado no app: a primeira tecla livre de `Ctrl+Alt+Shift+1` até `Ctrl+Alt+Shift+9`, na ordem dos modos. Os modos que já existem não ganham tecla sozinhos.
- Dois modos não podem ter a mesma tecla: `PUT /setup` responde 400 com `O modo "<nome>" usa a mesma tecla que "<outro>".`
- Tecla que outro programa já usa: o agente informa `registered: false` com o erro `Outro programa já usa <tecla>.`, e o app mostra isso no editor.
- Aviso da bandeja ao aplicar por tecla ou pelo menu: título `<nome do modo>`, texto `Tudo certo.` ou a lista dos passos que falharam, em pt-BR. Som que não mudou aparece como falha do passo Som.
- Comando: `switchmonitor modos`, `switchmonitor modo <id ou nome>`, `switchmonitor estado`. Código de saída 0 se tudo deu certo, 1 se o modo voltou com falha, 2 se o agente não respondeu ou recusou o pedido (token, cadastro, modo inexistente).
- O comando usa `SWITCHMONITOR_CONFIG` como o agente; sem ela, `%USERPROFILE%\.switchmonitor\agent.json`.
- "Desligar o PC" (tecla, menu e `switchmonitor desligar`) **fica para a fase 3**, junto com o desligamento.
- Aplicar um modo tira a tela do usuário: no hardware, só com autorização dele na hora. Gravar o cadastro e ler o estado pode.
- Versões ao fim: agente `0.6.0`, app `0.4.0`.

## Pontos de atenção da revisão

1. Tecla apertada duas vezes rápido: o segundo pedido espera na fila do `ModeRunner` (fase 1) e não registra duas vezes a mesma tecla.
2. Mudar ou apagar a tecla de um modo no app: a tecla antiga para de funcionar sem reiniciar o launcher.
3. Launcher iniciado com `--console`: não registra teclas nem mostra bandeja, e nada quebra.
4. Comando com o agente fechado: mensagem `O SwitchMonitor não está rodando neste PC.` e código 2, sem pilha de exceção.
5. Nome de modo com acento no comando (`switchmonitor modo "jogar na tv"`): acha pelo `ModeKeys.Find` do agente.

---

### Tarefa 1: tecla no cadastro e regras

**Arquivos:** `agent/windows/Setup.cs`, `agent/windows/Hotkeys.cs` (novo), `agent/windows/SetupRules.cs`, `agent/tests/SwitchMonitor.Agent.Tests/HotkeysTests.cs` (novo), `SetupRulesTests.cs`.

**Interfaces:**
- `Mode` ganha `string? Hotkey` como último parâmetro (JSON `hotkey`, `null` = sem tecla). `LegacyImport` e quem cria `Mode` passam `null`.
- `public readonly record struct HotkeyChord(uint Modifiers, uint VirtualKey)`, com `MOD_ALT=1, MOD_CONTROL=2, MOD_SHIFT=4, MOD_WIN=8`.
- `public static class Hotkeys { bool TryParse(string? text, out HotkeyChord chord, out string? error); string Format(HotkeyChord chord); }`. `TryParse` ignora maiúsculas e espaços; `Format` devolve o formato canônico.

- [ ] **Passo 1: testes** em `HotkeysTests`:
  - `TryParse("ctrl + alt + shift + 1")` → ok, `Format` = `Ctrl+Alt+Shift+1`, VK `0x31`.
  - `"F13"` → ok, sem modificador, VK `0x7C`; `"F24"` → VK `0x87`.
  - `"Ctrl+Alt+Q"` → erro `Ctrl+Alt sem Shift não pode: no teclado ABNT2 é o AltGr.`
  - `"Q"` → erro `Sem Ctrl, Alt, Shift ou Win, só F13 a F24.`; `"Ctrl+Shift"` e `"Ctrl+Ç"` → erro `Tecla inválida.`
  - Em `SetupRulesTests`: tecla inválida → 400 com `O modo "<nome>": <erro>`; duas iguais (`ctrl+alt+shift+1` e `Ctrl+Alt+Shift+1`) → 400 com o texto das restrições; válida → gravada no formato canônico.
- [ ] **Passo 2:** rodar `dotnet test agent/tests/SwitchMonitor.Agent.Tests` → falha (não compila).
- [ ] **Passo 3:** implementar `Hotkeys`, o campo e a validação em `SetupRules.Validate` (normaliza para o canônico).
- [ ] **Passo 4:** `dotnet test agent/tests/SwitchMonitor.Agent.Tests` → todos passam.
- [ ] **Passo 5:** commit `Agente: tecla de atalho no cadastro`.

### Tarefa 2: registro das teclas na bandeja

**Arquivos:** `agent/windows/HotkeyService.cs` (novo), `agent/windows/Native.cs`, `agent/windows/SetupStore.cs`, `agent/windows/Tray.cs`, `agent/windows/Program.cs`, `agent/windows/AgentHost.cs`, `agent/tests/.../HotkeysTests.cs`.

**Interfaces:**
- `SetupStore` ganha `event Action<Setup?>? Changed`, disparado depois de cada gravação (PUT, importação).
- `public sealed record HotkeyState(string ModeId, string Hotkey, bool Registered, string? Error)`.
- `public static class HotkeyPlan { IReadOnlyList<(string ModeId, HotkeyChord Chord, string Text)> From(Setup? setup); }` — só modos com tecla válida, na ordem do cadastro.
- `public sealed class HotkeyService : NativeWindow, IDisposable` — `HotkeyService(Func<Setup?> current, Func<string, Task> apply)`; `void Refresh()`; `IReadOnlyList<HotkeyState> States`. Criado só no modo bandeja; `--console` não cria.
- `/status` ganha `hotkeys: HotkeyState[]` (vazio em `--console`). O launcher registra o `HotkeyService` num holder singleton que o `AgentHost` lê.

- [ ] **Passo 1: teste** de `HotkeyPlan.From`: sem cadastro → vazio; modo sem tecla fica de fora; ordem preservada.
- [ ] **Passo 2:** `dotnet test` → falha.
- [ ] **Passo 3:** implementar. `Refresh` desregistra tudo (`UnregisterHotKey`) e registra de novo (`RegisterHotKey` com `MOD_NOREPEAT=0x4000`), sempre na thread da bandeja (`SetupStore.Changed` chega por `BeginInvoke`). Erro 1409 (`ERROR_HOTKEY_ALREADY_REGISTERED`) → `Outro programa já usa <tecla>.` `WM_HOTKEY` (0x0312) chama `apply(modeId)` sem bloquear a thread da interface.
- [ ] **Passo 4:** `dotnet test` → passa; `dotnet build agent/windows` → sem erros.
- [ ] **Passo 5:** commit `Agente: teclas de atalho globais`.

### Tarefa 3: aviso da bandeja e menu "Modos"

**Arquivos:** `agent/windows/Tray.cs`, `agent/windows/ModeResults.cs` (ou `TrayNotice.cs` novo), `agent/tests/.../TrayNoticeTests.cs` (novo).

**Interfaces:**
- `public static class TrayNotice { (string Title, string Text, bool Error) From(ModeRunResult result); }` — título = nome do modo; `Tudo certo.` se ok; senão uma linha por passo com falha: `<rótulo>: <mensagem>`; bloqueado → `PC bloqueado: desbloqueie e tente de novo.`
- Menu da bandeja: submenu "Modos" acima de "Parear celular", montado no `Opening` a partir do cadastro, agrupado por computador (`PC`, `Mac mini M4`), com ✓ nos modos ativos (`LiveRules`, como em `/modes`). Sem cadastro: um item desativado `Abra o app no celular uma vez`.

- [ ] **Passo 1: testes** de `TrayNotice.From`: tudo ok; um passo com falha; bloqueado.
- [ ] **Passo 2:** `dotnet test` → falha.
- [ ] **Passo 3:** implementar. Tecla → `runner.ApplyAsync(mode, "hotkey")`; menu → `"tray"`; os dois mostram `ShowBalloonTip` com `ToolTipIcon.Error` se houve falha.
- [ ] **Passo 4:** `dotnet test` e `dotnet build agent/windows` → ok.
- [ ] **Passo 5:** commit `Agente: menu Modos e aviso na bandeja`.

### Tarefa 4: comando `switchmonitor`

**Arquivos:** `agent/cli/SwitchMonitor.Cli.csproj` (novo, console, `AssemblyName` = `switchmonitor`), `agent/cli/Program.cs`, `agent/cli/CliOutput.cs`, `agent/tests/.../CliOutputTests.cs`, `agent/windows/SwitchMonitor.Agent.csproj`.

**Interfaces:**
- `public static class CliOutput { string Modes(JsonElement modes); (string Text, int Code) Run(JsonElement result); string Status(JsonElement status); }` — funções puras sobre o JSON de `/modes`, `/modes/{chave}/apply` e `/status`.
- Depois de `dotnet build agent/windows`, `switchmonitor.exe` fica na mesma pasta do `SwitchMonitor.Agent.exe` (referência de projeto sem assembly, copiando a saída).

- [ ] **Passo 1: testes** de `CliOutput`:
  - `Modes`: uma linha por modo, `* ` no ativo, `  ` nos outros, `<nome> (<id>) — <computador>`.
  - `Run`: ok → `"<nome>: tudo certo."`, código 0; passo com falha → linha `"  Som: <mensagem>"`, código 1; bloqueado → `PC bloqueado`, código 1.
  - `Status`: modos ativos e telas ligadas.
- [ ] **Passo 2:** `dotnet test` → falha.
- [ ] **Passo 3:** implementar o `Program.cs`: lê `port` e `token` do `agent.json`; `modos` → `GET /modes`; `modo <x>` → `POST /modes/{Uri.EscapeDataString(x)}/apply?origin=cli`, com timeout de 90 s; `estado` → `GET /status`; sem argumento ou desconhecido → ajuda em pt-BR, código 2. Erros de rede e respostas 401/404/409 viram mensagens do campo `error` e código 2 (ponto de atenção 4).
- [ ] **Passo 4:** `dotnet test` e `dotnet build agent/windows` → ok; `switchmonitor.exe` existe ao lado do agente.
- [ ] **Passo 5:** commit `Comando switchmonitor`.

### Tarefa 5: instalar o comando no PATH

**Arquivos:** `agent/windows/CommandInstall.cs` (novo), `agent/windows/Program.cs`.

- [ ] **Passo 1:** opção `--install-command`, como `--create-shortcut`: põe a pasta do exe no `Path` do usuário (`HKCU\Environment`, sem duplicar, sem mexer no `Path` da máquina), avisa o Windows (`WM_SETTINGCHANGE` "Environment") e imprime `Comando instalado. Abra um terminal novo e rode: switchmonitor modos`. Já instalado → `O comando já está no PATH.`
- [ ] **Passo 2:** `dotnet build agent/windows` → ok. Não rodar a opção num shell do Claude (HKCU virtualizado): quem roda é o usuário, no passo de hardware.
- [ ] **Passo 3:** commit `Launcher: --install-command`.

### Tarefa 6: tecla de atalho no app

**Arquivos:** `app/src/types.ts`, `app/src/setupEdits.ts`, `app/src/screens/ModesScreen.tsx`, `app/src/api.ts` (tipo do `/status`).

**Interfaces:** `Mode.hotkey: string | null`; `Status.hotkeys: { modeId: string; hotkey: string; registered: boolean; error: string | null }[]`; `export function nextFreeHotkey(modes: Mode[]): string | null` em `setupEdits.ts`.

- [ ] **Passo 1:** no editor de modo, seção "Tecla de atalho" depois de "Steam Big Picture":
  - chips `Nenhuma`, `Ctrl+Alt+Shift+1` … `+9` e `F13` … `F24` (os usados por outro modo aparecem desativados, com o nome do modo);
  - texto `Funciona com o PC ligado, também dentro de jogos. Programe o teclado de macro ou o mouse para mandar esta combinação.`;
  - se `/status` disser `registered: false`, o erro em vermelho.
- [ ] **Passo 2:** modo novo começa com `nextFreeHotkey`; modo existente mantém o que tem.
- [ ] **Passo 3:** no card do modo em Configurações → Modos, mostrar a tecla depois do resumo.
- [ ] **Passo 4:** `cd app; npx tsc --noEmit` → sem erros. Conferência na web (controlador): criar um modo, ver a tecla padrão, trocar, ver a outra opção desativada no segundo modo.
- [ ] **Passo 5:** commit `App: tecla de atalho no editor de modo`.

### Tarefa 7: docs, versão e teste no hardware

- [ ] **Passo 1:** `dotnet test` e `npx tsc --noEmit` verdes.
- [ ] **Passo 2:** docs: `docs/arquitetura.md` (campo `hotkey`, `/status.hotkeys`, comando, origem `tray`), `agent/windows/README.md`, `app/README.md`, `CLAUDE.md` (comando e `--install-command`), versões `0.6.0` (agente) e `0.4.0` (`app/app.json`). Commit `v0.6.0: docs e versão`.
- [ ] **Passo 3: com autorização do usuário**, launcher do branch pelo Terminal dele. Testes:
  - Ctrl+Alt+Shift+1 na área de trabalho e dentro de um jogo em tela cheia (spec, teste 7); aviso da bandeja; histórico com origem "tecla".
  - Uma tecla do teclado de macro ou do mouse, se ele já tiver.
  - Menu da bandeja → Modos; ✓ no modo ativo.
  - `--install-command` e, num terminal novo, `switchmonitor modos`, `switchmonitor modo "jogar na tv"`, `switchmonitor estado`; `echo $LASTEXITCODE`.
  - O que ficou da fase 1: Steam (Abrir no "Jogar na TV"), PC bloqueado (Win+L), TV em espera e iPhone bloqueado logo depois de tocar.
- [ ] **Passo 4:** registrar em `docs/descobertas.md`. Commit `Descobertas: teclas, bandeja e comando`.
- [ ] **Passo 5:** superpowers:finishing-a-development-branch.

## Decisões minhas (para o usuário conferir)

1. "Desligar o PC" sai desta fase e vai para a fase 3, junto do desligamento em si.
2. O comando é um executável separado (`switchmonitor.exe`), porque um exe de janela não devolve código de saída nem espera no PowerShell.
3. A tecla padrão é dada pelo app só a modos novos; os seus modos atuais ficam sem tecla até você escolher.
4. A escolha da tecla no celular é por chips fixos (Ctrl+Alt+Shift+1–9, F13–F24), não por um campo livre.
5. Teclas valem para qualquer modo, inclusive os do Mac: quem aplica é sempre o PC.
