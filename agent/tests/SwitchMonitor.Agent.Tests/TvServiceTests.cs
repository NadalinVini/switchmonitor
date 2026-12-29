using Microsoft.Extensions.Logging;

namespace SwitchMonitor.Agent.Tests;

/// <summary>Uma TV de mentira, com relógio próprio: nada vai para a rede e nada espera de verdade.</summary>
sealed class FakeTv : ITvLink, ITvFinder, IWakeOnLan, ITvClock, ITvDisplays, ITvSession
{
    public readonly List<string> Calls = [];
    public string Address = "192.168.1.20", Key = "CHAVE";
    /// <summary>Estado em cada conexão, pelo tempo passado; "" = não conecta (ou fica muda).</summary>
    public Func<double, string?> State = _ => "Active";
    public string? App = "com.webos.app.hdmi2";
    /// <summary>Quantos comandos de entrada a TV aceita sem obedecer.</summary>
    public int IgnoreInputs;
    public bool Refuses, Unanswered;
    /// <summary>Busca que não termina enquanto não for liberada.</summary>
    public TaskCompletionSource? HoldSearch;
    /// <summary>Quantas conexões falham antes de dar certo.</summary>
    public int DropConnections;
    public List<TvDevice> Found = [];
    public List<DisplayDto> Displays = [new("TV", "LG TV", "GSM", "HDMI", true, false, 2)];
    public Exception? DisplaysError;
    public int Connections;
    public Action? OnSearch;
    readonly DateTimeOffset _start = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);

    public DateTimeOffset Now { get; private set; } = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);
    public double Elapsed => (Now - _start).TotalSeconds;
    public Task DelayAsync(TimeSpan delay) { Now += delay; return Task.CompletedTask; }

    public Task<ITvSession?> ConnectAsync(string address, string? clientKey, TimeSpan timeout)
    {
        Connections++;
        if (Refuses) throw new TvRefusedException("403");
        if (Unanswered) throw new TvUnansweredException("ninguém");
        if (DropConnections-- > 0) return Task.FromResult<ITvSession?>(null);
        return Task.FromResult<ITvSession?>(address == Address && State(Elapsed) != "" ? this : null);
    }
    public async Task<IReadOnlyList<TvDevice>> SearchAsync() { OnSearch?.Invoke(); if (HoldSearch is { } hold) await hold.Task; return Found; }
    public Task SendAsync(string[] macs) { Calls.Add("wol"); return Task.CompletedTask; }
    public Task<IReadOnlyList<DisplayDto>> ListAsync() => DisplaysError is { } e
        ? Task.FromException<IReadOnlyList<DisplayDto>>(e) : Task.FromResult<IReadOnlyList<DisplayDto>>(Displays);

    public string ClientKey => Key;
    public Task<string?> PowerStateAsync() => Task.FromResult(State(Elapsed));
    public Task<string?> ForegroundAppAsync() => Task.FromResult(App);
    public Task SetInputAsync(int hdmi)
    {
        Calls.Add($"input:{hdmi}");
        if (IgnoreInputs-- <= 0) App = $"com.webos.app.hdmi{hdmi}";
        return Task.CompletedTask;
    }
    public Task TurnOffAsync() { Calls.Add("off"); return Task.CompletedTask; }
    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

sealed class ListLogger<T> : ILogger<T>
{
    public readonly List<string> Lines = [];
    public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
    public bool IsEnabled(LogLevel level) => true;
    public void Log<TState>(LogLevel level, EventId id, TState state, Exception? ex, Func<TState, Exception?, string> text) =>
        Lines.Add(text(state, ex) + ex);
}

public sealed class TvServiceTests : IDisposable
{
    static readonly SavedTv Saved = new("uuid:tv-1", "ACME TV", "192.168.1.20", ["AA:BB:CC:DD:EE:FF"], "CHAVE", DetectedInput: 2, ManualInput: null, DisplayId: null);
    static readonly TvDevice Device = new("uuid:tv-1", "ACME TV", "192.168.1.20", ["AA:BB:CC:DD:EE:FF"]);
    const string Refused = "A TV não aceita mais esta conexão. Conecte de novo em Ajustes → TV.";

    readonly string _dir = Directory.CreateTempSubdirectory("sm-tv-").FullName;
    readonly ListLogger<TvService> _log = new();
    readonly FakeTv _tv = new();
    readonly TvStore _store;
    readonly TvService _service;

    public TvServiceTests()
    {
        _store = NewStore();
        _service = new TvService(_store, _tv, _tv, _tv, _tv, _tv, _log);
    }
    public void Dispose() => Directory.Delete(_dir, recursive: true);
    TvStore NewStore() => new(_dir, NullLogger<TvStore>.Instance);

    // ---- ligar ----

    [Fact]
    public async Task On_AlreadyAwake_OnlySwitchesInput()
    {
        _store.Save(Saved);
        _tv.App = "youtube";
        Assert.Equal(new TvResult(StepStatus.Ok, null, "TV"), await _service.RunAsync(TvAction.On));
        Assert.Equal(["input:2"], _tv.Calls);
    }

    [Fact]
    public async Task On_AnswersWhileInStandby_WakesFirst()
    {
        _store.Save(Saved);
        _tv.State = s => s < 2 ? "Suspend" : "Active";
        Assert.Equal(StepStatus.Ok, (await _service.RunAsync(TvAction.On)).Status);
        Assert.Equal(["wol", "input:2"], _tv.Calls);
    }

    [Fact]
    public async Task On_WakesAfterAWhile()
    {
        _store.Save(Saved);
        _tv.State = s => s < 6 ? "" : "Active";
        Assert.Equal(StepStatus.Ok, (await _service.RunAsync(TvAction.On)).Status);
        Assert.Equal(["wol", "wol", "input:2"], _tv.Calls);   // aos 0 s e aos 3 s
    }

    [Fact]
    public async Task On_NeverAnswers_GivesUpAfter20Seconds()
    {
        _store.Save(Saved);
        _tv.State = _ => "";
        var r = await _service.RunAsync(TvAction.On);
        Assert.Equal((StepStatus.Fail, "A TV não respondeu. Confira se ela está na tomada e se a opção de ligar pela rede está ativada."), (r.Status, r.Message));
        Assert.InRange(_tv.Elapsed, 20, 23);
        Assert.DoesNotContain("input:2", _tv.Calls);
    }

    [Fact]
    public async Task On_AddressChanged_FindsItById()
    {
        _store.Save(Saved);
        _tv.Address = "192.168.1.30";
        _tv.Found = [Device with { Id = "uuid:outra", Address = "192.168.1.40" }, Device with { Address = "192.168.1.30" }];
        Assert.Equal(StepStatus.Ok, (await _service.RunAsync(TvAction.On)).Status);
        Assert.Equal("192.168.1.30", NewStore().Current!.Address);
    }

    [Fact]
    public async Task On_SlowSearch_DoesNotHoldTheWakeUp()   // a TV acorda enquanto a busca ainda roda
    {
        _store.Save(Saved);
        _tv.HoldSearch = new();
        _tv.State = s => s < 9 ? "" : "Active";
        Assert.Equal(StepStatus.Ok, (await _service.RunAsync(TvAction.On).WaitAsync(TimeSpan.FromSeconds(5))).Status);
        Assert.Equal(["wol", "wol", "wol", "input:2"], _tv.Calls);
        Assert.InRange(_tv.Elapsed, 9, 10);
    }

    [Fact]
    public async Task KeyRefused_IsRemembered_AndTheTvIsLeftAlone()   // cada tentativa poderia abrir um pedido na tela dela
    {
        _store.Save(Saved with { ManualInput = 3 });
        _tv.Refuses = true;
        Assert.True((await _service.StatusAsync()).NeedsPairing);
        Assert.Equal(1, _tv.Connections);
        Assert.True((await _service.StatusAsync()).NeedsPairing);
        Assert.Equal(Refused, (await _service.RunAsync(TvAction.On)).Message);
        Assert.Equal(Refused, (await _service.RunAsync(TvAction.Off)).Message);
        Assert.Equal(1, _tv.Connections);
        Assert.True(NewStore().Current!.KeyRefused);

        (_tv.Refuses, _tv.Found) = (false, [Device]);
        await _service.SearchAsync();
        var status = (await _service.PairAsync("uuid:tv-1")).Status!;
        Assert.False(status.NeedsPairing);
        Assert.Equal(3, status.Input);   // a entrada escolhida à mão continua
    }

    [Fact]
    public async Task On_KeyRefused_FailsAtOnce()
    {
        _store.Save(Saved);
        _tv.Refuses = true;
        var r = await _service.RunAsync(TvAction.On);
        Assert.Equal((StepStatus.Fail, Refused), (r.Status, r.Message));
        Assert.Equal(1, _tv.Connections);
    }

    [Fact]
    public async Task On_NoInputKnown_TouchesNothing()
    {
        _store.Save(Saved with { DetectedInput = null });
        _tv.Displays = [];
        var r = await _service.RunAsync(TvAction.On);
        Assert.Equal((StepStatus.Fail, "Escolha em Ajustes → TV em qual HDMI o PC está."), (r.Status, r.Message));
        Assert.Empty(_tv.Calls);
        Assert.Equal(0, _tv.Connections);
    }

    [Fact]
    public async Task On_InputIgnoredOnce_SendsAgain()
    {
        _store.Save(Saved);
        (_tv.App, _tv.IgnoreInputs) = ("youtube", 1);
        var r = await _service.RunAsync(TvAction.On);
        Assert.Equal((StepStatus.Ok, null), (r.Status, r.Message));
        Assert.Equal(["input:2", "input:2"], _tv.Calls);
    }

    [Fact]
    public async Task On_InputNotConfirmed_SaysSo()
    {
        _store.Save(Saved);
        (_tv.App, _tv.IgnoreInputs) = ("youtube", 99);
        var r = await _service.RunAsync(TvAction.On);
        Assert.Equal((StepStatus.Ok, "a TV não confirmou a troca de entrada"), (r.Status, r.Message));
        Assert.Equal(2, _tv.Calls.Count);
    }

    [Fact]
    public async Task On_ManualInputWins()
    {
        _store.Save(Saved with { ManualInput = 3 });
        await _service.RunAsync(TvAction.On);
        Assert.Equal(["input:3"], _tv.Calls);
    }

    [Fact]
    public async Task On_RemembersTheScreenWhenWindowsDoesNotSeeItYet()
    {
        _store.Save(Saved with { DisplayId = "TV" });
        _tv.Displays = [];
        Assert.Equal("TV", (await _service.RunAsync(TvAction.On)).DisplayId);
        _tv.DisplaysError = new DisplayUnavailableException("sem telas", null);
        Assert.Equal(StepStatus.Ok, (await _service.RunAsync(TvAction.On)).Status);
    }

    // ---- desligar ----

    [Fact]
    public async Task Off_ShowingPc_TurnsOff()
    {
        _store.Save(Saved);
        Assert.Equal((StepStatus.Ok, null), await Off());
        Assert.Equal(["off"], _tv.Calls);
    }

    [Theory]
    [InlineData("com.webos.app.hdmi1", "a TV está em uso em outra entrada")]
    [InlineData("youtube.leanback.v4", "a TV está em uso em outra entrada")]
    [InlineData(null, "não deu para saber o que a TV está mostrando")]
    [InlineData("", "não deu para saber o que a TV está mostrando")]
    public async Task Off_NotShowingPc_LeavesItOn(string? app, string message)
    {
        _store.Save(Saved);
        _tv.App = app;
        Assert.Equal((StepStatus.Skip, message), await Off());
        Assert.Empty(_tv.Calls);
    }

    [Theory]
    [InlineData("Suspend", "já estava desligada")]
    [InlineData("", "não respondeu; deve estar desligada")]
    public async Task Off_AlreadyOff_IsFine(string state, string message)
    {
        _store.Save(Saved);
        _tv.State = _ => state;
        Assert.Equal((StepStatus.Ok, message), await Off());
        Assert.Empty(_tv.Calls);
    }

    [Fact]
    public async Task Off_OneFailedConnection_TriesAgain()
    {
        _store.Save(Saved);
        _tv.DropConnections = 1;
        Assert.Equal((StepStatus.Ok, null), await Off());
        Assert.Equal(["off"], _tv.Calls);
    }

    [Fact]
    public async Task Off_AddressChanged_FindsItById()
    {
        _store.Save(Saved);
        _tv.Address = "192.168.1.30";
        _tv.Found = [Device with { Address = "192.168.1.30" }];
        Assert.Equal((StepStatus.Ok, null), await Off());
        Assert.Equal(["off"], _tv.Calls);
    }

    [Fact]
    public async Task Off_NoInputKnown_LeavesItOn()
    {
        _store.Save(Saved with { DetectedInput = null });
        _tv.Displays = [];
        Assert.Equal(StepStatus.Skip, (await Off()).Status);
        Assert.Empty(_tv.Calls);
    }

    async Task<(string Status, string? Message)> Off() => await _service.RunAsync(TvAction.Off) is var r ? (r.Status, r.Message) : default;

    [Theory]
    [InlineData(TvAction.On)]
    [InlineData(TvAction.Off)]
    public async Task NotPaired_Fails(string action)
    {
        var r = await _service.RunAsync(action);
        Assert.Equal((StepStatus.Fail, "Nenhuma TV conectada. Conecte em Ajustes → TV."), (r.Status, r.Message));
    }

    // ---- conectar ----

    [Fact]
    public async Task Pair_Accepted_SavesKeyInputAndScreen()
    {
        _tv.Found = [Device];
        await _service.SearchAsync();
        var (status, error) = await _service.PairAsync("uuid:tv-1");
        Assert.Null(error);
        Assert.Equal(new TvStatus(true, "ACME TV", 2, 2, true, false, Id: "uuid:tv-1", DisplayId: "TV"), status);
        var saved = NewStore().Current!;
        Assert.Equal(("CHAVE", 2, "TV"), (saved.ClientKey, saved.DetectedInput, saved.DisplayId));
    }

    [Fact]
    public async Task Pair_RefusedOrIgnored_SavesNothing()
    {
        _tv.Found = [Device];
        await _service.SearchAsync();
        _tv.Refuses = true;
        Assert.Equal("A TV recusou a conexão.", (await _service.PairAsync("uuid:tv-1")).Error);
        (_tv.Refuses, _tv.Unanswered) = (false, true);
        Assert.Equal("Ninguém aceitou o pedido na TV a tempo.", (await _service.PairAsync("uuid:tv-1")).Error);
        Assert.Null(NewStore().Current);
    }

    [Fact]
    public async Task Pair_TvInStandby_SaysToTurnItOn()   // ela aparece na busca, mas não mostra o pedido
    {
        _tv.Found = [Device];
        await _service.SearchAsync();
        _tv.State = _ => "";
        Assert.Equal("A TV não mostrou o pedido. Ligue-a com o controle e tente de novo.", (await _service.PairAsync("uuid:tv-1")).Error);
        Assert.Null(NewStore().Current);
    }

    [Fact]
    public async Task Pair_UnknownId_DoesNotConnect()
    {
        Assert.Equal("Procure a TV de novo.", (await _service.PairAsync("uuid:tv-1")).Error);
        Assert.Equal(0, _tv.Connections);
    }

    [Fact]
    public async Task Status_SetInput_AndForget()
    {
        Assert.Equal(new TvStatus(false, null, null, null, null, false), await _service.StatusAsync());
        Assert.Null(_service.SetInput(3));
        _store.Save(Saved);
        Assert.Equal(3, _service.SetInput(3)!.Input);
        Assert.Equal(2, _service.SetInput(null)!.Input);
        _tv.State = _ => "";
        Assert.False((await _service.StatusAsync()).Reachable);
        _service.Forget();
        Assert.Null(NewStore().Current);
    }

    [Fact]
    public async Task ForgottenDuringAMode_DoesNotComeBack()
    {
        _store.Save(Saved);
        _tv.Address = "192.168.1.30";
        _tv.Found = [Device with { Address = "192.168.1.30" }];
        _tv.OnSearch = () => _service.Forget();   // bem no meio: a busca vai gravar o endereço novo
        await _service.RunAsync(TvAction.On);
        Assert.Null(_store.Current);
        Assert.Null(NewStore().Current);
    }

    [Fact]
    public void Store_CorruptedFile_IsNoTv()
    {
        File.WriteAllText(Path.Combine(_dir, "tv.json"), "{ lixo");
        Assert.Null(NewStore().Current);
        File.WriteAllText(Path.Combine(_dir, "tv.json"), "{}");
        Assert.Null(NewStore().Current);
    }

    [Fact]
    public async Task Key_IsNeverLogged()
    {
        _tv.Found = [Device];
        await _service.SearchAsync();
        await _service.PairAsync("uuid:tv-1");
        await _service.RunAsync(TvAction.On);
        await _service.RunAsync(TvAction.Off);
        Assert.NotEmpty(_log.Lines);
        Assert.DoesNotContain(_log.Lines, l => l.Contains("CHAVE"));
    }
}
