using System.Drawing;
using System.Drawing.Imaging;

namespace SwitchMonitor.Agent;

/// <summary>
/// Atalho do launcher na Área de Trabalho (<c>--create-shortcut</c>). O ícone é desenhado pelo mesmo código
/// do ícone da bandeja e salvo como .ico na pasta de config, porque o exe não tem ícone embutido.
/// </summary>
internal static class DesktopShortcut
{
    public static string IconPath => Path.Combine(AgentConfig.Folder, "SwitchMonitor.ico");

    public static string Create()
    {
        Directory.CreateDirectory(AgentConfig.Folder);
        WriteIcon(IconPath);

        var exe = Environment.ProcessPath ?? throw new InvalidOperationException("Caminho do executável desconhecido.");
        var lnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "SwitchMonitor.lnk");
        var type = Type.GetTypeFromProgID("WScript.Shell") ?? throw new InvalidOperationException("WScript.Shell indisponível.");
        dynamic shell = Activator.CreateInstance(type)!;
        var link = shell.CreateShortcut(lnk);
        link.TargetPath = exe;
        link.WorkingDirectory = Path.GetDirectoryName(exe);
        link.IconLocation = IconPath + ",0";
        link.Description = "SwitchMonitor: agente, QR de pareamento e servidor do app";
        link.Save();
        return lnk;
    }

    /// <summary>ICO com imagens PNG (aceito desde o Windows Vista) em vários tamanhos.</summary>
    private static void WriteIcon(string path)
    {
        int[] sizes = [16, 24, 32, 48, 64, 256];
        var images = sizes.Select(Render).ToList();
        using var fs = File.Create(path);
        using var w = new BinaryWriter(fs);
        w.Write((ushort)0); // reservado
        w.Write((ushort)1); // tipo: ícone
        w.Write((ushort)images.Count);
        var offset = 6 + 16 * images.Count;
        for (var i = 0; i < images.Count; i++)
        {
            var s = sizes[i];
            w.Write((byte)(s >= 256 ? 0 : s)); // 0 = 256
            w.Write((byte)(s >= 256 ? 0 : s));
            w.Write((byte)0); // paleta
            w.Write((byte)0); // reservado
            w.Write((ushort)1); // planos
            w.Write((ushort)32); // bits por pixel
            w.Write(images[i].Length);
            w.Write(offset);
            offset += images[i].Length;
        }
        foreach (var img in images) w.Write(img);
    }

    /// <summary>256 px em PNG (convenção); os menores em DIB 32 bits, que qualquer leitor de .ico entende.</summary>
    private static byte[] Render(int size)
    {
        using var bmp = new Bitmap(size, size, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(bmp))
        {
            g.Clear(Color.Transparent);
            Theme.DrawLogo(g, new RectangleF(0, 0, size, size), tile: true);
        }
        using var ms = new MemoryStream();
        if (size >= 256)
        {
            bmp.Save(ms, ImageFormat.Png);
            return ms.ToArray();
        }

        using var w = new BinaryWriter(ms);
        var maskStride = ((size + 31) / 32) * 4;
        // BITMAPINFOHEADER: altura dobrada (cor + máscara AND).
        w.Write(40); w.Write(size); w.Write(size * 2); w.Write((ushort)1); w.Write((ushort)32);
        w.Write(0); w.Write(size * size * 4 + maskStride * size); w.Write(0); w.Write(0); w.Write(0); w.Write(0);
        for (var y = size - 1; y >= 0; y--) // de baixo para cima, BGRA
            for (var x = 0; x < size; x++)
            {
                var c = bmp.GetPixel(x, y);
                w.Write(c.B); w.Write(c.G); w.Write(c.R); w.Write(c.A);
            }
        w.Write(new byte[maskStride * size]); // máscara vazia: a transparência vem do alfa
        w.Flush();
        return ms.ToArray();
    }
}
