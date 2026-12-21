namespace SwitchMonitor.Agent;

/// <summary>Aviso da bandeja depois de aplicar um modo por tecla ou pelo menu.</summary>
public static class TrayNotice
{
    public const string AllOk = "Tudo certo.";
    public const string Locked = "PC bloqueado: desbloqueie e tente de novo.";

    public static (string Title, string Text, bool Error) From(ModeRunResult result)
    {
        if (result.Locked) return (result.ModeName, Locked, true);
        var failed = result.Steps.Where(s => s.Status == StepStatus.Fail).Select(s => $"{s.Label}: {s.Message}").ToList();
        if (failed.Count > 0) return (result.ModeName, string.Join("\n", failed), true);
        if (!result.Ok) return (result.ModeName, result.Error ?? "Não deu certo.", true);
        return (result.ModeName, AllOk, false);
    }
}
