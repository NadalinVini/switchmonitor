using static SwitchMonitor.Agent.Tests.Fixtures;

namespace SwitchMonitor.Agent.Tests;

public class LiveRulesTests
{
    const string TvName = "ACME TV (NVIDIA High Definition Audio)", MonName = "ACME Monitor1 (NVIDIA High Definition Audio)";
    static readonly List<NamedRef> TvThenAw = [new("tv-audio", TvName), new("mon1-audio", MonName)];
    static MonitorDto Reading(string id, int? input) => new(id, "?", id, null, "?", "?", true, input, []);

    [Fact]
    public void Audio_FirstAvailableWins()
    {
        var e = LiveRules.EvaluateAudio(Mesa.Audio!, [Audio("mon1-audio", MonName), Audio("headset", "Headset")]);
        Assert.Equal(0, e.Best!.Index);
        Assert.Equal("headset", e.Best.Device.Id);
        Assert.False(e.WorthWaiting);
    }

    [Fact]
    public void Audio_AbsentOutputIsNotAwaited()   // Headset com o receptor desligado some do Windows
    {
        var e = LiveRules.EvaluateAudio(Mesa.Audio!, [Audio("mon1-audio", MonName)]);
        Assert.Equal(1, e.Best!.Index);
        Assert.False(e.WorthWaiting);
    }

    [Fact]
    public void Audio_UnpluggedPreferredOutputIsAwaited()   // HDMI da TV que acabou de ligar
    {
        var e = LiveRules.EvaluateAudio(TvThenAw, [Audio("tv-audio", TvName, "unplugged"), Audio("mon1-audio", MonName)]);
        Assert.Equal(1, e.Best!.Index);
        Assert.True(e.WorthWaiting);
    }

    [Fact]
    public void Audio_ChangedIdIsFoundByName()
    {
        var e = LiveRules.EvaluateAudio(TvThenAw, [Audio("tv-audio-novo", TvName)]);
        Assert.Equal(0, e.Best!.Index);
        Assert.Equal("tv-audio-novo", e.Best.Device.Id);
    }

    [Fact]
    public void Audio_NothingAvailable()
    {
        Assert.Equal(new AudioEvaluation(null, false), LiveRules.EvaluateAudio(TvThenAw, [Audio("spk", "Speakers (Realtek)")]));
        Assert.Equal(new AudioEvaluation(null, true), LiveRules.EvaluateAudio(TvThenAw, [Audio("tv-audio", TvName, "unplugged")]));
    }

    [Fact]
    public void Active_MesaIgnoresTheMissingMonitor2()
    {
        var live = new LiveState(MesaDisplays(), [Audio("headset", "Headset", isDefault: true)], [Reading(Mon1, 15)]);
        Assert.Equal(new[] { "mesa", "tudo-no-pc" }, LiveRules.ActiveModes(UserSetup(), live));
    }

    [Fact]
    public void Active_SecondAudioPreferenceStillCounts()
    {
        var live = new LiveState(MesaDisplays(), [Audio("mon1-audio", MonName, isDefault: true)], [Reading(Mon1, 15)]);
        Assert.Contains("mesa", LiveRules.ActiveModes(UserSetup(), live));
    }

    [Fact]
    public void Active_ScreensMustMatchExactlyIncludingPrimary()
    {
        List<AudioDeviceDto> audio = [Audio("headset", "Headset", isDefault: true)];
        var both = new LiveState([Display(Mon1, true, primary: true), Display(Tv, true)], audio, [Reading(Mon1, 15)]);
        Assert.Equal(new[] { "mesa-tv", "tudo-no-pc" }, LiveRules.ActiveModes(UserSetup(), both));
        var tvPrimary = new LiveState([Display(Mon1, true), Display(Tv, true, primary: true)], audio, [Reading(Mon1, 15)]);
        Assert.DoesNotContain("mesa-tv", LiveRules.ActiveModes(UserSetup(), tvPrimary));
    }

    [Fact]
    public void Active_UnreadableDeskDoesNotCount()   // MON1 desligado no Windows: sem leitura DDC
    {
        var live = new LiveState(TvDisplays(), [Audio("tv-audio", TvName, isDefault: true)], []);
        Assert.Equal(new[] { "jogar-na-tv" }, LiveRules.ActiveModes(UserSetup(), live));
    }

    [Fact]
    public void Active_WithoutDisplaysOnlyDeskModesCanMatch() =>
        Assert.Equal(new[] { "trabalho" }, LiveRules.ActiveModes(UserSetup(), new LiveState(null, null, [Reading(Mon1, 17)])));
}

public class LiveRulesDeskTests
{
    static MonitorDto Reading(string id, int? input) => new(id, "?", id, null, "?", "?", true, input, []);
    static readonly DateTimeOffset At = DateTimeOffset.Parse("2026-12-21T10:00:00Z");

    // "Trabalhando" do usuário: no PC, sem mesa, só as duas telas da mesa ligadas.
    static readonly Mode Trabalhando = new("trabalhando", "Trabalhando", Pc, new(),
        new([new(Mon1, "Monitor1"), new(Mon2, "Monitor2")], Mon1), null, null);

    static Setup WithTrabalhando() => UserSetup() with { Modes = [Trabalhando, Trabalho, TudoNoPc] };

    static List<DisplayDto> DeskOnPc() => [Display(Mon1, true, primary: true), Display(Mon2, true)];

    [Fact]
    public void Trabalhando_InactiveWhenMemorySaysDeskWentToMac()
    {
        // As telas foram para o Mac: o Windows as desligou (somem) e o DDC não lê.
        var live = new LiveState([Display(Tv, false)], null, []);
        List<DeskEntry> desk = [new(Mon1, 17, At), new(Mon2, 17, At)];
        Assert.DoesNotContain("trabalhando", LiveRules.ActiveModes(WithTrabalhando(), live, desk));
        Assert.Contains("trabalho", LiveRules.ActiveModes(WithTrabalhando(), live, desk));
    }

    [Fact]
    public void Trabalhando_InactiveWhenScreensStillListedButMemoryIsMac()
    {
        var live = new LiveState(DeskOnPc(), null, []);
        Assert.DoesNotContain("trabalhando", LiveRules.ActiveModes(WithTrabalhando(), live, [new(Mon1, 17, At)]));
    }

    [Fact]
    public void Trabalhando_ActiveWhenDeskIsOnPc()
    {
        var live = new LiveState(DeskOnPc(), null, [Reading(Mon1, 15)]);
        Assert.Contains("trabalhando", LiveRules.ActiveModes(WithTrabalhando(), live, [new(Mon2, 15, At)]));
    }

    [Fact]
    public void LiveReadingWinsOverMemory_DellTwoBytes()
    {
        var live = new LiveState(DeskOnPc(), null, [Reading(Mon1, 0x0F0F), Reading(Mon2, 0x0F0F)]);
        List<DeskEntry> desk = [new(Mon1, 17, At), new(Mon2, 17, At)];
        Assert.Equal(new[] { "trabalhando", "tudo-no-pc" }, LiveRules.ActiveModes(WithTrabalhando(), live, desk));
    }

    [Fact]
    public void DeskMode_UsesMemoryWhenDdcDoesNotRead()
    {
        var live = new LiveState(null, null, []);
        Assert.Equal(new[] { "trabalho" }, LiveRules.ActiveModes(UserSetup(), live, [new(Mon1, 17, At), new(Mon2, 17, At)]));
        Assert.Equal(new[] { "tudo-no-pc" }, LiveRules.ActiveModes(UserSetup(), live, [new(Mon1, 15, At)]));
    }

    [Fact]
    public void UnknownOwnerKeepsOldBehavior()
    {
        var live = new LiveState(DeskOnPc(), null, []);
        Assert.Contains("trabalhando", LiveRules.ActiveModes(WithTrabalhando(), live, []));
        Assert.Contains("trabalhando", LiveRules.ActiveModes(WithTrabalhando(), live));
    }

    [Fact]
    public void VacuousMatchIsInactive()
    {
        var live = new LiveState(null, null, []);
        Assert.Empty(LiveRules.ActiveModes(UserSetup(), live, []));
    }
}
