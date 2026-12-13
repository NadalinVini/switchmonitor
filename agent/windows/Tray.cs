using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using Microsoft.Win32;
using QRCoder;

namespace SwitchMonitor.Agent;

/// <summary>Ícone na bandeja: o launcher roda escondido e só mostra a janela de pareamento quando pedido.</summary>
public sealed class TrayContext : ApplicationContext
{
    private readonly AgentConfig _config;
    private readonly ExpoRunner _expo;
    private readonly NotifyIcon _icon;
    private PairingForm? _form;

    public TrayContext(AgentConfig config, ExpoRunner expo)
    {
        _config = config;
        _expo = expo;

        var menu = new ContextMenuStrip();
        menu.Items.Add("Parear celular (QR code)", null, (_, _) => ShowPairing());
        var autostart = new ToolStripMenuItem("Iniciar com o Windows") { Checked = AutoStart.IsEnabled, CheckOnClick = true };
        autostart.CheckedChanged += (_, _) => AutoStart.Set(autostart.Checked);
        menu.Items.Add(autostart);
        menu.Items.Add("Abrir pasta de logs", null, (_, _) => System.Diagnostics.Process.Start("explorer.exe", AgentConfig.Folder));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Sair", null, (_, _) => ExitThread());

        _icon = new NotifyIcon
        {
            Icon = AppIcon.Create(),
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
            _icon.ShowBalloonTip(3000, "SwitchMonitor", "Rodando na bandeja. Clique duas vezes para parear um celular.", ToolTipIcon.Info);
        }
    }

    private void ShowPairing()
    {
        if (_form is { IsDisposed: false })
        {
            _form.Activate();
            return;
        }
        _form = new PairingForm(_config, _expo);
        _form.Show();
        _form.Activate();
    }

    protected override void ExitThreadCore()
    {
        _icon.Visible = false;
        _icon.Dispose();
        _form?.Close();
        base.ExitThreadCore();
    }
}

/// <summary>Janela com os dois QR codes de pareamento.</summary>
public sealed class PairingForm : Form
{
    private readonly AgentConfig _config;
    private readonly ExpoRunner _expo;
    private readonly PictureBox _expoQr = new() { SizeMode = PictureBoxSizeMode.Zoom, Size = new Size(260, 260) };
    private readonly PictureBox _appQr = new() { SizeMode = PictureBoxSizeMode.Zoom, Size = new Size(260, 260) };
    private readonly Label _status = new() { AutoSize = false, Height = 44, Dock = DockStyle.Top };
    private readonly Label _expoStatus = new() { AutoSize = false, Width = 260, Height = 44, Margin = new Padding(0, 8, 0, 0) };
    private readonly System.Windows.Forms.Timer _timer = new() { Interval = 2000 };
    private string _lastRendered = "";

    private static readonly Color Bg = Color.FromArgb(13, 16, 21);
    private static readonly Color Card = Color.FromArgb(22, 26, 33);
    private static readonly Color Fg = Color.FromArgb(232, 236, 242);
    private static readonly Color Muted = Color.FromArgb(138, 147, 163);

    public PairingForm(AgentConfig config, ExpoRunner expo)
    {
        _config = config;
        _expo = expo;

        Text = "SwitchMonitor — parear celular";
        Icon = AppIcon.Create();
        BackColor = Bg;
        ForeColor = Fg;
        Font = new Font("Segoe UI", 10f);
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(640, 580);
        Padding = new Padding(20);

        var title = new Label { Text = "SwitchMonitor", Font = new Font("Segoe UI", 20f, FontStyle.Bold), Dock = DockStyle.Top, Height = 44 };
        _status.ForeColor = Muted;

        var columns = new TableLayoutPanel { Dock = DockStyle.Top, ColumnCount = 2, RowCount = 1, Height = 430, BackColor = Bg };
        columns.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        columns.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50));
        columns.Controls.Add(Column("1. Câmera do iPhone",
            "Abre o app no Expo Go e já pareia este computador.", _expoQr, _expoStatus), 0, 0);
        columns.Controls.Add(Column("2. Dentro do app",
            "No app: Computadores → Escanear QR code.", _appQr, null), 1, 0);

        var footer = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 44, FlowDirection = FlowDirection.RightToLeft, BackColor = Bg };
        var close = FlatButton("Fechar (continua na bandeja)");
        close.Click += (_, _) => Close();
        var regen = FlatButton("Gerar novo token");
        regen.Click += (_, _) => RegenerateToken();
        footer.Controls.Add(close);
        footer.Controls.Add(regen);

        Controls.Add(footer);
        Controls.Add(columns);
        Controls.Add(_status);
        Controls.Add(title);

        _timer.Tick += (_, _) => Render();
        _timer.Start();
        _expo.Changed += OnExpoChanged;
        FormClosed += (_, _) => { _timer.Stop(); _expo.Changed -= OnExpoChanged; };
        Render();
    }

    private void OnExpoChanged()
    {
        if (IsHandleCreated && !IsDisposed) BeginInvoke(Render);
    }

    private Panel Column(string heading, string text, PictureBox qr, Label? extra)
    {
        var panel = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false, BackColor = Card, Padding = new Padding(12), Margin = new Padding(6) };
        panel.Controls.Add(new Label { Text = heading, Font = new Font("Segoe UI", 12f, FontStyle.Bold), AutoSize = true });
        panel.Controls.Add(new Label { Text = text, ForeColor = Muted, AutoSize = false, Width = 260, Height = 40 });
        qr.BackColor = Color.White;
        panel.Controls.Add(qr);
        if (extra is not null) { extra.ForeColor = Muted; panel.Controls.Add(extra); }
        return panel;
    }

    private static Button FlatButton(string text) => new()
    {
        Text = text,
        AutoSize = true,
        FlatStyle = FlatStyle.Flat,
        BackColor = Color.FromArgb(32, 38, 51),
        ForeColor = Fg,
        Padding = new Padding(8, 4, 8, 4),
        Margin = new Padding(6, 6, 0, 0),
    };

    private void Render()
    {
        var links = PairingLinks.Build(_config);
        if (_expo.Status == ExpoRunner.State.Starting && Network.IsListening(_config.ExpoPort))
            _expoStatus.Text = $"Servidor do Expo pronto na porta {_config.ExpoPort}.";
        else
            _expoStatus.Text = _expo.Ready ? _expo.Detail : $"Expo Go indisponível: {_expo.Detail}";

        _status.Text = $"Agente rodando em {links.AgentUrl}  ·  {_config.Name}\nO iPhone precisa estar no mesmo Wi-Fi deste computador.";

        var key = links.ExpoLink + links.AppLink + _expo.Ready;
        if (key == _lastRendered) return;
        _lastRendered = key;
        _expoQr.Image = _expo.Ready ? Qr(links.ExpoLink) : null;
        _appQr.Image = Qr(links.AppLink);
    }

    private void RegenerateToken()
    {
        var answer = MessageBox.Show(this,
            "Os celulares já pareados vão perder o acesso e precisarão escanear o QR code de novo. Continuar?",
            "Gerar novo token", MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
        if (answer != DialogResult.Yes) return;
        _config.Token = AgentConfig.NewToken();
        _config.Save();
        Render();
    }

    private static Image Qr(string text)
    {
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(text, QRCodeGenerator.ECCLevel.M);
        var png = new PngByteQRCode(data).GetGraphic(8);
        return Image.FromStream(new MemoryStream(png));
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

/// <summary>Ícone desenhado em código: dois monitores com uma seta, sem arquivo .ico no repositório.</summary>
public static class AppIcon
{
    public static Icon Create()
    {
        using var bmp = new Bitmap(32, 32);
        using (var g = Graphics.FromImage(bmp))
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Color.Transparent);
            using var blue = new SolidBrush(Color.FromArgb(76, 141, 255));
            using var green = new SolidBrush(Color.FromArgb(61, 214, 140));
            g.FillRectangle(blue, 1, 6, 13, 10);
            g.FillRectangle(green, 18, 6, 13, 10);
            g.FillRectangle(blue, 6, 17, 3, 3);
            g.FillRectangle(green, 23, 17, 3, 3);
            using var pen = new Pen(Color.White, 2.5f) { EndCap = LineCap.ArrowAnchor };
            g.DrawLine(pen, 9, 26, 23, 26);
        }
        return Icon.FromHandle(bmp.GetHicon());
    }
}
