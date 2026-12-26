namespace SwitchMonitor.Agent.Tests;

public class DeskMemoryTests : IDisposable
{
    readonly string _dir = Directory.CreateTempSubdirectory("sm-desk-").FullName;
    public void Dispose() => Directory.Delete(_dir, recursive: true);

    DeskMemory New() => new(_dir, NullLogger<DeskMemory>.Instance);

    [Fact]
    public void Empty_WhenNoFile() => Assert.Empty(New().List());

    [Fact]
    public void Record_PersistsAndReloads()
    {
        var at = new DateTimeOffset(2026, 12, 21, 10, 0, 0, TimeSpan.Zero);
        var d = New();
        d.Record(new SwitchResult(Fixtures.Mon1, 0x11, true, 1, true, null), at);
        d.Record(new SwitchResult(Fixtures.Mon1, 0x0F, true, 1, true, null), at.AddMinutes(1));
        var list = New().List();
        var e = Assert.Single(list);
        Assert.Equal(Fixtures.Mon1, e.MonitorId);
        Assert.Equal(0x0F, e.Input);
        Assert.Equal(at.AddMinutes(1), e.At);
    }

    [Fact]
    public void Record_IgnoresFailureAndNull()
    {
        var d = New();
        d.Record(new SwitchResult(Fixtures.Mon1, 0x11, false, 3, null, "falhou"));
        d.Record(null);
        Assert.Empty(d.List());
        Assert.Empty(New().List());
    }
}
