using System.Runtime.InteropServices;

namespace SwitchMonitor.Agent;

/// <summary>Saída de áudio do Windows. <c>State</c>: "active" ou "unplugged" (ex.: TV desligada na área de trabalho).</summary>
public sealed record AudioDeviceDto(string Id, string Name, string State, bool IsDefault);

/// <summary>
/// <c>DeviceId</c>: a saída usada de fato (pode ser outra, de mesmo nome, se o id salvo mudou).
/// <c>Reason</c>: "not-found" (a saída não existe mais), "unavailable" (existe, mas está desconectada) ou null.
/// </summary>
public sealed record AudioApplyResult(bool Ok, string? Error, string DeviceId, string? Name, string? Reason = null);

/// <summary>
/// Lista as saídas de áudio (Core Audio, IMMDeviceEnumerator) e define a saída padrão. Para definir a padrão
/// não há API documentada: usamos IPolicyConfig, a mesma interface que o painel de Som do Windows usa
/// (também usada por SoundSwitch, EarTrumpet e AudioDeviceCmdlets).
/// </summary>
public sealed class AudioService(ILogger<AudioService> log)
{
    public IReadOnlyList<AudioDeviceDto> List()
    {
        var enumerator = (Com.IMMDeviceEnumerator)new Com.MMDeviceEnumerator();
        try
        {
            var defaultId = DefaultId(enumerator);
            Check(enumerator.EnumAudioEndpoints(Com.EDataFlow.Render, Com.DEVICE_STATE_ACTIVE | Com.DEVICE_STATE_UNPLUGGED, out var collection));
            Check(collection.GetCount(out var count));
            var list = new List<AudioDeviceDto>();
            for (uint i = 0; i < count; i++)
            {
                if (collection.Item(i, out var device) != 0) continue;
                // Uma saída sendo recriada (telas acabaram de mudar) pode falhar sozinha: pula só ela.
                try { list.Add(Describe(device, defaultId)); }
                catch (COMException) { }
                finally { Marshal.ReleaseComObject(device); }
            }
            Marshal.ReleaseComObject(collection);
            return list.OrderByDescending(d => d.State == "active").ThenBy(d => d.Name).ToList();
        }
        finally { Marshal.ReleaseComObject(enumerator); }
    }

    /// <summary>
    /// Define a saída padrão (multimídia, console e comunicação). A saída HDMI de uma tela só fica ativa depois
    /// que a tela liga, então espera até <paramref name="waitForActive"/> o dispositivo aparecer.
    /// O id de uma saída HDMI pode mudar quando as telas são religadas; se o id salvo não estiver ativo, vale uma
    /// saída ativa com o mesmo nome (<paramref name="deviceName"/>), e o id novo volta no resultado.
    /// </summary>
    public async Task<AudioApplyResult> SetDefaultAsync(string deviceId, string? deviceName, TimeSpan waitForActive, CancellationToken ct)
    {
        var deadline = DateTime.UtcNow + waitForActive;
        AudioDeviceDto? device = null;
        while (true)
        {
            IReadOnlyList<AudioDeviceDto> all;
            // Logo depois de ligar/desligar telas, o Windows recria as saídas HDMI e a enumeração pode falhar.
            try { all = List(); }
            catch (Exception ex) when (ex is COMException or InvalidCastException)
            {
                log.LogWarning("Áudio: falha ao listar saídas ({Error}); tentando de novo", ex.Message);
                if (DateTime.UtcNow >= deadline) throw;
                await Task.Delay(500, ct);
                continue;
            }
            device = all.FirstOrDefault(d => string.Equals(d.Id, deviceId, StringComparison.OrdinalIgnoreCase));
            if (device?.State != "active" && !string.IsNullOrWhiteSpace(deviceName)
                && all.FirstOrDefault(d => d.State == "active" && SameName(d.Name, deviceName)) is { } byName)
            {
                log.LogInformation("Áudio: id salvo {Old} não está ativo; usando {Name} pelo nome ({New})", deviceId, byName.Name, byName.Id);
                device = byName;
            }
            if (device?.State == "active" || DateTime.UtcNow >= deadline) break;
            await Task.Delay(500, ct);
        }
        if (device is null)
        {
            log.LogWarning("Áudio: saída {Name} ({Id}) não encontrada", deviceName, deviceId);
            return new AudioApplyResult(false, $"Não encontrei a saída de áudio {deviceName ?? "do modo"} neste PC.", deviceId, deviceName, "not-found");
        }
        if (device.State != "active")
            return new AudioApplyResult(false, $"{device.Name} não está disponível (tela desligada ou cabo solto).", device.Id, device.Name, "unavailable");
        return SetDefault(device);
    }

    /// <summary>Torna a saída a padrão (console, multimídia e comunicação). Se ela já é a padrão, devolve ok sem chamar nada.</summary>
    public AudioApplyResult SetDefault(AudioDeviceDto device)
    {
        if (device.IsDefault) return new AudioApplyResult(true, null, device.Id, device.Name);

        var policy = (Com.IPolicyConfig)new Com.PolicyConfigClient();
        try
        {
            foreach (var role in new[] { Com.ERole.Console, Com.ERole.Multimedia, Com.ERole.Communications })
            {
                var hr = policy.SetDefaultEndpoint(device.Id, role);
                if (hr != 0) return new AudioApplyResult(false, $"SetDefaultEndpoint falhou (0x{hr:X8}).", device.Id, device.Name);
            }
        }
        finally { Marshal.ReleaseComObject(policy); }
        log.LogInformation("Áudio padrão -> {Name} ({Id})", device.Name, device.Id);
        return new AudioApplyResult(true, null, device.Id, device.Name);
    }

    internal static bool SameName(string a, string b) => string.Equals(a.Trim(), b.Trim(), StringComparison.OrdinalIgnoreCase);

    private static string? DefaultId(Com.IMMDeviceEnumerator e)
    {
        if (e.GetDefaultAudioEndpoint(Com.EDataFlow.Render, Com.ERole.Multimedia, out var d) != 0) return null;
        try { return d.GetId(out var id) == 0 ? id : null; }
        finally { Marshal.ReleaseComObject(d); }
    }

    private static AudioDeviceDto Describe(Com.IMMDevice device, string? defaultId)
    {
        Check(device.GetId(out var id));
        Check(device.GetState(out var state));
        string name = id;
        if (device.OpenPropertyStore(0 /* STGM_READ */, out var store) == 0)
        {
            var key = Com.PKEY_Device_FriendlyName;
            if (store.GetValue(ref key, out var pv) == 0)
            {
                if (pv.vt == 31 /* VT_LPWSTR */ && pv.pointer != IntPtr.Zero) name = Marshal.PtrToStringUni(pv.pointer) ?? id;
                Com.PropVariantClear(ref pv);
            }
            Marshal.ReleaseComObject(store);
        }
        return new AudioDeviceDto(id, name, state == Com.DEVICE_STATE_ACTIVE ? "active" : "unplugged",
            string.Equals(id, defaultId, StringComparison.OrdinalIgnoreCase));
    }

    private static void Check(int hr)
    {
        if (hr != 0) Marshal.ThrowExceptionForHR(hr);
    }

    // ---------------- COM ----------------
    private static class Com
    {
        public const uint DEVICE_STATE_ACTIVE = 0x1;
        public const uint DEVICE_STATE_UNPLUGGED = 0x8;

        public enum EDataFlow { Render = 0, Capture = 1, All = 2 }
        public enum ERole { Console = 0, Multimedia = 1, Communications = 2 }

        [StructLayout(LayoutKind.Sequential)]
        public struct PROPERTYKEY { public Guid fmtid; public uint pid; }

        public static readonly PROPERTYKEY PKEY_Device_FriendlyName = new() { fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 };

        [StructLayout(LayoutKind.Sequential)]
        public struct PROPVARIANT { public ushort vt; public ushort r1, r2, r3; public IntPtr pointer; public IntPtr pointer2; }

        [DllImport("ole32.dll")] public static extern int PropVariantClear(ref PROPVARIANT pv);

        [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
        public class MMDeviceEnumerator { }

        [ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")]
        public class PolicyConfigClient { }

        [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IMMDeviceEnumerator
        {
            [PreserveSig] int EnumAudioEndpoints(EDataFlow dataFlow, uint stateMask, out IMMDeviceCollection devices);
            [PreserveSig] int GetDefaultAudioEndpoint(EDataFlow dataFlow, ERole role, out IMMDevice device);
            [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
            [PreserveSig] int RegisterEndpointNotificationCallback(IntPtr client);
            [PreserveSig] int UnregisterEndpointNotificationCallback(IntPtr client);
        }

        [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IMMDeviceCollection
        {
            [PreserveSig] int GetCount(out uint count);
            [PreserveSig] int Item(uint index, out IMMDevice device);
        }

        [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IMMDevice
        {
            [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
            [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
            [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
            [PreserveSig] int GetState(out uint state);
        }

        [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IPropertyStore
        {
            [PreserveSig] int GetCount(out uint count);
            [PreserveSig] int GetAt(uint index, out PROPERTYKEY key);
            [PreserveSig] int GetValue(ref PROPERTYKEY key, out PROPVARIANT value);
            [PreserveSig] int SetValue(ref PROPERTYKEY key, ref PROPVARIANT value);
            [PreserveSig] int Commit();
        }

        /// <summary>Não documentada; ordem da vtable do Windows 7 em diante. Só SetDefaultEndpoint é usada.</summary>
        [ComImport, Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        public interface IPolicyConfig
        {
            [PreserveSig] int GetMixFormat(IntPtr a, IntPtr b);
            [PreserveSig] int GetDeviceFormat(IntPtr a, int b, IntPtr c);
            [PreserveSig] int ResetDeviceFormat(IntPtr a);
            [PreserveSig] int SetDeviceFormat(IntPtr a, IntPtr b, IntPtr c);
            [PreserveSig] int GetProcessingPeriod(IntPtr a, int b, IntPtr c, IntPtr d);
            [PreserveSig] int SetProcessingPeriod(IntPtr a, IntPtr b);
            [PreserveSig] int GetShareMode(IntPtr a, IntPtr b);
            [PreserveSig] int SetShareMode(IntPtr a, IntPtr b);
            [PreserveSig] int GetPropertyValue(IntPtr a, IntPtr b, IntPtr c);
            [PreserveSig] int SetPropertyValue(IntPtr a, IntPtr b, IntPtr c);
            [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string deviceId, ERole role);
            [PreserveSig] int SetEndpointVisibility(IntPtr a, int b);
        }
    }
}
