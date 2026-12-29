namespace SwitchMonitor.Agent.Tests;

public class TvRulesTests
{
    /// <summary>Bloco base zerado mais uma extensão CTA-861 com os blocos dados.</summary>
    static byte[] EdidWith(params byte[] cta)
    {
        var e = new byte[256];
        e[128] = 0x02; e[129] = 0x03; e[130] = (byte)(4 + cta.Length);
        cta.CopyTo(e, 132);
        return e;
    }

    [Fact]
    public void HdmiPort_ReadsFirstDigitOfPhysicalAddress() =>
        Assert.Equal(2, Edid.ReadHdmiPort(EdidWith(0x65, 0x03, 0x0C, 0x00, 0x20, 0x00)));

    [Fact]
    public void HdmiPort_BehindReceiver_IsStillTheTvPort() =>   // 3.1.0.0
        Assert.Equal(3, Edid.ReadHdmiPort(EdidWith(0x65, 0x03, 0x0C, 0x00, 0x31, 0x00)));

    [Fact]
    public void HdmiPort_SkipsOtherBlocks() =>   // um bloco de vídeo antes
        Assert.Equal(1, Edid.ReadHdmiPort(EdidWith(0x42, 0x10, 0x1F, 0x65, 0x03, 0x0C, 0x00, 0x10, 0x00)));

    [Fact]
    public void HdmiPort_NoExtensionZeroOrTruncated_IsNull()
    {
        Assert.Null(Edid.ReadHdmiPort(new byte[128]));
        Assert.Null(Edid.ReadHdmiPort(EdidWith(0x65, 0x03, 0x0C, 0x00, 0x00, 0x00)));
        Assert.Null(Edid.ReadHdmiPort(EdidWith(0x65, 0x03, 0x0C)));
    }

    static DisplayDto Lg(string id, string name, int? port) => new(id, name, "GSM", "HDMI", true, false, port);

    [Fact]
    public void FindDisplay_IgnoresLgMonitor() =>
        Assert.Equal("TV", TvRules.FindDisplay([Lg("MON", "LG ULTRAGEAR", 1), Lg("TV", "LG TV", 2)])!.Id);

    [Fact]
    public void FindDisplay_IgnoresOtherBrands() =>
        Assert.Null(TvRules.FindDisplay([new("TV", "ACME TV", "ACM", "HDMI", true, false, 2)]));

    [Fact]
    public void FindDisplay_TwoTvs_DoesNotGuess() =>
        Assert.Null(TvRules.FindDisplay([Lg("A", "LG TV", 1), Lg("B", "LG TV", 2)]));

    [Fact]
    public void AppFor_Hdmi2() => Assert.Equal("com.webos.app.hdmi2", TvRules.AppFor(2));

    [Theory]
    [InlineData("Active", true)]
    [InlineData("Screen Off", true)]
    [InlineData("Screen Saver", true)]
    [InlineData("Active Standby", false)]
    [InlineData("Suspend", false)]
    [InlineData("Power Off", false)]
    [InlineData(null, true)]   // TV sem getPowerState: responder já é estar ligada
    public void IsAwake_ByState(string? state, bool awake) => Assert.Equal(awake, TvRules.IsAwake(state));
}
