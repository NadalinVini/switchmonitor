using System.Drawing;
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
    private readonly NotifyIcon _icon;
    private readonly Control _invoker = new();
    private readonly EventWaitHandle _showSignal = new(false, EventResetMode.AutoReset, ShowEventName);
    private readonly RegisteredWaitHandle _showWait;
    private PairingForm? _form;

    public TrayContext(AgentConfig config, ExpoRunner expo)
    {
        _config = config;
        _expo = expo;
        _ = _invoker.Handle; // cria a janela invisível usada para voltar à thread da interface
        _showWait = ThreadPool.RegisterWaitForSingleObject(_showSignal,
            (_, _) => _invoker.BeginInvoke((Action)ShowPairing), null, Timeout.Infinite, executeOnlyOnce: false);

        var menu = new ContextMenuStrip
        {
            Renderer = new DarkMenuRenderer(),
            Font = Theme.UI(9.75f),
            BackColor = Theme.Card,
            Padding = new Padding(0, 4, 0, 4),
        };
        menu.Items.Add(new ToolStripLabel($"SwitchMonitor · {config.Name}") { Font = Theme.UI(8.25f, FontStyle.Bold), Padding = new Padding(4, 4, 4, 4) });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(Item("Parear celular", (_, _) => ShowPairing()));
        var autostart = Item("Iniciar com o Windows", null);
        autostart.CheckOnClick = true;
        autostart.Checked = AutoStart.IsEnabled;
        autostart.CheckedChanged += (_, _) => AutoStart.Set(autostart.Checked);
        menu.Items.Add(autostart);
        menu.Items.Add(Item("Abrir pasta de logs", (_, _) => System.Diagnostics.Process.Start("explorer.exe", AgentConfig.Folder)));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(Item("Sair", (_, _) => ExitThread()));
        // A janela também liga/desliga o início automático: sincroniza ao abrir o menu.
        menu.Opening += (_, _) => autostart.Checked = AutoStart.IsEnabled;

        _icon = new NotifyIcon
        {
            Icon = Theme.AppIcon,
            Text = $"SwitchMonitor — {config.Name}",
            ContextMenuStrip = menu,
            Visible = true,
        };
        _icon.DoubleClick += (_, _) => ShowPairing();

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
