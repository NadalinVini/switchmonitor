using static SwitchMonitor.Agent.Tests.Fixtures;

namespace SwitchMonitor.Agent.Tests;

public class ModePlannerTests
{
    static string[] Set(IEnumerable<string>? ids) => ids?.Order(StringComparer.Ordinal).ToArray() ?? [];
    static string Describe(InputOp i) => i.Skip is null ? $"{i.MonitorId}={i.Code}" : $"{i.MonitorId} pulado: {i.Skip}";
    static ModePlan Plan(Mode mode, List<DisplayDto>? displays, Setup? setup = null) =>
        ModePlanner.Plan(setup ?? UserSetup(), mode, displays, Pc);

    [Fact]
    public void JogarNaTv_FromMesa_TurnsTvOnFirstAndMon1OffAfterSwitching()
    {
        var p = Plan(JogarNaTv, MesaDisplays());
        Assert.Equal(new[] { Mon1, Tv }, Set(p.Before));
        Assert.Equal(Tv, p.BeforePrimary);
        Assert.Equal(new[] { "MON1=17", "MON2 pulado: não está ligado a este PC" }, p.Inputs.Select(Describe));
        Assert.Equal(new[] { Tv }, Set(p.After));
        Assert.Equal(Tv, p.AfterPrimary);
        Assert.Empty(p.MissingScreens);
    }

    [Fact]
    public void Mesa_FromTv_TurnsMon1OnBeforeSwitchingAndSkipsMonitor2()
    {
        var p = Plan(Mesa, TvDisplays());
        Assert.Equal(new[] { Mon1, Tv }, Set(p.Before));
        Assert.Equal(Mon1, p.BeforePrimary);
        Assert.Equal(new[] { "MON1=15", "MON2 pulado: não está ligado a este PC" }, p.Inputs.Select(Describe));
        Assert.Equal(new[] { Mon1 }, Set(p.After));
        Assert.Equal(new[] { "Monitor2" }, p.MissingScreens);
    }

    [Fact]
    public void JogarNaTv_Again_StillSendsTheOffMonitorToTheMac()
    {
        var p = Plan(JogarNaTv, TvDisplays());
        Assert.Equal(new[] { Mon1, Tv }, Set(p.Before));
        Assert.Equal("MON1=17", Describe(p.Inputs[0]));
        Assert.Equal(new[] { Tv }, Set(p.After));
    }

    [Fact]
    public void Trabalho_FromMesa_OnlySwitchesInputs()
    {
        var p = Plan(Trabalho, MesaDisplays());
        Assert.Null(p.Before);
        Assert.Equal("MON1=17", Describe(p.Inputs[0]));
        Assert.Null(p.After);
    }

    [Fact]
    public void Trabalho_FromTv_TurnsMon1OnForDdcAndOffAgain()
    {
        var p = Plan(Trabalho, TvDisplays());
        Assert.Equal(new[] { Mon1, Tv }, Set(p.Before));
        Assert.Equal(Tv, p.BeforePrimary);
        Assert.Equal(new[] { Tv }, Set(p.After));
        Assert.Equal(Tv, p.AfterPrimary);
    }

    [Fact]
    public void TudoNoPc_FromTv_KeepsMon1OnBecauseItNowShowsThePc()
    {
        var p = Plan(TudoNoPc, TvDisplays());
        Assert.Equal(new[] { Mon1, Tv }, Set(p.Before));
        Assert.Equal("MON1=15", Describe(p.Inputs[0]));
        Assert.Null(p.After);
    }

    [Fact]
    public void ScreensNotConnected_LeavesScreensAloneWithError()
    {
        var p = Plan(Mesa with { Screens = new([new(Mon2, "Monitor2")], Mon2) }, MesaDisplays());
        Assert.Equal("Nenhuma tela deste modo está ligada a este PC.", p.ScreensError);
        Assert.Null(p.Before);
        Assert.Null(p.After);
    }

    [Fact]
    public void MissingCode_SkipsWithReason()
    {
        var s = UserSetup();
        s = s with { Monitors = [s.Monitors[0] with { Inputs = new() { [Pc] = 15 } }, s.Monitors[1]] };
        Assert.Equal("MON1 pulado: sem entrada definida para Mac", Describe(Plan(JogarNaTv, MesaDisplays(), s).Inputs[0]));
    }

    [Fact]
    public void DisplaysUnavailable_TriesEveryInputAndLeavesScreensAlone()
    {
        var p = Plan(JogarNaTv, displays: null);
        Assert.Null(p.Before);
        Assert.Null(p.After);
        Assert.Equal(new[] { "MON1=17", "MON2=17" }, p.Inputs.Select(Describe));
    }

    [Fact]
    public void PrimaryNotConnected_FallsBackToFirstConnectedScreen() =>
        Assert.Equal(Mon1, Plan(Mesa with { Screens = new([new(Mon2, "Monitor2"), new(Mon1, "Monitor1")], Mon2) }, TvDisplays()).AfterPrimary);

    // "Trabalhando" do usuário: liga as duas telas da mesa e não diz nada sobre as entradas.
    static readonly Mode Trabalhando = new("trabalhando", "Trabalhando", Pc, new(),
        new([new(Mon1, "Monitor1"), new(Mon2, "Monitor2")], null), null, null);
    static List<DisplayDto> BothDesk(bool active) => [Display(Mon1, active, primary: active), Display(Mon2, active), Display(Tv, !active, primary: !active)];

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void DeskScreensTurnedOnByAPcMode_AreSentToThePc(bool deskOn)
    {
        var p = Plan(Trabalhando, BothDesk(deskOn));
        Assert.Equal(new[] { "MON1=15", "MON2=15" }, p.Inputs.Select(Describe));
        Assert.Equal(new[] { Mon1, Mon2 }, Set(p.After));
    }

    [Fact]
    public void DeskMonitorLeftOutOfTheScreens_IsNotTouched() =>
        Assert.Equal(new[] { "MON1=15" }, Plan(Trabalhando with { Screens = new([new(Mon1, "Monitor1")], null) }, BothDesk(true)).Inputs.Select(Describe));

    [Fact]
    public void ExplicitDeskChoice_WinsOverTheScreens() =>
        Assert.Equal(new[] { "MON1=17", "MON2=15" }, Plan(Trabalhando with { Desk = new() { [Mon1] = Mac } }, BothDesk(true)).Inputs.Select(Describe));

    [Fact]
    public void ImpliedInput_IsLeftOutWhenNotConnectedOrWithoutCode()
    {
        Assert.Equal(new[] { "MON1=15" }, Plan(Trabalhando, MesaDisplays()).Inputs.Select(Describe));
        var s = UserSetup();
        s = s with { Monitors = [s.Monitors[0] with { Inputs = new() { [Mac] = 17 } }, s.Monitors[1]] };
        Assert.Equal(new[] { "MON2=15" }, Plan(Trabalhando, BothDesk(true), s).Inputs.Select(Describe));
    }
}
