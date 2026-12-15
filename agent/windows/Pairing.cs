using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

namespace SwitchMonitor.Agent;

/// <summary>
/// Links de pareamento (formato em docs/arquitetura.md). Os dois carregam os mesmos parâmetros:
/// - AppLink  (switchmonitor://pair?...) é lido pelo scanner dentro do app;
/// - ExpoLink (exp://ip:8081/--/pair?...) abre o app no Expo Go e já pareia, pela câmera do iPhone.
/// `host` leva o nome do PC na rede: se o roteador trocar o IP, o app procura `<host>.local` e depois a sub-rede.
/// Com `expoUseHostname`, o link do Expo Go usa `<host>.local` no lugar do IP (sobrevive à troca de IP, se o
/// iPhone resolver mDNS; ver docs/arquitetura.md).
/// </summary>
public sealed record PairingLinks(string Address, string AgentUrl, string AppLink, string ExpoLink)
{
    public static PairingLinks Build(AgentConfig config)
    {
        var ip = Network.LanAddress()?.ToString() ?? "127.0.0.1";
        var agentUrl = $"http://{ip}:{config.Port}";
        var query = string.Join("&",
            "v=1",
            $"id={Uri.EscapeDataString(config.Id)}",
            $"name={Uri.EscapeDataString(config.Name)}",
            "os=windows",
            $"url={Uri.EscapeDataString(agentUrl)}",
            $"token={Uri.EscapeDataString(config.Token)}",
            $"host={Uri.EscapeDataString(Network.HostName)}");
        var expoHost = config.ExpoUseHostname ? $"{Network.HostName.ToLowerInvariant()}.local" : ip;
        return new PairingLinks(ip, agentUrl, $"switchmonitor://pair?{query}", $"exp://{expoHost}:{config.ExpoPort}/--/pair?{query}");
    }
}

public static class Network
{
    /// <summary>Nome do PC na rede (o mesmo que o Windows anuncia por mDNS como `<nome>.local`).</summary>
    public static string HostName => Dns.GetHostName();

    /// <summary>IPv4 da interface que tem gateway (a rede de casa), ignorando loopback e adaptadores virtuais.</summary>
    public static IPAddress? LanAddress()
    {
        var candidates = NetworkInterface.GetAllNetworkInterfaces()
            .Where(n => n.OperationalStatus == OperationalStatus.Up
                        && n.NetworkInterfaceType is not (NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel)
                        && !n.Description.Contains("Virtual", StringComparison.OrdinalIgnoreCase)
                        && !n.Description.Contains("Hyper-V", StringComparison.OrdinalIgnoreCase))
            .Select(n => n.GetIPProperties())
            .Where(p => p.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any)))
            .SelectMany(p => p.UnicastAddresses)
            .Select(a => a.Address)
            .Where(a => a.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(a))
            .ToList();
        return candidates.FirstOrDefault();
    }

    public static bool IsListening(int port) =>
        IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(e => e.Port == port);
}
