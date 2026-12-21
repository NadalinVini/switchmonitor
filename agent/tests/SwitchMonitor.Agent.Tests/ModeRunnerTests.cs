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
        hw.AudioRounds.Enqueue([TvOut()]);
        var (runner, _, _) = NewRunner(hw);
        var first = runner.ApplyAsync(Fixtures.JogarNaTv, "app");
        var second = runner.ApplyAsync(Fixtures.Trabalho, "hotkey");
        Assert.Equal(new[] { "displays:AW,TV|TV" }, hw.Calls);   // o segundo espera a vez
        hold.SetResult();
        await Task.WhenAll(first, second);
        Assert.Equal(new[] { "displays:AW,TV|TV", "input:AW=17", "displays:TV|TV", "audio:tv-audio", "steam:open", "input:AW=17" }, hw.Calls);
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
        hw.AudioRounds.Enqueue([Fixtures.Audio("aw-audio", AwName)]);
        var (runner, _, _) = NewRunner(hw);
        await runner.ApplyAsync(Fixtures.Mesa, "app");
        Assert.Equal(1, hw.Calls.Count(c => c == "delay"));
        Assert.Contains("audio:aw-audio", hw.Calls);
    }

    [Theory]
    [InlineData("app", "app")]
    [InlineData("HOTKEY", "hotkey")]
    [InlineData("iphone", "iphone")]
    [InlineData("qualquer", "other")]
    [InlineData(null, "other")]
    public void Origins_AreNormalized(string? given, string expected) => Assert.Equal(expected, ModeOrigins.Normalize(given));
}
