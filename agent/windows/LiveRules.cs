namespace SwitchMonitor.Agent;

/// Index: posição da saída na lista do modo.
public sealed record AudioPick(int Index, AudioDeviceDto Device);

/// WorthWaiting: alguma saída mais preferida existe mas está "unplugged" (ex.: HDMI de uma tela que acabou de ligar).
public sealed record AudioEvaluation(AudioPick? Best, bool WorthWaiting);

/// Cada parte null = não foi possível ler.
public sealed record LiveState(IReadOnlyList<DisplayDto>? Displays, IReadOnlyList<AudioDeviceDto>? Audio, IReadOnlyList<MonitorDto>? Monitors);

/// Regras puras sobre o estado real do PC: que saída de som usar e que modos estão ativos.
public static class LiveRules
{
    static readonly StringComparer Cmp = StringComparer.OrdinalIgnoreCase;

    public static AudioEvaluation EvaluateAudio(IReadOnlyList<NamedRef> prefs, IReadOnlyList<AudioDeviceDto> devices)
    {
        var worthWaiting = false;
        for (var i = 0; i < prefs.Count; i++)
        {
            var p = prefs[i];
            var active = devices.FirstOrDefault(d => d.State == "active" && string.Equals(d.Id, p.Id, StringComparison.OrdinalIgnoreCase))
                ?? devices.FirstOrDefault(d => d.State == "active" && AudioService.SameName(d.Name, p.Name));
            if (active != null) return new AudioEvaluation(new AudioPick(i, active), worthWaiting);
            if (devices.Any(d => string.Equals(d.Id, p.Id, StringComparison.OrdinalIgnoreCase) || AudioService.SameName(d.Name, p.Name)))
                worthWaiting = true;
        }
        return new AudioEvaluation(null, worthWaiting);
    }

    /// Ids dos modos que batem com o estado real, na ordem do cadastro. Desk: a última entrada que este PC mandou a cada
    /// monitor (DeskMemory), usada quando o DDC não lê. Um modo não está ativo se algum monitor da mesa de que ele depende
    /// (no Desk dele ou nas telas ligadas) está mostrando outro computador.
    public static List<string> ActiveModes(Setup setup, LiveState live, IReadOnlyList<DeskEntry>? desk = null) =>
        setup.Modes.Where(m => Matches(setup, m, live, desk)).Select(m => m.Id).ToList();

    /// Entrada atual do monitor: leitura DDC (byte baixo; alguns monitores devolvem 0x0F0F) ou, sem leitura, a última mandada. null = não se sabe.
    static int? CurrentInput(string monitorId, LiveState live, IReadOnlyList<DeskEntry>? desk)
    {
        if (live.Monitors?.FirstOrDefault(m => Cmp.Equals(m.Id, monitorId))?.CurrentInput is { } read) return read & 0xFF;
        return desk?.FirstOrDefault(e => Cmp.Equals(e.MonitorId, monitorId))?.Input & 0xFF;
    }

    static bool Matches(Setup setup, Mode mode, LiveState live, IReadOnlyList<DeskEntry>? desk)
    {
        var checks = 0;

        if (mode.Screens is { } screens)
        {
            // Tela da mesa que o modo quer ligada mas que está com outro computador: o modo não está valendo.
            foreach (var r in screens.On)
            {
                if (setup.Monitors.FirstOrDefault(m => Cmp.Equals(m.Id, r.Id)) is not { } monitor) continue;
                if (CurrentInput(monitor.Id, live, desk) is not { } input) continue;
                var mine = monitor.Inputs.FirstOrDefault(kv => Cmp.Equals(kv.Key, mode.ComputerId)).Value;
                if ((mine & 0xFF) != input) return false;
            }

            if (live.Displays is not { } displays) return false;
            var connected = displays.Select(d => d.Id).ToHashSet();
            var expected = screens.On.Select(r => r.Id).Where(connected.Contains).ToHashSet();
            if (expected.Count == 0) return false;
            if (!displays.Where(d => d.Active).Select(d => d.Id).ToHashSet().SetEquals(expected)) return false;
            if (screens.Primary is { } primary && expected.Contains(primary)
                && !displays.Any(d => d.Id == primary && d.Primary)) return false;
            checks++;
        }

        if (mode.Audio is { } prefs)
        {
            if (live.Audio is not { } audio) return false;
            var def = audio.FirstOrDefault(d => d.IsDefault);
            if (def == null || !prefs.Any(p => string.Equals(p.Id, def.Id, StringComparison.OrdinalIgnoreCase)
                || AudioService.SameName(p.Name, def.Name))) return false;
            checks++;
        }

        foreach (var (monitorId, computerId) in mode.Desk)
        {
            var want = setup.Monitors.FirstOrDefault(m => Cmp.Equals(m.Id, monitorId))?.Inputs.GetValueOrDefault(computerId);
            var got = CurrentInput(monitorId, live, desk);
            if (want == null || got == null) continue;
            if ((want & 0xFF) != got) return false;
            checks++;
        }

        // Nada pôde ser comparado (tudo ignorado): não conta como ativo.
        return checks > 0;
    }
}
