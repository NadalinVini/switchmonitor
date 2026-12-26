using System.ComponentModel;
using System.Diagnostics;

namespace SwitchMonitor.Agent;

/// <summary>Abre e fecha o Steam Big Picture. Só as ações fixas de <see cref="BigPictureAction"/>: nada vem como caminho ou comando.</summary>
public static class SteamControl
{
    public static (bool Ok, string? Message) Run(string action)
    {
        if (string.Equals(action, BigPictureAction.Open, StringComparison.OrdinalIgnoreCase)) return Open();
        if (string.Equals(action, BigPictureAction.Close, StringComparison.OrdinalIgnoreCase)) return Close();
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
    /// o Steam inteiro). Então fecha as janelas visíveis do Steam com "Big Picture" no título.
    /// </summary>
    static (bool Ok, string? Message) Close()
    {
        var closed = ProgramWindows.Close("Big Picture", name =>
            name.Equals("steam", StringComparison.OrdinalIgnoreCase) || name.Equals("steamwebhelper", StringComparison.OrdinalIgnoreCase));
        return (true, closed > 0 ? "fechado" : "já estava fechado");
    }
}
