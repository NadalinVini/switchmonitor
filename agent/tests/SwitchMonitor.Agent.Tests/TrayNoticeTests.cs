namespace SwitchMonitor.Agent.Tests;

public class TrayNoticeTests
{
    static ModeRunResult Result(bool ok, bool locked = false, string? error = null, params StepResult[] steps) =>
        new(DateTimeOffset.Now, "hotkey", "mesa", "Mesa", ok, locked, error, [.. steps]);

    [Fact]
    public void AllOk()
    {
        var n = TrayNotice.From(Result(true, steps: new StepResult(StepKind.Screens, "Telas", StepStatus.Ok)));
        Assert.Equal(("Mesa", "Tudo certo.", false), n);
    }

    [Fact]
    public void OneLinePerFailedStep()
    {
        var n = TrayNotice.From(Result(false, steps: [
            new StepResult(StepKind.Screens, "Telas", StepStatus.Ok),
            new StepResult(StepKind.Audio, "Som", StepStatus.Fail, "A saída não mudou."),
            new StepResult(StepKind.Steam, "Steam", StepStatus.Fail, "Steam não abriu."),
        ]));
        Assert.Equal(("Mesa", "Som: A saída não mudou.\nSteam: Steam não abriu.", true), n);
    }

    [Fact]
    public void Locked() =>
        Assert.Equal(("Mesa", "PC bloqueado: desbloqueie e tente de novo.", true),
            TrayNotice.From(Result(false, locked: true, error: ModeRunner.LockedMessage)));

    [Fact]
    public void UnexpectedErrorWithoutFailedStep() =>
        Assert.Equal(("Mesa", "boom", true), TrayNotice.From(Result(false, error: "boom")));
}
