namespace SwitchMonitor.Agent.Tests;

public class TvFinderTests
{
    static string Xml(string manufacturer = "LG Electronics", string macs = "<wifiMac>AA:BB:CC:DD:EE:01</wifiMac><wiredMac>AA:BB:CC:DD:EE:02</wiredMac>") =>
        $"""
        <?xml version="1.0"?>
        <root xmlns="urn:schemas-upnp-org:device-1-0"><device>
          <friendlyName>ACME TV</friendlyName><manufacturer>{manufacturer}</manufacturer>
          <UDN>uuid:tv-1</UDN>{macs}
        </device></root>
        """;

    [Fact]
    public void ParseDescription_LgTv()
    {
        var tv = TvFinder.ParseDescription(Xml(), "192.168.1.20")!;
        Assert.Equal(("uuid:tv-1", "ACME TV", "192.168.1.20"), (tv.Id, tv.Name, tv.Address));
        Assert.Equal(["AA:BB:CC:DD:EE:01", "AA:BB:CC:DD:EE:02"], tv.Macs.Order());
    }

    [Fact]
    public void ParseDescription_OtherBrandBadXmlOrNoMac_IsNull()
    {
        Assert.Null(TvFinder.ParseDescription(Xml(manufacturer: "ACME"), "192.168.1.20"));
        Assert.Null(TvFinder.ParseDescription("<root><device>", "192.168.1.20"));
        Assert.Null(TvFinder.ParseDescription(Xml(macs: ""), "192.168.1.20"));
    }

    [Theory]
    [InlineData("http://192.168.1.20:1255/", "192.168.1.20", true)]
    [InlineData("http://192.168.1.99:1255/", "192.168.1.20", false)]   // aponta para outro aparelho
    [InlineData("file:///C:/x", "192.168.1.20", false)]
    [InlineData("", "192.168.1.20", false)]
    public void Location_OnlyFromTheDeviceThatAnswered(string location, string from, bool accepted) =>
        Assert.Equal(accepted, TvFinder.ReadLocation($"HTTP/1.1 200 OK\r\nLOCATION: {location}\r\n\r\n", from) is not null);
}
