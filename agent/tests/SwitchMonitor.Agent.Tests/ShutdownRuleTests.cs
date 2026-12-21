namespace SwitchMonitor.Agent.Tests;

public class ShutdownRuleTests
{
    static readonly Setup User = Fixtures.UserSetup();

    [Fact]
    public void BothActive_BothGoToTheMac() =>
        Assert.Equal(new[] { (Fixtures.Aw, 0x11), (Fixtures.P24, 0x11) }, ShutdownRule.Plan(User, [Fixtures.Aw, Fixtures.P24]));

    [Fact]
    public void OnlyAwActive_OnlyAw() =>
        Assert.Equal(new[] { (Fixtures.Aw, 0x11) }, ShutdownRule.Plan(User, ["aw", Fixtures.Tv]));

    [Fact]
    public void RuleOff_Nothing() =>
        Assert.Empty(ShutdownRule.Plan(User with { Power = new(DeskToMacOnShutdown: false) }, [Fixtures.Aw, Fixtures.P24]));

    [Fact]
    public void NoMac_Nothing() =>
        Assert.Empty(ShutdownRule.Plan(User with { Computers = [new(Fixtures.Pc, "PC", ComputerKind.Windows)] }, [Fixtures.Aw, Fixtures.P24]));

    [Fact]
    public void MonitorWithoutMacCode_IsLeftOut()
    {
        var s = User with { Monitors = [User.Monitors[0] with { Inputs = new() { [Fixtures.Pc] = 15, [Fixtures.Mac] = null } }, User.Monitors[1]] };
        Assert.Equal(new[] { (Fixtures.P24, 0x11) }, ShutdownRule.Plan(s, [Fixtures.Aw, Fixtures.P24]));
    }

    [Fact]
    public void NoActiveScreens_Nothing() => Assert.Empty(ShutdownRule.Plan(User, []));
}
