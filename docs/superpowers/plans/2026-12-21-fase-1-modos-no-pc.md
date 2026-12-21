# Fase 1: modos guardados e aplicados pelo PC — plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development ou superpowers:executing-plans para implementar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`) para acompanhar o progresso.

**Objetivo:** o agente do PC passa a guardar o cadastro (computadores, monitores e modos). Ele aplica um modo inteiro num pedido só (telas, entradas, som e Steam), diz quais modos estão ativos e guarda o histórico. O app vira editor e controle remoto desse cadastro: ganha a tela inicial de modos e migra para o PC o cadastro que hoje está no celular.

**Arquitetura:** a lógica que decide fica em classes estáticas puras no agente, testadas com xUnit: ids, validação, migração, ordem dos passos, escolha do som e modo ativo. O `ModeRunner` executa os passos por uma interface `IModeHardware`, que os testes simulam e que, de verdade, usa os serviços que já existem (`DisplayService`, `InputSwitcher`, `AudioService`). O app troca o cadastro local por `GET/PUT /setup`, aplica modos com `POST /modes/{id}/apply` e lê o estado com `GET /status`.

**Tecnologias:** .NET 10 (`net10.0-windows`, ASP.NET minimal API, WinForms), xUnit; Expo SDK 58 no Expo Go, React Native 0.88, TypeScript 6.

**Spec:** [docs/superpowers/specs/2026-12-20-modos-gatilhos-e-ligar-pc-design.md](../specs/2026-12-20-modos-gatilhos-e-ligar-pc-design.md), Parte 1 e fase 1 da seção 7. As fases 2 a 4 terão planos próprios.

**Fora desta fase:**
- fase 2: teclas de atalho (e o campo de tecla no editor), menu da bandeja e comando `switchmonitor`;
- fase 3: `POST /power/shutdown`, botão "Desligar o PC", regra "Ao desligar" e Wake-on-LAN;
- fase 4: tela "Atalhos do iPhone e botões" e caixa da sala.

## Restrições globais

- Textos do app, mensagens da API, logs e docs em pt-BR. Identificadores de código em inglês, como no código atual.
- Cada monitor recebe o código de entrada explícito do cadastro. Nunca ler a entrada atual e alternar. A leitura de 0x60 já usa o byte baixo (`MonitorService.ReadInput`).
- Aplicar um modo ou trocar entrada mexe nas telas do usuário. Isso só acontece com a autorização dele no chat, na hora. Leituras (`GET`) e gravações do cadastro (`PUT /setup`) não mexem nas telas e podem ser feitas.
- O token `X-Switch-Token` vale em toda rota, menos `/health`. As rotas v1 continuam no ar, sem mudança de contrato.
- O PC nunca aplica um modo sozinho, nem ao iniciar. Só um pedido aplica.
- O Steam só aceita as ações fixas `open` e `close`. Nenhuma rota recebe caminho ou comando de programa.
- O pareamento continua só por QR code. O app nunca pede IP nem token.
- Os arquivos novos do agente ficam em `AgentConfig.Folder`, ou seja, `%USERPROFILE%\.switchmonitor\` ou a pasta do `SWITCHMONITOR_CONFIG`:
  - `setup.json` e a cópia anterior, `setup.json.bak`;
  - `history.json`;
  - `importado-do-celular.json`.
- Agente: sem pacote NuGet novo. O projeto de testes usa xUnit. O repositório é SHA-256, então todo projeto .NET novo leva `EnableSourceLink=false` e `EnableSourceControlManagerQueries=false`.
- App: Expo Go, sem módulo nativo nem dependência nova. Cada tarefa do app termina com `cd app; npx tsc --noEmit` limpo.
- **Trabalhe num worktree** (superpowers:using-git-worktrees), no branch `fase-1-modos-no-pc`.
  - Motivo: o launcher em uso serve ao iPhone o `app/` da pasta principal. Mexer lá derruba o app do usuário no meio do trabalho.
  - No worktree o `bin/` é outro, então compilar não esbarra no exe travado do launcher.
  - Antes da Tarefa 9, rode `npm ci` em `app/` do worktree.
  - O spec e este plano ainda estão fora do git, e arquivos fora do git não vão para o worktree. Depois de criá-lo, **mova** a pasta `docs/superpowers` da pasta principal para o worktree e faça dela o primeiro commit do branch (`git commit -m "Docs: spec e plano da fase 1"`). Eles chegam à main junto com o código, e a pasta principal não fica com cópias fora do git que travariam o merge.
- **Commits:** um por tarefa, só nesse branch. Nada vai para a main e nada é enviado sem o usuário pedir.
  - Mensagem sem acento, no estilo do repositório ("Agente: ...", "App: ...").
  - Termina com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Versões:**
  - agente 0.5.0 (`<Version>` no csproj);
  - app 0.3.0 (`app/app.json`);
  - `/health` ganha `api: 2`.

## Foco da revisão

1. **O celular bloqueia ou o app vai para segundo plano no meio de um modo.** A requisição cai, mas o PC termina o modo inteiro, sem deixar telas extras ligadas. `ModeRunner.ApplyAsync` não recebe `CancellationToken` (Tarefa 7). A Tarefa 8 prova isso cortando a conexão no meio.
2. **O PC desliga ou falta luz no meio da gravação do `setup.json`.** No plano B o PC desliga todo dia. O agente sobe com a cópia anterior, nunca com um cadastro vazio por engano (Tarefa 4).
3. **Dois pedidos chegam ao mesmo tempo:** toque duplo, app e `curl`, e depois tecla e app. Um espera o outro e os passos não se intercalam (Tarefa 7).
4. **A migração se repete:** o app reabriu antes de ver a resposta, ou há dois celulares. A segunda importação recebe 409 e o app relê o cadastro em vez de falhar (Tarefas 4, 8 e 10).
5. **Uma tela do modo não está conectada.** Exemplos: o P2419H sem o cabo DP, ou a TV em espera que o Windows não enxerga. O modo pula essa tela com o motivo e faz o resto. O cálculo do modo ativo ignora o que não dá para ver (Tarefas 5 e 6).

---

## Mapa de arquivos

**Agente** (`agent/windows/`)

| Arquivo | Responsabilidade |
|---|---|
| `Setup.cs` (novo) | Registros do cadastro e constantes `ComputerKind`, `SteamAction` |
| `ModeKeys.cs` (novo) | Id legível do modo e busca por id ou nome |
| `SetupRules.cs` (novo) | Validação do cadastro recebido, sugestão de códigos, monitores descobertos |
| `LegacyImport.cs` (novo) | Cadastro do app antigo → cadastro do PC, com os modos "Tudo no <nome>" |
| `JsonFile.cs` (novo) | Ler e gravar JSON de forma atômica |
| `SetupStore.cs` (novo) | `setup.json` com revisão e cópia anterior |
| `ModeResults.cs` (novo) | `ModeRunResult` e `StepResult` (resposta da API e histórico) |
| `HistoryStore.cs` (novo) | `history.json`, as 50 aplicações mais recentes |
| `ModePlanner.cs` (novo) | Que telas ligar antes, quais entradas trocar, que telas deixar no fim |
| `LiveRules.cs` (novo) | Escolha da saída de som e cálculo dos modos ativos |
| `ModeRunner.cs` (novo) | Executa um modo, um pedido de cada vez; `IModeHardware`; origens |
| `WindowsModeHardware.cs`, `SessionLock.cs`, `SteamControl.cs` (novos) | Ligação com o Windows |
| `InputSwitcher.cs`, `AudioService.cs`, `Pairing.cs`, `AgentHost.cs`, `SwitchMonitor.Agent.csproj` | Mudanças pequenas |

**Testes** (`agent/tests/SwitchMonitor.Agent.Tests/`, novo): `Fixtures.cs` e um arquivo de testes por tarefa.

**App** (`app/`): `src/types.ts`, `src/api.ts`, `src/modes.ts` (novo), `src/setupEdits.ts` (novo), `src/storage.ts`, `src/store.tsx` (reescrito), `src/screens/HomeScreen.tsx` (substitui `SwitchScreen.tsx`), `src/screens/ModesScreen.tsx` e `src/screens/MonitorsScreen.tsx` (refeitos), `src/screens/ComputersScreen.tsx`, `src/screens/SettingsScreen.tsx`, `src/components/AudioPicker.tsx`, `App.tsx`, `app.json`.

**Docs:** `docs/arquitetura.md`, `agent/windows/README.md`, `app/README.md`, `README.md`, `CLAUDE.md`, `docs/descobertas.md`.

---

### Tarefa 1: Projeto de testes, registros do cadastro e ids dos modos

**Arquivos:**
- Criar: `agent/tests/SwitchMonitor.Agent.Tests/SwitchMonitor.Agent.Tests.csproj`, `Fixtures.cs`, `ModeKeysTests.cs`
- Criar: `agent/windows/Setup.cs`, `agent/windows/ModeKeys.cs`

**Interfaces:**
- Produz, em `Setup.cs`:
  ```csharp
  public sealed record NamedRef(string Id, string Name);
  public sealed record ScreensSpec(List<NamedRef> On, string? Primary);
  /// Desk: monitorId -> computerId (monitor ausente = não mexer). Screens, Audio e Steam null = não mexer.
  /// Audio: saídas em ordem de preferência. Steam: SteamAction.Open, SteamAction.Close ou null.
  public sealed record Mode(string Id, string Name, string ComputerId, Dictionary<string, string> Desk,
      ScreensSpec? Screens, List<NamedRef>? Audio, string? Steam);
  public sealed record SetupComputer(string Id, string Name, string Kind);
  /// Inputs: computerId -> código MCCS. Chave ausente = ainda sem sugestão; null = o usuário escolheu "nenhuma".
  public sealed record SetupMonitor(string Id, string Model, int[] SupportedInputs, Dictionary<string, int?> Inputs);
  /// Version = formato (1). Revision sobe a cada gravação (0 = nunca gravado).
  public sealed record Setup(int Version, int Revision, List<SetupComputer> Computers, List<SetupMonitor> Monitors, List<Mode> Modes);
  public static class ComputerKind { public const string Windows = "windows", Mac = "mac"; }
  public static class SteamAction { public const string Open = "open", Close = "close"; }
  ```
  O computador deste PC no cadastro tem `Id == AgentConfig.Id`. Por isso o app o reconhece pelo `agentId` do pareamento.
- Produz, em `ModeKeys.cs` (`public static class ModeKeys`):
  - `string Normalize(string text)`;
  - `string Slug(string name)`;
  - `string NewId(string name, IEnumerable<string> taken)`;
  - `Mode? Find(Setup setup, string key)`.
- Produz, nos testes: `Fixtures`, o cadastro da spec, usado nas Tarefas 2 a 7.

- [ ] **Passo 1: Criar o projeto de testes**

Rode `dotnet new xunit -o agent/tests/SwitchMonitor.Agent.Tests -n SwitchMonitor.Agent.Tests` e apague o `UnitTest1.cs`. No csproj gerado, mantenha os pacotes do modelo e deixe o resto assim:

```xml
<PropertyGroup>
  <TargetFramework>net10.0-windows</TargetFramework>
  <Nullable>enable</Nullable>
  <ImplicitUsings>enable</ImplicitUsings>
  <IsPackable>false</IsPackable>
  <UseWindowsForms>true</UseWindowsForms>
  <!-- Igual ao agente: os testes rodam com a mesma globalização. -->
  <InvariantGlobalization>true</InvariantGlobalization>
  <!-- Repositório SHA-256: o SourceLink só aceita SHA-1 (ver agent/windows/SwitchMonitor.Agent.csproj). -->
  <EnableSourceLink>false</EnableSourceLink>
  <EnableSourceControlManagerQueries>false</EnableSourceControlManagerQueries>
</PropertyGroup>
<ItemGroup>
  <FrameworkReference Include="Microsoft.AspNetCore.App" />
  <ProjectReference Include="..\..\windows\SwitchMonitor.Agent.csproj" />
</ItemGroup>
<ItemGroup>
  <Using Include="Xunit" />
  <Using Include="SwitchMonitor.Agent" />
  <Using Include="Microsoft.Extensions.Logging.Abstractions" />
</ItemGroup>
```

- [ ] **Passo 2: Escrever `Fixtures.cs`**

```csharp
namespace SwitchMonitor.Agent.Tests;

/// <summary>O cadastro da spec (Parte 1, tabela de exemplos), com ids curtos. Não altere as instâncias nos testes.</summary>
public static class Fixtures
{
    public const string Pc = "pc", Mac = "mac", Aw = "AW", P24 = "P24", Tv = "TV";

    public static readonly Mode Mesa = new("mesa", "Mesa", Pc, new() { [Aw] = Pc, [P24] = Pc },
        new([new(Aw, "AW2518HF"), new(P24, "P2419H")], Aw),
        [new("g935", "Headset G935"), new("aw-audio", "DELL AW2518HF (NVIDIA High Definition Audio)")], null);

    public static readonly Mode JogarNaTv = new("jogar-na-tv", "Jogar na TV", Pc, new() { [Aw] = Mac, [P24] = Mac },
        new([new(Tv, "LG TV")], Tv), [new("tv-audio", "LG TV SSCR2 (NVIDIA High Definition Audio)")], SteamAction.Open);

    public static readonly Mode MesaTv = new("mesa-tv", "Mesa + TV", Pc, new() { [Aw] = Pc, [P24] = Pc },
        new([new(Aw, "AW2518HF"), new(P24, "P2419H"), new(Tv, "LG TV")], Aw), Mesa.Audio, null);

    public static readonly Mode Trabalho = new("trabalho", "Trabalho", Mac, new() { [Aw] = Mac, [P24] = Mac }, null, null, null);

    public static readonly Mode TudoNoPc = new("tudo-no-pc", "Tudo no PC", Pc, new() { [Aw] = Pc, [P24] = Pc }, null, null, null);

    public static Setup UserSetup() => new(1, 1,
        [new(Pc, "PC", ComputerKind.Windows), new(Mac, "Mac", ComputerKind.Mac)],
        [new(Aw, "AW2518HF", [15, 17, 18], new() { [Pc] = 15, [Mac] = 17 }),
         new(P24, "P2419H", [15, 17], new() { [Pc] = 15, [Mac] = 17 })],
        [Mesa, JogarNaTv, MesaTv, Trabalho, TudoNoPc]);

    public static DisplayDto Display(string id, bool active, bool primary = false) =>
        new(id, id == Tv ? "LG TV" : id, "?", "?", active, primary);

    /// <summary>"Mesa": AW2518HF ligado e principal; TV desligada no Windows; P2419H sem cabo (não aparece).</summary>
    public static List<DisplayDto> MesaDisplays() => [Display(Aw, true, primary: true), Display(Tv, false)];

    /// <summary>"Jogar na TV": só a TV ligada; AW2518HF desligado no Windows.</summary>
    public static List<DisplayDto> TvDisplays() => [Display(Aw, false), Display(Tv, true, primary: true)];

    public static AudioDeviceDto Audio(string id, string name, string state = "active", bool isDefault = false) =>
        new(id, name, state, isDefault);
}
```

- [ ] **Passo 3: Escrever `ModeKeysTests.cs`**

```csharp
namespace SwitchMonitor.Agent.Tests;

public class ModeKeysTests
{
    [Theory]
    [InlineData("Jogar na TV", "jogar-na-tv")]
    [InlineData("Mesa + TV", "mesa-tv")]
    [InlineData("  Ação Rápida! ", "acao-rapida")]
    [InlineData("Só a TV", "so-a-tv")]
    [InlineData("???", "modo")]
    public void Slug_IsReadable(string name, string expected) => Assert.Equal(expected, ModeKeys.Slug(name));

    [Fact]
    public void Slug_HasAtMost40Chars() => Assert.Equal(40, ModeKeys.Slug(new string('a', 60)).Length);

    [Fact]
    public void NewId_AddsNumberWhenTaken()
    {
        Assert.Equal("mesa-2", ModeKeys.NewId("Mesa", ["mesa"]));
        Assert.Equal("mesa-3", ModeKeys.NewId("Mesa", ["mesa", "MESA-2"]));
    }

    [Theory]
    [InlineData("jogar-na-tv")]
    [InlineData("Jogar na TV")]
    [InlineData("JOGAR NA TV")]
    [InlineData(" jógar  na tv ")]
    public void Find_AcceptsIdOrName(string key) =>
        Assert.Equal("jogar-na-tv", ModeKeys.Find(Fixtures.UserSetup(), key)?.Id);

    [Fact]
    public void Find_RenamedModeKeepsItsId()
    {
        var s = Fixtures.UserSetup();
        s = s with { Modes = [.. s.Modes.Select(m => m.Id == "jogar-na-tv" ? m with { Name = "Sala" } : m)] };
        Assert.Equal("jogar-na-tv", ModeKeys.Find(s, "sala")?.Id);
        Assert.Equal("jogar-na-tv", ModeKeys.Find(s, "jogar-na-tv")?.Id);
    }

    [Fact]
    public void Find_UnknownIsNull() => Assert.Null(ModeKeys.Find(Fixtures.UserSetup(), "cinema"));
}
```

- [ ] **Passo 4: Rodar e ver falhar**

Run: `dotnet test agent/tests/SwitchMonitor.Agent.Tests`
Expected: erro de compilação CS0246 (`Mode`, `Setup`, `ModeKeys` não existem).

- [ ] **Passo 5: Implementar `Setup.cs` (como em Interfaces) e `ModeKeys.cs`**

- `Normalize`: `Normalize(NormalizationForm.FormD)`, tira `UnicodeCategory.NonSpacingMark`, `ToLowerInvariant()`, junta espaços repetidos em um e apara.
- `Slug`: `Normalize`, depois toda sequência fora de `[a-z0-9]` vira `-`. Apara `-` nas pontas e corta em 40 caracteres (aparando `-` de novo). Se ficar vazio, vira `"modo"`.
- `NewId`: o `Slug`. Se já estiver em `taken` (sem diferenciar maiúsculas), tenta `-2`, `-3`… até ficar livre.
- `Find`: apara a chave e procura nesta ordem:
  1. id igual, sem diferenciar maiúsculas;
  2. `Normalize(nome) == Normalize(chave)`;
  3. `Slug(chave) == id`.

  Se nada bater, devolve `null`.

- [ ] **Passo 6: Rodar e ver passar**

Run: `dotnet test agent/tests/SwitchMonitor.Agent.Tests`
Expected: PASS (13 testes).

- [ ] **Passo 7: Commit**

```bash
git add agent/tests agent/windows/Setup.cs agent/windows/ModeKeys.cs
git commit -m "Agente: cadastro de modos e projeto de testes"
```

---

### Tarefa 2: Regras do cadastro (validação, códigos sugeridos, monitores descobertos)

**Arquivos:**
- Criar: `agent/windows/SetupRules.cs`
- Testar: `agent/tests/SwitchMonitor.Agent.Tests/SetupRulesTests.cs`

**Interfaces:**
- Consome: registros da Tarefa 1, `ModeKeys`, `MonitorDto` (existente).
- Produz (`public static class SetupRules`):
  ```csharp
  public sealed record SetupCheck(Setup? Setup, string? Error);
  public static SetupCheck Validate(Setup incoming, string selfId);
  public static int? SuggestInput(string kind, bool isSelf, MonitorDto? seen, IReadOnlyList<int> supported, IReadOnlyCollection<int> taken);
  /// Preenche só as chaves ausentes de Inputs; devolve a mesma instância se não houver nenhuma.
  public static SetupMonitor FillInputs(SetupMonitor monitor, IReadOnlyList<SetupComputer> computers, string selfId, MonitorDto? seen);
  /// Acrescenta monitores DDC novos e preenche chaves ausentes; devolve a mesma instância se nada mudar.
  public static Setup WithDiscoveredMonitors(Setup setup, IReadOnlyList<MonitorDto> seen, string selfId);
  ```

- [ ] **Passo 1: Escrever os testes**

```csharp
namespace SwitchMonitor.Agent.Tests;

public class SetupRulesTests
{
    const string Self = Fixtures.Pc;

    static Setup WithModes(params Mode[] extra)
    {
        var s = Fixtures.UserSetup();
        return s with { Modes = [.. s.Modes, .. extra] };
    }

    static Mode NewMode(string name) => new("", name, Self, new() { [Fixtures.Aw] = Self }, null, null, null);

    [Fact]
    public void Validate_AcceptsTheUserSetup()
    {
        var r = SetupRules.Validate(Fixtures.UserSetup(), Self);
        Assert.Null(r.Error);
        Assert.Equal(5, r.Setup!.Modes.Count);
    }

    [Fact]
    public void Validate_RequiresThisPc() =>
        Assert.Equal("O cadastro precisa do computador deste PC.",
            SetupRules.Validate(Fixtures.UserSetup() with { Computers = [new(Fixtures.Mac, "Mac", ComputerKind.Mac)] }, Self).Error);

    [Fact]
    public void Validate_GivesNewModesAReadableIdAndKeepsExistingIds()
    {
        var modes = SetupRules.Validate(WithModes(NewMode("Só a TV"), NewMode("Mesa 2") with { Id = "mesa" }), Self).Setup!.Modes;
        Assert.Contains(modes, m => m.Id == "so-a-tv");
        Assert.Contains(modes, m => m.Id == "mesa-2" && m.Name == "Mesa 2");   // "mesa" já era de outro modo
        Assert.Equal("Jogar na TV", modes.Single(m => m.Id == "jogar-na-tv").Name);
    }

    [Fact]
    public void Validate_RejectsSameNameIgnoringCaseAndAccents() =>
        Assert.Equal("Já existe um modo chamado \"Mesa\".", SetupRules.Validate(WithModes(NewMode("mésa")), Self).Error);

    [Fact]
    public void Validate_RejectsModeThatChangesNothing() =>
        Assert.Equal("O modo \"Nada\" não muda nada: escolha monitores, telas, som ou Steam.",
            SetupRules.Validate(WithModes(NewMode("Nada") with { Desk = new() }), Self).Error);

    [Fact]
    public void Validate_RejectsUnknownComputerEmptyScreensAndBadSteam()
    {
        Assert.Equal("O modo \"X\" é de um computador que não está no cadastro.",
            SetupRules.Validate(WithModes(NewMode("X") with { ComputerId = "ninguem" }), Self).Error);
        Assert.Equal("O modo \"X\": escolha pelo menos uma tela ou \"não mexer\".",
            SetupRules.Validate(WithModes(NewMode("X") with { Screens = new([], null) }), Self).Error);
        Assert.Equal("O modo \"X\": ação do Steam inválida.",
            SetupRules.Validate(WithModes(NewMode("X") with { Steam = "pular" }), Self).Error);
    }

    [Fact]
    public void Validate_CleansReferences()
    {
        var mode = NewMode("X") with
        {
            Desk = new() { [Fixtures.Aw] = Self, ["sumiu"] = Self, [Fixtures.P24] = "ninguem" },
            Screens = new([new(Fixtures.Aw, "AW2518HF")], Fixtures.Tv),
            Audio = [new("g935", "Headset G935"), new("G935", "Headset G935 (de novo)")],
        };
        var saved = SetupRules.Validate(WithModes(mode), Self).Setup!.Modes.Single(m => m.Name == "X");
        Assert.Equal(new Dictionary<string, string> { [Fixtures.Aw] = Self }, saved.Desk);
        Assert.Null(saved.Screens!.Primary);
        Assert.Single(saved.Audio!);
    }

    [Fact]
    public void Validate_RejectsInputCodeOutOfRange()
    {
        var s = Fixtures.UserSetup();
        s = s with { Monitors = [s.Monitors[0] with { Inputs = new() { [Self] = 70000 } }, s.Monitors[1]] };
        Assert.Equal("Código de entrada inválido no monitor AW2518HF.", SetupRules.Validate(s, Self).Error);
    }

    [Fact]
    public void FillInputs_SuggestsOnlyMissingKeys()
    {
        var m = new SetupMonitor("X", "Novo", [15, 17, 18], new() { [Fixtures.Mac] = null });
        var filled = SetupRules.FillInputs(m, Fixtures.UserSetup().Computers, Self, seen: null);
        Assert.Equal(15, filled.Inputs[Self]);        // PC: DisplayPort 1
        Assert.Null(filled.Inputs[Fixtures.Mac]);     // "nenhuma", escolhida pelo usuário, fica
    }

    [Fact]
    public void WithDiscoveredMonitors_AddsNewDdcMonitorWithSuggestedCodes()
    {
        var seen = new MonitorDto("NOVO1", "DEL", "U2723QE", "NOVO1", "DisplayPort", @"\\.\DISPLAY3", true, 15, [15, 17, 18]);
        var m = SetupRules.WithDiscoveredMonitors(Fixtures.UserSetup(), [seen], Self).Monitors.Single(x => x.Id == "NOVO1");
        Assert.Equal("U2723QE", m.Model);
        Assert.Equal(15, m.Inputs[Self]);
        Assert.Equal(17, m.Inputs[Fixtures.Mac]);
    }

    [Fact]
    public void WithDiscoveredMonitors_IgnoresNoDdcAndKeepsInstanceWhenNothingChanges()
    {
        var setup = Fixtures.UserSetup();
        var tv = new MonitorDto(Fixtures.Tv, "GSM", "LG TV", null, "HDMI", @"\\.\DISPLAY2", false, null, []);
        var aw = new MonitorDto(Fixtures.Aw, "DEL", "AW2518HF", "x", "DisplayPort", @"\\.\DISPLAY1", true, 17, [15, 17, 18]);
        Assert.Same(setup, SetupRules.WithDiscoveredMonitors(setup, [tv, aw], Self));
    }
}
```

- [ ] **Passo 2: Rodar e ver falhar** — `dotnet test agent/tests/SwitchMonitor.Agent.Tests` → CS0103 (`SetupRules` não existe).

- [ ] **Passo 3: Implementar `SetupRules`**

`Validate` passa por computadores, monitores e modos, nesta ordem. O primeiro erro encontrado é devolvido. Listas e dicionários `null` no JSON valem como vazios. A função sempre monta listas e dicionários novos e devolve `Version = 1` com a `Revision` recebida.

1. **Computadores:**
   - apara os nomes;
   - nome vazio → "Computador sem nome.";
   - id repetido, sem diferenciar maiúsculas → "Dois computadores com o mesmo id.";
   - `Kind` fora de `windows`/`mac` → `Tipo de computador inválido: {kind}.`;
   - falta o `selfId` → "O cadastro precisa do computador deste PC.".
2. **Monitores:**
   - id repetido → "Dois monitores com o mesmo id.";
   - descarta as chaves de `Inputs` de computadores que não existem;
   - código fora de 0 a 0xFFFF → `Código de entrada inválido no monitor {Model}.`;
   - por fim, `FillInputs(…, seen: null)`.
3. **Modos**, na ordem:
   - nome aparado vazio → "Modo sem nome.";
   - mesmo `Normalize(nome)` de um modo anterior → `Já existe um modo chamado "{nome do anterior}".`;
   - computador desconhecido → `O modo "{nome}" é de um computador que não está no cadastro.`;
   - `Desk`: descarta entradas com monitor ou computador desconhecido;
   - `Screens`: tira ids repetidos. Lista vazia → `O modo "{nome}": escolha pelo menos uma tela ou "não mexer".`. `Primary` fora da lista vira `null`;
   - `Audio`: lista vazia vira `null`; tira ids repetidos, sem diferenciar maiúsculas;
   - `Steam` fora de `null`/`open`/`close` → `O modo "{nome}": ação do Steam inválida.`;
   - `Desk` vazio e o resto `null` → `O modo "{nome}" não muda nada: escolha monitores, telas, som ou Steam.`;
   - id: mantém o recebido se ele casar com `^[a-z0-9]+(-[a-z0-9]+)*$` e não tiver sido usado por um modo anterior. Senão, `ModeKeys.NewId(nome, ids já usados)`.

`SuggestInput`:
- `isSelf` com `seen?.CurrentInput` → devolve a entrada atual. É a mesma heurística do app de hoje (`suggestInput` em `app/src/store.tsx`).
- Senão, escolhe o primeiro preferido que esteja nas suportadas e que ninguém use (`taken`). Se não houver, `null`.
  - Suportadas: `supported`; vazia vale `[0x0F, 0x11, 0x12]`.
  - Preferidos: no Mac, `[0x11, 0x12, 0x1B]`; no Windows, `[0x0F, 0x10]`.

`FillInputs` passa pelos computadores com este PC primeiro e os outros na ordem do cadastro. Só preenche as chaves ausentes. `taken` são os códigos não nulos que o monitor já tem.

`WithDiscoveredMonitors` só olha os monitores com `Ddc == true`:
- **monitor novo:** entra com `Model` (ou o id, se vier vazio), as entradas suportadas e `FillInputs(…, seen)`;
- **monitor que já existe:** atualiza `Model` e as entradas suportadas se vierem preenchidos e diferentes (compare o conteúdo das listas, não a referência). Nunca mexe nos códigos;
- **monitores não vistos:** passam só por `FillInputs(…, null)`.

Devolve a mesma instância se nada mudou.

- [ ] **Passo 4: Rodar e ver passar** — `dotnet test agent/tests/SwitchMonitor.Agent.Tests` → PASS.

- [ ] **Passo 5: Commit** — `git commit -m "Agente: regras do cadastro"` (com os dois arquivos).

---

### Tarefa 3: Importação do cadastro do app antigo

**Arquivos:**
- Criar: `agent/windows/LegacyImport.cs`
- Testar: `agent/tests/SwitchMonitor.Agent.Tests/LegacyImportTests.cs`

**Interfaces:**
- Consome: `SetupRules.FillInputs`, `SetupRules.WithDiscoveredMonitors`, `ModeKeys`.
- Produz:
  ```csharp
  /// O cadastro do app até a v0.2 (formato de app/src/types.ts), sem endereços nem tokens.
  public sealed record LegacyComputer(string Id, string Name, string Kind);
  public sealed record LegacyMonitor(string Id, string Model, int[]? SupportedInputs, Dictionary<string, int?>? Inputs);
  public sealed record LegacyMode(string Id, string Name, string ComputerId, List<NamedRef>? Displays, string? PrimaryId, NamedRef? Audio);
  /// SelfLocalId: id que o celular dava a este PC ("" se o celular não tem cadastro).
  public sealed record LegacyImportRequest(string SelfLocalId, List<LegacyComputer>? Computers, List<LegacyMonitor>? Monitors, List<LegacyMode>? Modes);
  public static class LegacyImport
  {
      public static Setup Build(LegacyImportRequest phone, string selfId, string selfName, IReadOnlyList<MonitorDto> seen);
  }
  ```

- [ ] **Passo 1: Escrever os testes**

```csharp
namespace SwitchMonitor.Agent.Tests;

public class LegacyImportTests
{
    const string AgentId = "agent-123";

    static LegacyImportRequest UserPhone() => new("a1",
        [new("a1", "PC", "windows"), new("m1", "Mac", "mac")],
        [new("SER1", "AW2518HF", [15, 17, 18], new() { ["a1"] = 15, ["m1"] = 17, ["sumiu"] = 18 })],
        [new("x1", "Só a TV", "a1", [new("TV1", "LG TV")], null, new("aud1", "LG TV SSCR2")),
         new("x2", "Órfão", "zz", [new("TV1", "LG TV")], null, null)]);

    [Fact]
    public void Build_MapsThePhoneComputerToThisAgent()
    {
        var s = LegacyImport.Build(UserPhone(), AgentId, "PC-GAMER", []);
        Assert.Equal(new[] { AgentId, "m1" }, s.Computers.Select(c => c.Id));
        Assert.Equal("PC", s.Computers[0].Name);
        Assert.Equal(new Dictionary<string, int?> { [AgentId] = 15, ["m1"] = 17 }, s.Monitors.Single().Inputs);
    }

    [Fact]
    public void Build_ConvertsOldModesAndDropsOrphans()
    {
        var modes = LegacyImport.Build(UserPhone(), AgentId, "PC-GAMER", []).Modes;
        var mode = Assert.Single(modes, m => m.Name == "Só a TV");
        Assert.Equal("so-a-tv", mode.Id);
        Assert.Equal(AgentId, mode.ComputerId);
        Assert.Empty(mode.Desk);
        Assert.Equal(new[] { "TV1" }, mode.Screens!.On.Select(d => d.Id));
        Assert.Equal(new[] { "aud1" }, mode.Audio!.Select(a => a.Id));
        Assert.Null(mode.Steam);
        Assert.DoesNotContain(modes, m => m.Name == "Órfão");
    }

    [Fact]
    public void Build_CreatesAnAllOnModePerComputer()
    {
        var modes = LegacyImport.Build(UserPhone(), AgentId, "PC-GAMER", []).Modes;
        var pc = Assert.Single(modes, m => m.Name == "Tudo no PC");
        Assert.Equal("tudo-no-pc", pc.Id);
        Assert.Equal(new Dictionary<string, string> { ["SER1"] = AgentId }, pc.Desk);
        Assert.Null(pc.Screens);
        Assert.Null(pc.Audio);
        Assert.Null(pc.Steam);
        Assert.Equal(new Dictionary<string, string> { ["SER1"] = "m1" }, Assert.Single(modes, m => m.Name == "Tudo no Mac").Desk);
    }

    [Fact]
    public void Build_AvoidsNameCollisionWithOldModes()
    {
        var phone = UserPhone() with { Modes = [new("x9", "Tudo no PC", "a1", [new("TV1", "LG TV")], null, null)] };
        var names = LegacyImport.Build(phone, AgentId, "PC-GAMER", []).Modes.Select(m => m.Name).ToList();
        Assert.Contains("Tudo no PC", names);
        Assert.Contains("Tudo no PC 2", names);
    }

    [Fact]
    public void Build_EmptyPhoneGivesThisPcTheMacAndDiscoveredMonitors()
    {
        var aw = new MonitorDto("SER1", "DEL", "AW2518HF", "SER1", "DisplayPort", @"\\.\DISPLAY1", true, 15, [15, 17, 18]);
        var s = LegacyImport.Build(new LegacyImportRequest("", [], [], []), AgentId, "PC-GAMER", [aw]);
        Assert.Equal(new[] { (AgentId, "PC-GAMER", "windows"), ("mac", "Mac", "mac") }, s.Computers.Select(c => (c.Id, c.Name, c.Kind)));
        Assert.Equal(new Dictionary<string, int?> { [AgentId] = 15, ["mac"] = 17 }, s.Monitors.Single().Inputs);
        Assert.Equal(new[] { "Tudo no PC-GAMER", "Tudo no Mac" }, s.Modes.Select(m => m.Name));
    }

    [Fact]
    public void Build_ResultPassesValidation() =>
        Assert.Null(SetupRules.Validate(LegacyImport.Build(UserPhone(), AgentId, "PC-GAMER", []), AgentId).Error);
}
```

- [ ] **Passo 2: Rodar e ver falhar** — CS0246 (`LegacyImport` não existe).

- [ ] **Passo 3: Implementar `LegacyImport.Build`**

1. **Computadores:** cada um do celular entra na ordem. O de id `SelfLocalId` vira `(selfId, nome dele, "windows")` e vai para o início. `Kind` que não for `mac` vira `windows`.
   - Se nenhum virou este PC, insere `(selfId, selfName, "windows")` no início.
   - Se não sobrar outro computador, acrescenta `("mac", "Mac", "mac")`.
2. **Monitores:** as chaves de `Inputs` passam de `SelfLocalId` para `selfId`. Chaves de computadores desconhecidos saem. `SupportedInputs` nulo vira `[]`.
   - Depois, `SetupRules.WithDiscoveredMonitors(…, seen, selfId)` acrescenta os monitores vistos.
   - Por fim, `FillInputs` com `seen` de cada monitor.
3. **Modos antigos:** entram só os de computador conhecido e com pelo menos uma tela. Cada um vira:
   - `Desk = {}`;
   - `Screens = (Displays, PrimaryId se estiver na lista)`;
   - `Audio = Audio is null ? null : [Audio]`;
   - `Steam = null`.

   O id é `ModeKeys.NewId(nome, ids já usados)`.
4. **"Tudo no {nome}":** um modo para cada computador, na ordem do cadastro. `Desk` = todo monitor com código não nulo para ele; os outros campos ficam `null`. Se `Desk` ficar vazio, o modo não é criado.
   - Se o nome já existir (comparando com `ModeKeys.Normalize`), vira "Tudo no {nome} 2", " 3"…
5. Devolve `new Setup(1, 0, …)`. A gravação sobe a revisão.

- [ ] **Passo 4: Rodar e ver passar** — PASS.

- [ ] **Passo 5: Commit** — `git commit -m "Agente: importa o cadastro do app antigo"`.

---

### Tarefa 4: Arquivos do cadastro e do histórico

**Arquivos:**
- Criar: `agent/windows/JsonFile.cs`, `agent/windows/SetupStore.cs`, `agent/windows/ModeResults.cs`, `agent/windows/HistoryStore.cs`
- Testar: `agent/tests/SwitchMonitor.Agent.Tests/StoreTests.cs`

**Interfaces:**
- Produz (`ModeResults.cs`):
  ```csharp
  public static class StepKind { public const string Screens = "screens", Input = "input", Audio = "audio", Steam = "steam"; }
  public static class StepStatus { public const string Ok = "ok", Fail = "fail", Skip = "skip"; }
  /// Reason: "locked" | "video-driver" (telas), "not-found" | "unavailable" (som), ou null.
  public sealed record StepResult(string Kind, string Label, string Status, string? Message = null, string? Reason = null);
  public sealed record ModeRunResult(DateTimeOffset At, string Origin, string ModeId, string ModeName,
      bool Ok, bool Locked, string? Error, List<StepResult> Steps);
  ```
- Produz (`JsonFile.cs`, `public static class JsonFile`):
  - `JsonSerializerOptions Options`: `new(JsonSerializerDefaults.Web) { WriteIndented = true }`, o mesmo formato camelCase da API;
  - `bool TryRead<T>(string path, out T? value) where T : class`: `false` se o arquivo não existe ou não deu para ler;
  - `void Write<T>(string path, T value, bool keepBackup)`: grava em `path + ".tmp"`. Se `path` existe, troca com `File.Replace(tmp, path, keepBackup ? path + ".bak" : null)`; senão, `File.Move(tmp, path)`.
- Produz (`SetupStore.cs`):
  ```csharp
  public sealed class SetupConflictException(Setup current) : Exception("O cadastro mudou no PC.") { public Setup Current { get; } = current; }
  public sealed class SetupStore
  {
      public SetupStore(string folder, ILogger<SetupStore> log);   // lê <folder>/setup.json na hora
      public bool Exists { get; }                                 // Current is not null
      public Setup? Current { get; }                              // null = sem cadastro
      /// Grava se expectedRevision for a revisão atual (0 sem cadastro); devolve o gravado, com Revision + 1.
      public Setup Save(Setup next, int expectedRevision);         // senão, SetupConflictException
      /// Aplica change ao atual e grava (Revision + 1) só se vier outra instância. Sem cadastro, não faz nada.
      public Setup? Update(Func<Setup, Setup> change);
  }
  ```
  Thread-safe, com `lock`. Grava com `JsonFile.Write(…, keepBackup: true)`.
- Produz (`HistoryStore.cs`):
  ```csharp
  public sealed class HistoryStore
  {
      public const int Limit = 50;
      public HistoryStore(string folder, ILogger<HistoryStore> log);   // lê <folder>/history.json; ilegível = começa vazio
      public IReadOnlyList<ModeRunResult> List();                      // mais recente primeiro
      public void Add(ModeRunResult entry);                            // grava na hora, sem .bak
  }
  ```

- [ ] **Passo 1: Escrever os testes**

```csharp
namespace SwitchMonitor.Agent.Tests;

public class StoreTests : IDisposable
{
    readonly string _dir = Directory.CreateTempSubdirectory("sm-store-").FullName;
    public void Dispose() => Directory.Delete(_dir, recursive: true);

    SetupStore NewStore() => new(_dir, NullLogger<SetupStore>.Instance);
    static Setup First() => Fixtures.UserSetup() with { Revision = 0 };

    [Fact]
    public void StartsWithoutSetup()
    {
        var st = NewStore();
        Assert.False(st.Exists);
        Assert.Null(st.Current);
    }

    [Fact]
    public void Save_IncrementsRevisionAndPersists()
    {
        Assert.Equal(1, NewStore().Save(First(), expectedRevision: 0).Revision);
        var reloaded = NewStore();
        Assert.True(reloaded.Exists);
        Assert.Equal(1, reloaded.Current!.Revision);
        Assert.Equal(5, reloaded.Current.Modes.Count);
    }

    [Fact]
    public void Save_RejectsStaleRevision()
    {
        var st = NewStore();
        st.Save(First(), 0);
        var ex = Assert.Throws<SetupConflictException>(() => st.Save(First(), expectedRevision: 0));
        Assert.Equal(1, ex.Current.Revision);
    }

    [Fact]
    public void Update_SavesOnlyWhenChanged()
    {
        var st = NewStore();
        st.Save(First(), 0);
        st.Update(s => s);
        Assert.Equal(1, st.Current!.Revision);
        st.Update(s => s with { Modes = s.Modes.Take(1).ToList() });
        Assert.Equal(2, st.Current!.Revision);
        Assert.Equal(2, NewStore().Current!.Revision);
    }

    [Fact]
    public void Load_FallsBackToTheBackupWhenTheFileIsCorrupt()   // desligamento no meio da gravação
    {
        var st = NewStore();
        st.Save(First(), 0);          // revisão 1
        st.Save(st.Current!, 1);      // revisão 2; o .bak fica com a 1
        File.WriteAllText(Path.Combine(_dir, "setup.json"), "{ quebrado");
        Assert.Equal(1, NewStore().Current!.Revision);
        Assert.Equal(1, NewStore().Current!.Revision);   // o setup.json voltou: o próximo início não começa vazio
        Assert.Single(Directory.GetFiles(_dir, "setup.json.bad-*"));
    }

    [Fact]
    public void Load_SetsAsideAnUnreadableFileAndStartsEmpty()
    {
        File.WriteAllText(Path.Combine(_dir, "setup.json"), "{ quebrado");
        Assert.False(NewStore().Exists);
        Assert.Single(Directory.GetFiles(_dir, "setup.json.bad-*"));
    }

    [Fact]
    public void History_Keeps50NewestFirst()
    {
        var h = new HistoryStore(_dir, NullLogger<HistoryStore>.Instance);
        for (var i = 0; i < 55; i++) h.Add(new ModeRunResult(DateTimeOffset.UtcNow, "app", $"m{i}", $"m{i}", true, false, null, []));
        var list = new HistoryStore(_dir, NullLogger<HistoryStore>.Instance).List();
        Assert.Equal(50, list.Count);
        Assert.Equal("m54", list[0].ModeId);
    }
}
```

- [ ] **Passo 2: Rodar e ver falhar** — CS0246.

- [ ] **Passo 3: Implementar os quatro arquivos** como em Interfaces.

Como o `SetupStore` carrega:
1. Lê `setup.json`.
2. Se o arquivo existe mas não dá para ler:
   - renomeia para `setup.json.bad-yyyyMMdd-HHmmss`;
   - tenta o `setup.json.bak`. Se ele servir, copia-o de volta para `setup.json`. Sem isso, o próximo início acharia só o `.bak`, começaria sem cadastro e o app importaria um cadastro vazio por cima;
   - registra no log um aviso em pt-BR ("setup.json ilegível; usando a cópia anterior" ou "…; começando sem cadastro").
3. Se o `setup.json` não existe, começa sem cadastro e não olha o `.bak`: apagar o arquivo é uma escolha do usuário.

O `HistoryStore` com arquivo ilegível também o renomeia para `.bad-…` e começa vazio.

- [ ] **Passo 4: Rodar e ver passar** — PASS.

- [ ] **Passo 5: Commit** — `git commit -m "Agente: arquivos do cadastro e do historico"`.

---

### Tarefa 5: Ordem dos passos de um modo (ModePlanner)

**Arquivos:**
- Criar: `agent/windows/ModePlanner.cs`
- Testar: `agent/tests/SwitchMonitor.Agent.Tests/ModePlannerTests.cs`

**Interfaces:**
- Consome: `Setup`, `Mode`, `DisplayDto` (existente).
- Produz:
  ```csharp
  /// Code: código do cadastro (null se não houver). Skip: motivo para não trocar (null = trocar).
  public sealed record InputOp(string MonitorId, string Model, string ComputerId, string ComputerName, int? Code, string? Skip);
  /// Before: telas ligadas antes das trocas (null = nada muda). After: conjunto final (null = não mexe).
  /// MissingScreens: nomes das telas do modo que não estão ligadas a este PC.
  public sealed record ModePlan(List<string>? Before, string? BeforePrimary, List<InputOp> Inputs,
      List<string>? After, string? AfterPrimary, List<string> MissingScreens, string? ScreensError);
  public static class ModePlanner
  {
      /// displays null = a lista de telas falhou: não mexe nas telas e tenta todas as trocas.
      public static ModePlan Plan(Setup setup, Mode mode, IReadOnlyList<DisplayDto>? displays, string selfId);
  }
  ```

- [ ] **Passo 1: Escrever os testes**

```csharp
using static SwitchMonitor.Agent.Tests.Fixtures;

namespace SwitchMonitor.Agent.Tests;

public class ModePlannerTests
{
    static string[] Set(IEnumerable<string>? ids) => ids?.Order(StringComparer.Ordinal).ToArray() ?? [];
    static string Describe(InputOp i) => i.Skip is null ? $"{i.MonitorId}={i.Code}" : $"{i.MonitorId} pulado: {i.Skip}";
    static ModePlan Plan(Mode mode, List<DisplayDto>? displays, Setup? setup = null) =>
        ModePlanner.Plan(setup ?? UserSetup(), mode, displays, Pc);

    [Fact]
    public void JogarNaTv_FromMesa_TurnsTvOnFirstAndAwOffAfterSwitching()
    {
        var p = Plan(JogarNaTv, MesaDisplays());
        Assert.Equal(new[] { Aw, Tv }, Set(p.Before));
        Assert.Equal(Tv, p.BeforePrimary);
        Assert.Equal(new[] { "AW=17", "P24 pulado: não está ligado a este PC" }, p.Inputs.Select(Describe));
        Assert.Equal(new[] { Tv }, Set(p.After));
        Assert.Equal(Tv, p.AfterPrimary);
        Assert.Empty(p.MissingScreens);
    }

    [Fact]
    public void Mesa_FromTv_TurnsAwOnBeforeSwitchingAndSkipsP2419H()
    {
        var p = Plan(Mesa, TvDisplays());
        Assert.Equal(new[] { Aw, Tv }, Set(p.Before));
        Assert.Equal(Aw, p.BeforePrimary);
        Assert.Equal(new[] { "AW=15", "P24 pulado: não está ligado a este PC" }, p.Inputs.Select(Describe));
        Assert.Equal(new[] { Aw }, Set(p.After));
        Assert.Equal(new[] { "P2419H" }, p.MissingScreens);
    }

    [Fact]
    public void JogarNaTv_Again_StillSendsTheOffMonitorToTheMac()
    {
        var p = Plan(JogarNaTv, TvDisplays());
        Assert.Equal(new[] { Aw, Tv }, Set(p.Before));
        Assert.Equal("AW=17", Describe(p.Inputs[0]));
        Assert.Equal(new[] { Tv }, Set(p.After));
    }

    [Fact]
    public void Trabalho_FromMesa_OnlySwitchesInputs()
    {
        var p = Plan(Trabalho, MesaDisplays());
        Assert.Null(p.Before);
        Assert.Equal("AW=17", Describe(p.Inputs[0]));
        Assert.Null(p.After);
    }

    [Fact]
    public void Trabalho_FromTv_TurnsAwOnForDdcAndOffAgain()
    {
        var p = Plan(Trabalho, TvDisplays());
        Assert.Equal(new[] { Aw, Tv }, Set(p.Before));
        Assert.Equal(Tv, p.BeforePrimary);
        Assert.Equal(new[] { Tv }, Set(p.After));
        Assert.Equal(Tv, p.AfterPrimary);
    }

    [Fact]
    public void TudoNoPc_FromTv_KeepsAwOnBecauseItNowShowsThePc()
    {
        var p = Plan(TudoNoPc, TvDisplays());
        Assert.Equal(new[] { Aw, Tv }, Set(p.Before));
        Assert.Equal("AW=15", Describe(p.Inputs[0]));
        Assert.Null(p.After);
    }

    [Fact]
    public void ScreensNotConnected_LeavesScreensAloneWithError()
    {
        var p = Plan(Mesa with { Screens = new([new(P24, "P2419H")], P24) }, MesaDisplays());
        Assert.Equal("Nenhuma tela deste modo está ligada a este PC.", p.ScreensError);
        Assert.Null(p.Before);
        Assert.Null(p.After);
    }

    [Fact]
    public void MissingCode_SkipsWithReason()
    {
        var s = UserSetup();
        s = s with { Monitors = [s.Monitors[0] with { Inputs = new() { [Pc] = 15 } }, s.Monitors[1]] };
        Assert.Equal("AW pulado: sem entrada definida para Mac", Describe(Plan(JogarNaTv, MesaDisplays(), s).Inputs[0]));
    }

    [Fact]
    public void DisplaysUnavailable_TriesEveryInputAndLeavesScreensAlone()
    {
        var p = Plan(JogarNaTv, displays: null);
        Assert.Null(p.Before);
        Assert.Null(p.After);
        Assert.Equal(new[] { "AW=17", "P24=17" }, p.Inputs.Select(Describe));
    }

    [Fact]
    public void PrimaryNotConnected_FallsBackToFirstConnectedScreen() =>
        Assert.Equal(Aw, Plan(Mesa with { Screens = new([new(P24, "P2419H"), new(Aw, "AW2518HF")], P24) }, TvDisplays()).AfterPrimary);
}
```

- [ ] **Passo 2: Rodar e ver falhar** — CS0246.

- [ ] **Passo 3: Implementar `ModePlanner.Plan`**

Esta é a ordem da Parte 1 (princípio 2). Os ids de tela e de monitor são os mesmos (`MonitorIdentity`). Toda comparação de id ignora maiúsculas.

```
connected = ids de displays; active = ids ligados; primaryNow = id da principal
Inputs: para cada monitor do cadastro, na ordem do cadastro, que esteja em mode.Desk:
    computador = setup.Computers[mode.Desk[id]]
    code = monitor.Inputs[computador.Id]   (ausente ou null → Skip "sem entrada definida para {nome}")
    displays != null e id fora de connected → Skip "não está ligado a este PC"
se displays == null → Before = After = null, MissingScreens vazio, fim
wanted = ids de Screens.On que estão em connected (na ordem do modo); MissingScreens = nomes dos outros
se Screens != null e wanted vazio → ScreensError "Nenhuma tela deste modo está ligada a este PC." e trata Screens como "não mexer"
ok = Inputs sem Skip
final = Screens válido ? wanted : active ∪ {ok cujo ComputerId == selfId}   // senão o monitor mostraria tela preta
finalPrimary = Screens válido ? (Primary em wanted ? Primary : wanted[0]) : (primaryNow em final ? primaryNow : final[0])
before = active ∪ final ∪ {ok cujo monitor não está em active}             // DDC só fala com tela ligada
Before = (before ≠ active como conjunto) ? before : null;  BeforePrimary = Before != null ? finalPrimary : null
After = Screens válido ? final : (final ≠ before ? final : null);  se final vazio → After = null
AfterPrimary = After != null ? finalPrimary : null
```

- [ ] **Passo 4: Rodar e ver passar** — PASS.

- [ ] **Passo 5: Commit** — `git commit -m "Agente: ordem dos passos de um modo"`.

---

### Tarefa 6: Escolha da saída de som e modos ativos

**Arquivos:**
- Criar: `agent/windows/LiveRules.cs`
- Testar: `agent/tests/SwitchMonitor.Agent.Tests/LiveRulesTests.cs`

**Interfaces:**
- Consome: `Setup`, `Mode`, `NamedRef`; `DisplayDto`, `AudioDeviceDto`, `MonitorDto` (existentes).
- Produz:
  ```csharp
  /// Index: posição da saída na lista do modo.
  public sealed record AudioPick(int Index, AudioDeviceDto Device);
  /// WorthWaiting: alguma saída mais preferida existe mas está "unplugged" (ex.: HDMI de uma tela que acabou de ligar).
  public sealed record AudioEvaluation(AudioPick? Best, bool WorthWaiting);
  /// Cada parte null = não foi possível ler.
  public sealed record LiveState(IReadOnlyList<DisplayDto>? Displays, IReadOnlyList<AudioDeviceDto>? Audio, IReadOnlyList<MonitorDto>? Monitors);
  public static class LiveRules
  {
      public static AudioEvaluation EvaluateAudio(IReadOnlyList<NamedRef> prefs, IReadOnlyList<AudioDeviceDto> devices);
      /// Ids dos modos que batem com o estado real, na ordem do cadastro.
      public static List<string> ActiveModes(Setup setup, LiveState live);
  }
  ```

- [ ] **Passo 1: Escrever os testes**

```csharp
using static SwitchMonitor.Agent.Tests.Fixtures;

namespace SwitchMonitor.Agent.Tests;

public class LiveRulesTests
{
    const string TvName = "LG TV SSCR2 (NVIDIA High Definition Audio)", AwName = "DELL AW2518HF (NVIDIA High Definition Audio)";
    static readonly List<NamedRef> TvThenAw = [new("tv-audio", TvName), new("aw-audio", AwName)];
    static MonitorDto Reading(string id, int? input) => new(id, "?", id, null, "?", "?", true, input, []);

    [Fact]
    public void Audio_FirstAvailableWins()
    {
        var e = LiveRules.EvaluateAudio(Mesa.Audio!, [Audio("aw-audio", AwName), Audio("g935", "Headset G935")]);
        Assert.Equal(0, e.Best!.Index);
        Assert.Equal("g935", e.Best.Device.Id);
        Assert.False(e.WorthWaiting);
    }

    [Fact]
    public void Audio_AbsentOutputIsNotAwaited()   // G935 com o receptor desligado some do Windows
    {
        var e = LiveRules.EvaluateAudio(Mesa.Audio!, [Audio("aw-audio", AwName)]);
        Assert.Equal(1, e.Best!.Index);
        Assert.False(e.WorthWaiting);
    }

    [Fact]
    public void Audio_UnpluggedPreferredOutputIsAwaited()   // HDMI da TV que acabou de ligar
    {
        var e = LiveRules.EvaluateAudio(TvThenAw, [Audio("tv-audio", TvName, "unplugged"), Audio("aw-audio", AwName)]);
        Assert.Equal(1, e.Best!.Index);
        Assert.True(e.WorthWaiting);
    }

    [Fact]
    public void Audio_ChangedIdIsFoundByName()
    {
        var e = LiveRules.EvaluateAudio(TvThenAw, [Audio("tv-audio-novo", TvName)]);
        Assert.Equal(0, e.Best!.Index);
        Assert.Equal("tv-audio-novo", e.Best.Device.Id);
    }

    [Fact]
    public void Audio_NothingAvailable()
    {
        Assert.Equal(new AudioEvaluation(null, false), LiveRules.EvaluateAudio(TvThenAw, [Audio("spk", "Speakers (Realtek)")]));
        Assert.Equal(new AudioEvaluation(null, true), LiveRules.EvaluateAudio(TvThenAw, [Audio("tv-audio", TvName, "unplugged")]));
    }

    [Fact]
    public void Active_MesaIgnoresTheMissingP2419H()
    {
        var live = new LiveState(MesaDisplays(), [Audio("g935", "Headset G935", isDefault: true)], [Reading(Aw, 15)]);
        Assert.Equal(new[] { "mesa", "tudo-no-pc" }, LiveRules.ActiveModes(UserSetup(), live));
    }

    [Fact]
    public void Active_SecondAudioPreferenceStillCounts()
    {
        var live = new LiveState(MesaDisplays(), [Audio("aw-audio", AwName, isDefault: true)], [Reading(Aw, 15)]);
        Assert.Contains("mesa", LiveRules.ActiveModes(UserSetup(), live));
    }

    [Fact]
    public void Active_ScreensMustMatchExactlyIncludingPrimary()
    {
        List<AudioDeviceDto> audio = [Audio("g935", "Headset G935", isDefault: true)];
        var both = new LiveState([Display(Aw, true, primary: true), Display(Tv, true)], audio, [Reading(Aw, 15)]);
        Assert.Equal(new[] { "mesa-tv", "tudo-no-pc" }, LiveRules.ActiveModes(UserSetup(), both));
        var tvPrimary = new LiveState([Display(Aw, true), Display(Tv, true, primary: true)], audio, [Reading(Aw, 15)]);
        Assert.DoesNotContain("mesa-tv", LiveRules.ActiveModes(UserSetup(), tvPrimary));
    }

    [Fact]
    public void Active_UnreadableDeskDoesNotCount()   // AW desligado no Windows: sem leitura DDC
    {
        var live = new LiveState(TvDisplays(), [Audio("tv-audio", TvName, isDefault: true)], []);
        Assert.Equal(new[] { "jogar-na-tv" }, LiveRules.ActiveModes(UserSetup(), live));
    }

    [Fact]
    public void Active_WithoutDisplaysOnlyDeskModesCanMatch() =>
        Assert.Equal(new[] { "trabalho" }, LiveRules.ActiveModes(UserSetup(), new LiveState(null, null, [Reading(Aw, 17)])));
}
```

- [ ] **Passo 2: Rodar e ver falhar** — CS0246.

- [ ] **Passo 3: Implementar `LiveRules`**

Nomes de saída de som são comparados aparando os espaços e sem diferenciar maiúsculas, como `AudioService.SameName` faz hoje.

`EvaluateAudio` percorre as preferências em ordem e para na primeira escolhida. Para cada uma:
1. Se há saída com o mesmo id e ela está `active`, é a escolhida.
2. Senão, se há saída `active` com o mesmo nome, é a escolhida (o id mudou).
3. Senão, se a saída existe pelo id ou pelo nome mas não está ativa, `WorthWaiting = true`.
4. Senão, a saída não existe e não vale esperar por ela.

Em `ActiveModes`, um modo está ativo quando nenhum critério falha e pelo menos um critério foi conferido. O Steam não entra. Os critérios:
- **Telas** (se `Screens != null`):
  - `Displays` null → o modo não está ativo;
  - esperadas = `On` ∩ conectadas; vazio → não está ativo;
  - o conjunto ligado tem que ser exatamente esse;
  - se a `Primary` estiver entre as esperadas, ela tem que ser a principal.
- **Som** (se `Audio != null`): `Audio` da leitura null → não está ativo. A saída padrão tem que bater com alguma da lista, pelo id ou pelo nome.
- **Mesa:** para cada entrada, pega o código do cadastro e a leitura `CurrentInput` do monitor. Se faltar um dos dois, a entrada não conta. Os dois diferentes → não está ativo; iguais → conta um critério.

- [ ] **Passo 4: Rodar e ver passar** — PASS.

- [ ] **Passo 5: Commit** — `git commit -m "Agente: escolha do som e modos ativos"`.

---

### Tarefa 7: Executor dos modos (ModeRunner)

**Arquivos:**
- Criar: `agent/windows/ModeRunner.cs`
- Testar: `agent/tests/SwitchMonitor.Agent.Tests/ModeRunnerTests.cs`

**Interfaces:**
- Consome: `SetupStore`, `HistoryStore`, `ModePlanner`, `LiveRules.EvaluateAudio`, `ModeRunResult`/`StepResult`; `DisplayDto`, `DisplayApplyResult`, `DisplayUnavailableException`, `SwitchResult`, `AudioDeviceDto`, `AudioApplyResult` (existentes).
- Produz:
  ```csharp
  /// O que o executor precisa do Windows. Sem CancellationToken: um modo começado vai até o fim.
  public interface IModeHardware
  {
      bool IsLocked();
      Task<IReadOnlyList<DisplayDto>> ListDisplaysAsync();          // pode lançar DisplayUnavailableException
      Task<DisplayApplyResult> ApplyDisplaysAsync(IReadOnlyCollection<string> ids, string? primary);
      Task<SwitchResult?> SetInputWhenReadyAsync(string monitorId, int input);   // null = o monitor não apareceu
      IReadOnlyList<AudioDeviceDto> ListAudio();
      AudioApplyResult SetDefaultAudio(AudioDeviceDto device);
      (bool Ok, string? Message) Steam(string action);
      Task DelayAsync(TimeSpan delay);
  }
  public static class ModeOrigins
  {
      public static readonly string[] Known = ["app", "hotkey", "cli", "box", "iphone", "tray"];
      public static string Normalize(string? origin);   // uma das conhecidas (sem diferenciar maiúsculas) ou "other"
  }
  public sealed class ModeRunner(SetupStore store, HistoryStore history, IModeHardware hw, string selfId, ILogger<ModeRunner> log)
  {
      public const string LockedMessage = "PC bloqueado: o Windows está na tela de bloqueio. Entre no Windows ou reinicie o PC pelo app.";
      public Task<ModeRunResult> ApplyAsync(Mode mode, string origin);
  }
  ```

- [ ] **Passo 1: Escrever os testes**

```csharp
namespace SwitchMonitor.Agent.Tests;

sealed class FakeHardware : IModeHardware
{
    public readonly List<string> Calls = [];
    public bool Locked;
    public Exception? DisplaysError;
    public List<DisplayDto> Displays = Fixtures.MesaDisplays();
    public Func<string, int, SwitchResult?> Input = (id, code) => new(id, code, true, 1, true, null);
    /// <summary>Uma lista por consulta de áudio; a última se repete.</summary>
    public readonly Queue<List<AudioDeviceDto>> AudioRounds = new();
    public TaskCompletionSource? HoldFirstApply;
    List<AudioDeviceDto> _audio = [];

    public bool IsLocked() => Locked;
    public Task<IReadOnlyList<DisplayDto>> ListDisplaysAsync() => DisplaysError is { } e
        ? Task.FromException<IReadOnlyList<DisplayDto>>(e)
        : Task.FromResult<IReadOnlyList<DisplayDto>>(Displays);
    public async Task<DisplayApplyResult> ApplyDisplaysAsync(IReadOnlyCollection<string> ids, string? primary)
    {
        Calls.Add($"displays:{string.Join(",", ids.Order(StringComparer.Ordinal))}|{primary}");
        if (HoldFirstApply is { } hold) { HoldFirstApply = null; await hold.Task; }
        return new(true, null, [.. ids], primary);
    }
    public Task<SwitchResult?> SetInputWhenReadyAsync(string monitorId, int input)
    {
        Calls.Add($"input:{monitorId}={input}");
        return Task.FromResult(Input(monitorId, input));
    }
    public IReadOnlyList<AudioDeviceDto> ListAudio() => _audio = AudioRounds.Count > 0 ? AudioRounds.Dequeue() : _audio;
    public AudioApplyResult SetDefaultAudio(AudioDeviceDto device) { Calls.Add($"audio:{device.Id}"); return new(true, null, device.Id, device.Name); }
    public (bool Ok, string? Message) Steam(string action) { Calls.Add($"steam:{action}"); return (true, null); }
    public Task DelayAsync(TimeSpan delay) { Calls.Add("delay"); return Task.CompletedTask; }
}

public class ModeRunnerTests : IDisposable
{
    const string TvName = "LG TV SSCR2 (NVIDIA High Definition Audio)", AwName = "DELL AW2518HF (NVIDIA High Definition Audio)";
    readonly string _dir = Directory.CreateTempSubdirectory("sm-runner-").FullName;
    public void Dispose() => Directory.Delete(_dir, recursive: true);

    (ModeRunner Runner, SetupStore Store, HistoryStore History) NewRunner(FakeHardware hw)
    {
        var store = new SetupStore(_dir, NullLogger<SetupStore>.Instance);
        store.Save(Fixtures.UserSetup() with { Revision = 0 }, 0);
        var history = new HistoryStore(_dir, NullLogger<HistoryStore>.Instance);
        return (new ModeRunner(store, history, hw, Fixtures.Pc, NullLogger<ModeRunner>.Instance), store, history);
    }

    static AudioDeviceDto TvOut(string state = "active") => Fixtures.Audio("tv-audio", TvName, state);

    [Fact]
    public async Task JogarNaTv_FromMesa_RunsStepsInOrder()
    {
        var hw = new FakeHardware();
        hw.AudioRounds.Enqueue([TvOut()]);
        var (runner, _, history) = NewRunner(hw);
        var r = await runner.ApplyAsync(Fixtures.JogarNaTv, "app");
        Assert.Equal(new[] { "displays:AW,TV|TV", "input:AW=17", "displays:TV|TV", "audio:tv-audio", "steam:open" }, hw.Calls);
        Assert.True(r.Ok);
        Assert.Equal(new[] { "screens:ok", "input:ok", "input:skip", "audio:ok", "steam:ok" }, r.Steps.Select(s => $"{s.Kind}:{s.Status}"));
        Assert.Equal("P2419H → Mac", r.Steps[2].Label);
        Assert.Equal("não está ligado a este PC", r.Steps[2].Message);
        Assert.Equal("jogar-na-tv", Assert.Single(history.List()).ModeId);
    }

    [Fact]
    public async Task Locked_ChangesNothing()
    {
        var hw = new FakeHardware { Locked = true };
        var (runner, _, history) = NewRunner(hw);
        var r = await runner.ApplyAsync(Fixtures.JogarNaTv, "box");
        Assert.Empty(hw.Calls);
        Assert.True(r.Locked);
        Assert.False(r.Ok);
        Assert.Equal(ModeRunner.LockedMessage, r.Error);
        Assert.Equal("box", Assert.Single(history.List()).Origin);
    }

    [Fact]
    public async Task LockScreenSeenByDisplays_ChangesNothing()
    {
        var hw = new FakeHardware { DisplaysError = new DisplayUnavailableException("O PC está na tela de bloqueio.", "locked") };
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(Fixtures.JogarNaTv, "app");
        Assert.True(r.Locked);
        Assert.Empty(hw.Calls);
    }

    [Fact]
    public async Task FailingInput_DoesNotStopSoundAndSteam()
    {
        var hw = new FakeHardware { Input = (id, code) => new(id, code, false, 3, null, "SetVCPFeature falhou (0x1F)") };
        hw.AudioRounds.Enqueue([TvOut()]);
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(Fixtures.JogarNaTv, "app");
        Assert.False(r.Ok);
        Assert.Contains("audio:tv-audio", hw.Calls);
        Assert.Contains("steam:open", hw.Calls);
        Assert.Equal("SetVCPFeature falhou (0x1F)", r.Steps.Single(s => s.Label == "AW2518HF → Mac").Message);
    }

    [Fact]
    public async Task Audio_WaitsForPreferredOutputThatIsTurningOn()
    {
        var hw = new FakeHardware();
        var aw = Fixtures.Audio("aw-audio", AwName);
        hw.AudioRounds.Enqueue([TvOut("unplugged"), aw]);
        hw.AudioRounds.Enqueue([TvOut(), aw]);
        var (runner, _, _) = NewRunner(hw);
        await runner.ApplyAsync(Fixtures.JogarNaTv with { Audio = [new("tv-audio", TvName), new("aw-audio", AwName)] }, "app");
        Assert.Equal(1, hw.Calls.Count(c => c == "delay"));
        Assert.Contains("audio:tv-audio", hw.Calls);
    }

    [Fact]
    public async Task Audio_NoneAvailable_KeepsCurrentOutputAndSaysWhere()
    {
        var hw = new FakeHardware();
        hw.AudioRounds.Enqueue([Fixtures.Audio("aw-audio", AwName, isDefault: true)]);
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(Fixtures.Mesa with { Audio = [new("g935", "Headset G935")] }, "app");
        var audio = r.Steps.Single(s => s.Kind == StepKind.Audio);
        Assert.Equal(StepStatus.Fail, audio.Status);
        Assert.Equal("not-found", audio.Reason);
        Assert.Equal($"Nenhuma saída de som deste modo está disponível; o som continua em {AwName}.", audio.Message);
        Assert.DoesNotContain(hw.Calls, c => c.StartsWith("audio:"));
        Assert.DoesNotContain("delay", hw.Calls);
    }

    [Fact]
    public async Task Audio_FoundByName_SavesTheNewId()
    {
        var hw = new FakeHardware();
        hw.AudioRounds.Enqueue([Fixtures.Audio("tv-audio-novo", TvName)]);
        var (runner, store, _) = NewRunner(hw);
        await runner.ApplyAsync(Fixtures.JogarNaTv, "app");
        Assert.Contains("audio:tv-audio-novo", hw.Calls);
        Assert.Equal("tv-audio-novo", store.Current!.Modes.Single(m => m.Id == "jogar-na-tv").Audio![0].Id);
        Assert.Equal("tv-audio", Fixtures.JogarNaTv.Audio![0].Id);   // a instância recebida não muda
    }

    [Fact]
    public async Task TwoRequests_RunOneAfterTheOther()
    {
        var hw = new FakeHardware { HoldFirstApply = new(TaskCreationOptions.RunContinuationsAsynchronously) };
        var hold = hw.HoldFirstApply;
        var (runner, _, _) = NewRunner(hw);
        var first = runner.ApplyAsync(Fixtures.JogarNaTv, "app");
        var second = runner.ApplyAsync(Fixtures.Trabalho, "hotkey");
        Assert.Equal(new[] { "displays:AW,TV|TV" }, hw.Calls);   // o segundo espera a vez
        hold.SetResult();
        await Task.WhenAll(first, second);
        Assert.Equal(new[] { "displays:AW,TV|TV", "input:AW=17", "displays:TV|TV", "steam:open", "input:AW=17" }, hw.Calls);
    }

    [Theory]
    [InlineData("app", "app")]
    [InlineData("HOTKEY", "hotkey")]
    [InlineData("iphone", "iphone")]
    [InlineData("qualquer", "other")]
    [InlineData(null, "other")]
    public void Origins_AreNormalized(string? given, string expected) => Assert.Equal(expected, ModeOrigins.Normalize(given));
}
```

- [ ] **Passo 2: Rodar e ver falhar** — CS0246.

- [ ] **Passo 3: Implementar o `ModeRunner`**

1. Um `SemaphoreSlim(1, 1)` garante um modo de cada vez. Quem chega espera com `WaitAsync()` (FIFO na prática) e o semáforo é liberado num `finally`.
2. `hw.IsLocked()` → resultado com `Locked = true`, `Ok = false`, `Error = LockedMessage` e nenhum passo.
3. Lê o cadastro: `store.Current`, ou um cadastro vazio se não houver.
4. Lê as telas com `ListDisplaysAsync`.
   - `DisplayUnavailableException` com `Reason == "locked"` → mesmo resultado do item 2.
   - Outra `DisplayUnavailableException` → `displays = null`; a mensagem vai para o passo das telas.
5. Monta o plano com `ModePlanner.Plan`. Antes das trocas, `ApplyDisplaysAsync(Before, BeforePrimary)` se `Before != null`.
   - Se o resultado tem `Reason == "locked"`, pare com o resultado de bloqueio. Ele leva os passos já feitos.
6. Trocas de entrada, um passo por `InputOp`, com o rótulo `"{Model} → {ComputerName}"`:
   - `Skip` → `skip` com o motivo;
   - resultado `null` → `fail` "não respondeu ao DDC";
   - `Ok` → `ok`, com "o monitor não confirmou a troca" se `Verified == false`;
   - senão → `fail` com o `Error` do resultado.
7. Depois das trocas, `ApplyDisplaysAsync(After, AfterPrimary)` se `After != null`.
8. O passo "Telas" (`StepKind.Screens`) vai em primeiro na lista de passos. Ele existe quando `mode.Screens != null`, `Before != null` ou `After != null`.
   - `fail` quando:
     - a lista de telas falhou e o modo tem telas;
     - há `ScreensError`;
     - `Before` ou `After` falhou. A mensagem é a primeira de erro; o `Reason` vem do `DisplayApplyResult`.
   - `ok` nos outros casos. A mensagem é `"Sem {nomes separados por ", "}: não está ligado a este PC."` quando há `MissingScreens`.
9. Som (`StepKind.Audio`, rótulo "Som"), se `mode.Audio` tiver itens:
   - Faça até 17 consultas (rodadas 0 a 16, 8 s no total).
     - Cada rodada chama `ListAudio()`. `COMException` ou `InvalidCastException` vale como lista vazia.
     - Depois `EvaluateAudio`. Pare quando não valer esperar (com ou sem `Best`) ou na última rodada. Assim, uma saída que sumiu do Windows (o G935 com o receptor desligado) não segura o modo por 8 s.
     - Entre as rodadas, `DelayAsync(500 ms)`.
   - Com `Best`: chame `SetDefaultAudio`. A mensagem de `ok` é o nome da saída; a de `fail` é o `Error`.
     - Se o id usado difere do salvo naquela posição, grave o id novo com `store.Update`.
     - O `Update` acha o modo pelo id e a saída pela posição, confere o nome e cria listas novas. Ele nunca altera a instância recebida.
   - Sem `Best`: `fail` com o `Reason` `"unavailable"` se alguma saída da lista existe, ou `"not-found"` se nenhuma existe. A mensagem é `"Nenhuma saída de som deste modo está disponível; o som continua em {nome da padrão na última consulta, ou "outra saída"}."`.
10. Steam (`StepKind.Steam`, rótulo "Steam Big Picture"), se `mode.Steam != null`: um passo com o resultado de `hw.Steam(mode.Steam)`.
11. Exceções:
    - dentro de um passo, viram `fail` com `ex.Message`, e o resto continua (princípio 5);
    - fora dos passos, viram `Ok = false` com `Error = ex.Message`.
12. Monte o resultado:
    - `Ok = !Locked` e nenhum passo `fail`;
    - `At = DateTimeOffset.Now`;
    - `history.Add` em todo resultado, bloqueado ou não;
    - uma linha de log por modo aplicado (id, origem, ok e os passos que falharam).

`ModeOrigins.Normalize` devolve o valor de `Known` que bate, sem diferenciar maiúsculas. Qualquer outro valor, ou `null`, vira `"other"`.

- [ ] **Passo 4: Rodar e ver passar** — PASS (todos os testes do projeto).

- [ ] **Passo 5: Commit** — `git commit -m "Agente: executor de modos, um pedido de cada vez"`.

---

### Tarefa 8: Ligação com o Windows, rotas novas e documentação da API

**Arquivos:**
- Criar: `agent/windows/WindowsModeHardware.cs`, `agent/windows/SessionLock.cs`, `agent/windows/SteamControl.cs`
- Modificar: `agent/windows/InputSwitcher.cs`, `agent/windows/AudioService.cs`, `agent/windows/Pairing.cs` (classe `Network`), `agent/windows/AgentHost.cs`, `agent/windows/SwitchMonitor.Agent.csproj`
- Docs: `docs/arquitetura.md`, `agent/windows/README.md`

**Interfaces:**
- Consome: tudo das Tarefas 1 a 7.
- Produz:
  - `InputSwitcher.SetInputWhenReadyAsync(string monitorId, int input, CancellationToken ct) → Task<SwitchResult?>`: tenta `MonitorService.SetInputAsync` a cada 1 s até dar `Ok` ou passar 10 s (`DdcWait`). Devolve o último resultado, ou `null` se o monitor nunca apareceu. O `SetInputAsync` de hoje passa a usar esse laço, com o mesmo comportamento.
  - `AudioService.SetDefault(AudioDeviceDto device) → AudioApplyResult`: é a parte do `IPolicyConfig` tirada do `SetDefaultAsync`, que passa a chamá-la. Se a saída já é a padrão, devolve `ok` sem chamar nada.
  - `SessionLock.IsLocked() → bool`. Usa `WTSQuerySessionInformationW(IntPtr.Zero, -1, WTSSessionInfoEx = 25, …)` e `Marshal.PtrToStructure` com as estruturas abaixo. Não leia por deslocamento fixo: os campos `long` fazem `Data` começar no byte 8. Devolve `Level == 1 && SessionFlags == 0` (`WTS_SESSIONSTATE_LOCK`). Qualquer falha devolve `false`. Libere com `WTSFreeMemory`.
    ```csharp
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct WTSINFOEX_LEVEL1_W
    {
        public int SessionId, SessionState, SessionFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 33)] public string WinStationName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 21)] public string UserName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 18)] public string DomainName;
        public long LogonTime, ConnectTime, DisconnectTime, LastInputTime, CurrentTime;
        public int IncomingBytes, OutgoingBytes, IncomingFrames, OutgoingFrames, IncomingCompressedBytes, OutgoingCompressedBytes;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct WTSINFOEXW { public int Level; public WTSINFOEX_LEVEL1_W Data; }
    ```
  - `SteamControl.Run(string action) → (bool Ok, string? Message)`:
    - **`open`:** `Process.Start(new ProcessStartInfo("steam://open/bigpicture") { UseShellExecute = true })` → `(true, "abrindo")`. Se lançar `Win32Exception` → `(false, "Não consegui abrir o Steam. Ele está instalado neste PC?")`.
    - **`close`:** a wiki da Valve não documenta um comando que feche o Big Picture (conferido em 2026-12-21; só há `steam://exit`, que fecha o Steam inteiro).
      - Procure, com `EnumWindows`, as janelas visíveis com "Big Picture" no título (sem diferenciar maiúsculas) cujo processo seja `steam` ou `steamwebhelper`.
      - Mande `WM_CLOSE` (0x0010) a cada uma com `PostMessage` → `(true, "fechado")`.
      - Se não achar nenhuma → `(true, "já estava fechado")`.
  - `WindowsModeHardware(DisplayService displays, InputSwitcher switcher, AudioService audio) : IModeHardware` só repassa aos serviços:
    - usa sempre `CancellationToken.None`;
    - `IsLocked` → `SessionLock`;
    - `Steam` → `SteamControl`;
    - `DelayAsync` → `Task.Delay`.
  - `Network.LanMac() → string?`: MAC da mesma interface que `LanAddress()` escolhe, no formato `24:4B:FE:7C:6C:7D`. Extraia a escolha da interface para um método usado pelos dois.

- [ ] **Passo 1: Extrair `SetInputWhenReadyAsync` e `AudioService.SetDefault`; criar `SessionLock`, `SteamControl`, `WindowsModeHardware` e `Network.LanMac`** (como em Interfaces).

- [ ] **Passo 2: Rotas e serviços no `AgentHost`**

Registre como singletons:
- `SetupStore` e `HistoryStore`, com `AgentConfig.Folder`;
- `IModeHardware` → `WindowsModeHardware`;
- `ModeRunner`, criado por uma fábrica que passa `config.Id` como `selfId`.

Crie também o auxiliar `CaptureLiveAsync(DisplayService, AudioService, MonitorService) → (LiveState Live, string? DisplaysError)`:
- `DisplayUnavailableException` → `Displays = null` e a mensagem;
- `COMException` ou `InvalidCastException` no som → `Audio = null`.

Todas as respostas usam o JSON camelCase padrão do ASP.NET.

| Rota | Comportamento |
|---|---|
| `GET /health` | O de hoje, mais `mac = Network.LanMac()` e `api = 2`. |
| `GET /setup` | Com cadastro: `store.Update(s => SetupRules.WithDiscoveredMonitors(s, monitores vistos, config.Id))` e devolve `{ initialized: true, setup }`. Sem cadastro: devolve `{ initialized: false, setup: LegacyImport.Build(new("", [], [], []), config.Id, config.Name, monitores vistos) }` sem gravar. |
| `PUT /setup` | Corpo `Setup`. `SetupRules.Validate` com erro → 400 `{ error }`. Senão `store.Save(validado, corpo.Revision)` → 200 `{ initialized: true, setup }`. `SetupConflictException` → 409 `{ error: "O cadastro mudou no PC. Recarregue e tente de novo.", setup }`. |
| `POST /setup/import` | Corpo `LegacyImportRequest`. Se já há cadastro → 409 `{ error: "O PC já tem cadastro.", setup }`. Senão grava o corpo em `importado-do-celular.json` (`JsonFile.Write`, sem backup), monta com `LegacyImport.Build`, valida e grava com `store.Save(…, 0)` → 200 `{ initialized: true, setup }`. |
| `GET /modes` | `[{ id, name, computerId, computerName, active }]`, com `active` de `LiveRules.ActiveModes`. Sem cadastro → `[]`. |
| `GET /status` | `{ locked: SessionLock.IsLocked(), activeModes, displays, displaysError, audio, monitors }`. |
| `POST /modes/{key}/apply?origin=` | Sem cadastro → 409 `{ error: "O PC ainda não tem cadastro: abra o app SwitchMonitor no celular uma vez." }`. `ModeKeys.Find` nulo → 404 `{ error: "Modo \"{key}\" não existe." }`. Senão → 200 com o `ModeRunResult` de `runner.ApplyAsync(mode, ModeOrigins.Normalize(origin))`. O handler não recebe `CancellationToken`. |
| `GET /history` | `history.List()`. |

Suba `<Version>` para `0.5.0` no csproj.

- [ ] **Passo 3: Compilar e rodar os testes**

Run: `dotnet build agent/windows` e depois `dotnet test agent/tests/SwitchMonitor.Agent.Tests`
Expected: build sem erros e todos os testes PASS.

- [ ] **Passo 4: Conferir num agente de teste, ao lado do launcher (sem mexer nas telas)**

Num PowerShell, crie uma pasta de teste fora do AppData (o app do Claude virtualiza o AppData) e suba o agente do worktree em segundo plano. Anote o id do processo para pará-lo na Tarefa 13.

```powershell
New-Item -ItemType Directory -Force "$HOME\.switchmonitor-teste" | Out-Null
'{ "port": 7481, "startExpo": false, "name": "PC (teste)" }' | Set-Content -Encoding ascii "$HOME\.switchmonitor-teste\agent.json"
$env:SWITCHMONITOR_CONFIG = "$HOME\.switchmonitor-teste\agent.json"
.\agent\windows\bin\Debug\net10.0-windows\SwitchMonitor.Agent.exe --console
```

Em outro PowerShell (o `try/catch` mostra o código HTTP; o PowerShell 5.1 não tem `-SkipHttpErrorCheck`):

```powershell
$t = (Get-Content "$HOME\.switchmonitor-teste\agent.json" | ConvertFrom-Json).token
$h = @{ 'X-Switch-Token' = $t }; $u = 'http://localhost:7481'
irm "$u/health"                                   # version 0.5.0, api 2, mac 24:4B:FE:7C:6C:7D
(irm "$u/setup" -Headers $h).initialized          # False
$body = '{"selfLocalId":"","computers":[],"monitors":[],"modes":[]}'
(irm "$u/setup/import" -Method Post -Headers $h -ContentType 'application/json' -Body $body).setup.modes | ft id, name
# este PC + Mac; modos "Tudo no PC (teste)" e "Tudo no Mac" (se o AW2518HF estiver ligado no Windows)
try { irm "$u/setup/import" -Method Post -Headers $h -ContentType 'application/json' -Body $body } catch { [int]$_.Exception.Response.StatusCode }   # 409
$s = (irm "$u/setup" -Headers $h).setup; $s.revision = 0
try { irm "$u/setup" -Method Put -Headers $h -ContentType 'application/json' -Body ($s | ConvertTo-Json -Depth 10) } catch { [int]$_.Exception.Response.StatusCode }   # 409
irm "$u/modes" -Headers $h | ft                   # id, name, computerName, active
$st = irm "$u/status" -Headers $h; $st.locked; $st.displays | ft id, name, active, primary   # locked False
try { irm "$u/modes/cinema/apply" -Method Post -Headers $h } catch { [int]$_.Exception.Response.StatusCode }   # 404
```

Depois, o teste do item 1 do Foco da revisão. Ele não mexe nas telas e deixa o som onde está. Crie o modo "Teste de som" com duas saídas: primeiro uma `unplugged` (por exemplo "Speakers (Realtek)", sem nada na saída P2) e depois a padrão atual. Aplique com tempo-limite de 2 s:

```powershell
$def = $st.audio | ? isDefault | select -First 1
$unp = $st.audio | ? { $_.state -eq 'unplugged' } | select -First 1   # se não houver nenhuma, pule este teste e anote
$s = (irm "$u/setup" -Headers $h).setup
$s.modes += [pscustomobject]@{ id = ''; name = 'Teste de som'; computerId = $s.computers[0].id; desk = @{}; screens = $null;
  audio = @(@{ id = $unp.id; name = $unp.name }, @{ id = $def.id; name = $def.name }); steam = $null }
irm "$u/setup" -Method Put -Headers $h -ContentType 'application/json' -Body ($s | ConvertTo-Json -Depth 10) | Out-Null
try { irm "$u/modes/teste-de-som/apply?origin=cli" -Method Post -Headers $h -TimeoutSec 2 } catch { 'desisti em 2 s' }
Start-Sleep 10
$last = (irm "$u/history" -Headers $h)[0]; $last | select modeId, ok, origin; $last.steps | ft
```

Expected:
- `modeId teste-de-som`, `ok True`, `origin cli`;
- o passo "Som" `ok`, com a saída padrão de antes. O agente esperou os 8 s pela saída desconectada e terminou o modo mesmo depois de a requisição cair.

- [ ] **Passo 5: Documentação**

**`docs/arquitetura.md`:**
1. Na tabela Decisões, troque a linha "O **app guarda o cadastro**…" por esta: "O **PC guarda o cadastro** (`setup.json`: computadores, códigos de entrada de cada monitor e modos) e aplica **códigos explícitos**". O porquê: ler a entrada atual não é confiável, e as teclas, o comando e a caixa (fases 2 a 4) precisam dos modos sem o celular. Cite o spec de 2026-12-20.
2. Acrescente a seção "## API do agente (v2, desde a v0.5.0)". Ela leva:
   - a tabela de rotas do Passo 2;
   - um exemplo de `Setup` e de `ModeRunResult` em JSON;
   - os valores de `origin`, `steam`, `status` e `reason`;
   - a regra do id legível do modo.
3. Diga que as rotas v1 continuam.
4. Liste os arquivos do agente: `setup.json`, `.bak`, `history.json` e `importado-do-celular.json`.

**`agent/windows/README.md`:** os mesmos arquivos e o comando dos testes.

- [ ] **Passo 6: Commit** — `git commit -m "v0.5.0: agente guarda e aplica os modos"`.

---

### Tarefa 9: App — tipos, chamadas da API v2 e regras puras

**Arquivos:**
- Modificar: `app/src/types.ts`, `app/src/api.ts`
- Criar: `app/src/modes.ts`, `app/src/setupEdits.ts`

Esta tarefa só acrescenta código. O store atual continua compilando.

**Interfaces:**
- Produz, em `types.ts`. Os tipos antigos ficam, marcados no comentário como "formato do app até a v0.2 (só para a migração)":
  ```ts
  export type SteamAction = 'open' | 'close';
  export interface NamedRef { id: string; name: string }
  export interface SetupComputer { id: string; name: string; kind: ComputerKind }
  /** inputs: computerId -> código MCCS; null = nenhuma entrada para aquele computador. */
  export interface SetupMonitor { id: string; model: string; supportedInputs: number[]; inputs: Record<string, number | null> }
  /** Modo guardado no PC. Campo null (ou monitor fora de `desk`) = não mexer. `id` vazio = modo novo (o PC cria o id). */
  export interface Mode {
    id: string; name: string; computerId: string;
    desk: Record<string, string>;
    screens: { on: NamedRef[]; primary: string | null } | null;
    audio: NamedRef[] | null;
    steam: SteamAction | null;
  }
  export interface Setup { version: number; revision: number; computers: SetupComputer[]; monitors: SetupMonitor[]; modes: Mode[] }
  export interface SetupResponse { initialized: boolean; setup: Setup }
  export interface StepResult { kind: 'screens' | 'input' | 'audio' | 'steam'; label: string; status: 'ok' | 'fail' | 'skip'; message: string | null; reason: string | null }
  export interface ModeRunResult { at: string; origin: string; modeId: string; modeName: string; ok: boolean; locked: boolean; error: string | null; steps: StepResult[] }
  export interface AgentStatus { locked: boolean; activeModes: string[]; displays: AgentDisplay[] | null; displaysError: string | null; audio: AgentAudioDevice[] | null; monitors: AgentMonitor[] }
  /** Corpo de POST /setup/import: o cadastro do app antigo, sem endereços nem tokens. */
  export interface LegacyImport { selfLocalId: string; computers: { id: string; name: string; kind: ComputerKind }[]; monitors: MonitorConfig[]; modes: DisplayMode[] }
  ```
  `AgentHealth` ganha `mac?: string | null; api?: number`.
- Produz, em `api.ts`:
  - `class AgentError extends Error { constructor(message: string, readonly status: number | null = null) }`. A `request()` passa o `res.status` em toda resposta que não for ok, 401 inclusive.
  - Novas entradas de `agent`:
    - `setup(c)` → `GET /setup`, 15 s;
    - `putSetup(c, setup)` → `PUT /setup`, 15 s;
    - `importSetup(c, body: LegacyImport)` → `POST /setup/import`, 20 s;
    - `status(c)` → `GET /status`, 15 s;
    - `runMode(c, modeId, origin = 'app')` → `POST /modes/{encodeURIComponent(id)}/apply?origin=…`, 60 s (até ~25 s do modo, mais a fila);
    - `history(c)` → `GET /history`, 8 s;
    - `setAudio(c, device: NamedRef)` → `POST /mode` com `{ audioDeviceId, audioDeviceName }`, 25 s.
- Produz, em `modes.ts` (funções puras, textos exatos):
  - `audioShort(name)`: mesma regex de hoje (`ModesScreen.tsx`).
  - `emptyMode(computerId): Mode`: `{ id: '', name: '', computerId, desk: {}, screens: null, audio: null, steam: null }`.
  - `modeSummary(mode, setup): string`: as partes separadas por `' · '`, ou `'não muda nada'` se não houver nenhuma.
    - Mesa:
      - todos os monitores para o mesmo computador → `mesa → {computador}`;
      - senão, `{modelo} → {computador}` separados por `', '`.
    - Telas: `telas: {nomes juntos por ' + '}`.
    - Som: `som: {audioShort(1ª)}`, mais ` (+n)` se houver outras.
    - Steam: `Steam: abrir` ou `Steam: fechar`.
  - `stepLine(step): string`: `{label}: {message ?? (ok ? 'ok' : skip ? 'pulado' : 'falhou')}`.
  - `originLabel(origin): string`: app → `app`, hotkey → `tecla`, cli → `comando`, box → `caixa`, iphone → `iPhone`, tray → `bandeja`, outro → `outro`.
  - `modeProblem(mode): string | null`:
    - nome vazio → `'Dê um nome ao modo.'`;
    - `screens` com `on` vazio → `'Escolha pelo menos uma tela, ou "Não mexer".'`;
    - nada a mudar → `'Escolha pelo menos uma coisa para o modo mudar.'`.
  - `modeWarnings(mode, setup, selfId, connected: string[]): { monitorId: string; text: string; fix: { computerId: string; label: string } | null }[]`. Só olha os monitores do cadastro conectados ao PC, quando `screens` não é null e o monitor não está em `screens.on`:
    - `desk[id]` ausente → texto `{modelo} fica desligado no PC e continua na entrada atual.`. O `fix` usa o primeiro outro computador com código para o monitor: `Mandar para o {nome}`;
    - `desk[id] === selfId` → texto `{modelo} vai mostrar o PC, mas a tela dele fica desligada neste modo.`, sem `fix`.
- Produz, em `setupEdits.ts` (funções puras `(s: Setup, …) => Setup`, sempre com objetos novos):
  - `upsertMode(s, mode)`: id vazio vai para o fim; senão troca pelo id.
  - `removeMode(s, modeId)`.
  - `setMonitorInput(s, monitorId, computerId, code: number | null)`.
  - `removeMonitor(s, monitorId)`: também tira o monitor do `desk` dos modos.
  - `addComputer(s, kind)`: nome "Mac" ou "Windows", com " 2", " 3" se já existir; id `newId()` de `storage.ts`.
  - `renameComputer(s, id, name)`: nome vazio mantém o antigo.
  - `removeComputer(s, id)`: tira os modos dele, os códigos dele nos monitores e as entradas de `desk` que apontam para ele.
  - `putAudioFirst(s, modeId, device)`: a saída escolhida vira a 1ª da lista, sem repetir id nem nome.

- [ ] **Passo 1: Escrever os tipos, a `AgentError` e as chamadas novas.**
- [ ] **Passo 2: Escrever `modes.ts` e `setupEdits.ts`.**
- [ ] **Passo 3: Conferir** — `cd app; npx tsc --noEmit` → sem erros.
- [ ] **Passo 4: Commit** — `git commit -m "App: tipos e chamadas da API v2"`.

---

### Tarefa 10: App — store novo (cadastro no PC, migração) e tela Início

**Arquivos:**
- Modificar: `app/src/storage.ts`, `app/src/store.tsx` (reescrito), `app/src/api.ts` (tira as chamadas v1 que ficarem sem uso), `app/src/components/AudioPicker.tsx`, `app/App.tsx`, `app/src/screens/SettingsScreen.tsx`, `app/src/screens/ComputersScreen.tsx`
- Criar: `app/src/screens/HomeScreen.tsx`
- Apagar: `app/src/screens/SwitchScreen.tsx`, `app/src/screens/ModesScreen.tsx` (refeito na Tarefa 11), `app/src/screens/MonitorsScreen.tsx` (refeito na Tarefa 12)

**Interfaces:**
- Consome: Tarefa 9 inteira; `findAgent`, `probeHealth`, `parsePairingLink`, componentes de `ui.tsx`.
- Produz, em `storage.ts`. A chave do AsyncStorage continua `switchmonitor/state/v1`; o campo `version` separa os formatos:
  ```ts
  export interface LegacyState { computers: Computer[]; monitors: MonitorConfig[]; modes: DisplayMode[] }
  export interface PersistedState { version: 2; agents: Computer[]; legacy: LegacyState | null }
  export function defaultState(): PersistedState;          // { version: 2, agents: [], legacy: null }
  export async function loadState(): Promise<PersistedState>;
  export async function saveState(state: PersistedState): Promise<void>;
  ```
  - O `PersistedState` antigo de `types.ts` vira `LegacyStateV1` (`version: 1`).
  - `loadState` converte o v1:
    - `agents` = os computadores com `agentUrl`;
    - `legacy` = `{ computers, monitors, modes ?? [] }` quando houver monitores, modos ou destino sem agente; senão `null`.
  - O histórico local é descartado: agora o histórico vem do PC.
- Produz, em `store.tsx`:
  ```ts
  export type AgentLink = 'checking' | 'online' | 'searching' | 'offline' | 'outdated';
  export interface AgentView {
    agent: Computer;               // pareamento: id local, endereço, token, agentId
    link: AgentLink;
    error: string | null;          // pt-BR, pronto para mostrar
    setup: Setup | null;           // último cadastro lido; fica na tela se o PC sumir
    status: AgentStatus | null;
  }
  interface Store {
    ready: boolean;
    views: AgentView[];
    refreshing: boolean;
    refresh: () => Promise<void>;
    applying: { agentLocalId: string; modeId: string } | null;
    lastResult: { agentLocalId: string; result: ModeRunResult } | null;
    applyMode: (agentLocalId: string, modeId: string) => Promise<void>;
    editSetup: (agentLocalId: string, change: (s: Setup) => Setup) => Promise<{ ok: boolean; message: string | null }>;
    loadHistory: (agentLocalId: string) => Promise<ModeRunResult[]>;
    audioPrompt: { agentLocalId: string; modeId: string; error: string } | null;
    dismissAudioPrompt: () => void;
    listAudio: (agentLocalId: string) => Promise<AgentAudioDevice[]>;
    chooseAudio: (agentLocalId: string, device: NamedRef, modeId: string | null) => Promise<{ ok: boolean; message: string }>;
    restartComputer: (agentLocalId: string) => Promise<{ ok: boolean; message: string }>;
    pairComputer: (info: PairingInfo) => Promise<PairResult>;
    forgetAgent: (agentLocalId: string) => void;
    resetAll: () => void;
  }
  ```

O que o store faz:
- **Busca do agente:** `relocate` e `callAgent` continuam como hoje. Isso inclui o `/health` antes de cada chamada, a busca na rede quando o IP muda e a espera entre buscas. O `link` vem daí:
  - erro com busca em andamento → `searching`;
  - erro sem busca → `offline`;
  - sem erro → `online`.
- **Carregar um agente**, nesta ordem:
  1. `/health`. Sem `api` ou com `api < 2` → `outdated`, com o erro `O SwitchMonitor do PC está desatualizado (v{version}). Feche o launcher, atualize e abra de novo.`. Também aprende `agentId` e `hostname` do `/health` quando o pareamento não tem.
  2. `GET /setup`. Se `!initialized`, chama `importSetup`:
     - `selfLocalId` é o id local do pareamento;
     - o corpo vem do `legacy`, com os computadores reduzidos a `{ id, name, kind }`, ou vazio;
     - um `AgentError` 409 → relê `GET /setup`.

     Com o cadastro lido ou importado, `legacy` vira `null` e é salvo.
  3. `GET /status`.
- **`refresh()`:** carrega todos os agentes em paralelo.
- **Leitura periódica:** a cada 15 s (`STATUS_POLL_MS = 15000`), com `AppState` ativo e sem modo aplicando, só `GET /status`. Voltar para o app (`AppState` ativo) chama `refresh()`.
- **`applyMode`:**
  1. Ignora o pedido se já há um modo aplicando.
  2. Chama `runMode(…, 'app')` e guarda `lastResult`.
  3. Se houver passo `audio` com `fail`, abre o `audioPrompt` com a mensagem do passo.
  4. Um erro de conexão vira um `lastResult` com `ok: false`, `error` = mensagem e `steps: []`.
  5. Relê o `/status` na hora e de novo 4 s depois: a leitura DDC de uma tela que acabou de ligar demora.
- **`editSetup`:**
  1. Aplica `change` ao `setup` mais recente e chama `putSetup`.
  2. Num 409, relê `GET /setup`, reaplica `change` e tenta mais uma vez.
  3. Deu certo → guarda o `setup` da resposta e relê o `/status`.
  4. Falhou → `{ ok: false, message }`.
- **`chooseAudio`:**
  1. `setAudio`.
  2. Com `modeId`, `editSetup(s => putAudioFirst(s, modeId, escolhida))`.
  3. Troca o passo de som que falhou no `lastResult` por um `ok` e fecha o `audioPrompt`.
  4. Mensagem: `Som saindo por {audioShort(nome)}.`.
- **`pairComputer`:**
  1. Valida o token com `agent.audio(probe)`, uma rota v1 autenticada e rápida.
  2. Grava o pareamento em `agents`: atualiza se o `agentId` ou a URL já existem, senão acrescenta.
  3. `refresh()`, com as mesmas mensagens de hoje.

  O app não cria mais o destino "Mac": quem cria é o PC.
- **`forgetAgent`:** tira só o pareamento. O cadastro fica no PC.
- **`resetAll`:** volta ao `defaultState()`.

Tela **Início** (`HomeScreen.tsx`):
- **Cabeçalho:** título "SwitchMonitor" e o texto "Escolha como usar as telas agora.".
- **Sem pareamento:** o cartão "Vamos começar" de hoje.
- **Agente `outdated`:** cartão vermelho com o `error`.
- **PC sem resposta** (`offline`), com ou sem cadastro na tela: cartão `Sem resposta de {nome}` com o texto "Ele pode estar desligado ou fora da rede. Para ligar, use o botão do gabinete e espere o Windows entrar. Os modos, inclusive os do Mac, precisam do PC ligado." e o botão "Tentar de novo". É a versão da fase 1 do "PC desligado" da spec: o app não distingue desligado de fora da rede, e ligar pela rede só chega na fase 3.
- **Grupos:** um por computador de `setup.computers` que tenha modos, na ordem do cadastro.
  - Cabeçalho: nome e tipo (`Windows`/`macOS`).
  - No computador deste PC (`id === agent.agentId`), o estado com `Dot`: "ligado" (ok), "procurando…" (warn), "sem resposta" (danger), "conectando…" (muted).
  - O desenho da spec: Parte 1, seção App, "Tela de modos".
- **Botões de modo:** grade de 2 colunas.
  - Mostram o nome e, embaixo, "Aplicando…", "Ativo agora" ou o `modeSummary`.
  - O LED fica aceso se o id está em `status.activeModes`.
  - Ficam desabilitados com modo aplicando ou com `link !== 'online'`.
  - `accessibilityLabel`: `Aplicar o modo {nome}`.
- **Sem modos**, com cadastro lido: "Nenhum modo ainda. Crie em Configurações → Modos."
- **Resultado com falha** (`lastResult` com `ok: false`):
  - bloqueado → título "PC bloqueado" e o `error`;
  - senão → título `Não deu tudo certo em "{modeName}"`, com o `error` (se houver) e uma linha `stepLine` por passo `fail` ou `skip`.

  Se o PC estava bloqueado ou um passo `screens` falhou, aparece também o cartão "Telas não voltam?", com o texto atual e o `RestartPc`.
- **Monitores:** uma linha por monitor do cadastro, com a leitura de `status.monitors`:
  - código conhecido → `Mostrando {computador} ({inputLabel})`;
  - código desconhecido → `Entrada {inputLabel} (sem computador associado)`;
  - sem leitura → "Desligado no PC ou sem leitura agora".
- **Atualizar:** puxar a tela para baixo chama `refresh()`.

Telas que mudam junto:
- **`App.tsx`:** a aba `switch` passa a se chamar "Início" e mostra a `HomeScreen`.
- **`AudioPicker`:** passa a usar `audioPrompt.agentLocalId`, o modo vindo de `views[…].setup` e `chooseAudio(agentLocalId, …)`.
- **Configurações:** fica só "Avançado" até as Tarefas 11 e 12. O texto muda para "Apaga os pareamentos deste celular. Os modos e monitores continuam guardados no PC."
- **Computadores:** só a lista de pareados por enquanto. Cada um mostra:
  - o estado, pelo `link` e pelo `error`;
  - o botão "Esquecer" (`forgetAgent`);
  - o `RestartPc`.

- [ ] **Passo 1: `storage.ts` v2 e `store.tsx` novo.**
- [ ] **Passo 2: `HomeScreen.tsx`, `App.tsx`, `AudioPicker`, Configurações e Computadores; apagar as três telas antigas.**
- [ ] **Passo 3: Conferir tipos** — `cd app; npx tsc --noEmit` → sem erros.
- [ ] **Passo 4: Conferir na versão web com o agente de teste da Tarefa 8, testando a migração**

Prepare o agente de teste. Pare-o, apague `setup.json*`, `history.json` e `importado-do-celular.json` em `$HOME\.switchmonitor-teste` e suba-o de novo.

Abra a versão web do worktree com `preview_start` `app-web`. A sessão tem que estar no worktree: o `.claude/launch.json` e o `scripts\app-web.cmd` estão no git, e o script sobe o `app/` da pasta onde está. O launcher do usuário ocupa a 8081, então o navegador embutido passa outra porta pela variável `PORT`. Confira que a aba se chama "Início" (no app antigo é "Trocar"). Com `javascript_tool`, grave um cadastro v1 parecido com o do usuário e recarregue a página. Os valores marcados vêm do `agent.json` de teste e de `GET /status`:

```js
localStorage.setItem('switchmonitor/state/v1', JSON.stringify({ version: 1,
  computers: [{ id: 'a1', name: 'PC (teste)', kind: 'windows', agentUrl: 'http://localhost:7481', token: '<token>', agentId: '<id>' },
              { id: 'm1', name: 'Mac mini', kind: 'mac', agentUrl: '', token: '' }],
  monitors: [{ id: '<id do AW2518HF>', model: 'AW2518HF', supportedInputs: [15, 17, 18], inputs: { a1: 15, m1: 17 } }],
  modes: [{ id: 'x1', name: 'Só a TV', computerId: 'a1', displays: [{ id: '<id da TV>', name: 'LG TV' }], primaryId: null, audio: null }],
  history: [] }));
location.reload();
```

Expected:
- `GET /setup` no 7481 → `initialized: true`, com os modos "Só a TV", "Tudo no PC (teste)" e "Tudo no Mac mini";
- `importado-do-celular.json` existe na pasta de teste;
- no `localStorage`, `version: 2` e `legacy: null`;
- a tela Início mostra os grupos "PC (teste)" (com "ligado") e "Mac mini", com os modos;
- recarregar a página não importa de novo.

Não toque nos modos: aplicar mexe nas telas.

- [ ] **Passo 5: Commit** — `git commit -m "App: modos vem do PC e tela Inicio"`.

---

### Tarefa 11: App — editor de modos

**Arquivos:**
- Criar: `app/src/screens/ModesScreen.tsx` (`ModesSection` e `ModeEditor`)
- Modificar: `app/src/screens/SettingsScreen.tsx` (volta o segmento "Modos")

**Interfaces:**
- Consome: `useStore().views/editSetup`, `modes.ts` (`emptyMode`, `modeSummary`, `modeProblem`, `modeWarnings`, `audioShort`), `setupEdits.ts` (`upsertMode`, `removeMode`).
- Produz: `ModesSection()`, usada em Configurações → Modos, com um bloco por agente pareado.

**Lista** (`ModesSection`):
- Texto de abertura: "Um modo deixa tudo pronto num toque: para onde vão os monitores da mesa, quais telas do PC ficam ligadas, por onde sai o som e se o Steam abre."
- Um cartão por modo, com:
  - nome e o selo "Ativo" (se o id está em `status.activeModes`);
  - `modeSummary` e o nome do computador;
  - botões "Editar" e "Remover".
- "Remover" pede confirmação na hora: `Remover o modo "{nome}"? Atalhos e botões que usam o id "{id}" param de funcionar.`, com os botões "Cancelar" e "Remover".
- Botão "Novo modo" → `emptyMode(agent.agentId)`.

**Editor** (`ModeEditor`), com os campos nesta ordem:
1. Campo "Nome do modo", com o exemplo "Ex.: Jogar na TV".
2. "De qual computador é o modo": um chip por computador do cadastro.
3. "Monitores da mesa", com a ajuda "Para qual computador cada monitor vai.". Para cada monitor do cadastro, o modelo e os chips "Não mexer" e um por computador com código não nulo para ele.
4. "Telas do PC": chips "Não mexer" e "Escolher telas".
   - Ao escolher, aparecem chips das telas de `status.displays` e das já salvas que não estão conectadas. Estas ficam marcadas `{nome} (não conectada)`.
   - Com 2 ou mais telas, aparece "Tela principal".
   - Ajuda: "As telas escolhidas ficam ligadas no Windows; as outras desligam."
5. "Som do PC": chip "Não mexer", ou a lista em ordem.
   - Cada linha: `{n}. {audioShort(nome)}`, com os botões "Subir" (a partir da 2ª) e "Tirar".
   - Depois, "Adicionar:" com chips das saídas de `status.audio` que não estão na lista. As desconectadas ficam marcadas `{nome} (desconectada)`.
   - Ajuda: "O PC usa a primeira saída da lista que estiver disponível."
6. "Steam Big Picture": chips "Não mexer", "Abrir", "Fechar".
7. Avisos de `modeWarnings`, em amarelo. Quando o aviso tem `fix`, aparece um botão com o rótulo dele, que põe `desk[monitorId] = fix.computerId`.
8. Botões "Cancelar" e "Salvar".
   - "Salvar" fica desabilitado enquanto `modeProblem` devolve texto; o texto aparece acima.
   - Ao salvar: `editSetup(id, s => upsertMode(s, modo com nome aparado))`. Se der erro, a mensagem aparece em vermelho e o editor continua aberto.

- [ ] **Passo 1: Escrever `ModesScreen.tsx` e religar "Modos" em Configurações.**
- [ ] **Passo 2: Conferir tipos** — `cd app; npx tsc --noEmit` → sem erros.
- [ ] **Passo 3: Conferir na versão web** (agente de teste; só grava o cadastro, sem aplicar)
  1. Crie "Teste": Telas = só a TV e o AW2518HF em "Não mexer".
     - Aparece o aviso "AW2518HF fica desligado no PC e continua na entrada atual." com o botão "Mandar para o Mac mini". Use o botão.
     - Salve. Em `GET /setup` aparece o modo com o id `teste` e `desk` com o AW2518HF indo para o Mac.
  2. Renomeie para "Teste 2". O id continua `teste`.
  3. Remova o modo.
- [ ] **Passo 4: Commit** — `git commit -m "App: editor de modos no PC"`.

---

### Tarefa 12: App — Monitores, Histórico e computadores do cadastro

**Arquivos:**
- Criar: `app/src/screens/MonitorsScreen.tsx` (`MonitorsSection`)
- Modificar: `app/src/screens/SettingsScreen.tsx` (segmentos "Monitores", "Modos", "Histórico", "Avançado", nessa ordem), `app/src/screens/ComputersScreen.tsx`

**Interfaces:**
- Consome: `useStore().views/refresh/refreshing/editSetup/loadHistory`, `setupEdits.ts` (`setMonitorInput`, `removeMonitor`, `addComputer`, `renameComputer`, `removeComputer`), `modes.ts` (`stepLine`, `originLabel`), `inputs.ts`.
- Produz: `MonitorsSection()` e a seção de histórico em `SettingsScreen.tsx`.

**Monitores:**
- Texto de abertura: "O PC descobre os monitores sozinho. Só mexa aqui se um monitor for para a entrada errada."
- Botão "Buscar monitores de novo" → `refresh()`. O `GET /setup` já acrescenta os monitores novos.
- Um cartão por monitor do cadastro, com:
  - o modelo;
  - a linha `{connection} · entrada atual {inputLabel}`, vinda de `status.monitors`, ou "Desligado no PC ou sem leitura agora";
  - para cada computador, `Entrada do {nome}` com chips das entradas suportadas (ou `DEFAULT_INPUTS`). Tocar no chip marcado o desmarca (`null`). Grava com `editSetup(setMonitorInput)`;
  - o botão "Esquecer monitor" (`removeMonitor`).

**Histórico:**
- Usa `loadHistory` para cada agente ao abrir a seção.
- Cartão por entrada:
  - `Dot` verde ou vermelho;
  - título `{modeName} · {originLabel(origin)}`;
  - a hora no formato `formatWhen` de hoje, a partir de `Date.parse(at)`;
  - uma `stepLine` por passo `fail` ou `skip`, ou "Tudo certo.".
- Sem entradas: "Nenhum modo aplicado ainda."
- Não há botão de limpar: o PC guarda as 50 mais recentes.

**Computadores**, nova seção "Computadores do cadastro" (por agente):
- Texto: "Para onde os monitores da mesa podem ir. O Mac não precisa de launcher."
- Um cartão por computador do cadastro. O deste PC traz a marca "Este PC" e não tem "Remover".
- "Renomear" funciona como o campo de hoje e grava com `editSetup(renameComputer)`.
- "Remover" pede a confirmação `Remover {nome}? Os modos dele também saem.` (`removeComputer`).
- Chips "+ Mac" e "+ Windows" → `addComputer`.

- [ ] **Passo 1: Escrever `MonitorsScreen.tsx`, o histórico e a seção de computadores.**
- [ ] **Passo 2: Conferir tipos** — `cd app; npx tsc --noEmit` → sem erros.
- [ ] **Passo 3: Conferir na versão web** (agente de teste)
  1. Troque o código do Mac no AW2518HF para HDMI 2 e confira em `GET /setup`. Depois volte para HDMI 1.
  2. Acrescente "Mac 2" e confira que os monitores ganham um código sugerido para ele no próximo `GET /setup`. Depois remova "Mac 2".
  3. O histórico mostra a entrada "Teste de som · comando" da Tarefa 8.
- [ ] **Passo 4: Commit** — `git commit -m "App: monitores, historico e computadores no PC"`.

---

### Tarefa 13: Conferência final, docs, versão e teste no hardware com o usuário

**Arquivos:**
- Modificar: `app/app.json` (`"version": "0.3.0"`), `app/README.md`, `README.md`, `CLAUDE.md`, `docs/descobertas.md`

- [ ] **Passo 1: Tudo verde** — `dotnet test agent/tests/SwitchMonitor.Agent.Tests` → PASS; `cd app; npx tsc --noEmit` → sem erros.

- [ ] **Passo 2: Docs e versão**
  - `app/README.md`:
    - as abas: Início, Computadores, Configurações;
    - o cadastro fica no PC;
    - a migração automática na primeira conexão;
    - o arquivo `importado-do-celular.json` como cópia de segurança.
  - `README.md`: na lista de estado, "✅ Modos guardados e aplicados pelo PC (v0.5.0)".
  - `CLAUDE.md`, seção Comandos:
    - o comando dos testes;
    - `setup.json` e `history.json` ao lado do `agent.json`;
    - o agente de teste com `SWITCHMONITOR_CONFIG` na porta 7481.
  - `app/app.json`: versão 0.3.0.

  Commit: `git commit -m "v0.5.0: docs e versao do app"`.

- [ ] **Passo 3: Parar o agente de teste** pelo id do processo anotado na Tarefa 8 (só ele, que foi você quem subiu). Depois apague `$HOME\.switchmonitor-teste`.

- [ ] **Passo 4: Pedir autorização ao usuário, numa mensagem só**

Explique que, para testar no iPhone e nas telas, é preciso:
1. que ele feche o launcher atual;
2. abrir o launcher compilado no worktree, que serve ao iPhone o app novo e migra o cadastro do celular para o PC;
3. aplicar "Mesa", "Jogar na TV" e "Trabalho", o que troca as telas e abre o Steam.

Termine com a pergunta pedindo o sim. Sem resposta, pare aqui: o resto depende dele.

- [ ] **Passo 5: Com o sim**
  1. `dotnet build agent/windows` no worktree.
  2. Abra `agent\windows\bin\Debug\net10.0-windows\SwitchMonitor.Agent.exe` do worktree pelo Terminal do usuário (`run_in_terminal`), não por um shell do Claude. Como o `appDir` do `agent.json` é `null`, o Expo serve o `app/` do worktree.
  3. Peça ao usuário para reabrir o app no iPhone.
  4. Confira:
     - `GET /setup` no 7480 → `initialized: true`, com os modos antigos dele, mais "Tudo no …";
     - `%USERPROFILE%\.switchmonitor\importado-do-celular.json` existe.

- [ ] **Passo 6: Testes no hardware, com o usuário olhando**

Aplique pelo iPhone, nesta ordem, os modos que ele tiver (os nomes são os dele): "Mesa", "Jogar na TV", "Trabalho" e "Tudo no PC". Em cada um, confira:
- as telas e o som;
- o Steam (no "Jogar na TV");
- o cartão de resultado;
- o modo aceso depois de ~5 s;
- o histórico com a origem "app".

Opcionais, se ele topar:
- **PC bloqueado:** ele aperta Win+L e aplica um modo pelo iPhone. O esperado é o cartão "PC bloqueado" e nada mudar. Depois ele desbloqueia.
- **TV em espera** (teste 5 da spec): ele desliga a TV pelo controle e aplica "Jogar na TV". Anote o que o Windows enxerga (`GET /status`) e o que o modo devolve. Depois ele liga a TV e aplica "Mesa".

- [ ] **Passo 7: Registrar** em `docs/descobertas.md` (data, o que foi testado, resultado, tempos), no worktree. Commit: `git commit -m "Descobertas: modos aplicados pelo PC"`.

- [ ] **Passo 8: Fechar o branch** com superpowers:finishing-a-development-branch.
  - Juntar na main só com o sim do usuário.
  - Depois de juntar, recompile na pasta principal e volte a abrir o launcher de lá (o atalho e o início automático apontam para lá).
