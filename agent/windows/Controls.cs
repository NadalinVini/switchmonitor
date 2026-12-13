using System.ComponentModel;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

namespace SwitchMonitor.Agent;

/// <summary>Botão arredondado do tema: secundário (cinza com borda) ou primário (claro com texto escuro).</summary>
internal sealed class PillButton : Control
{
    private bool _hover, _down;
    private readonly Font _iconFont = Theme.Icons(10f);

    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]

    public bool Primary { get; set; }
    /// <summary>Destaque temporário (ex.: "clique de novo para confirmar"): borda clara.</summary>
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public bool Emphasis
    {
        get => _emphasis;
        set
        {
            _emphasis = value;
            Invalidate();
        }
    }
    private bool _emphasis;
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public string? Glyph { get; set; }

    public PillButton()
    {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer
                 | ControlStyles.ResizeRedraw | ControlStyles.Selectable, true);
        Cursor = Cursors.Hand;
        TabStop = true;
    }

    public Size Preferred(float scale)
    {
        var height = (int)(38 * scale);
        if (string.IsNullOrEmpty(Text)) return new Size(height, height); // só ícone: quadrado
        var text = TextRenderer.MeasureText(Text, Font, Size.Empty, TextFormatFlags.NoPadding);
        var glyph = Glyph is null ? 0 : TextRenderer.MeasureText(Glyph, _iconFont, Size.Empty, TextFormatFlags.NoPadding).Width + (int)(8 * scale);
        return new Size(text.Width + glyph + (int)(40 * scale), (int)(38 * scale));
    }

    protected override void OnTextChanged(EventArgs e) { base.OnTextChanged(e); Invalidate(); }
    protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { _hover = _down = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnMouseDown(MouseEventArgs e) { _down = true; Invalidate(); base.OnMouseDown(e); }
    protected override void OnMouseUp(MouseEventArgs e) { _down = false; Invalidate(); base.OnMouseUp(e); }
    protected override void OnGotFocus(EventArgs e) { Invalidate(); base.OnGotFocus(e); }
    protected override void OnLostFocus(EventArgs e) { Invalidate(); base.OnLostFocus(e); }

    protected override void OnKeyDown(KeyEventArgs e)
    {
        if (e.KeyCode is Keys.Enter or Keys.Space) OnClick(EventArgs.Empty);
        base.OnKeyDown(e);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.Clear(Parent?.BackColor ?? Theme.Bg);
        g.SmoothingMode = SmoothingMode.AntiAlias;

        Color fill, border, fg;
        if (Primary)
        {
            fill = _down ? Color.FromArgb(0xD6, 0xD6, 0xD6) : _hover ? Color.White : Theme.Text;
            border = fill;
            fg = Theme.Bg;
        }
        else
        {
            fill = _down ? Theme.Card : _hover ? Theme.Hover : Theme.Raised;
            border = Emphasis ? Theme.Text : _hover ? Theme.Subtle : Theme.BorderStrong;
            fg = Theme.Text;
        }

        var radius = Height * 0.24f;
        using (var shape = Theme.Round(new RectangleF(0.5f, 0.5f, Width - 1f, Height - 1f), radius))
        {
            using var brush = new SolidBrush(fill);
            g.FillPath(brush, shape);
            using var pen = new Pen(border, 1f);
            g.DrawPath(pen, shape);
        }
        if (Focused && ShowFocusCues)
        {
            using var ring = Theme.Round(new RectangleF(2.5f, 2.5f, Width - 5f, Height - 5f), radius - 2);
            using var pen = new Pen(Primary ? Theme.Bg : Theme.Text, 1f) { DashStyle = DashStyle.Dot };
            g.DrawPath(pen, ring);
        }

        const TextFormatFlags flags = TextFormatFlags.NoPadding | TextFormatFlags.VerticalCenter | TextFormatFlags.Left | TextFormatFlags.SingleLine;
        var textW = string.IsNullOrEmpty(Text) ? 0 : TextRenderer.MeasureText(g, Text, Font, Size.Empty, flags).Width;
        var glyphW = Glyph is null ? 0 : TextRenderer.MeasureText(g, Glyph, _iconFont, Size.Empty, flags).Width;
        var gap = Glyph is null || textW == 0 ? 0 : (int)(Height * 0.2f);
        var x = (Width - (glyphW + gap + textW)) / 2;
        if (Glyph is not null)
            TextRenderer.DrawText(g, Glyph, _iconFont, new Rectangle(x, 1, glyphW + 2, Height), fg, fill, flags);
        TextRenderer.DrawText(g, Text, Font, new Rectangle(x + glyphW + gap, 0, textW + 2, Height), fg, fill, flags);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _iconFont.Dispose();
        base.Dispose(disposing);
    }
}

/// <summary>Chave liga/desliga no estilo do tema, com o rótulo à direita.</summary>
internal sealed class ToggleSwitch : Control
{
    private bool _checked, _hover;

    public event EventHandler? CheckedChanged;

    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]

    public bool Checked
    {
        get => _checked;
        set
        {
            if (_checked == value) return;
            _checked = value;
            Invalidate();
            CheckedChanged?.Invoke(this, EventArgs.Empty);
        }
    }

    public ToggleSwitch()
    {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer
                 | ControlStyles.ResizeRedraw | ControlStyles.Selectable, true);
        Cursor = Cursors.Hand;
        TabStop = true;
    }

    /// <summary>Define o valor sem disparar CheckedChanged (para sincronizar com o estado real).</summary>
    public void SetSilently(bool value)
    {
        _checked = value;
        Invalidate();
    }

    public Size Preferred(float scale)
    {
        var text = TextRenderer.MeasureText(Text, Font, Size.Empty, TextFormatFlags.NoPadding);
        return new Size((int)(36 * scale) + (int)(12 * scale) + text.Width + 4, (int)(28 * scale));
    }

    protected override void OnClick(EventArgs e) { Checked = !Checked; base.OnClick(e); }
    protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { _hover = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnGotFocus(EventArgs e) { Invalidate(); base.OnGotFocus(e); }
    protected override void OnLostFocus(EventArgs e) { Invalidate(); base.OnLostFocus(e); }

    protected override void OnKeyDown(KeyEventArgs e)
    {
        if (e.KeyCode == Keys.Space) Checked = !Checked;
        base.OnKeyDown(e);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        var bg = Parent?.BackColor ?? Theme.Bg;
        g.Clear(bg);
        g.SmoothingMode = SmoothingMode.AntiAlias;

        var h = Height * 0.7f;
        var w = h * 1.8f;
        var track = new RectangleF(0.5f, (Height - h) / 2f, w, h);
        using (var shape = Theme.Round(track, h / 2f))
        {
            using var brush = new SolidBrush(_checked ? Theme.Text : Theme.Raised);
            g.FillPath(brush, shape);
            using var pen = new Pen(_checked ? Theme.Text : _hover || Focused && ShowFocusCues ? Theme.Subtle : Theme.BorderStrong, 1f);
            g.DrawPath(pen, shape);
        }
        var d = h - h * 0.36f;
        var inset = (h - d) / 2f;
        var knobX = _checked ? track.Right - inset - d : track.X + inset;
        using (var knob = new SolidBrush(_checked ? Theme.Bg : _hover ? Theme.Text : Theme.Muted))
            g.FillEllipse(knob, knobX, track.Y + inset, d, d);

        var textX = (int)(w + Height * 0.42f);
        TextRenderer.DrawText(g, Text, Font, new Rectangle(textX, 0, Width - textX, Height), _hover ? Theme.Text : Theme.Muted, bg,
            TextFormatFlags.NoPadding | TextFormatFlags.VerticalCenter | TextFormatFlags.Left | TextFormatFlags.SingleLine);
    }
}

/// <summary>Menu da bandeja no mesmo tema: fundo escuro, seleção arredondada, separadores finos.</summary>
internal sealed class DarkMenuRenderer() : ToolStripProfessionalRenderer(new DarkColors())
{
    private readonly Font _iconFont = Theme.Icons(9f);

    protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
    {
        e.TextColor = e.Item is ToolStripLabel ? Theme.Muted : e.Item.Enabled ? Theme.Text : Theme.Subtle;
        base.OnRenderItemText(e);
    }

    protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
    {
        if (!e.Item.Selected || !e.Item.Enabled) return;
        e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
        var r = new RectangleF(4, 1, e.Item.Width - 8, e.Item.Height - 2);
        using var shape = Theme.Round(r, 5);
        using var brush = new SolidBrush(Theme.Hover);
        e.Graphics.FillPath(brush, shape);
    }

    protected override void OnRenderItemCheck(ToolStripItemImageRenderEventArgs e)
    {
        TextRenderer.DrawText(e.Graphics, Theme.GlyphCheck, _iconFont, e.ImageRectangle, Theme.Text,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
    }

    protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
    {
        using var pen = new Pen(Theme.Border);
        var y = e.Item.Height / 2;
        e.Graphics.DrawLine(pen, 10, y, e.Item.Width - 10, y);
    }

    private sealed class DarkColors : ProfessionalColorTable
    {
        public override Color ToolStripDropDownBackground => Theme.Card;
        public override Color ImageMarginGradientBegin => Theme.Card;
        public override Color ImageMarginGradientMiddle => Theme.Card;
        public override Color ImageMarginGradientEnd => Theme.Card;
        public override Color MenuBorder => Theme.BorderStrong;
        public override Color MenuItemBorder => Color.Transparent;
        public override Color MenuItemSelected => Theme.Hover;
        public override Color SeparatorDark => Theme.Border;
        public override Color SeparatorLight => Theme.Border;
        public override Color CheckBackground => Theme.Card;
        public override Color CheckSelectedBackground => Theme.Hover;
        public override Color CheckPressedBackground => Theme.Hover;
    }
}
