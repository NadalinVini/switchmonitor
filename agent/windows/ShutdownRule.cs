namespace SwitchMonitor.Agent;

/// <summary>
/// Regra "ao desligar": os monitores do cadastro ligados no Windows agora vão para o primeiro Mac do cadastro.
/// Não liga tela nenhuma. Regra desligada, sem Mac ou monitor sem código do Mac: fica de fora.
/// </summary>
public static class ShutdownRule
{
    static readonly StringComparer Cmp = StringComparer.OrdinalIgnoreCase;

    public static IReadOnlyList<(string MonitorId, int Code)> Plan(Setup setup, IReadOnlyCollection<string> activeDisplayIds)
    {
        if (!(setup.Power ?? new PowerSettings()).DeskToMacOnShutdown) return [];
        if (setup.Computers.FirstOrDefault(c => c.Kind == ComputerKind.Mac) is not { } mac) return [];
        var active = activeDisplayIds.ToHashSet(Cmp);
        var plan = new List<(string, int)>();
        foreach (var m in setup.Monitors)
        {
            if (!active.Contains(m.Id)) continue;
            if (m.Inputs.FirstOrDefault(kv => Cmp.Equals(kv.Key, mac.Id)).Value is { } code) plan.Add((m.Id, code));
        }
        return plan;
    }
}
