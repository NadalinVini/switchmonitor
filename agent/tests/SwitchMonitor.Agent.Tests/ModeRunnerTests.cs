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
    public int ListAudioFailures;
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
    public IReadOnlyList<AudioDeviceDto> ListAudio()
    {
        if (ListAudioFailures > 0) { ListAudioFailures--; throw new System.Runtime.InteropServices.COMException("enumeração falhou"); }
        return _audio = AudioRounds.Count > 0 ? AudioRounds.Dequeue() : _audio;
    }
    public AudioApplyResult SetDefaultAudio(AudioDeviceDto device) { Calls.Add($"audio:{device.Id}"); return new(true, null, device.Id, device.Name); }
    public (bool Ok, string? Message) Steam(string action) { Calls.Add($"steam:{action}"); return (true, null); }
    public (bool Ok, string? Message) HydraResult = (true, null);
    public (bool Ok, string? Message) Hydra(string action) { Calls.Add($"hydra:{action}"); return HydraResult; }
    public TvResult TvReply = new(StepStatus.Ok, null, Fixtures.Tv);
    public Exception? TvError;
    public Task<TvResult> TvAsync(string action, string? tvId = null) { Calls.Add(tvId is null ? $"tv:{action}" : $"tv:{action}:{tvId}"); return TvError is { } e ? Task.FromException<TvResult>(e) : Task.FromResult(TvReply); }
    public Action? OnDelay;
    public Task DelayAsync(TimeSpan delay) { Calls.Add("delay"); OnDelay?.Invoke(); return Task.CompletedTask; }
}

public class ModeRunnerTests : IDisposable
{
    const string TvName = "ACME TV (NVIDIA High Definition Audio)", MonName = "ACME Monitor1 (NVIDIA High Definition Audio)";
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
        Assert.Equal(new[] { "displays:MON1,TV|TV", "input:MON1=17", "displays:TV|TV", "audio:tv-audio", "steam:open" }, hw.Calls);
        Assert.True(r.Ok);
        Assert.Equal(new[] { "screens:ok", "input:ok", "input:skip", "audio:ok", "steam:ok" }, r.Steps.Select(s => $"{s.Kind}:{s.Status}"));
        Assert.Equal("Monitor2 → Mac", r.Steps[2].Label);
        Assert.Equal("não está ligado a este PC", r.Steps[2].Message);
        Assert.Equal("jogar-na-tv", Assert.Single(history.List()).ModeId);
    }

    [Fact]
    public async Task Hydra_RunsLastAndReportsFailure()
    {
        var hw = new FakeHardware { HydraResult = (false, "Não encontrei o Hydra.") };
        var (runner, _, _) = NewRunner(hw);
        var mode = Fixtures.Trabalho with { Desk = new(), Steam = BigPictureAction.Close, Hydra = BigPictureAction.Open };
        var r = await runner.ApplyAsync(mode, "app");
        Assert.Equal(new[] { "steam:close", "hydra:open" }, hw.Calls);
        Assert.False(r.Ok);
        Assert.Equal(new StepResult(StepKind.Hydra, "Hydra Big Picture", StepStatus.Fail, "Não encontrei o Hydra."), r.Steps[^1]);
    }

    static readonly Mode JogarLigandoATv = Fixtures.JogarNaTv with { Tv = TvAction.On };
    static readonly Mode MesaDesligandoATv = Fixtures.Mesa with { Tv = TvAction.Off };

    [Fact]
    public async Task TvOn_RunsFirst()
    {
        var hw = new FakeHardware();
        hw.AudioRounds.Enqueue([TvOut()]);
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(JogarLigandoATv, "app");
        Assert.Equal(new[] { "tv:on", "displays:MON1,TV|TV", "input:MON1=17", "displays:TV|TV", "audio:tv-audio", "steam:open" }, hw.Calls);
        Assert.True(r.Ok);
        Assert.Equal(new[] { "tv:ok", "screens:ok", "input:ok", "input:skip", "audio:ok", "steam:ok" }, r.Steps.Select(s => $"{s.Kind}:{s.Status}"));
        Assert.Equal("TV", r.Steps[0].Label);
    }

    [Fact]
    public async Task TvOn_WaitsForItsScreen()
    {
        var hw = new FakeHardware { Displays = [Fixtures.Display(Fixtures.Mon1, true, primary: true)] };
        var delays = 0;
        hw.OnDelay = () => { if (++delays == 3) hw.Displays = Fixtures.MesaDisplays(); };
        hw.AudioRounds.Enqueue([TvOut()]);
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(JogarLigandoATv, "app");
        Assert.Equal(new[] { "tv:on", "delay", "delay", "delay", "displays:MON1,TV|TV" }, hw.Calls.Take(5));
        Assert.Equal((StepStatus.Ok, null), (r.Steps[1].Status, r.Steps[1].Message));
    }

    [Fact]
    public async Task TvOn_ScreenNeverShowsUp_GoesOn()
    {
        var hw = new FakeHardware { Displays = [Fixtures.Display(Fixtures.Mon1, true, primary: true)] };
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(JogarLigandoATv with { Audio = null }, "app");
        Assert.Equal(20, hw.Calls.Count(c => c == "delay"));
        Assert.Contains("steam:open", hw.Calls);
        Assert.False(r.Ok);
    }

    [Fact]
    public async Task TvOn_ScreenListBreaksWhileWaiting_ModeContinues()
    {
        var hw = new FakeHardware { Displays = [Fixtures.Display(Fixtures.Mon1, true, primary: true)] };
        hw.OnDelay = () => hw.DisplaysError = new InvalidOperationException("quebrou");
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(JogarLigandoATv with { Audio = null }, "app");
        Assert.Contains("steam:open", hw.Calls);
        Assert.Null(r.Error);
    }

    [Fact]
    public async Task TvOn_OtherScreenMissing_DoesNotWait()   // Monitor2 sem cabo não segura o modo
    {
        var hw = new FakeHardware();
        var (runner, _, _) = NewRunner(hw);
        await runner.ApplyAsync(Fixtures.MesaTv with { Tv = TvAction.On, Audio = null }, "app");
        Assert.DoesNotContain("delay", hw.Calls);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task TvOn_Fails_ModeContinues(bool throws)
    {
        var hw = new FakeHardware { TvReply = new(StepStatus.Fail, "A TV não respondeu."), TvError = throws ? new InvalidOperationException("A TV não respondeu.") : null };
        hw.AudioRounds.Enqueue([TvOut()]);
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(JogarLigandoATv, "app");
        Assert.False(r.Ok);
        Assert.Equal(new StepResult(StepKind.Tv, "TV", StepStatus.Fail, "A TV não respondeu."), r.Steps[0]);
        Assert.Contains("audio:tv-audio", hw.Calls);
        Assert.Contains("steam:open", hw.Calls);
    }

    [Fact]
    public async Task TvOff_RunsLast()
    {
        var hw = new FakeHardware { Displays = Fixtures.TvDisplays() };
        hw.AudioRounds.Enqueue([Fixtures.Audio("headset", "Headset")]);
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(MesaDesligandoATv, "app");
        Assert.Equal("tv:off", hw.Calls[^1]);
        Assert.Equal(StepKind.Tv, r.Steps[^1].Kind);
        Assert.True(r.Ok);
    }

    [Fact]
    public async Task TvOff_Skipped_IsNotAFailure()
    {
        var hw = new FakeHardware { TvReply = new(StepStatus.Skip, "a TV está em uso em outra entrada") };
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(Fixtures.Trabalho with { Desk = new(), Tv = TvAction.Off }, "app");
        Assert.True(r.Ok);
        Assert.Equal(new StepResult(StepKind.Tv, "TV", StepStatus.Skip, "a TV está em uso em outra entrada"), Assert.Single(r.Steps));
    }

    [Fact]
    public async Task TvOff_ScreensFailed_LeavesItOn()   // ela pode ser a única tela que sobrou
    {
        var hw = new FakeHardware { DisplaysError = new DisplayUnavailableException("O driver de vídeo parou.", "video-driver") };
        hw.AudioRounds.Enqueue([Fixtures.Audio("headset", "Headset")]);
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(MesaDesligandoATv, "app");
        Assert.DoesNotContain("tv:off", hw.Calls);
        Assert.Equal((StepKind.Tv, StepStatus.Skip), (r.Steps[^1].Kind, r.Steps[^1].Status));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Locked_DoesNotTouchTv(bool sessionLocked)
    {
        var hw = new FakeHardware { Locked = sessionLocked, DisplaysError = sessionLocked ? null : new DisplayUnavailableException("O PC está na tela de bloqueio.", "locked") };
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(JogarLigandoATv, "app");
        Assert.True(r.Locked);
        Assert.Empty(hw.Calls);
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
        Assert.Equal("SetVCPFeature falhou (0x1F)", r.Steps.Single(s => s.Label == "Monitor1 → Mac").Message);
    }

    [Fact]
    public async Task Audio_WaitsForPreferredOutputThatIsTurningOn()
    {
        var hw = new FakeHardware();
        var mon1 = Fixtures.Audio("mon1-audio", MonName);
        hw.AudioRounds.Enqueue([TvOut("unplugged"), mon1]);
        hw.AudioRounds.Enqueue([TvOut(), mon1]);
        var (runner, _, _) = NewRunner(hw);
        await runner.ApplyAsync(Fixtures.JogarNaTv with { Audio = [new("tv-audio", TvName), new("mon1-audio", MonName)] }, "app");
        Assert.Equal(1, hw.Calls.Count(c => c == "delay"));
        Assert.Contains("audio:tv-audio", hw.Calls);
    }

    [Fact]
    public async Task Audio_NoneAvailable_KeepsCurrentOutputAndSaysWhere()
    {
        var hw = new FakeHardware();
        hw.AudioRounds.Enqueue([Fixtures.Audio("mon1-audio", MonName, isDefault: true)]);
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(Fixtures.Mesa with { Audio = [new("headset", "Headset")] }, "app");
        var audio = r.Steps.Single(s => s.Kind == StepKind.Audio);
        Assert.Equal(StepStatus.Fail, audio.Status);
        Assert.Equal("not-found", audio.Reason);
        Assert.Equal($"Nenhuma saída de som deste modo está disponível; o som continua em {MonName}.", audio.Message);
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
        hw.AudioRounds.Enqueue([TvOut()]);
        var (runner, _, _) = NewRunner(hw);
        var first = runner.ApplyAsync(Fixtures.JogarNaTv, "app");
        var second = runner.ApplyAsync(Fixtures.Trabalho, "hotkey");
        Assert.Equal(new[] { "displays:MON1,TV|TV" }, hw.Calls);   // o segundo espera a vez
        hold.SetResult();
        await Task.WhenAll(first, second);
        Assert.Equal(new[] { "displays:MON1,TV|TV", "input:MON1=17", "displays:TV|TV", "audio:tv-audio", "steam:open", "input:MON1=17" }, hw.Calls);
    }

    [Fact]
    public async Task Audio_ListFailsOnce_KeepsWaiting()
    {
        var hw = new FakeHardware { ListAudioFailures = 1 };
        hw.AudioRounds.Enqueue([TvOut()]);
        var (runner, _, _) = NewRunner(hw);
        var r = await runner.ApplyAsync(Fixtures.JogarNaTv, "app");
        Assert.Equal(1, hw.Calls.Count(c => c == "delay"));
        Assert.Contains("audio:tv-audio", hw.Calls);
        Assert.Equal(StepStatus.Ok, r.Steps.Single(s => s.Kind == StepKind.Audio).Status);
    }

    [Fact]
    public async Task Audio_ScreenJustTurnedOn_WaitsForItsOutput()
    {
        var hw = new FakeHardware();
        hw.AudioRounds.Enqueue([]);
        hw.AudioRounds.Enqueue([TvOut()]);
        var (runner, _, _) = NewRunner(hw);
        await runner.ApplyAsync(Fixtures.JogarNaTv, "app");
        Assert.Equal(1, hw.Calls.Count(c => c == "delay"));
        Assert.Contains("audio:tv-audio", hw.Calls);
    }

    [Fact]
    public async Task Audio_ScreenJustTurnedOn_StopsWaitingOnceAnOutputIsAvailable()
    {
        var hw = new FakeHardware { Displays = Fixtures.TvDisplays() };
        hw.AudioRounds.Enqueue([]);
        hw.AudioRounds.Enqueue([Fixtures.Audio("mon1-audio", MonName)]);
        var (runner, _, _) = NewRunner(hw);
        await runner.ApplyAsync(Fixtures.Mesa, "app");
        Assert.Equal(1, hw.Calls.Count(c => c == "delay"));
        Assert.Contains("audio:mon1-audio", hw.Calls);
    }

    [Theory]
    [InlineData("app", "app")]
    [InlineData("HOTKEY", "hotkey")]
    [InlineData("iphone", "iphone")]
    [InlineData("qualquer", "other")]
    [InlineData(null, "other")]
    public void Origins_AreNormalized(string? given, string expected) => Assert.Equal(expected, ModeOrigins.Normalize(given));
}
