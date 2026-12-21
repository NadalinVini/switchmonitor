using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

namespace SwitchMonitor.MacBridge;

/// <summary>Partes puras do Wake-on-LAN: ler o MAC, montar o pacote mágico e calcular o broadcast.</summary>
public static class Wol
{
    /// <summary>Aceita "AA-BB-CC-DD-EE-FF", "aa:bb:cc:dd:ee:ff" e "aabbccddeeff". Devolve null se não for um MAC.</summary>
    public static byte[]? ParseMac(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        var t = text.Trim();
        string hex;
        if (t.Length == 17)
        {
            var sep = t[2];
            if (sep != ':' && sep != '-') return null;
            for (var i = 2; i < 17; i += 3) if (t[i] != sep) return null;
            hex = t.Replace(sep.ToString(), "");
        }
        else hex = t;
        if (hex.Length != 12 || !hex.All(Uri.IsHexDigit)) return null;
        return Convert.FromHexString(hex);
    }

    /// <summary>MAC no formato "AA:BB:CC:DD:EE:FF".</summary>
    public static string FormatMac(byte[] mac) => string.Join(':', mac.Select(b => b.ToString("X2")));

    /// <summary>6 bytes 0xFF seguidos de 16 cópias do MAC (102 bytes).</summary>
    public static byte[] MagicPacket(byte[] mac)
    {
        if (mac.Length != 6) throw new ArgumentException("O MAC tem 6 bytes.", nameof(mac));
        var packet = new byte[102];
        for (var i = 0; i < 6; i++) packet[i] = 0xFF;
        for (var r = 0; r < 16; r++) Buffer.BlockCopy(mac, 0, packet, 6 + r * 6, 6);
        return packet;
    }

    /// <summary>Endereço de broadcast da sub-rede (IPv4): ip OR (NOT máscara).</summary>
    public static IPAddress Broadcast(IPAddress ip, IPAddress mask)
    {
        var a = ip.GetAddressBytes();
        var m = mask.GetAddressBytes();
        if (a.Length != 4 || m.Length != 4) throw new ArgumentException("Só IPv4.");
        var b = new byte[4];
        for (var i = 0; i < 4; i++) b[i] = (byte)(a[i] | ~m[i]);
        return new IPAddress(b);
    }

    /// <summary>255.255.255.255 e o broadcast de cada interface IPv4 ativa (sem loopback), sem repetir.</summary>
    public static List<IPAddress> Targets()
    {
        var list = new List<IPAddress> { IPAddress.Broadcast };
        foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (nic.OperationalStatus != OperationalStatus.Up || nic.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
            foreach (var u in nic.GetIPProperties().UnicastAddresses)
            {
                if (u.Address.AddressFamily != AddressFamily.InterNetwork || u.IPv4Mask is null) continue;
                var b = Broadcast(u.Address, u.IPv4Mask);
                if (!list.Contains(b)) list.Add(b);
            }
        }
        return list;
    }

    /// <summary>Manda o pacote 3 vezes para cada destino, na porta 9. Devolve quantos envios deram certo.</summary>
    public static async Task<int> SendAsync(byte[] mac, IEnumerable<IPAddress> targets)
    {
        var packet = MagicPacket(mac);
        using var udp = new UdpClient(AddressFamily.InterNetwork) { EnableBroadcast = true };
        var ok = 0;
        for (var round = 0; round < 3; round++)
        {
            foreach (var t in targets)
            {
                try { await udp.SendAsync(packet, packet.Length, new IPEndPoint(t, 9)); ok++; }
                catch (SocketException) { }
            }
            if (round < 2) await Task.Delay(100);
        }
        return ok;
    }
}
