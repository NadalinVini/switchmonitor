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

    /// Ids dos modos que batem com o estado real, na ordem do cadastro.
    public static List<string> ActiveModes(Setup setup, LiveState live) =>
        setup.Modes.Where(m => Matches(setup, m, live)).Select(m => m.Id).ToList();

    static bool Matches(Setup setup, Mode mode, LiveState live)
    {
        var checks = 0;

        if (mode.Screens is { } screens)
        {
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
            var want = setup.Monitors.FirstOrDefault(m => m.Id == monitorId)?.Inputs.GetValueOrDefault(computerId);
            var got = live.Monitors?.FirstOrDefault(m => m.Id == monitorId)?.CurrentInput;
            if (want == null || got == null) continue;
            if (want != got) return false;
            checks++;
        }

        return checks > 0;
    }
}
