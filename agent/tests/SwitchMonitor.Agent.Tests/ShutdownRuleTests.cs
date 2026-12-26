namespace SwitchMonitor.Agent.Tests;

public class ShutdownRuleTests
{
    static readonly Setup User = Fixtures.UserSetup();

    [Fact]
    public void BothActive_BothGoToTheMac() =>
        Assert.Equal(new[] { (Fixtures.Mon1, 0x11), (Fixtures.Mon2, 0x11) }, ShutdownRule.Plan(User, [Fixtures.Mon1, Fixtures.Mon2]));

    [Fact]
    public void OnlyMon1Active_OnlyMon1() =>
        Assert.Equal(new[] { (Fixtures.Mon1, 0x11) }, ShutdownRule.Plan(User, ["mon1", Fixtures.Tv]));

    [Fact]
    public void RuleOff_Nothing() =>
        Assert.Empty(ShutdownRule.Plan(User with { Power = new(DeskToMacOnShutdown: false) }, [Fixtures.Mon1, Fixtures.Mon2]));

    [Fact]
    public void NoMac_Nothing() =>
        Assert.Empty(ShutdownRule.Plan(User with { Computers = [new(Fixtures.Pc, "PC", ComputerKind.Windows)] }, [Fixtures.Mon1, Fixtures.Mon2]));

    [Fact]
    public void MonitorWithoutMacCode_IsLeftOut()
    {
        var s = User with { Monitors = [User.Monitors[0] with { Inputs = new() { [Fixtures.Pc] = 15, [Fixtures.Mac] = null } }, User.Monitors[1]] };
        Assert.Equal(new[] { (Fixtures.Mon2, 0x11) }, ShutdownRule.Plan(s, [Fixtures.Mon1, Fixtures.Mon2]));
    }

    [Fact]
    public void NoActiveScreens_Nothing() => Assert.Empty(ShutdownRule.Plan(User, []));
}
