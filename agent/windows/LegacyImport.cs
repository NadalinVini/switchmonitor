namespace SwitchMonitor.Agent;

/// O cadastro do app até a v0.2 (formato de app/src/types.ts), sem endereços nem tokens.
public sealed record LegacyComputer(string Id, string Name, string Kind);
public sealed record LegacyMonitor(string Id, string Model, int[]? SupportedInputs, Dictionary<string, int?>? Inputs);
public sealed record LegacyMode(string Id, string Name, string ComputerId, List<NamedRef>? Displays, string? PrimaryId, NamedRef? Audio);
/// SelfLocalId: id que o celular dava a este PC ("" se o celular não tem cadastro).
public sealed record LegacyImportRequest(string SelfLocalId, List<LegacyComputer>? Computers, List<LegacyMonitor>? Monitors, List<LegacyMode>? Modes);

/// <summary>
/// Cadastro do app antigo -> cadastro do PC, com um modo "Tudo no X" por computador.
/// Aceita qualquer dado que tenha vindo do celular: o resultado sempre passa em SetupRules.Validate.
/// </summary>
public static class LegacyImport
{
    public static Setup Build(LegacyImportRequest phone, string selfId, string selfName, IReadOnlyList<MonitorDto> seen)
    {
        var selfLocal = phone.SelfLocalId ?? "";

        // Computadores: o id do celular para este PC vira o id do agente e vai para o início.
        var computers = new List<SetupComputer>();
        SetupComputer? self = null;
        foreach (var c in phone.Computers ?? [])
        {
            if (c is null || string.IsNullOrWhiteSpace(c.Id)) continue;
            var kind = c.Kind == ComputerKind.Mac ? ComputerKind.Mac : ComputerKind.Windows;
            var blank = string.IsNullOrWhiteSpace(c.Name);
            if (selfLocal.Length > 0 && c.Id == selfLocal)
            {
                self ??= new SetupComputer(selfId, blank ? selfName : c.Name.Trim(), ComputerKind.Windows);
                continue;
            }
            // Um computador do celular com o id do agente seria confundido com este PC.
            if (string.Equals(c.Id, selfId, StringComparison.OrdinalIgnoreCase)) continue;
            if (computers.Any(x => string.Equals(x.Id, c.Id, StringComparison.OrdinalIgnoreCase))) continue;
            computers.Add(new SetupComputer(c.Id, blank ? (kind == ComputerKind.Mac ? "Mac" : "Windows") : c.Name.Trim(), kind));
        }
        computers.Insert(0, self ?? new SetupComputer(selfId, selfName, ComputerKind.Windows));
        if (computers.Count == 1) computers.Add(new SetupComputer("mac", "Mac", ComputerKind.Mac));
        var known = computers.Select(c => c.Id).ToHashSet();

        // Monitores: as chaves de Inputs passam de SelfLocalId para selfId; as desconhecidas saem.
        var monitors = new List<SetupMonitor>();
        foreach (var m in phone.Monitors ?? [])
        {
            if (m is null || string.IsNullOrWhiteSpace(m.Id) || monitors.Any(x => x.Id == m.Id)) continue;
            var inputs = new Dictionary<string, int?>();
            foreach (var (key, code) in m.Inputs ?? [])
            {
                if (key is null || code is < 0 or > 0xFFFF) continue;
                if (selfLocal.Length > 0 && key == selfLocal) inputs[selfId] = code;
                else if (key != selfId && known.Contains(key)) inputs[key] = code;
            }
            monitors.Add(new SetupMonitor(m.Id, string.IsNullOrWhiteSpace(m.Model) ? m.Id : m.Model.Trim(), m.SupportedInputs ?? [], inputs));
        }

        // Monitores vistos pelo PC entram, e WithDiscoveredMonitors completa os códigos sem sugestão.
        monitors = SetupRules.WithDiscoveredMonitors(new Setup(1, 0, computers, monitors, []), seen, selfId).Monitors;

        // Modos antigos: só os de computador conhecido, com nome e ao menos uma tela.
        var modes = new List<Mode>();
        foreach (var m in phone.Modes ?? [])
        {
            if (m is null || string.IsNullOrWhiteSpace(m.Name)) continue;
            var computerId = selfLocal.Length > 0 && m.ComputerId == selfLocal ? selfId : m.ComputerId;
            var displays = (m.Displays ?? []).Where(d => d is not null && !string.IsNullOrWhiteSpace(d.Id)).ToList();
            if (computerId is null || !known.Contains(computerId) || displays.Count == 0) continue;
            var name = UniqueName(m.Name.Trim(), modes);
            var primary = m.PrimaryId is not null && displays.Any(d => d.Id == m.PrimaryId) ? m.PrimaryId : null;
            var audio = m.Audio is not null && !string.IsNullOrWhiteSpace(m.Audio.Id) ? new List<NamedRef> { m.Audio } : null;
            modes.Add(new Mode(ModeKeys.NewId(name, modes.Select(x => x.Id)), name, computerId, [],
                new ScreensSpec(displays, primary), audio, null, null));
        }

        // "Tudo no X": um por computador, com todo monitor que tem código para ele.
        foreach (var c in computers)
        {
            var desk = monitors.Where(mon => mon.Inputs.TryGetValue(c.Id, out var code) && code is not null)
                .ToDictionary(mon => mon.Id, _ => c.Id);
            if (desk.Count == 0) continue;
            var name = UniqueName($"Tudo no {c.Name}", modes);
            modes.Add(new Mode(ModeKeys.NewId(name, modes.Select(x => x.Id)), name, c.Id, desk, null, null, null, null));
        }

        return new Setup(1, 0, computers, monitors, modes);
    }

    /// <summary>O nome, ou "nome 2", "nome 3"... se já houver um modo com esse nome (comparado por ModeKeys.Normalize).</summary>
    static string UniqueName(string baseName, List<Mode> modes)
    {
        var name = baseName;
        for (var n = 2; modes.Any(x => ModeKeys.Normalize(x.Name) == ModeKeys.Normalize(name)); n++)
            name = $"{baseName} {n}";
        return name;
    }
}
