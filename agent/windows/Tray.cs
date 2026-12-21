using System.Drawing;
using System.Net.NetworkInformation;
using System.Windows.Forms;
using Microsoft.Win32;

namespace SwitchMonitor.Agent;

/// <summary>Ícone na bandeja: o launcher roda escondido e só mostra a janela de pareamento quando pedido.</summary>
public sealed class TrayContext : ApplicationContext
{
    /// <summary>Abrir o exe de novo sinaliza este evento: a instância que já roda mostra a janela de pareamento.</summary>
    public const string ShowEventName = @"Local\SwitchMonitor.Agent.Show";

    private readonly AgentConfig _config;
    private readonly ExpoRunner _expo;
    private readonly ILogger _log;
    private readonly NotifyIcon _icon;
    private readonly Control _invoker = new();
    private readonly EventWaitHandle _showSignal = new(false, EventResetMode.AutoReset, ShowEventName);
    private readonly RegisteredWaitHandle _showWait;
    private readonly IServiceProvider _services;
    private readonly SetupStore _store;
    private readonly HotkeyService _hotkeys;
    private readonly ExternalShutdownWatcher _externalShutdown;
    private PairingForm? _form;
    private string _address;

    public TrayContext(AgentConfig config, ExpoRunner expo, ILogger log, IServiceProvider services)
    {
        _services = services;
        _store = services.GetRequiredService<SetupStore>();
        _config = config;
        _expo = expo;
        _log = log;
        _address = CurrentAddress();
        _ = _invoker.Handle; // cria a janela invisível usada para voltar à thread da interface
        _showWait = ThreadPool.RegisterWaitForSingleObject(_showSignal,
            (_, _) => _invoker.BeginInvoke((Action)ShowPairing), null, Timeout.Infinite, executeOnlyOnce: false);

        // Teclas de atalho: registradas nesta thread; o cadastro gravado (thread do HTTP) volta para cá por BeginInvoke.
        _hotkeys = new HotkeyService(() => _store.Current, modeId => ApplyModeAsync(modeId, "hotkey"), OnShutdownHotkeyAsync);
        _store.Changed += OnSetupChanged;   // antes do primeiro Refresh: um cadastro gravado no meio não se perde
        _hotkeys.Refresh();
        services.GetRequiredService<HotkeyHolder>().Service = _hotkeys;

        // Desligar por fora (menu Iniciar etc.): SessionEnding vem do WM_QUERYENDSESSION, nesta thread.
        _externalShutdown = new ExternalShutdownWatcher(services.GetRequiredService<PowerService>(), new WindowsShutdownEventReader(), log);
        SystemEvents.SessionEnding += OnSessionEnding;

        var menu = new ContextMenuStrip
        {
            Renderer = new DarkMenuRenderer(),
            Font = Theme.UI(9.75f),
            BackColor = Theme.Card,
            Padding = new Padding(0, 4, 0, 4),
        };
        menu.Items.Add(new ToolStripLabel($"SwitchMonitor · {config.Name}") { Font = Theme.UI(8.25f, FontStyle.Bold), Padding = new Padding(4, 4, 4, 4) });
        menu.Items.Add(new ToolStripSeparator());
        var modes = Item("Modos", null);
        modes.DropDownItems.Add(new ToolStripMenuItem("…") { Enabled = false });   // sem item a seta do submenu não aparece
        menu.Items.Add(modes);
        menu.Items.Add(Item("Parear celular", (_, _) => ShowPairing()));
        var autostart = Item("Iniciar com o Windows", null);
        autostart.CheckOnClick = true;
        autostart.Checked = AutoStart.IsEnabled;
        autostart.CheckedChanged += (_, _) => AutoStart.Set(autostart.Checked);
        menu.Items.Add(autostart);
        menu.Items.Add(Item("Abrir pasta de logs", (_, _) => System.Diagnostics.Process.Start("explorer.exe", AgentConfig.Folder)));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(Item("Desligar o PC…", (_, _) => ConfirmShutdownFromTray()));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(Item("Sair", (_, _) => ExitThread()));
        // A janela também liga/desliga o início automático: sincroniza ao abrir o menu.
        menu.Opening += (_, _) =>
        {
            autostart.Checked = AutoStart.IsEnabled;
            FillModes(modes);
        };

        _icon = new NotifyIcon
        {
            Icon = Theme.AppIcon,
            Text = TooltipText(),
            ContextMenuStrip = menu,
            Visible = true,
        };
        _icon.DoubleClick += (_, _) => ShowPairing();

        // O roteador pode trocar o IP do PC (DHCP). O agente escuta em todas as interfaces e segue funcionando;
        // o app reencontra o PC sozinho (hostname.local ou varredura da sub-rede). Aqui só atualizamos o que
        // aparece no PC e avisamos. A janela de pareamento já refaz o QR code a cada segundo.
        NetworkChange.NetworkAddressChanged += OnAddressChanged;

        if (!config.PairingShown)
        {
            // Primeira execução: liga o início automático e mostra o QR code sem o usuário precisar procurar nada.
            AutoStart.Set(true);
            autostart.Checked = true;
            config.PairingShown = true;
            config.Save();
            ShowPairing();
        }
        else
        {
            _icon.ShowBalloonTip(3000, "SwitchMonitor", "Rodando na bandeja. Clique duas vezes no ícone para parear um celular.", ToolTipIcon.None);
        }
    }

    /// <summary>Submenu "Modos": o cadastro agrupado por computador; o ✓ dos modos ativos chega depois (ler o estado real demora).</summary>
    private void FillModes(ToolStripMenuItem parent)
    {
        var drop = parent.DropDown;
        drop.Renderer = new DarkMenuRenderer();
        drop.BackColor = Theme.Card;
        parent.DropDownItems.Clear();
        if (_store.Current is not { } setup || setup.Modes.Count == 0)
        {
            parent.DropDownItems.Add(new ToolStripMenuItem("Abra o app no celular uma vez") { Enabled = false, Padding = new Padding(4, 5, 4, 5) });
            return;
        }
        var items = new Dictionary<string, ToolStripMenuItem>();
        var groups = setup.Computers
            .Select(c => (Computer: c, Modes: setup.Modes.Where(m => string.Equals(m.ComputerId, c.Id, StringComparison.OrdinalIgnoreCase)).ToList()))
            .Where(g => g.Modes.Count > 0);
        foreach (var (computer, list) in groups)
        {
            if (parent.DropDownItems.Count > 0) parent.DropDownItems.Add(new ToolStripSeparator());
            parent.DropDownItems.Add(new ToolStripLabel(computer.Name) { Font = Theme.UI(8.25f, FontStyle.Bold), Padding = new Padding(4, 4, 4, 2) });
            foreach (var mode in list)
            {
                var id = mode.Id;
                var item = Item(mode.Name, (_, _) => _ = Task.Run(() => ApplyModeAsync(id, "tray")));
                if (mode.Hotkey is { } hk) item.ShortcutKeyDisplayString = hk;
                items[id] = item;
                parent.DropDownItems.Add(item);
            }
        }
        _ = MarkActiveAsync(setup, items);
    }

    private async Task MarkActiveAsync(Setup setup, Dictionary<string, ToolStripMenuItem> items)
    {
        try
        {
            var (live, _) = await Task.Run(() => AgentHost.CaptureLiveAsync(_services.GetRequiredService<DisplayService>(),
                _services.GetRequiredService<AudioService>(), _services.GetRequiredService<MonitorService>()));
            var active = LiveRules.ActiveModes(setup, live, _services.GetRequiredService<DeskMemory>().List());
            _invoker.BeginInvoke(() => { foreach (var (id, item) in items) item.Checked = active.Contains(id); });
        }
        catch (Exception ex) { _log.LogWarning(ex, "Não deu para ler o estado para o menu Modos."); }
    }

    private void OnSetupChanged(Setup? _)
    {
        try { _invoker.BeginInvoke(_hotkeys.Refresh); } catch (InvalidOperationException) { }
    }

    /// <summary>Aplica um modo do cadastro pelo mesmo ModeRunner do app (a fila dele ordena os pedidos).</summary>
    private async Task ApplyModeAsync(string modeId, string origin)
    {
        if (_store.Current is not { } setup || setup.Modes.FirstOrDefault(m => m.Id == modeId) is not { } mode) return;
        try
        {
            var result = await _services.GetRequiredService<ModeRunner>().ApplyAsync(mode, origin);
            var (title, text, error) = TrayNotice.From(result);
            _invoker.BeginInvoke(() => _icon.ShowBalloonTip(error ? 8000 : 3000, title, text, error ? ToolTipIcon.Error : ToolTipIcon.Info));
        }
        catch (Exception ex) { _log.LogError(ex, "Falha ao aplicar o modo {Mode} ({Origin})", modeId, origin); }
    }

    private readonly ShutdownConfirm _shutdownConfirm = new(() => DateTimeOffset.Now);

    /// <summary>Tecla de desligar: o primeiro toque avisa; o segundo em até 3 s desliga.</summary>
    private Task OnShutdownHotkeyAsync()
    {
        if (_shutdownConfirm.Press()) return ShutdownAsync("hotkey");
        try { _invoker.BeginInvoke(() => _icon.ShowBalloonTip(3000, "Desligar o PC", ShutdownConfirm.Notice, ToolTipIcon.Warning)); }
        catch (InvalidOperationException) { }
        return Task.CompletedTask;
    }

    private void ConfirmShutdownFromTray()
    {
        var answer = MessageBox.Show("Desligar o PC agora? Programas abertos serão fechados.", "SwitchMonitor",
            MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2);
        if (answer == DialogResult.Yes) _ = Task.Run(() => ShutdownAsync("tray"));
    }

    private async Task ShutdownAsync(string origin)
    {
        try { await _services.GetRequiredService<PowerService>().ShutdownAsync(origin); }
        catch (Exception ex) { _log.LogError(ex, "Falha ao desligar o PC ({Origin})", origin); }
    }

    /// <summary>Nunca cancela (e.Cancel fica false); segura no máximo 2 s.</summary>
    private void OnSessionEnding(object? sender, SessionEndingEventArgs e)
    {
        try { _externalShutdown.OnSessionEnding(e.Reason); }
        catch (Exception ex) { _log.LogError(ex, "Falha na regra ao desligar por fora"); }
    }

    private static string CurrentAddress() => Network.LanAddress()?.ToString() ?? "";

    /// <summary>Dica do ícone (o Windows corta em 127 caracteres).</summary>
    private string TooltipText()
    {
        var text = $"SwitchMonitor — {_config.Name}" + (_address.Length > 0 ? $" · {_address}" : " · sem rede");
        return text.Length > 127 ? text[..127] : text;
    }

    private void OnAddressChanged(object? sender, EventArgs e)
    {
        // Vem de uma thread do sistema, várias vezes por mudança: compara com o último IP e volta para a thread da interface.
        var now = CurrentAddress();
        if (now == _address || now.Length == 0) return;
        try { _invoker.BeginInvoke(() => ApplyAddress(now)); } catch (InvalidOperationException) { }
    }

    private void ApplyAddress(string now)
    {
        if (now == _address) return;
        var before = _address;
        _address = now;
        _log.LogInformation("IP do PC mudou: {Before} -> {Now}", before.Length > 0 ? before : "(nenhum)", now);
        _icon.Text = TooltipText();
        if (before.Length == 0) return; // o launcher abriu sem rede: não havia endereço antigo no celular
        var expoHint = _config.ExpoUseHostname ? "" : " Se o Expo Go não abrir o app, escaneie o QR code de novo.";
        _icon.ShowBalloonTip(6000, "SwitchMonitor: IP mudou",
            $"Agora {now} (antes {before}). O app no iPhone reencontra este PC sozinho.{expoHint}", ToolTipIcon.None);
    }

    private static ToolStripMenuItem Item(string text, EventHandler? onClick) =>
        new(text, null, onClick) { Padding = new Padding(4, 5, 4, 5) };

    private void ShowPairing()
    {
        if (_form is { IsDisposed: false })
        {
            if (_form.WindowState == FormWindowState.Minimized) _form.WindowState = FormWindowState.Normal;
            _form.Activate();
            return;
        }
        _form = new PairingForm(_config, _expo);
        _form.Show();
        _form.Activate();
    }

    protected override void ExitThreadCore()
    {
        NetworkChange.NetworkAddressChanged -= OnAddressChanged;
        SystemEvents.SessionEnding -= OnSessionEnding;
        _store.Changed -= OnSetupChanged;
        _services.GetRequiredService<HotkeyHolder>().Service = null;
        _hotkeys.Dispose();
        _showWait.Unregister(null);
        _showSignal.Dispose();
        _icon.Visible = false;
        _icon.Dispose();
        _form?.Close();
        _invoker.Dispose();
        base.ExitThreadCore();
    }
}

/// <summary>Liga/desliga o início com o Windows (HKCU\...\Run).</summary>
public static class AutoStart
{
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string ValueName = "SwitchMonitor";

    public static bool IsEnabled
    {
        get
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKey);
            return key?.GetValue(ValueName) is string;
        }
    }

    public static void Set(bool enabled)
    {
        using var key = Registry.CurrentUser.CreateSubKey(RunKey);
        if (enabled) key.SetValue(ValueName, $"\"{Environment.ProcessPath}\"");
        else key.DeleteValue(ValueName, throwOnMissingValue: false);
    }
}
