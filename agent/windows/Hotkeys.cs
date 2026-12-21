namespace SwitchMonitor.Agent;

/// <summary>Combinação para RegisterHotKey: modificadores (MOD_*) e código de tecla virtual.</summary>
public readonly record struct HotkeyChord(uint Modifiers, uint VirtualKey)
{
    public const uint MOD_ALT = 1, MOD_CONTROL = 2, MOD_SHIFT = 4, MOD_WIN = 8;
}

/// <summary>Teclas de atalho aceitas: Ctrl/Alt/Shift/Win + 0–9, A–Z ou F1–F24. Formato canônico "Ctrl+Alt+Shift+1".</summary>
public static class Hotkeys
{
    const string Invalid = "Tecla inválida.";

    public static bool TryParse(string? text, out HotkeyChord chord, out string? error)
    {
        chord = default;
        error = Invalid;
        var parts = (text ?? "").Replace(" ", "").Split('+');
        if (parts.Any(p => p.Length == 0)) return false;

        uint mods = 0;
        uint? vk = null;
        foreach (var raw in parts)
        {
            var p = raw.ToUpperInvariant();
            uint mod = p switch { "CTRL" => HotkeyChord.MOD_CONTROL, "ALT" => HotkeyChord.MOD_ALT, "SHIFT" => HotkeyChord.MOD_SHIFT, "WIN" => HotkeyChord.MOD_WIN, _ => 0 };
            if (mod != 0)
            {
                if ((mods & mod) != 0) return false;
                mods |= mod;
                continue;
            }
            if (vk != null) return false;
            vk = KeyCode(p);
            if (vk == null) return false;
        }
        if (vk is not { } key) return false;

        const uint ctrlAlt = HotkeyChord.MOD_CONTROL | HotkeyChord.MOD_ALT;
        if ((mods & ctrlAlt) == ctrlAlt && (mods & HotkeyChord.MOD_SHIFT) == 0)
        {
            error = "Ctrl+Alt sem Shift não pode: no teclado ABNT2 é o AltGr.";
            return false;
        }
        if (mods == 0 && key is < 0x7C or > 0x87)
        {
            error = "Sem Ctrl, Alt, Shift ou Win, só F13 a F24.";
            return false;
        }
        chord = new HotkeyChord(mods, key);
        error = null;
        return true;
    }

    public static string Format(HotkeyChord chord)
    {
        var parts = new List<string>();
        if ((chord.Modifiers & HotkeyChord.MOD_CONTROL) != 0) parts.Add("Ctrl");
        if ((chord.Modifiers & HotkeyChord.MOD_ALT) != 0) parts.Add("Alt");
        if ((chord.Modifiers & HotkeyChord.MOD_SHIFT) != 0) parts.Add("Shift");
        if ((chord.Modifiers & HotkeyChord.MOD_WIN) != 0) parts.Add("Win");
        var vk = chord.VirtualKey;
        parts.Add(vk is >= 0x70 and <= 0x87 ? $"F{vk - 0x70 + 1}" : ((char)vk).ToString());
        return string.Join('+', parts);
    }

    static uint? KeyCode(string p)
    {
        if (p.Length == 1 && (p[0] is >= '0' and <= '9' or >= 'A' and <= 'Z')) return p[0];
        if (p.Length is 2 or 3 && p[0] == 'F' && int.TryParse(p[1..], out var n) && n is >= 1 and <= 24 && p[1] != '0')
            return (uint)(0x70 + n - 1);
        return null;
    }
}
