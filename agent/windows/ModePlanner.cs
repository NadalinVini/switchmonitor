namespace SwitchMonitor.Agent;

/// Code: código do cadastro (null se não houver). Skip: motivo para não trocar (null = trocar).
public sealed record InputOp(string MonitorId, string Model, string ComputerId, string ComputerName, int? Code, string? Skip);

/// Before: telas ligadas antes das trocas (null = nada muda). After: conjunto final (null = não mexe).
/// MissingScreens: nomes das telas do modo que não estão ligadas a este PC.
public sealed record ModePlan(List<string>? Before, string? BeforePrimary, List<InputOp> Inputs,
    List<string>? After, string? AfterPrimary, List<string> MissingScreens, string? ScreensError);

/// Ordem dos passos de um modo: o DDC só fala com tela ligada no Windows, então as telas
/// necessárias (e os monitores a trocar) ligam primeiro, as entradas trocam e só então as telas que sobram desligam.
public static class ModePlanner
{
    static readonly StringComparer Cmp = StringComparer.OrdinalIgnoreCase;

    /// displays null = a lista de telas falhou: não mexe nas telas e tenta todas as trocas.
    public static ModePlan Plan(Setup setup, Mode mode, IReadOnlyList<DisplayDto>? displays, string selfId)
    {
        var connected = displays?.Select(d => d.Id).ToHashSet(Cmp);
        var active = displays?.Where(d => d.Active).Select(d => d.Id).ToList() ?? [];
        var primaryNow = displays?.FirstOrDefault(d => d.Primary)?.Id;

        var inputs = new List<InputOp>();
        foreach (var monitor in setup.Monitors)
        {
            var computerId = mode.Desk.FirstOrDefault(kv => Cmp.Equals(kv.Key, monitor.Id)).Value;
            if (computerId is null)
            {
                // O modo do PC liga esta tela da mesa e não diz a entrada: ela tem de mostrar o PC, senão a tela
                // fica ligada no Windows com o monitor virado para o outro computador.
                if (!Cmp.Equals(mode.ComputerId, selfId) || mode.Screens?.On.Any(s => Cmp.Equals(s.Id, monitor.Id)) != true) continue;
                if (monitor.Inputs.FirstOrDefault(kv => Cmp.Equals(kv.Key, selfId)).Value is null) continue;
                if (connected is not null && !connected.Contains(monitor.Id)) continue;
                computerId = selfId;
            }
            var computer = setup.Computers.FirstOrDefault(c => Cmp.Equals(c.Id, computerId));
            var name = computer?.Name ?? computerId;
            int? code = monitor.Inputs.FirstOrDefault(kv => Cmp.Equals(kv.Key, computerId)).Value;
            string? skip = null;
            if (code is null) skip = $"sem entrada definida para {name}";
            else if (connected is not null && !connected.Contains(monitor.Id)) skip = "não está ligado a este PC";
            inputs.Add(new InputOp(monitor.Id, monitor.Model, computerId, name, code, skip));
        }

        if (displays is null)
            return new ModePlan(null, null, inputs, null, null, [], null);

        var spec = mode.Screens;
        var wanted = new List<string>();
        var missing = new List<string>();
        if (spec is not null)
            foreach (var s in spec.On)
            {
                var id = displays.FirstOrDefault(d => Cmp.Equals(d.Id, s.Id))?.Id;
                if (id is null) missing.Add(s.Name);
                else if (!wanted.Contains(id, Cmp)) wanted.Add(id);
            }

        string? screensError = null;
        if (spec is not null && wanted.Count == 0)
        {
            screensError = "Nenhuma tela deste modo está ligada a este PC.";
            spec = null;
        }

        var ok = inputs.Where(i => i.Skip is null).ToList();
        var final = new List<string>();
        void Add(List<string> list, string id) { if (!list.Contains(id, Cmp)) list.Add(id); }

        if (spec is not null) wanted.ForEach(id => Add(final, id));
        else
        {
            active.ForEach(id => Add(final, id));
            foreach (var i in ok.Where(i => Cmp.Equals(i.ComputerId, selfId))) Add(final, i.MonitorId);
        }

        string? finalPrimary = null;
        if (final.Count > 0)
            finalPrimary = spec is not null
                ? (wanted.Contains(spec.Primary ?? "", Cmp) ? wanted.First(w => Cmp.Equals(w, spec.Primary)) : wanted[0])
                : (primaryNow is not null && final.Contains(primaryNow, Cmp) ? primaryNow : final[0]);

        var before = new List<string>();
        active.ForEach(id => Add(before, id));
        final.ForEach(id => Add(before, id));
        foreach (var i in ok.Where(i => !active.Contains(i.MonitorId, Cmp))) Add(before, i.MonitorId);

        var activeSet = active.ToHashSet(Cmp);
        var beforePlan = before.ToHashSet(Cmp).SetEquals(activeSet) ? null : before;

        List<string>? after = spec is not null || !final.ToHashSet(Cmp).SetEquals(before) ? final : null;
        if (final.Count == 0) after = null;

        return new ModePlan(beforePlan, beforePlan is not null ? finalPrimary : null, inputs,
            after, after is not null ? finalPrimary : null, missing, screensError);
    }
}
