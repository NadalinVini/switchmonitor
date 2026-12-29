using System.Text.RegularExpressions;

namespace SwitchMonitor.Agent;

public sealed record SetupCheck(Setup? Setup, string? Error);

/// <summary>Validação do cadastro recebido, sugestão de códigos de entrada e monitores descobertos por DDC.</summary>
public static partial class SetupRules
{
    private static readonly int[] DefaultSupported = [0x0F, 0x11, 0x12];
    private static readonly int[] MacPreferred = [0x11, 0x12, 0x1B];
    private static readonly int[] WindowsPreferred = [0x0F, 0x10];

    /// <summary>
    /// Devolve o cadastro limpo (listas novas, Version = 1) ou o primeiro erro encontrado.
    /// current: o cadastro guardado; um pedido sem power (app antigo) herda o power dele.
    /// </summary>
    public static SetupCheck Validate(Setup incoming, string selfId, Setup? current = null)
    {
        // Computadores
        var computers = new List<SetupComputer>();
        foreach (var c in incoming.Computers ?? [])
        {
            var name = (c.Name ?? "").Trim();
            if (name.Length == 0) return Fail("Computador sem nome.");
            if (computers.Any(x => string.Equals(x.Id, c.Id, StringComparison.OrdinalIgnoreCase)))
                return Fail("Dois computadores com o mesmo id.");
            if (c.Kind != ComputerKind.Windows && c.Kind != ComputerKind.Mac)
                return Fail($"Tipo de computador inválido: {c.Kind}.");
            computers.Add(c with { Name = name });
        }
        if (!computers.Any(c => c.Id == selfId)) return Fail("O cadastro precisa do computador deste PC.");
        var computerIds = computers.Select(c => c.Id).ToHashSet();

        // Monitores
        var monitors = new List<SetupMonitor>();
        foreach (var m in incoming.Monitors ?? [])
        {
            if (monitors.Any(x => x.Id == m.Id)) return Fail("Dois monitores com o mesmo id.");
            var inputs = new Dictionary<string, int?>();
            foreach (var (computerId, code) in m.Inputs ?? [])
            {
                if (!computerIds.Contains(computerId)) continue;
                if (code is < 0 or > 0xFFFF) return Fail($"Código de entrada inválido no monitor {m.Model}.");
                inputs[computerId] = code;
            }
            monitors.Add(FillInputs(m with { SupportedInputs = [.. m.SupportedInputs ?? []], Inputs = inputs }, computers, selfId, null));
        }
        var monitorIds = monitors.Select(m => m.Id).ToHashSet();

        // Modos
        var modes = new List<Mode>();
        foreach (var m in incoming.Modes ?? [])
        {
            var name = (m.Name ?? "").Trim();
            if (name.Length == 0) return Fail("Modo sem nome.");
            var key = ModeKeys.Normalize(name);
            var same = modes.FirstOrDefault(x => ModeKeys.Normalize(x.Name) == key);
            if (same != null) return Fail($"Já existe um modo chamado \"{same.Name}\".");
            if (!computerIds.Contains(m.ComputerId))
                return Fail($"O modo \"{name}\" é de um computador que não está no cadastro.");

            var desk = (m.Desk ?? [])
                .Where(e => monitorIds.Contains(e.Key) && computerIds.Contains(e.Value))
                .ToDictionary(e => e.Key, e => e.Value);

            ScreensSpec? screens = null;
            if (m.Screens != null)
            {
                var on = new List<NamedRef>();
                foreach (var r in m.Screens.On ?? [])
                    if (!on.Any(x => x.Id == r.Id)) on.Add(r);
                if (on.Count == 0) return Fail($"O modo \"{name}\": escolha pelo menos uma tela ou \"não mexer\".");
                var primary = m.Screens.Primary != null && on.Any(x => x.Id == m.Screens.Primary) ? m.Screens.Primary : null;
                screens = new ScreensSpec(on, primary);
            }

            List<NamedRef>? audio = null;
            if (m.Audio is { Count: > 0 })
            {
                audio = [];
                foreach (var r in m.Audio)
                    if (!audio.Any(x => string.Equals(x.Id, r.Id, StringComparison.OrdinalIgnoreCase))) audio.Add(r);
            }

            if (m.Steam is not (null or BigPictureAction.Open or BigPictureAction.Close))
                return Fail($"O modo \"{name}\": ação do Steam inválida.");
            if (m.Hydra is not (null or BigPictureAction.Open or BigPictureAction.Close))
                return Fail($"O modo \"{name}\": ação do Hydra inválida.");
            var tvs = m.Tvs is { Count: > 0 } ? new Dictionary<string, string>(m.Tvs) : null;
            if (m.Tv is not (null or TvAction.On or TvAction.Off) || tvs?.Values.Any(a => a is not (TvAction.On or TvAction.Off)) == true)
                return Fail($"O modo \"{name}\": ação da TV inválida.");

            if (desk.Count == 0 && screens == null && audio == null && m.Steam == null && m.Hydra == null && m.Tv == null && tvs == null)
                return Fail($"O modo \"{name}\" não muda nada: escolha monitores, telas, som, TV, Steam ou Hydra.");

            string? hotkey = null;
            if (!string.IsNullOrWhiteSpace(m.Hotkey))
            {
                if (!Hotkeys.TryParse(m.Hotkey, out var chord, out var hotkeyError))
                    return Fail($"O modo \"{name}\": {hotkeyError}");
                hotkey = Hotkeys.Format(chord);
                var clash = modes.FirstOrDefault(x => x.Hotkey == hotkey);
                if (clash != null) return Fail($"O modo \"{name}\" usa a mesma tecla que \"{clash.Name}\".");
            }

            if (string.Equals(m.Id, PowerService.ModeId, StringComparison.OrdinalIgnoreCase))
                return Fail($"O id \"{PowerService.ModeId}\" é reservado.");
            var used = modes.Select(x => x.Id).ToList();
            var id = m.Id != null && ValidId().IsMatch(m.Id) && !used.Contains(m.Id, StringComparer.OrdinalIgnoreCase)
                ? m.Id
                : ModeKeys.NewId(name, used);
            modes.Add(new Mode(id, name, m.ComputerId, desk, screens, audio, m.Steam, hotkey, m.Hydra, m.Tv, tvs));
        }

        // Desligar
        var power = incoming.Power ?? current?.Power;
        if (power?.ShutdownHotkey is { } rawHotkey && !string.IsNullOrWhiteSpace(rawHotkey))
        {
            if (!Hotkeys.TryParse(rawHotkey, out var chord, out var hotkeyError))
                return Fail($"Tecla de desligar: {hotkeyError}");
            var text = Hotkeys.Format(chord);
            var clash = modes.FirstOrDefault(x => x.Hotkey == text);
            if (clash != null) return Fail($"A tecla de desligar é a mesma do modo \"{clash.Name}\".");
            power = power with { ShutdownHotkey = text };
        }
        else if (power is not null) power = power with { ShutdownHotkey = null };

        return new SetupCheck(new Setup(1, incoming.Revision, computers, monitors, modes, power), null);
    }

    /// <summary>Entrada sugerida para um computador num monitor; null se não houver candidata livre.</summary>
    public static int? SuggestInput(string kind, bool isSelf, MonitorDto? seen, IReadOnlyList<int> supported, IReadOnlyCollection<int> taken)
    {
        if (isSelf && seen?.CurrentInput is { } current) return current;
        var available = supported.Count == 0 ? DefaultSupported : supported;
        var preferred = kind == ComputerKind.Mac ? MacPreferred : WindowsPreferred;
        foreach (var code in preferred)
            if (available.Contains(code) && !taken.Contains(code)) return code;
        return null;
    }

    /// Preenche só as chaves ausentes de Inputs; devolve a mesma instância se não houver nenhuma.
    public static SetupMonitor FillInputs(SetupMonitor monitor, IReadOnlyList<SetupComputer> computers, string selfId, MonitorDto? seen)
    {
        var inputs = new Dictionary<string, int?>(monitor.Inputs);
        var taken = inputs.Values.Where(v => v.HasValue).Select(v => v!.Value).ToList();
        var changed = false;
        foreach (var c in computers.OrderBy(c => c.Id == selfId ? 0 : 1))
        {
            if (inputs.ContainsKey(c.Id)) continue;
            var code = SuggestInput(c.Kind, c.Id == selfId, seen, monitor.SupportedInputs, taken);
            if (code is not { } value) continue;
            inputs[c.Id] = value;
            taken.Add(value);
            changed = true;
        }
        return changed ? monitor with { Inputs = inputs } : monitor;
    }

    /// Acrescenta monitores DDC novos e preenche chaves ausentes; devolve a mesma instância se nada mudar.
    public static Setup WithDiscoveredMonitors(Setup setup, IReadOnlyList<MonitorDto> seen, string selfId)
    {
        var ddc = seen.Where(s => s.Ddc).GroupBy(s => s.Id).ToDictionary(g => g.Key, g => g.First());
        var monitors = new List<SetupMonitor>();
        var changed = false;
        foreach (var m in setup.Monitors)
        {
            var updated = m;
            if (ddc.TryGetValue(m.Id, out var s))
            {
                if (!string.IsNullOrWhiteSpace(s.Model) && s.Model != m.Model) updated = updated with { Model = s.Model };
                if (s.SupportedInputs is { Length: > 0 } && !s.SupportedInputs.SequenceEqual(m.SupportedInputs))
                    updated = updated with { SupportedInputs = s.SupportedInputs };
                updated = FillInputs(updated, setup.Computers, selfId, s);
            }
            else updated = FillInputs(updated, setup.Computers, selfId, null);
            if (!ReferenceEquals(updated, m)) changed = true;
            monitors.Add(updated);
        }
        foreach (var s in ddc.Values)
        {
            if (setup.Monitors.Any(m => m.Id == s.Id)) continue;
            var model = string.IsNullOrWhiteSpace(s.Model) ? s.Id : s.Model;
            var fresh = new SetupMonitor(s.Id, model, [.. s.SupportedInputs ?? []], new());
            monitors.Add(FillInputs(fresh, setup.Computers, selfId, s));
            changed = true;
        }
        return changed ? setup with { Monitors = monitors } : setup;
    }

    /// Troca, nos modos, "a primeira TV" (Tv) pelo id dela (Tvs). Devolve a mesma instância se nenhum modo usa Tv.
    public static Setup WithTvPinned(Setup setup, string tvId) =>
        setup.Modes.Any(m => m.Tv is not null && m.Tvs is null)
            ? setup with { Modes = setup.Modes.Select(m => m.Tv is { } action && m.Tvs is null ? m with { Tv = null, Tvs = new() { [tvId] = action } } : m).ToList() }
            : setup;

    private static SetupCheck Fail(string error) => new(null, error);

    [GeneratedRegex("^[a-z0-9]+(-[a-z0-9]+)*$")]
    private static partial Regex ValidId();
}
