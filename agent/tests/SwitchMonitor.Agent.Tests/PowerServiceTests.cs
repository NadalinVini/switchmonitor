namespace SwitchMonitor.Agent.Tests;

sealed class FakeShutdown : IShutdown
{
    public readonly List<string> Origins = [];
    public void Start(string origin) => Origins.Add(origin);
}

public class PowerServiceTests : IDisposable
{
    readonly string _dir = Directory.CreateTempSubdirectory("sm-power-").FullName;
    public void Dispose() => Directory.Delete(_dir, recursive: true);

    (PowerService Power, ModeRunner Runner, HistoryStore History, FakeShutdown Shutdown) New(FakeHardware hw, Setup? setup = null)
    {
        var store = new SetupStore(_dir, NullLogger<SetupStore>.Instance);
        store.Save((setup ?? Fixtures.UserSetup()) with { Revision = 0 }, 0);
        var history = new HistoryStore(_dir, NullLogger<HistoryStore>.Instance);
        var runner = new ModeRunner(store, history, hw, Fixtures.Pc, NullLogger<ModeRunner>.Instance);
        var shutdown = new FakeShutdown();
        return (new PowerService(store, history, hw, runner, shutdown, NullLogger<PowerService>.Instance), runner, history, shutdown);
    }

    [Fact]
    public async Task SwitchesOnlyActiveMonitors_AndShutsDown()
    {
        var hw = new FakeHardware();   // AW ligado; Monitor2 não aparece; TV desligada
        var (power, _, history, shutdown) = New(hw);
        var r = await power.ShutdownAsync("app");
        Assert.Equal(new[] { "input:AW=17" }, hw.Calls);
        Assert.True(r.Ok);
        Assert.Equal(new[] { "app" }, shutdown.Origins);
        var h = Assert.Single(history.List());
        Assert.Equal(("desligar", "Desligar o PC", "app"), (h.ModeId, h.ModeName, h.Origin));
        Assert.Equal("Monitor1 → Mac", Assert.Single(h.Steps).Label);
        Assert.Equal(StepKind.Input, h.Steps[0].Kind);
    }

    [Fact]
    public async Task FailingSwitch_StillShutsDownOnce()
    {
        var hw = new FakeHardware { Input = (id, code) => new(id, code, false, 3, null, "SetVCPFeature falhou") };
        var (power, _, _, shutdown) = New(hw);
        var r = await power.ShutdownAsync("hotkey");
        Assert.False(r.Ok);
        Assert.Single(shutdown.Origins);
    }

    [Fact]
    public async Task ThrowingSwitch_StillShutsDownOnce()
    {
        var hw = new FakeHardware { Input = (_, _) => throw new InvalidOperationException("DDC caiu") };
        var (power, _, _, shutdown) = New(hw);
        var r = await power.ShutdownAsync("tray");
        Assert.Equal(StepStatus.Fail, Assert.Single(r.Steps).Status);
        Assert.Single(shutdown.Origins);
    }

    [Fact]
    public async Task DisplaysUnreadable_NoSwitch_StillShutsDown()
    {
        var hw = new FakeHardware { DisplaysError = new DisplayUnavailableException("O PC está na tela de bloqueio.", "locked") };
        var (power, _, _, shutdown) = New(hw);
        var r = await power.ShutdownAsync("cli");
        Assert.Empty(hw.Calls);
        Assert.Empty(r.Steps);
        Assert.Single(shutdown.Origins);
    }

    [Fact]
    public async Task RuleOff_NoSwitch()
    {
        var hw = new FakeHardware();
        var (power, _, _, shutdown) = New(hw, Fixtures.UserSetup() with { Power = new(false) });
        await power.ShutdownAsync("app");
        Assert.Empty(hw.Calls);
        Assert.Single(shutdown.Origins);
    }

    [Fact]
    public async Task WaitsForAModeInProgress()
    {
        var hw = new FakeHardware { HoldFirstApply = new(TaskCreationOptions.RunContinuationsAsynchronously) };
        var hold = hw.HoldFirstApply;
        var (power, runner, _, shutdown) = New(hw);
        var mode = runner.ApplyAsync(Fixtures.JogarNaTv, "app");
        var off = power.ShutdownAsync("app");
        Assert.Equal(new[] { "displays:AW,TV|TV" }, hw.Calls);
        Assert.Empty(shutdown.Origins);
        hold.SetResult();
        await Task.WhenAll(mode, off);
        Assert.Single(shutdown.Origins);
        Assert.Equal("input:AW=17", hw.Calls[^1]);
    }

    [Fact]
    public async Task UnknownOrigin_IsOther()
    {
        var (power, _, _, shutdown) = New(new FakeHardware());
        Assert.Equal("other", (await power.ShutdownAsync("xyz")).Origin);
        Assert.Equal(new[] { "other" }, shutdown.Origins);
    }
}
