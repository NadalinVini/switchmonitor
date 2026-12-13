<#
  ddc-probe.ps1 - Lê (e opcionalmente grava) o VCP 0x60 (Input Source) dos monitores via DDC/CI (Dxva2).

  Somente leitura (padrão):
    powershell -ExecutionPolicy Bypass -File .\scripts\ddc-probe.ps1

  Trocar a entrada de um monitor (o índice vem da listagem):
    powershell -ExecutionPolicy Bypass -File .\scripts\ddc-probe.ps1 -Index 0 -SetInput 0x11

  Valores MCCS usuais: 0x0F = DP1, 0x10 = DP2, 0x11 = HDMI1, 0x12 = HDMI2, 0x01 = VGA1.
#>
param(
    [int]$Index = -1,
    [string]$SetInput,
    [switch]$NoCapabilities
)

$src = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class Ddc {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct PHYSICAL_MONITOR {
        public IntPtr hPhysicalMonitor;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string szPhysicalMonitorDescription;
    }
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int l, t, r, b; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct MONITORINFOEX {
        public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szDevice;
    }
    delegate bool MonitorEnumProc(IntPtr hMon, IntPtr hdc, IntPtr rect, IntPtr data);

    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorEnumProc cb, IntPtr data);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr hMon, ref MONITORINFOEX mi);
    [DllImport("dxva2.dll", SetLastError = true)] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr hMon, out uint n);
    [DllImport("dxva2.dll", SetLastError = true)] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr hMon, uint n, [Out] PHYSICAL_MONITOR[] arr);
    [DllImport("dxva2.dll", SetLastError = true)] static extern bool DestroyPhysicalMonitor(IntPtr h);
    [DllImport("dxva2.dll", SetLastError = true)] static extern bool GetVCPFeatureAndVCPFeatureReply(IntPtr h, byte code, out uint type, out uint cur, out uint max);
    [DllImport("dxva2.dll", SetLastError = true)] static extern bool SetVCPFeature(IntPtr h, byte code, uint val);
    [DllImport("dxva2.dll", SetLastError = true)] static extern bool GetCapabilitiesStringLength(IntPtr h, out uint len);
    [DllImport("dxva2.dll", SetLastError = true, CharSet = CharSet.Ansi)] static extern bool CapabilitiesRequestAndCapabilitiesReply(IntPtr h, StringBuilder sb, uint len);

    public class Mon { public int Index; public string Device; public string Description; public IntPtr Handle; }

    public static List<Mon> List() {
        var list = new List<Mon>();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (h, dc, r, d) => {
            var mi = new MONITORINFOEX(); mi.cbSize = Marshal.SizeOf(mi); GetMonitorInfo(h, ref mi);
            uint n; if (!GetNumberOfPhysicalMonitorsFromHMONITOR(h, out n) || n == 0) return true;
            var arr = new PHYSICAL_MONITOR[n];
            if (!GetPhysicalMonitorsFromHMONITOR(h, n, arr)) return true;
            foreach (var p in arr) list.Add(new Mon { Index = list.Count, Device = mi.szDevice, Description = p.szPhysicalMonitorDescription, Handle = p.hPhysicalMonitor });
            return true;
        }, IntPtr.Zero);
        return list;
    }
    public static string GetVcp(IntPtr h, byte code) {
        uint t, c, m;
        if (!GetVCPFeatureAndVCPFeatureReply(h, code, out t, out c, out m)) return "ERRO 0x" + Marshal.GetLastWin32Error().ToString("X");
        // Alguns monitores devolvem o valor repetido em 2 bytes (ex.: 0x0F0F); o byte baixo e o codigo real.
        return "atual=0x" + c.ToString("X2") + " (byte baixo 0x" + (c & 0xFF).ToString("X2") + ") max=0x" + m.ToString("X2");
    }
    public static string SetVcp(IntPtr h, byte code, uint val) {
        return SetVCPFeature(h, code, val) ? "OK" : "ERRO 0x" + Marshal.GetLastWin32Error().ToString("X");
    }
    public static string Caps(IntPtr h) {
        uint len; if (!GetCapabilitiesStringLength(h, out len)) return "ERRO 0x" + Marshal.GetLastWin32Error().ToString("X");
        var sb = new StringBuilder((int)len);
        if (!CapabilitiesRequestAndCapabilitiesReply(h, sb, len)) return "ERRO 0x" + Marshal.GetLastWin32Error().ToString("X");
        return sb.ToString();
    }
    public static void Close(IntPtr h) { DestroyPhysicalMonitor(h); }
}
'@
if (-not ('Ddc' -as [type])) { Add-Type -TypeDefinition $src }

$mons = [Ddc]::List()
if ($mons.Count -eq 0) { Write-Output "Nenhum monitor fisico encontrado via Dxva2."; return }

try {
    if ($SetInput) {
        if ($Index -lt 0 -or $Index -ge $mons.Count) { throw "Informe -Index entre 0 e $($mons.Count - 1)." }
        $val = [Convert]::ToUInt32($SetInput, $(if ($SetInput -match '^0x') { 16 } else { 10 }))
        $m = $mons[$Index]
        Write-Output ("Gravando VCP 0x60 = 0x{0:X2} em [{1}] {2} {3}" -f $val, $m.Index, $m.Device, $m.Description)
        Write-Output ([Ddc]::SetVcp($m.Handle, 0x60, $val))
        return
    }
    foreach ($m in $mons) {
        Write-Output ("[{0}] {1}  {2}" -f $m.Index, $m.Device, $m.Description)
        Write-Output ("    VCP 0x60 (entrada): " + [Ddc]::GetVcp($m.Handle, 0x60))
        Write-Output ("    VCP 0x10 (brilho):  " + [Ddc]::GetVcp($m.Handle, 0x10))
        if (-not $NoCapabilities) {
            $caps = [Ddc]::Caps($m.Handle)
            $model = if ($caps -match 'model\(([^)]*)\)') { $Matches[1] } else { '?' }
            $inputs = if ($caps -match '60\(([^)]*)\)') { $Matches[1] } else { '(nao listado)' }
            Write-Output ("    Modelo (caps):      " + $model)
            Write-Output ("    Entradas em 60():   " + $inputs)
            Write-Output ("    Capabilities:       " + $caps)
        }
    }
} finally {
    foreach ($m in $mons) { [Ddc]::Close($m.Handle) }
}
