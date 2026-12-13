using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;

namespace SwitchMonitor.Agent;

/// <summary>
/// Visual do launcher: escuro e monocromático (tons de cinza do quase preto ao quase branco),
/// cantos arredondados e bordas finas. Cor só muda de intensidade, nunca de matiz.
/// </summary>
internal static class Theme
{
    public static readonly Color Bg = Rgb(0x111111);
    public static readonly Color Card = Rgb(0x181818);
    public static readonly Color Raised = Rgb(0x1F1F1F);
    public static readonly Color Hover = Rgb(0x272727);
    public static readonly Color Border = Rgb(0x2A2A2A);
    public static readonly Color BorderStrong = Rgb(0x3D3D3D);
    public static readonly Color Text = Rgb(0xF2F2F2);
    public static readonly Color Muted = Rgb(0x8F8F8F);
    public static readonly Color Subtle = Rgb(0x5E5E5E);
    public static readonly Color QrDark = Rgb(0x111111);

    // Glifos da Segoe Fluent Icons (Windows 11) / Segoe MDL2 Assets (Windows 10).
    public const string GlyphCamera = "";
    public const string GlyphPhone = "";
    public const string GlyphRefresh = "";
    public const string GlyphCheck = "";

    private static Color Rgb(int v) => Color.FromArgb((v >> 16) & 0xFF, (v >> 8) & 0xFF, v & 0xFF);

    private static readonly string TextFamily = Pick("Segoe UI Variable Text", "Segoe UI");
    private static readonly string DisplayFamily = Pick("Segoe UI Variable Display", "Segoe UI");
    private static readonly string IconFamily = Pick("Segoe Fluent Icons", "Segoe MDL2 Assets");

    public static Font UI(float pt, FontStyle style = FontStyle.Regular) => new(TextFamily, pt, style);
    public static Font Display(float pt, FontStyle style = FontStyle.Bold) => new(DisplayFamily, pt, style);
    public static Font Icons(float pt) => new(IconFamily, pt);

    private static string Pick(params string[] names)
    {
        using var installed = new InstalledFontCollection();
        return names.FirstOrDefault(n => installed.Families.Any(f => f.Name.Equals(n, StringComparison.OrdinalIgnoreCase))) ?? "Segoe UI";
    }

    public static GraphicsPath Round(RectangleF r, float radius)
    {
        var path = new GraphicsPath();
        var d = Math.Min(radius * 2, Math.Min(r.Width, r.Height));
        if (d <= 0)
        {
            path.AddRectangle(r);
            return path;
        }
        path.AddArc(r.X, r.Y, d, d, 180, 90);
        path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    /// <summary>Barra de título escura e da mesma cor do fundo (Windows 11; no 10 só o modo escuro).</summary>
    public static void DarkTitleBar(IntPtr hwnd)
    {
        var on = 1;
        DwmSetWindowAttribute(hwnd, 20, ref on, sizeof(int));            // DWMWA_USE_IMMERSIVE_DARK_MODE
        var caption = ColorRef(Bg);
        DwmSetWindowAttribute(hwnd, 35, ref caption, sizeof(int));       // DWMWA_CAPTION_COLOR
        var text = ColorRef(Muted);
        DwmSetWindowAttribute(hwnd, 36, ref text, sizeof(int));          // DWMWA_TEXT_COLOR
        var border = ColorRef(Border);
        DwmSetWindowAttribute(hwnd, 34, ref border, sizeof(int));        // DWMWA_BORDER_COLOR
    }

    private static int ColorRef(Color c) => c.R | c.G << 8 | c.B << 16;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    /// <summary>Logo: tela ativa (cheia) → tela inativa (contorno), num quadrado escuro. Desenhado num espaço de 32×32.</summary>
    public static void DrawLogo(Graphics g, RectangleF r, bool tile)
    {
        var state = g.Save();
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.TranslateTransform(r.X, r.Y);
        g.ScaleTransform(r.Width / 32f, r.Height / 32f);

        if (tile)
        {
            using var bg = new SolidBrush(Raised);
            using var shape = Round(new RectangleF(0.5f, 0.5f, 31f, 31f), 8f);
            g.FillPath(bg, shape);
            using var edge = new Pen(BorderStrong, 1f);
            g.DrawPath(edge, shape);
        }

        using var fill = new SolidBrush(Text);
        using var stroke = new Pen(Text, 1.6f) { LineJoin = LineJoin.Round };
        using (var active = Round(new RectangleF(5f, 8f, 10.5f, 8f), 1.6f)) g.FillPath(fill, active);
        using (var inactive = Round(new RectangleF(17.3f, 8.8f, 9.4f, 6.4f), 1.4f)) g.DrawPath(stroke, inactive);
        g.FillRectangle(fill, 9.5f, 16f, 1.6f, 2.6f);
        g.FillRectangle(fill, 7.4f, 18.3f, 5.8f, 1.5f);
        g.FillRectangle(fill, 21.2f, 16f, 1.6f, 2.6f);
        g.FillRectangle(fill, 19.1f, 18.3f, 5.8f, 1.5f);

        using var arrow = new Pen(Muted, 1.6f) { StartCap = LineCap.Round, CustomEndCap = new AdjustableArrowCap(2.6f, 2.6f, true) };
        g.DrawLine(arrow, 10f, 24.5f, 21.5f, 24.5f);

        g.Restore(state);
    }

    private static readonly Lazy<Icon> IconValue = new(() =>
    {
        using var bmp = new Bitmap(32, 32);
        using (var g = Graphics.FromImage(bmp))
        {
            g.Clear(Color.Transparent);
            DrawLogo(g, new RectangleF(0, 0, 32, 32), tile: true);
        }
        return Icon.FromHandle(bmp.GetHicon());
    });

    public static Icon AppIcon => IconValue.Value;
}
