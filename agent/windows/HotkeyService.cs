using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace SwitchMonitor.Agent;

/// <summary>Tecla de um modo e se o Windows aceitou registrá-la (Error em pt-BR quando não).</summary>
public sealed record HotkeyState(string ModeId, string Hotkey, bool Registered, string? Error);

/// <summary>As teclas a registrar: só modos com tecla válida, na ordem do cadastro, e por último a de desligar.</summary>
public static class HotkeyPlan
{
    /// <summary>Id da tecla de desligar no plano e no /status (nenhum modo tem esse id: é o do histórico do desligar).</summary>
    public const string ShutdownId = PowerService.ModeId;

    /// <summary>Shutdown = a tecla de desligar (um modo pode até se chamar "desligar": o id não basta).</summary>
    public static IReadOnlyList<(string ModeId, HotkeyChord Chord, string Text, bool Shutdown)> From(Setup? setup)
    {
        var plan = new List<(string, HotkeyChord, string, bool)>();
        foreach (var m in setup?.Modes ?? [])
            if (Hotkeys.TryParse(m.Hotkey, out var chord, out _))
                plan.Add((m.Id, chord, Hotkeys.Format(chord), false));
        if (Hotkeys.TryParse(setup?.Power?.ShutdownHotkey, out var off, out _))
            plan.Add((ShutdownId, off, Hotkeys.Format(off), true));
        return plan;
    }
}

/// <summary>Tecla de desligar: o primeiro toque só avisa; um segundo toque em até 3 s desliga.</summary>
public sealed class ShutdownConfirm(Func<DateTimeOffset> clock)
{
    public const string Notice = "Aperte de novo em 3 s para desligar o PC.";
    static readonly TimeSpan Window = TimeSpan.FromSeconds(3);
    readonly object _lock = new();
    DateTimeOffset? _first;

    /// <summary>true = desligar agora; false = mostrar o aviso.</summary>
    public bool Press()
    {
        lock (_lock)
        {
            var now = clock();
            if (_first is { } first && now - first <= Window)
            {
                _first = null;
                return true;
            }
            _first = now;
            return false;
        }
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
    readonly Func<Task> _shutdown;
    int _shutdownId;
    readonly Dictionary<int, string> _ids = [];
    volatile IReadOnlyList<HotkeyState> _states = [];
    bool _disposed;

    public HotkeyService(Func<Setup?> current, Func<string, Task> apply, Func<Task> shutdown)
    {
        _current = current;
        _apply = apply;
        _shutdown = shutdown;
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
        _shutdownId = 0;
        foreach (var (modeId, chord, text, isShutdown) in HotkeyPlan.From(_current()))
        {
            var id = next++;
            if (Native.RegisterHotKey(Handle, id, chord.Modifiers | Native.MOD_NOREPEAT, chord.VirtualKey))
            {
                _ids[id] = modeId;
                if (isShutdown) _shutdownId = id;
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
            var isShutdown = (int)m.WParam == _shutdownId;
            _ = Task.Run(() => isShutdown ? _shutdown() : _apply(modeId));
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
