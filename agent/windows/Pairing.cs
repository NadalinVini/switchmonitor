using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

namespace SwitchMonitor.Agent;

/// <summary>
/// Links de pareamento (formato em docs/arquitetura.md). Os dois carregam os mesmos parâmetros:
/// - AppLink  (switchmonitor://pair?...) é lido pelo scanner dentro do app;
/// - ExpoLink (exp://<hostname>.local:8081/--/pair?...) abre o app no Expo Go pela câmera do iPhone; o app pede para confirmar.
/// `host` leva o nome do PC na rede: se o roteador trocar o IP, o app procura `<host>.local` e depois a sub-rede.
/// O link do Expo Go usa `<host>.local` (mDNS) para sobreviver à troca de IP; `expoUseHostname: false` volta ao IP.
/// Com `expoHost`, o link do Expo Go aponta para outro computador (o Mac); o agente pareado continua sendo este PC.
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
        var expoAddress = ExternalExpo(config)
            ?? $"{(config.ExpoUseHostname ? $"{Network.HostName.ToLowerInvariant()}.local" : ip)}:{config.ExpoPort}";
        return new PairingLinks(ip, agentUrl, $"switchmonitor://pair?{query}", $"exp://{expoAddress}/--/pair?{query}");
    }

    /// <summary>`host:porta` do computador que serve o app no lugar do PC (`expoHost`), ou null se é o próprio PC.</summary>
    public static string? ExternalExpo(AgentConfig config)
    {
        var host = config.ExpoHost?.Trim();
        if (string.IsNullOrEmpty(host)) return null;
        return host.Contains(':') ? host : $"{host}:{config.ExpoPort}";
    }
}

public static class Network
{
    /// <summary>Nome do PC na rede (o mesmo que o Windows anuncia por mDNS como `<nome>.local`).</summary>
    public static string HostName => Dns.GetHostName();

    /// <summary>IPv4 da interface que tem gateway (a rede de casa), ignorando loopback e adaptadores virtuais.</summary>
    public static IPAddress? LanAddress() => LanInterface()?.Address;

    /// <summary>MAC da mesma interface de <see cref="LanAddress"/>, no formato AA:BB:CC:DD:EE:FF (para o Wake-on-LAN).</summary>
    public static string? LanMac()
    {
        var bytes = LanInterface()?.Nic.GetPhysicalAddress().GetAddressBytes();
        return bytes is { Length: > 0 } ? string.Join(":", bytes.Select(b => b.ToString("X2"))) : null;
    }

    /// <summary>A primeira interface ligada com gateway IPv4 e um IPv4 próprio, ignorando loopback e adaptadores virtuais.</summary>
    private static (NetworkInterface Nic, IPAddress Address)? LanInterface()
    {
        foreach (var n in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (n.OperationalStatus != OperationalStatus.Up
                || n.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel
                || n.Description.Contains("Virtual", StringComparison.OrdinalIgnoreCase)
                || n.Description.Contains("Hyper-V", StringComparison.OrdinalIgnoreCase)) continue;
            var p = n.GetIPProperties();
            if (!p.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any))) continue;
            var address = p.UnicastAddresses.Select(a => a.Address)
                .FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(a));
            if (address is not null) return (n, address);
        }
        return null;
    }

    public static bool IsListening(int port) =>
        IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(e => e.Port == port);
}
