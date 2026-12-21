using static SwitchMonitor.Agent.Tests.Fixtures;

namespace SwitchMonitor.Agent.Tests;

public class LiveRulesTests
{
    const string TvName = "LG TV SSCR2 (NVIDIA High Definition Audio)", AwName = "DELL AW2518HF (NVIDIA High Definition Audio)";
    static readonly List<NamedRef> TvThenAw = [new("tv-audio", TvName), new("aw-audio", AwName)];
    static MonitorDto Reading(string id, int? input) => new(id, "?", id, null, "?", "?", true, input, []);

    [Fact]
    public void Audio_FirstAvailableWins()
    {
        var e = LiveRules.EvaluateAudio(Mesa.Audio!, [Audio("aw-audio", AwName), Audio("g935", "Headset G935")]);
        Assert.Equal(0, e.Best!.Index);
        Assert.Equal("g935", e.Best.Device.Id);
        Assert.False(e.WorthWaiting);
    }

    [Fact]
    public void Audio_AbsentOutputIsNotAwaited()   // G935 com o receptor desligado some do Windows
    {
        var e = LiveRules.EvaluateAudio(Mesa.Audio!, [Audio("aw-audio", AwName)]);
        Assert.Equal(1, e.Best!.Index);
        Assert.False(e.WorthWaiting);
    }

    [Fact]
    public void Audio_UnpluggedPreferredOutputIsAwaited()   // HDMI da TV que acabou de ligar
    {
        var e = LiveRules.EvaluateAudio(TvThenAw, [Audio("tv-audio", TvName, "unplugged"), Audio("aw-audio", AwName)]);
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
    public void Active_MesaIgnoresTheMissingP2419H()
    {
        var live = new LiveState(MesaDisplays(), [Audio("g935", "Headset G935", isDefault: true)], [Reading(Aw, 15)]);
        Assert.Equal(new[] { "mesa", "tudo-no-pc" }, LiveRules.ActiveModes(UserSetup(), live));
    }

    [Fact]
    public void Active_SecondAudioPreferenceStillCounts()
    {
        var live = new LiveState(MesaDisplays(), [Audio("aw-audio", AwName, isDefault: true)], [Reading(Aw, 15)]);
        Assert.Contains("mesa", LiveRules.ActiveModes(UserSetup(), live));
    }

    [Fact]
    public void Active_ScreensMustMatchExactlyIncludingPrimary()
    {
        List<AudioDeviceDto> audio = [Audio("g935", "Headset G935", isDefault: true)];
        var both = new LiveState([Display(Aw, true, primary: true), Display(Tv, true)], audio, [Reading(Aw, 15)]);
        Assert.Equal(new[] { "mesa-tv", "tudo-no-pc" }, LiveRules.ActiveModes(UserSetup(), both));
        var tvPrimary = new LiveState([Display(Aw, true), Display(Tv, true, primary: true)], audio, [Reading(Aw, 15)]);
        Assert.DoesNotContain("mesa-tv", LiveRules.ActiveModes(UserSetup(), tvPrimary));
    }

    [Fact]
    public void Active_UnreadableDeskDoesNotCount()   // AW desligado no Windows: sem leitura DDC
    {
        var live = new LiveState(TvDisplays(), [Audio("tv-audio", TvName, isDefault: true)], []);
        Assert.Equal(new[] { "jogar-na-tv" }, LiveRules.ActiveModes(UserSetup(), live));
    }

    [Fact]
    public void Active_WithoutDisplaysOnlyDeskModesCanMatch() =>
        Assert.Equal(new[] { "trabalho" }, LiveRules.ActiveModes(UserSetup(), new LiveState(null, null, [Reading(Aw, 17)])));
}

public class LiveRulesDeskTests
{
    static MonitorDto Reading(string id, int? input) => new(id, "?", id, null, "?", "?", true, input, []);
    static readonly DateTimeOffset At = DateTimeOffset.Parse("2026-12-21T10:00:00Z");

    // "Trabalhando" do usuário: no PC, sem mesa, só as duas telas da mesa ligadas.
    static readonly Mode Trabalhando = new("trabalhando", "Trabalhando", Pc, new(),
        new([new(Aw, "AW2518HF"), new(P24, "P2419H")], Aw), null, null);

    static Setup WithTrabalhando() => UserSetup() with { Modes = [Trabalhando, Trabalho, TudoNoPc] };

    static List<DisplayDto> DeskOnPc() => [Display(Aw, true, primary: true), Display(P24, true)];

    [Fact]
    public void Trabalhando_InactiveWhenMemorySaysDeskWentToMac()
    {
        // As telas foram para o Mac: o Windows as desligou (somem) e o DDC não lê.
        var live = new LiveState([Display(Tv, false)], null, []);
        List<DeskEntry> desk = [new(Aw, 17, At), new(P24, 17, At)];
        Assert.DoesNotContain("trabalhando", LiveRules.ActiveModes(WithTrabalhando(), live, desk));
        Assert.Contains("trabalho", LiveRules.ActiveModes(WithTrabalhando(), live, desk));
    }

    [Fact]
    public void Trabalhando_InactiveWhenScreensStillListedButMemoryIsMac()
    {
        var live = new LiveState(DeskOnPc(), null, []);
        Assert.DoesNotContain("trabalhando", LiveRules.ActiveModes(WithTrabalhando(), live, [new(Aw, 17, At)]));
    }

    [Fact]
    public void Trabalhando_ActiveWhenDeskIsOnPc()
    {
        var live = new LiveState(DeskOnPc(), null, [Reading(Aw, 15)]);
        Assert.Contains("trabalhando", LiveRules.ActiveModes(WithTrabalhando(), live, [new(P24, 15, At)]));
    }

    [Fact]
    public void LiveReadingWinsOverMemory_DellTwoBytes()
    {
        var live = new LiveState(DeskOnPc(), null, [Reading(Aw, 0x0F0F), Reading(P24, 0x0F0F)]);
        List<DeskEntry> desk = [new(Aw, 17, At), new(P24, 17, At)];
        Assert.Equal(new[] { "trabalhando", "tudo-no-pc" }, LiveRules.ActiveModes(WithTrabalhando(), live, desk));
    }

    [Fact]
    public void DeskMode_UsesMemoryWhenDdcDoesNotRead()
    {
        var live = new LiveState(null, null, []);
        Assert.Equal(new[] { "trabalho" }, LiveRules.ActiveModes(UserSetup(), live, [new(Aw, 17, At), new(P24, 17, At)]));
        Assert.Equal(new[] { "tudo-no-pc" }, LiveRules.ActiveModes(UserSetup(), live, [new(Aw, 15, At)]));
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
