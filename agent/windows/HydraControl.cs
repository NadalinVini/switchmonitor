using System.ComponentModel;
using System.Diagnostics;
using Microsoft.Win32;

namespace SwitchMonitor.Agent;

/// <summary>
/// Abre e fecha o Big Picture do Hydra Launcher. Só as ações fixas de <see cref="BigPictureAction"/>: nada vem do app como
/// caminho ou comando; o executável é o que o próprio Hydra registrou no Windows para os links hydralauncher://.
/// </summary>
public static class HydraControl
{
    const string CommandKey = @"hydralauncher\shell\open\command";
    const string NotFound = "Não encontrei o Hydra. Ele está instalado neste PC?";

    public static (bool Ok, string? Message) Run(string action)
    {
        if (string.Equals(action, BigPictureAction.Open, StringComparison.OrdinalIgnoreCase)) return Open();
        if (string.Equals(action, BigPictureAction.Close, StringComparison.OrdinalIgnoreCase)) return Close();
        return (false, $"Ação do Hydra desconhecida: {action}.");
    }

    /// <summary>
    /// O Hydra não tem link para o Big Picture (nada como steam://open/bigpicture), só o parâmetro --big-picture. Com o Hydra já
    /// aberto, a segunda execução passa o parâmetro para a primeira e sai (conferido no código da 5.0.4 em 2026-12-26).
    /// </summary>
    static (bool Ok, string? Message) Open()
    {
        using var key = Registry.ClassesRoot.OpenSubKey(CommandKey);
        if (ExeFromCommand(key?.GetValue(null) as string) is not { } exe || !File.Exists(exe)) return (false, NotFound);
        try
        {
            using var _ = Process.Start(new ProcessStartInfo(exe, "--big-picture")
            {
                UseShellExecute = true,
                WorkingDirectory = Path.GetDirectoryName(exe),
            });
            return (true, "abrindo");
        }
        catch (Win32Exception) { return (false, "Não consegui abrir o Hydra."); }
    }

    /// <summary>O Big Picture é uma janela própria, "Hydra Big Picture"; ao fechar, o Hydra volta para a janela normal.</summary>
    static (bool Ok, string? Message) Close()
    {
        var closed = ProgramWindows.Close("Hydra Big Picture", name => name.StartsWith("hydra", StringComparison.OrdinalIgnoreCase));
        return (true, closed > 0 ? "fechado" : "já estava fechado");
    }

    /// <summary>O executável de um comando do registro, como <c>"C:\pasta\Hydra Neo.exe" "%1"</c>. null = não deu para ler.</summary>
    public static string? ExeFromCommand(string? command)
    {
        command = command?.Trim();
        if (string.IsNullOrEmpty(command)) return null;
        string exe;
        if (command[0] == '"')
        {
            var end = command.IndexOf('"', 1);
            if (end < 0) return null;
            exe = command[1..end];
        }
        else
        {
            var end = command.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
            if (end < 0) return null;
            exe = command[..(end + 4)];
        }
        return exe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? exe : null;
    }
}
