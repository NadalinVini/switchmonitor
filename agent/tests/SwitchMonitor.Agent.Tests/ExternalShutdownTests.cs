namespace SwitchMonitor.Agent.Tests;

sealed class FakeEventReader(ShutdownEvent? latest = null, Exception? error = null) : IShutdownEventReader
{
    public ShutdownEvent? Latest1074() => error is not null ? throw error : latest;
}

public class ExternalShutdownTests
{
    static readonly DateTimeOffset Now = new(2026, 12, 21, 22, 0, 0, TimeSpan.Zero);

    const string EnRestart = """
        The process C:\Windows\System32\RuntimeBroker.exe (PC) has initiated the restart of computer PC on behalf of user PC\usuario for the following reason: Other (Unplanned)
         Reason Code: 0x0
         Shutdown Type: restart
         Comment: 
        """;

    const string PtPowerOff = """
        O processo C:\Windows\System32\RuntimeBroker.exe (PC) iniciou o desligamento do computador PC em nome do usuário PC\usuario pelo seguinte motivo: Outro (Não planejado)
         Código de Motivo: 0x0
         Tipo de Desligamento: power off
         Comentário: 
        """;

    const string PtShutdown = "O processo shutdown.exe iniciou o desligamento.\r\n Código de Motivo: 0x80000000\r\n Tipo de Desligamento: shutdown\r\n Comentário: SwitchMonitor";

    [Theory]
    [InlineData(EnRestart, "restart")]
    [InlineData(PtPowerOff, "power off")]
    [InlineData(PtShutdown, "shutdown")]
    [InlineData("Mensagem qualquer sem tipo", null)]
    [InlineData("", null)]
    public void FromEvent1074(string message, string? expected) => Assert.Equal(expected, ShutdownKind.FromEvent1074(message));

    [Fact]
    public void AgentWindow_Is30Seconds()
    {
        var reader = new FakeEventReader(new(Now, PtPowerOff));
        Assert.False(ExternalShutdown.Decide(reader, Now, Now.AddSeconds(-29)).Apply);
        Assert.True(ExternalShutdown.Decide(reader, Now, Now.AddSeconds(-31)).Apply);
    }

    [Fact]
    public void Restart_DoesNotApply()
    {
        var d = ExternalShutdown.Decide(new FakeEventReader(new(Now.AddSeconds(-3), EnRestart)), Now, null);
        Assert.False(d.Apply);
        Assert.Equal("restart", d.Kind);
    }

    [Fact]
    public void PowerOff_Applies() =>
        Assert.True(ExternalShutdown.Decide(new FakeEventReader(new(Now.AddSeconds(-3), PtPowerOff)), Now, null).Apply);

    [Fact]
    public void OldRestartEvent_IsIgnored_Applies() =>
        Assert.True(ExternalShutdown.Decide(new FakeEventReader(new(Now.AddMinutes(-5), EnRestart)), Now, null).Apply);

    [Fact]
    public void NoEvent_Applies() => Assert.True(ExternalShutdown.Decide(new FakeEventReader(), Now, null).Apply);

    [Fact]
    public void UnreadableLog_Applies() =>
        Assert.True(ExternalShutdown.Decide(new FakeEventReader(error: new UnauthorizedAccessException()), Now, null).Apply);

    [Fact]
    public void UnknownType_Applies() =>
        Assert.True(ExternalShutdown.Decide(new FakeEventReader(new(Now, "sem tipo")), Now, null).Apply);

    [Fact]
    public void StartedByThisAgent_DoesNotApply() =>
        Assert.False(ExternalShutdown.Decide(new FakeEventReader(new(Now, PtPowerOff)), Now, Now.AddSeconds(-6)).Apply);
}
