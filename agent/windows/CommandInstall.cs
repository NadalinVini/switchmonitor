using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace SwitchMonitor.Agent;

/// <summary>
/// <c>--install-command</c>: põe a pasta do exe (onde fica o switchmonitor.exe) no Path do usuário
/// (HKCU\Environment), sem duplicar e sem mexer no Path da máquina.
/// </summary>
internal static class CommandInstall
{
    const int HWND_BROADCAST = 0xFFFF;
    const int WM_SETTINGCHANGE = 0x001A;
    const uint SMTO_ABORTIFHUNG = 0x0002;

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr SendMessageTimeout(IntPtr hWnd, int msg, IntPtr wParam, string lParam, uint flags, uint timeout, out IntPtr result);

    /// <summary>true = acrescentou; false = já estava no Path.</summary>
    public static bool Install()
    {
        var exe = Environment.ProcessPath ?? throw new InvalidOperationException("Caminho do executável desconhecido.");
        var folder = Path.GetFullPath(Path.GetDirectoryName(exe)!).TrimEnd('\\');

        using var key = Registry.CurrentUser.CreateSubKey("Environment");
        // DoNotExpandEnvironmentNames: preserva %USERPROFILE% e afins do Path que já existe.
        var raw = key.GetValue("Path", null, RegistryValueOptions.DoNotExpandEnvironmentNames);
        if (raw is not null and not string)
            throw new FormatException("O Path do usuário tem um formato inesperado; nada foi mudado.");
        var current = raw as string ?? "";
        var kind = raw is null ? RegistryValueKind.ExpandString : key.GetValueKind("Path");
        var parts = current.Split(';', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Any(p => string.Equals(Environment.ExpandEnvironmentVariables(p).TrimEnd('\\'), folder, StringComparison.OrdinalIgnoreCase)))
            return false;

        var next = string.Join(';', parts.Append(folder));
        key.SetValue("Path", next, kind == RegistryValueKind.String ? RegistryValueKind.String : RegistryValueKind.ExpandString);
        SendMessageTimeout(HWND_BROADCAST, WM_SETTINGCHANGE, IntPtr.Zero, "Environment", SMTO_ABORTIFHUNG, 5000, out _);
        return true;
    }
}
