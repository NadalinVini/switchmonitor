using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace SwitchMonitor.Agent;

/// <summary>Abre e fecha o Steam Big Picture. Só as ações fixas de <see cref="SteamAction"/>: nada vem como caminho ou comando.</summary>
public static class SteamControl
{
    const uint WM_CLOSE = 0x0010;

    public static (bool Ok, string? Message) Run(string action)
    {
        if (string.Equals(action, SteamAction.Open, StringComparison.OrdinalIgnoreCase)) return Open();
        if (string.Equals(action, SteamAction.Close, StringComparison.OrdinalIgnoreCase)) return Close();
        return (false, $"Ação do Steam desconhecida: {action}.");
    }

    static (bool Ok, string? Message) Open()
    {
        try
        {
            using var _ = Process.Start(new ProcessStartInfo("steam://open/bigpicture") { UseShellExecute = true });
            return (true, "abrindo");
        }
        catch (Win32Exception) { return (false, "Não consegui abrir o Steam. Ele está instalado neste PC?"); }
    }

    /// <summary>
    /// A wiki da Valve não documenta um comando que feche só o Big Picture (conferido em 2026-12-21; steam://exit fecha
    /// o Steam inteiro). Então manda WM_CLOSE às janelas visíveis do Steam com "Big Picture" no título.
    /// </summary>
    static (bool Ok, string? Message) Close()
    {
        var windows = new List<IntPtr>();
        EnumWindows((hWnd, _) =>
        {
            if (IsWindowVisible(hWnd) && Title(hWnd).Contains("Big Picture", StringComparison.OrdinalIgnoreCase) && IsSteam(hWnd))
                windows.Add(hWnd);
            return true;
        }, IntPtr.Zero);
        foreach (var hWnd in windows) PostMessage(hWnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
        return (true, windows.Count > 0 ? "fechado" : "já estava fechado");
    }

    static string Title(IntPtr hWnd)
    {
        var length = GetWindowTextLength(hWnd);
        if (length <= 0) return "";
        var text = new StringBuilder(length + 1);
        GetWindowText(hWnd, text, text.Capacity);
        return text.ToString();
    }

    /// <summary>Roda dentro do callback do EnumWindows, então nenhuma exceção pode escapar.</summary>
    static bool IsSteam(IntPtr hWnd)
    {
        try
        {
            GetWindowThreadProcessId(hWnd, out var pid);
            using var process = Process.GetProcessById((int)pid);
            return process.ProcessName.Equals("steam", StringComparison.OrdinalIgnoreCase)
                || process.ProcessName.Equals("steamwebhelper", StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception) { return false; }   // o processo já saiu, ou o Windows não deixou ler
    }

    delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int maxCount);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
}
