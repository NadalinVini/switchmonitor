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
