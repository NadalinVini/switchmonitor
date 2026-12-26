using System.Runtime.InteropServices;
using System.Text;

namespace SwitchMonitor.Agent;

/// <summary>Fecha janelas de um programa pelo título, sem encerrar o programa (usado pelo Steam e pelo Hydra).</summary>
static class ProgramWindows
{
    const uint WM_CLOSE = 0x0010;

    /// <summary>Manda WM_CLOSE às janelas visíveis com <paramref name="title"/> no título e processo aceito por <paramref name="isProcess"/>. Devolve quantas achou.</summary>
    public static int Close(string title, Func<string, bool> isProcess)
    {
        var windows = new List<IntPtr>();
        EnumWindows((hWnd, _) =>
        {
            if (IsWindowVisible(hWnd) && Title(hWnd).Contains(title, StringComparison.OrdinalIgnoreCase) && Matches(hWnd, isProcess))
                windows.Add(hWnd);
            return true;
        }, IntPtr.Zero);
        foreach (var hWnd in windows) PostMessage(hWnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
        return windows.Count;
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
    static bool Matches(IntPtr hWnd, Func<string, bool> isProcess)
    {
        try
        {
            GetWindowThreadProcessId(hWnd, out var pid);
            using var process = System.Diagnostics.Process.GetProcessById((int)pid);
            return isProcess(process.ProcessName);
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
