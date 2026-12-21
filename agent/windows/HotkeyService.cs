using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace SwitchMonitor.Agent;

/// <summary>Tecla de um modo e se o Windows aceitou registrá-la (Error em pt-BR quando não).</summary>
public sealed record HotkeyState(string ModeId, string Hotkey, bool Registered, string? Error);

/// <summary>As teclas a registrar: só modos com tecla válida, na ordem do cadastro.</summary>
public static class HotkeyPlan
{
    public static IReadOnlyList<(string ModeId, HotkeyChord Chord, string Text)> From(Setup? setup)
    {
        var plan = new List<(string, HotkeyChord, string)>();
        foreach (var m in setup?.Modes ?? [])
            if (Hotkeys.TryParse(m.Hotkey, out var chord, out _))
                plan.Add((m.Id, chord, Hotkeys.Format(chord)));
        return plan;
    }
}

/// <summary>O que o /status mostra das teclas. Service fica null no --console (sem bandeja, sem teclas).</summary>
public sealed class HotkeyHolder
{
    public HotkeyService? Service { get; set; }
    public IReadOnlyList<HotkeyState> States => Service?.States ?? [];
}

/// <summary>
/// Teclas de atalho globais (RegisterHotKey) numa janela escondida da thread da bandeja.
/// Crie, chame Refresh e Dispose sempre nessa thread.
/// </summary>
public sealed class HotkeyService : NativeWindow, IDisposable
{
    readonly Func<Setup?> _current;
    readonly Func<string, Task> _apply;
    readonly Dictionary<int, string> _ids = [];
    volatile IReadOnlyList<HotkeyState> _states = [];
    bool _disposed;

    public HotkeyService(Func<Setup?> current, Func<string, Task> apply)
    {
        _current = current;
        _apply = apply;
        CreateHandle(new CreateParams { Parent = new IntPtr(-3) });   // HWND_MESSAGE: janela só de mensagens
    }

    public IReadOnlyList<HotkeyState> States => _states;

    /// <summary>Desregistra tudo e registra de novo a partir do cadastro atual.</summary>
    public void Refresh()
    {
        // Um Refresh enfileirado por BeginInvoke pode chegar depois do Dispose: sem janela, não registra nada.
        if (_disposed || Handle == IntPtr.Zero) return;
        foreach (var id in _ids.Keys) Native.UnregisterHotKey(Handle, id);
        _ids.Clear();
        var states = new List<HotkeyState>();
        var next = 1;
        foreach (var (modeId, chord, text) in HotkeyPlan.From(_current()))
        {
            var id = next++;
            if (Native.RegisterHotKey(Handle, id, chord.Modifiers | Native.MOD_NOREPEAT, chord.VirtualKey))
            {
                _ids[id] = modeId;
                states.Add(new HotkeyState(modeId, text, true, null));
                continue;
            }
            var code = Marshal.GetLastWin32Error();
            var error = code == Native.ERROR_HOTKEY_ALREADY_REGISTERED
                ? $"Outro programa já usa {text}."
                : $"Não deu para registrar {text} (erro {code}).";
            states.Add(new HotkeyState(modeId, text, false, error));
        }
        _states = states;
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == Native.WM_HOTKEY && _ids.TryGetValue((int)m.WParam, out var modeId))
        {
            // Não bloqueia a thread da interface: o ModeRunner põe o pedido na fila dele.
            _ = Task.Run(() => _apply(modeId));
            return;
        }
        base.WndProc(ref m);
    }

    public void Dispose()
    {
        _disposed = true;
        if (Handle != IntPtr.Zero)
        {
            foreach (var id in _ids.Keys) Native.UnregisterHotKey(Handle, id);
            _ids.Clear();
            DestroyHandle();
        }
        _states = [];
    }
}
