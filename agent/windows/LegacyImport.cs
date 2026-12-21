namespace SwitchMonitor.Agent;

/// O cadastro do app até a v0.2 (formato de app/src/types.ts), sem endereços nem tokens.
public sealed record LegacyComputer(string Id, string Name, string Kind);
public sealed record LegacyMonitor(string Id, string Model, int[]? SupportedInputs, Dictionary<string, int?>? Inputs);
public sealed record LegacyMode(string Id, string Name, string ComputerId, List<NamedRef>? Displays, string? PrimaryId, NamedRef? Audio);
/// SelfLocalId: id que o celular dava a este PC ("" se o celular não tem cadastro).
public sealed record LegacyImportRequest(string SelfLocalId, List<LegacyComputer>? Computers, List<LegacyMonitor>? Monitors, List<LegacyMode>? Modes);

/// <summary>Cadastro do app antigo -> cadastro do PC, com um modo "Tudo no X" por computador.</summary>
public static class LegacyImport
{
    public static Setup Build(LegacyImportRequest phone, string selfId, string selfName, IReadOnlyList<MonitorDto> seen)
    {
        // Computadores: o id do celular para este PC vira o id do agente e vai para o início.
        var computers = new List<SetupComputer>();
        SetupComputer? self = null;
        foreach (var c in phone.Computers ?? [])
        {
            var kind = c.Kind == ComputerKind.Mac ? ComputerKind.Mac : ComputerKind.Windows;
            if (self is null && phone.SelfLocalId.Length > 0 && c.Id == phone.SelfLocalId)
                self = new SetupComputer(selfId, c.Name, ComputerKind.Windows);
            else
                computers.Add(new SetupComputer(c.Id, c.Name, kind));
        }
        computers.Insert(0, self ?? new SetupComputer(selfId, selfName, ComputerKind.Windows));
        if (computers.Count == 1) computers.Add(new SetupComputer("mac", "Mac", ComputerKind.Mac));

        var known = computers.Select(c => c.Id).ToHashSet();
        var monitors = (phone.Monitors ?? []).Select(m =>
        {
            var inputs = new Dictionary<string, int?>();
            foreach (var (key, code) in m.Inputs ?? [])
            {
                var mapped = key == phone.SelfLocalId && phone.SelfLocalId.Length > 0 ? selfId : key;
                if (known.Contains(mapped)) inputs[mapped] = code;
            }
            return new SetupMonitor(m.Id, m.Model, m.SupportedInputs ?? [], inputs);
        }).ToList();

        // Monitores vistos pelo PC entram, e WithDiscoveredMonitors completa os códigos sem sugestão.
        var setup = SetupRules.WithDiscoveredMonitors(new Setup(1, 0, computers, monitors, []), seen, selfId);
        monitors = setup.Monitors;

        // Modos antigos: só os de computador conhecido e com ao menos uma tela.
        var modes = new List<Mode>();
        var selfLocal = phone.SelfLocalId;
        foreach (var m in phone.Modes ?? [])
        {
            var computerId = m.ComputerId == selfLocal && selfLocal.Length > 0 ? selfId : m.ComputerId;
            if (!known.Contains(computerId) || m.Displays is not { Count: > 0 }) continue;
            var primary = m.PrimaryId is not null && m.Displays.Any(d => d.Id == m.PrimaryId) ? m.PrimaryId : null;
            modes.Add(new Mode(ModeKeys.NewId(m.Name, modes.Select(x => x.Id)), m.Name, computerId, [],
                new ScreensSpec(m.Displays, primary), m.Audio is null ? null : [m.Audio], null));
        }

        // "Tudo no X": um por computador, com todo monitor que tem código para ele.
        foreach (var c in computers)
        {
            var desk = monitors.Where(mon => mon.Inputs.TryGetValue(c.Id, out var code) && code is not null)
                .ToDictionary(mon => mon.Id, _ => c.Id);
            if (desk.Count == 0) continue;
            var baseName = $"Tudo no {c.Name}";
            var name = baseName;
            for (var n = 2; modes.Any(x => ModeKeys.Normalize(x.Name) == ModeKeys.Normalize(name)); n++)
                name = $"{baseName} {n}";
            modes.Add(new Mode(ModeKeys.NewId(name, modes.Select(x => x.Id)), name, c.Id, desk, null, null, null));
        }

        return new Setup(1, 0, computers, monitors, modes);
    }
}
