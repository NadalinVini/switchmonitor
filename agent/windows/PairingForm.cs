using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using QRCoder;

namespace SwitchMonitor.Agent;

/// <summary>
/// Janela "Parear celular": um QR code só, desenhado à mão no tema escuro (ver Theme).
/// Com o Expo rodando, o QR leva o link do Expo Go (a câmera do iPhone abre o app, que pede para confirmar; o scanner do app
/// também lê). Sem o Expo, leva o link switchmonitor:// (só o scanner do app lê): é assim no programa baixado pronto.
/// Medidas em pixels lógicos (96 dpi), multiplicadas pela escala da tela.
/// </summary>
public sealed class PairingForm : Form
{
    private const int W = 520, H = 644, Pad = 32;
    private const int CardTop = 100, CardH = 436, CardW = W - 2 * Pad;
    private const int FooterLine = 556, Tile = 256;

    private enum Status { Ok, Pending, Error }

    private readonly AgentConfig _config;
    private readonly ExpoRunner _expo;
    private readonly float _s;
    private readonly PillButton _close = new() { Text = "Fechar", Primary = true };
    private readonly PillButton _regen = new() { Text = "", Glyph = Theme.GlyphRefresh, AccessibleName = "Gerar novo token" };
    private readonly ToggleSwitch _autostart = new() { Text = "Iniciar com o Windows" };
    private readonly ToolTip _tip = new() { OwnerDraw = true, InitialDelay = 300 };
    private readonly System.Windows.Forms.Timer _timer = new() { Interval = 1000 };
    private readonly Dictionary<string, Bitmap> _qrCache = [];
    private readonly Font _title = Theme.Display(17f);
    private readonly Font _subtitle = Theme.UI(9.75f);
    private readonly Font _eyebrow = Theme.UI(7.5f, FontStyle.Bold);
    private readonly Font _cardTitle = Theme.Display(12.5f);
    private readonly Font _body = Theme.UI(9.5f);
    private readonly Font _small = Theme.UI(9f);
    private readonly Font _bold = Theme.UI(10f, FontStyle.Bold);
    private readonly Font _icon = Theme.Icons(14f);
    private readonly Font _button = Theme.UI(9.75f);

    private PairingLinks _links;
    private string _stateKey = "";
    private DateTime _confirmUntil;
    private DateTime _tokenChangedAt;

    public PairingForm(AgentConfig config, ExpoRunner expo)
    {
        _config = config;
        _expo = expo;
        _links = PairingLinks.Build(config);

        AutoScaleMode = AutoScaleMode.None;
        _s = DeviceDpi / 96f;
        Text = "SwitchMonitor — parear celular";
        Icon = Theme.AppIcon;
        BackColor = Theme.Bg;
        ForeColor = Theme.Text;
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        DoubleBuffered = true;
        KeyPreview = true;
        ClientSize = new Size(S(W), S(H));

        _close.Font = _regen.Font = _autostart.Font = _button;
        _autostart.SetSilently(AutoStart.IsEnabled);
        _autostart.CheckedChanged += (_, _) => AutoStart.Set(_autostart.Checked);
        _close.Click += (_, _) => Close();
        _regen.Click += (_, _) => OnRegenerate();
        Controls.AddRange([_autostart, _regen, _close]);
        SetupTooltip();
        _tip.SetToolTip(_regen, "Gerar novo token");
        LayoutControls();

        _timer.Tick += (_, _) => Tick();
        _timer.Start();
        _expo.Changed += OnExpoChanged;
        Activated += (_, _) => _autostart.SetSilently(AutoStart.IsEnabled);
        FormClosed += (_, _) =>
        {
            _timer.Stop();
            _expo.Changed -= OnExpoChanged;
            _tip.Dispose();
            foreach (var bmp in _qrCache.Values) bmp.Dispose();
            foreach (var f in new[] { _title, _subtitle, _eyebrow, _cardTitle, _body, _small, _bold, _icon, _button }) f.Dispose();
        };
        Tick();
    }

    private int S(float v) => (int)Math.Round(v * _s);
    private Rectangle R(float x, float y, float w, float h) => new(S(x), S(y), S(w), S(h));

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        Theme.DarkTitleBar(Handle);
    }

    protected override void OnKeyDown(KeyEventArgs e)
    {
        if (e.KeyCode == Keys.Escape) Close();
        base.OnKeyDown(e);
    }

    /// <summary>Dica no mesmo tema (a padrão do Windows é clara).</summary>
    private void SetupTooltip()
    {
        _tip.Popup += (_, e) =>
        {
            var size = TextRenderer.MeasureText(_tip.GetToolTip(e.AssociatedControl!), _small);
            e.ToolTipSize = new Size(size.Width + S(16), size.Height + S(10));
        };
        _tip.Draw += (_, e) =>
        {
            using (var brush = new SolidBrush(Theme.Raised)) e.Graphics.FillRectangle(brush, e.Bounds);
            using (var pen = new Pen(Theme.BorderStrong))
                e.Graphics.DrawRectangle(pen, e.Bounds.X, e.Bounds.Y, e.Bounds.Width - 1, e.Bounds.Height - 1);
            TextRenderer.DrawText(e.Graphics, e.ToolTipText, _small, e.Bounds, Theme.Text,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        };
    }

    private void LayoutControls()
    {
        var close = _close.Preferred(_s);
        close.Width = Math.Max(close.Width, S(112));
        var y = S(H - 28) - close.Height;
        _close.Bounds = new Rectangle(S(W - Pad) - close.Width, y, close.Width, close.Height);
        var regen = _regen.Preferred(_s);
        _regen.Bounds = new Rectangle(_close.Left - S(10) - regen.Width, y, regen.Width, regen.Height);
        var toggle = _autostart.Preferred(_s);
        _autostart.Bounds = new Rectangle(S(Pad), y + (close.Height - toggle.Height) / 2, toggle.Width, toggle.Height);
    }

    private void OnExpoChanged()
    {
        if (IsHandleCreated && !IsDisposed) BeginInvoke(Tick);
    }

    /// <summary>Recalcula links e estados; só redesenha se algo mudou.</summary>
    private void Tick()
    {
        if (_confirmUntil != default && DateTime.Now > _confirmUntil) SetConfirming(false);
        _links = PairingLinks.Build(_config);
        var (expoStatus, expoText) = ExpoState();
        var key = string.Join("|", _links.ExpoLink, _links.AppLink, expoStatus, expoText, TokenJustChanged, Confirming);
        if (key == _stateKey) return;
        _stateKey = key;
        Invalidate();
    }

    private bool TokenJustChanged => DateTime.Now - _tokenChangedAt < TimeSpan.FromSeconds(8);
    private bool Confirming => _confirmUntil != default;

    private (Status, string) ExpoState()
    {
        var listening = Network.IsListening(_config.ExpoPort);
        return _expo.Status switch
        {
            ExpoRunner.State.Running or ExpoRunner.State.AlreadyRunning or ExpoRunner.State.External or ExpoRunner.State.NotNeeded => (Status.Ok, ""),
            ExpoRunner.State.Starting when listening => (Status.Ok, ""),
            ExpoRunner.State.Starting => (Status.Pending, "Iniciando o servidor do Expo…"),
            _ => (Status.Error, _expo.Detail),
        };
    }

    private void OnRegenerate()
    {
        if (Confirming)
        {
            SetConfirming(false);
            _config.Token = AgentConfig.NewToken();
            _config.Save();
            _tokenChangedAt = DateTime.Now;
            Tick();
            return;
        }
        SetConfirming(true);
        Tick();
    }

    /// <summary>Gerar token pede um segundo clique em até 5 s, em vez de abrir uma caixa de diálogo.</summary>
    private void SetConfirming(bool on)
    {
        _confirmUntil = on ? DateTime.Now.AddSeconds(5) : default;
        _regen.Emphasis = on;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.Clear(Theme.Bg);
        g.SmoothingMode = SmoothingMode.AntiAlias;

        // Cabeçalho
        Theme.DrawLogo(g, new RectangleF(S(Pad), S(28), S(44), S(44)), tile: true);
        Draw(g, "SwitchMonitor", _title, R(Pad + 60, 26, 220, 32), Theme.Text);
        Draw(g, "Mesmo Wi-Fi deste computador.", _subtitle, R(Pad + 60, 58, 220, 20), Theme.Muted);
        DrawPill(g, $"{_config.Name}  ·  {_links.Address}");

        // Cartão do QR code
        var (expoStatus, expoText) = ExpoState();
        var card = R(Pad, CardTop, CardW, CardH);
        using (var shape = Theme.Round(card, S(14)))
        {
            using var brush = new SolidBrush(Theme.Card);
            g.FillPath(brush, shape);
            using var pen = new Pen(Theme.Border);
            g.DrawPath(pen, shape);
        }

        string glyph, eyebrow, title, description;
        string? qr;
        var appOnly = _expo.Status == ExpoRunner.State.NotNeeded;
        if (appOnly)
        {
            (glyph, eyebrow, title) = (Theme.GlyphPhone, "PAREAR CELULAR", "Escaneie pelo app");
            description = "No iPhone, abra o app SwitchMonitor, toque em Parear com o PC e aponte para este código.";
            qr = _links.AppLink;
        }
        else if (expoStatus == Status.Error)
        {
            (glyph, eyebrow, title) = (Theme.GlyphPhone, "PAREAR CELULAR", "Escaneie pelo app");
            description = "O Expo não está rodando, então a câmera do iPhone não abre o app. No app: Computadores → Escanear QR code.";
            qr = _links.AppLink;
        }
        else
        {
            (glyph, eyebrow, title) = (Theme.GlyphCamera, "PAREAR CELULAR", "Aponte a câmera do iPhone");
            description = "Abre o app no Expo Go; confirme lá para parear. Dentro do app, também dá para ler em Computadores → Escanear QR code.";
            qr = expoStatus == Status.Ok ? _links.ExpoLink : null;
        }

        var badge = R(Pad + 20, CardTop + 20, 38, 38);
        using (var shape = Theme.Round(badge, S(10)))
        {
            using var brush = new SolidBrush(Theme.Raised);
            g.FillPath(brush, shape);
            using var pen = new Pen(Theme.BorderStrong);
            g.DrawPath(pen, shape);
        }
        Draw(g, glyph, _icon, badge, Theme.Text, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        Draw(g, eyebrow, _eyebrow, R(Pad + 72, CardTop + 20, CardW - 92, 16), Theme.Muted);
        Draw(g, title, _cardTitle, R(Pad + 72, CardTop + 35, CardW - 92, 26), Theme.Text);
        Draw(g, description, _body, R(Pad + 20, CardTop + 72, CardW - 40, 40), Theme.Muted, TextFormatFlags.WordBreak);

        var tile = R(Pad + (CardW - Tile) / 2f, CardTop + 120, Tile, Tile);
        if (qr is not null) DrawQr(g, tile, qr);
        else DrawPlaceholder(g, tile, "Aguarde…", expoText);

        // Rodapé do cartão: o que está acontecendo agora
        var (status, statusText) =
            Confirming ? (Status.Error, "Clique de novo para trocar o token (desconecta os celulares)")
            : TokenJustChanged ? (Status.Ok, "Token novo gerado · escaneie de novo")
            : expoStatus switch
            {
                Status.Ok when appOnly => (Status.Ok, "Pronto para parear"),
                Status.Ok when PairingLinks.ExternalExpo(_config) is { } external => (Status.Ok, $"Agente na porta {_config.Port} · app servido por {external}"),
                Status.Ok => (Status.Ok, $"Pronto · agente na porta {_config.Port} · Expo na {_config.ExpoPort}"),
                Status.Pending => (Status.Pending, expoText),
                _ => (Status.Error, $"Expo indisponível: {expoText}"),
            };
        using (var pen = new Pen(Theme.Border))
            g.DrawLine(pen, S(Pad + 20), S(CardTop + CardH - 44), S(Pad + CardW - 20), S(CardTop + CardH - 44));
        DrawDot(g, S(Pad + 24), S(CardTop + CardH - 22), status);
        Draw(g, statusText, _small, R(Pad + 38, CardTop + CardH - 32, CardW - 58, 20),
            status == Status.Error ? Theme.Text : Theme.Muted, TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);

        using var line = new Pen(Theme.Border);
        g.DrawLine(line, S(Pad), S(FooterLine), S(W - Pad), S(FooterLine));
    }

    private void DrawPill(Graphics g, string label)
    {
        const TextFormatFlags flags = TextFormatFlags.NoPadding | TextFormatFlags.SingleLine;
        var text = TextRenderer.MeasureText(g, label, _small, Size.Empty, flags);
        var h = S(30);
        var w = text.Width + S(46);
        var rect = new Rectangle(S(W - Pad) - w, S(35), w, h);
        using (var shape = Theme.Round(rect, h / 2f))
        {
            using var brush = new SolidBrush(Theme.Card);
            g.FillPath(brush, shape);
            using var pen = new Pen(Theme.Border);
            g.DrawPath(pen, shape);
        }
        DrawDot(g, rect.X + S(17), rect.Y + h / 2f, Status.Ok);
        Draw(g, label, _small, new Rectangle(rect.X + S(31), rect.Y, text.Width + 4, h), Theme.Text, TextFormatFlags.VerticalCenter);
    }

    private void DrawQr(Graphics g, Rectangle tile, string text)
    {
        using (var shape = Theme.Round(tile, S(14)))
            g.FillPath(Brushes.White, shape);

        var bmp = QrBitmap(text);
        // Módulo com tamanho inteiro em pixels: QR nítido, sem borrão de escala.
        var px = Math.Max(1, tile.Width / bmp.Width);
        var size = px * bmp.Width;
        var dest = new Rectangle(tile.X + (tile.Width - size) / 2, tile.Y + (tile.Height - size) / 2, size, size);
        var state = g.Save();
        g.SmoothingMode = SmoothingMode.None;
        g.InterpolationMode = InterpolationMode.NearestNeighbor;
        g.PixelOffsetMode = PixelOffsetMode.Half;
        g.DrawImage(bmp, dest);
        g.Restore(state);
    }

    private void DrawPlaceholder(Graphics g, Rectangle tile, string heading, string detail)
    {
        using (var shape = Theme.Round(tile, S(14)))
        {
            using var brush = new SolidBrush(Theme.Raised);
            g.FillPath(brush, shape);
            using var pen = new Pen(Theme.BorderStrong, 1f) { DashStyle = DashStyle.Dash };
            g.DrawPath(pen, shape);
        }
        var inner = Rectangle.Inflate(tile, -S(24), -S(24));
        Draw(g, heading, _bold, new Rectangle(inner.X, tile.Y + tile.Height / 2 - S(30), inner.Width, S(22)),
            Theme.Text, TextFormatFlags.HorizontalCenter);
        Draw(g, detail, _small, new Rectangle(inner.X, tile.Y + tile.Height / 2 - S(4), inner.Width, S(60)),
            Theme.Muted, TextFormatFlags.HorizontalCenter | TextFormatFlags.WordBreak);
    }

    /// <summary>Ponto de status: cheio com halo (ok), cinza (aguardando), anel (atenção).</summary>
    private void DrawDot(Graphics g, float cx, float cy, Status status)
    {
        var d = 7 * _s;
        var r = new RectangleF(cx - d / 2, cy - d / 2, d, d);
        switch (status)
        {
            case Status.Ok:
                using (var halo = new SolidBrush(Color.FromArgb(38, Theme.Text)))
                    g.FillEllipse(halo, RectangleF.Inflate(r, d * 0.55f, d * 0.55f));
                using (var fill = new SolidBrush(Theme.Text)) g.FillEllipse(fill, r);
                break;
            case Status.Pending:
                using (var fill = new SolidBrush(Theme.Subtle)) g.FillEllipse(fill, r);
                break;
            default:
                using (var pen = new Pen(Theme.Text, 1.5f * _s)) g.DrawEllipse(pen, r);
                break;
        }
    }

    private Bitmap QrBitmap(string text)
    {
        if (_qrCache.TryGetValue(text, out var cached)) return cached;
        if (_qrCache.Count > 4)
        {
            foreach (var old in _qrCache.Values) old.Dispose();
            _qrCache.Clear();
        }
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(text, QRCodeGenerator.ECCLevel.M);
        var png = new PngByteQRCode(data).GetGraphic(1, [Theme.QrDark.R, Theme.QrDark.G, Theme.QrDark.B, 255], [255, 255, 255, 255]);
        using var ms = new MemoryStream(png);
        using var decoded = Image.FromStream(ms);
        var bmp = new Bitmap(decoded);
        _qrCache[text] = bmp;
        return bmp;
    }

    private static void Draw(Graphics g, string text, Font font, Rectangle r, Color color, TextFormatFlags extra = 0) =>
        TextRenderer.DrawText(g, text, font, r, color, TextFormatFlags.NoPadding | extra);
}
