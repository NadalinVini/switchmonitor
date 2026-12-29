using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace SwitchMonitor.Agent;

/// <summary>TV achada na rede. <c>Id</c>: o UDN, que não muda com o endereço. <c>Macs</c>: das placas de cabo e Wi-Fi, para acordá-la.</summary>
public sealed record TvDevice(string Id, string Name, string Address, string[] Macs);

public interface ITvFinder
{
    /// <summary>TVs LG que responderam em uns 4 s. Falha de rede = lista vazia.</summary>
    Task<IReadOnlyList<TvDevice>> SearchAsync();
}

/// <summary>Procura TVs LG por SSDP (UPnP) na rede de casa e lê a descrição que cada uma publica.</summary>
public sealed partial class TvFinder(ILogger<TvFinder> log) : ITvFinder
{
    static readonly IPEndPoint Multicast = new(IPAddress.Parse("239.255.255.250"), 1900);
    static readonly TimeSpan Listen = TimeSpan.FromSeconds(4);

    // Sem redirecionamento e com limite de tamanho: a resposta vem de um aparelho qualquer da rede.
    static readonly HttpClient Http = new(new HttpClientHandler { AllowAutoRedirect = false })
    {
        Timeout = TimeSpan.FromSeconds(3),
        MaxResponseContentBufferSize = 64 * 1024,
    };

    public async Task<IReadOnlyList<TvDevice>> SearchAsync()
    {
        if (Network.LanAddress() is not { } local) return [];
        var reads = new Dictionary<string, Task<TvDevice?>>();
        try
        {
            using var udp = new UdpClient(new IPEndPoint(local, 0));
            foreach (var target in new[] { "urn:lge:device:tv:1", "ssdp:all" })
            {
                var search = Encoding.ASCII.GetBytes(
                    $"M-SEARCH * HTTP/1.1\r\nHOST: {Multicast}\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: {target}\r\n\r\n");
                await udp.SendAsync(search, search.Length, Multicast);
            }
            using var cts = new CancellationTokenSource(Listen);
            while (true)
            {
                var r = await udp.ReceiveAsync(cts.Token);
                var from = r.RemoteEndPoint.Address.ToString();
                if (ReadLocation(Encoding.ASCII.GetString(r.Buffer), from) is { } url && !reads.ContainsKey(url.AbsoluteUri))
                    reads[url.AbsoluteUri] = ReadDeviceAsync(url, from);
            }
        }
        catch (OperationCanceledException) { }
        catch (SocketException ex) { log.LogWarning("A busca de TVs na rede falhou: {Error}", ex.Message); }
        return (await Task.WhenAll(reads.Values)).OfType<TvDevice>().DistinctBy(t => t.Id).ToList();
    }

    static async Task<TvDevice?> ReadDeviceAsync(Uri url, string address)
    {
        try { return ParseDescription(await Http.GetStringAsync(url), address); }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or InvalidOperationException) { return null; }
    }

    /// <summary>Endereço da descrição, só se for do próprio aparelho que respondeu.</summary>
    public static Uri? ReadLocation(string response, string from) =>
        Uri.TryCreate(LocationHeader().Match(response).Groups[1].Value, UriKind.Absolute, out var url)
        && url.Scheme == Uri.UriSchemeHttp && url.Host == from ? url : null;

    /// <summary>null se não for uma TV LG com MAC (cada TV publica várias descrições, e só uma traz os MACs).</summary>
    public static TvDevice? ParseDescription(string xml, string address)
    {
        XDocument doc;
        try
        {
            using var reader = XmlReader.Create(new StringReader(xml), new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit });
            doc = XDocument.Load(reader);
        }
        catch (XmlException) { return null; }
        string? Value(string name) =>
            doc.Descendants().FirstOrDefault(e => e.Name.LocalName == name)?.Value.Trim() is { Length: > 0 } v ? v : null;
        var macs = new[] { Value("wiredMac"), Value("wifiMac") }.OfType<string>().Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        if (macs.Length == 0 || Value("UDN") is not { } id || Value("manufacturer")?.StartsWith("LG", StringComparison.OrdinalIgnoreCase) != true) return null;
        return new TvDevice(id, Value("friendlyName") ?? "TV LG", address, macs);
    }

    [GeneratedRegex(@"^LOCATION:[ \t]*(\S+)", RegexOptions.IgnoreCase | RegexOptions.Multiline)]
    private static partial Regex LocationHeader();
}
