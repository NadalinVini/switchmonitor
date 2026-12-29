using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace SwitchMonitor.Agent;

public sealed record MonitorDto(
    string Id,
    string Manufacturer,
    string Model,
    string? Serial,
    string Connection,
    string GdiDevice,
    bool Ddc,
    int? CurrentInput,
    int[] SupportedInputs);

public sealed record SwitchResult(string MonitorId, int Input, bool Ok, int Attempts, bool? Verified, string? Error);

/// <summary>
/// Enumera os monitores via Dxva2, identifica cada um pelo EDID (série) e troca a entrada via VCP 0x60.
/// Todas as operações DDC são serializadas: o barramento I2C não gosta de comandos concorrentes.
/// </summary>
public sealed class MonitorService(ILogger<MonitorService> log)
{
    private const byte VcpInput = 0x60;
    private readonly SemaphoreSlim _lock = new(1, 1);
    private readonly Dictionary<string, int[]> _capsCache = new();

    private sealed record Physical(IntPtr Handle, string GdiDevice, string Description);

    private sealed record TargetInfo(string DevicePath, string FriendlyName, uint OutputTechnology);

    public async Task<IReadOnlyList<MonitorDto>> ListAsync()
    {
        await _lock.WaitAsync();
        try { return WithMonitors(list => list.Select(m => m.Dto).ToList()); }
        finally { _lock.Release(); }
    }

    public async Task<SwitchResult?> SetInputAsync(string monitorId, int input, CancellationToken ct = default)
    {
        await _lock.WaitAsync(ct);
        try
        {
            // Os handles só valem dentro do WithMonitorsAsync, então a troca acontece lá dentro.
            return await WithMonitorsAsync(async list =>
            {
                var target = list.FirstOrDefault(m => string.Equals(m.Dto.Id, monitorId, StringComparison.OrdinalIgnoreCase));
                if (target is null) return (SwitchResult?)null;

                string? lastError = null;
                for (var attempt = 1; attempt <= 3; attempt++)
                {
                    if (Native.SetVCPFeature(target.Handle, VcpInput, (uint)input))
                    {
                        log.LogInformation("Monitor {Id} ({Model}) -> entrada 0x{Input:X2} (tentativa {Attempt})", target.Dto.Id, target.Dto.Model, input, attempt);
                        await Task.Delay(1500, ct);
                        var now = ReadInput(target.Handle);
                        bool? verified = now is null ? null : now == input;
                        return new SwitchResult(target.Dto.Id, input, true, attempt, verified, null);
                    }
                    lastError = $"SetVCPFeature falhou (0x{Marshal.GetLastWin32Error():X})";
                    log.LogWarning("Monitor {Id}: {Error} na tentativa {Attempt}", target.Dto.Id, lastError, attempt);
                    await Task.Delay(400, ct);
                }
                return new SwitchResult(target.Dto.Id, input, false, 3, null, lastError);
            });
        }
        finally { _lock.Release(); }
    }

    // ------------------------------------------------------------------

    private sealed record Live(IntPtr Handle, MonitorDto Dto);

    private T WithMonitors<T>(Func<List<Live>, T> body) =>
        WithMonitorsAsync(list => Task.FromResult(body(list))).GetAwaiter().GetResult();

    private async Task<T> WithMonitorsAsync<T>(Func<List<Live>, Task<T>> body)
    {
        var physicals = EnumeratePhysical();
        try
        {
            var targets = QueryTargetsByGdiDevice();
            var byGdiIndex = new Dictionary<string, int>();
            var live = new List<Live>();
            foreach (var p in physicals)
            {
                // Vários monitores físicos no mesmo GDI só acontecem em modo clone; pegamos na ordem.
                var idx = byGdiIndex.GetValueOrDefault(p.GdiDevice);
                byGdiIndex[p.GdiDevice] = idx + 1;
                targets.TryGetValue(p.GdiDevice, out var list);
                var t = list is not null && idx < list.Count ? list[idx] : null;
                live.Add(new Live(p.Handle, Describe(p, t)));
            }
            return await body(live);
        }
        finally
        {
            foreach (var p in physicals) Native.DestroyPhysicalMonitor(p.Handle);
        }
    }

    private MonitorDto Describe(Physical p, TargetInfo? t)
    {
        var edid = t is null ? null : Edid.TryRead(t.DevicePath);
        var manufacturer = edid?.Manufacturer ?? "?";
        var model = edid?.Name ?? (string.IsNullOrWhiteSpace(t?.FriendlyName) ? p.Description : t!.FriendlyName);
        var serial = edid?.Serial;
        var id = t is not null
            ? MonitorIdentity.For(t.DevicePath, edid)
            : $"{manufacturer}-0000-{p.GdiDevice.Replace("\\\\.\\", "")}";

        var current = ReadInput(p.Handle);
        // Logo após uma troca, o monitor pode falhar nas leituras; se já respondeu DDC antes, continua "com DDC".
        var ddc = current is not null
                  || Native.GetVCPFeatureAndVCPFeatureReply(p.Handle, 0x10, out _, out _, out _)
                  || (_capsCache.TryGetValue(id, out var known) && known.Length > 0);
        log.LogDebug("  {Dev} {Model}: entrada={Input} ddc={Ddc} conexão={Conn}", p.GdiDevice, model, current, ddc,
            t is null ? "?" : Native.OutputTechnologyName(t.OutputTechnology));

        int[] supported = [];
        if (ddc)
        {
            if (!_capsCache.TryGetValue(id, out supported!))
            {
                supported = ReadSupportedInputs(p.Handle);
                _capsCache[id] = supported;
            }
        }

        return new MonitorDto(id, manufacturer, model, serial,
            t is null ? "Desconhecida" : Native.OutputTechnologyName(t.OutputTechnology),
            p.GdiDevice, ddc, current, supported);
    }

    /// <summary>Lê 0x60 e devolve o byte baixo (alguns monitores devolvem 0x0F0F para DP1).</summary>
    private static int? ReadInput(IntPtr h) =>
        Native.GetVCPFeatureAndVCPFeatureReply(h, VcpInput, out _, out var cur, out _) ? (int)(cur & 0xFF) : null;

    private static int[] ReadSupportedInputs(IntPtr h)
    {
        if (!Native.GetCapabilitiesStringLength(h, out var len) || len == 0) return [];
        var sb = new StringBuilder((int)len);
        if (!Native.CapabilitiesRequestAndCapabilitiesReply(h, sb, len)) return [];
        var m = Regex.Match(sb.ToString(), @"\b60\(([0-9A-Fa-f\s]*)\)");
        if (!m.Success) return [];
        return m.Groups[1].Value.Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Select(s => Convert.ToInt32(s, 16)).Distinct().ToArray();
    }

    private List<Physical> EnumeratePhysical()
    {
        var result = new List<Physical>();
        var hmons = 0;
        var ok = Native.EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (hMon, _, _, _) =>
        {
            hmons++;
            var info = new Native.MONITORINFOEX { cbSize = Marshal.SizeOf<Native.MONITORINFOEX>() };
            var infoOk = Native.GetMonitorInfo(hMon, ref info);
            if (!Native.GetNumberOfPhysicalMonitorsFromHMONITOR(hMon, out var n) || n == 0)
            {
                log.LogWarning("HMONITOR 0x{H:X} ({Dev}, info={InfoOk}): GetNumberOfPhysicalMonitors falhou n={N} erro=0x{Err:X}",
                    hMon, info.szDevice, infoOk, n, Marshal.GetLastWin32Error());
                return true;
            }
            var arr = new Native.PHYSICAL_MONITOR[n];
            if (!Native.GetPhysicalMonitorsFromHMONITOR(hMon, n, arr))
            {
                log.LogWarning("HMONITOR 0x{H:X} ({Dev}): GetPhysicalMonitors falhou erro=0x{Err:X}", hMon, info.szDevice, Marshal.GetLastWin32Error());
                return true;
            }
            result.AddRange(arr.Select(a => new Physical(a.hPhysicalMonitor, info.szDevice, a.szPhysicalMonitorDescription)));
            return true;
        }, IntPtr.Zero);
        log.LogDebug("Enumeração: EnumDisplayMonitors={Ok} hmonitors={HMons} físicos={Phys}", ok, hmons, result.Count);
        return result;
    }

    /// <summary>Mapeia \\.\DISPLAYn -> (caminho do dispositivo, nome, tipo de conexão) via DisplayConfig.</summary>
    private Dictionary<string, List<TargetInfo>> QueryTargetsByGdiDevice()
    {
        var map = new Dictionary<string, List<TargetInfo>>(StringComparer.OrdinalIgnoreCase);
        if (Native.GetDisplayConfigBufferSizes(Native.QDC_ONLY_ACTIVE_PATHS, out var np, out var nm) != 0) return map;
        var paths = new Native.DISPLAYCONFIG_PATH_INFO[np];
        var modes = new Native.DISPLAYCONFIG_MODE_INFO[nm];
        if (Native.QueryDisplayConfig(Native.QDC_ONLY_ACTIVE_PATHS, ref np, paths, ref nm, modes, IntPtr.Zero) != 0)
        {
            log.LogWarning("QueryDisplayConfig falhou; tipo de conexão e EDID ficarão indisponíveis");
            return map;
        }

        foreach (var path in paths.Take((int)np))
        {
            var src = new Native.DISPLAYCONFIG_SOURCE_DEVICE_NAME();
            src.header.type = Native.DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME;
            src.header.size = (uint)Marshal.SizeOf<Native.DISPLAYCONFIG_SOURCE_DEVICE_NAME>();
            src.header.adapterId = path.sourceInfo.adapterId;
            src.header.id = path.sourceInfo.id;
            if (Native.DisplayConfigGetDeviceInfo(ref src) != 0) continue;

            var tgt = new Native.DISPLAYCONFIG_TARGET_DEVICE_NAME();
            tgt.header.type = Native.DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME;
            tgt.header.size = (uint)Marshal.SizeOf<Native.DISPLAYCONFIG_TARGET_DEVICE_NAME>();
            tgt.header.adapterId = path.targetInfo.adapterId;
            tgt.header.id = path.targetInfo.id;
            if (Native.DisplayConfigGetDeviceInfo(ref tgt) != 0) continue;

            if (!map.TryGetValue(src.viewGdiDeviceName, out var list)) map[src.viewGdiDeviceName] = list = [];
            list.Add(new TargetInfo(tgt.monitorDevicePath, tgt.monitorFriendlyDeviceName, tgt.outputTechnology));
        }
        return map;
    }
}

/// <summary>
/// Id do monitor, igual em /monitors e /displays: a série do EDID; sem série (ex.: TV, que grava
/// 0x01010101), fabricante + produto + UID da porta. O UID vem do caminho do dispositivo e não muda quando
/// o Windows desliga a tela (o \\.\DISPLAYn muda).
/// </summary>
internal static class MonitorIdentity
{
    public static string For(string devicePath, Edid? edid)
    {
        if (!string.IsNullOrWhiteSpace(edid?.Serial)) return edid!.Serial!;
        var parts = devicePath.TrimStart('\\', '?').Split('#');
        var instance = parts.Length >= 3 ? parts[2] : devicePath;
        var uid = instance.Split('&').Last();
        return $"{edid?.Manufacturer ?? "?"}-{edid?.ProductCode ?? 0:X4}-{uid}";
    }
}

/// <summary>Lê o EDID do registro a partir do caminho \\?\DISPLAY#ACM0002#5&amp;...&amp;UID4357#{guid}.</summary>
public sealed record Edid(string Manufacturer, int ProductCode, string? Name, string? Serial, int? HdmiPort = null)
{
    public static Edid? TryRead(string devicePath)
    {
        try
        {
            var parts = devicePath.TrimStart('\\', '?').Split('#');
            if (parts.Length < 3) return null;
            using var key = Registry.LocalMachine.OpenSubKey($@"SYSTEM\CurrentControlSet\Enum\{parts[0]}\{parts[1]}\{parts[2]}\Device Parameters");
            if (key?.GetValue("EDID") is not byte[] e || e.Length < 128) return null;
            return Parse(e);
        }
        catch { return null; }
    }

    public static Edid Parse(byte[] e)
    {
        var m = (e[8] << 8) | e[9];
        var mfr = new string([(char)('A' - 1 + ((m >> 10) & 0x1F)), (char)('A' - 1 + ((m >> 5) & 0x1F)), (char)('A' - 1 + (m & 0x1F))]);
        var product = e[10] | (e[11] << 8);
        string? name = null, serial = null;
        for (var off = 54; off <= 108; off += 18)
        {
            if (e[off] != 0 || e[off + 1] != 0 || e[off + 2] != 0) continue;
            var text = Encoding.ASCII.GetString(e, off + 5, 13).Split('\n')[0].Trim();
            if (e[off + 3] == 0xFC) name = text;
            else if (e[off + 3] == 0xFF) serial = text;
        }
        if (string.IsNullOrWhiteSpace(serial))
        {
            var num = BitConverter.ToUInt32(e, 12);
            if (num != 0 && num != 0x01010101) serial = num.ToString();
        }
        return new Edid(mfr, product, name, serial, ReadHdmiPort(e));
    }

    /// <summary>
    /// Entrada HDMI da tela em que este PC está: o primeiro dígito do endereço físico HDMI (2.0.0.0 = HDMI 2), que a tela
    /// grava no bloco do fabricante HDMI (OUI 03-0C-00) da extensão CTA-861. null = sem essa informação.
    /// </summary>
    public static int? ReadHdmiPort(byte[] e)
    {
        const int ext = 128;
        if (e.Length < 256 || e[ext] != 0x02) return null;
        var end = Math.Min(ext + e[ext + 2], 255);
        for (var i = ext + 4; i < end; i += 1 + (e[i] & 0x1F))
        {
            var length = e[i] & 0x1F;
            if (e[i] >> 5 != 3 || length < 5 || i + length >= end) continue;
            if (e[i + 1] != 0x03 || e[i + 2] != 0x0C || e[i + 3] != 0x00) continue;
            return e[i + 4] >> 4 is var port and > 0 ? port : null;
        }
        return null;
    }
}
