using System.Text.Json;

namespace SwitchMonitor.Agent;

/// <summary>Lê e grava JSON no mesmo formato camelCase da API. A gravação passa por um .tmp (ver Write).</summary>
public static class JsonFile
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    /// <summary>false se o arquivo não existe ou não deu para ler.</summary>
    public static bool TryRead<T>(string path, out T? value) where T : class
    {
        value = null;
        try
        {
            if (!File.Exists(path)) return false;
            value = JsonSerializer.Deserialize<T>(File.ReadAllText(path), Options);
            return value is not null;
        }
        catch (Exception)
        {
            value = null;
            return false;
        }
    }

    /// <summary>
    /// Grava em path.tmp, manda os dados para o disco (Flush(true)) e só então troca o path pelo .tmp (File.Replace;
    /// com keepBackup, o path anterior vira path.bak). Sem o flush, o NTFS pode gravar a troca de nome antes dos
    /// dados, e um desligamento logo depois deixaria o arquivo zerado. A troca não é atômica: se o PC desligar no
    /// meio dela, pode sobrar o .tmp completo sem o path (o SetupStore o põe de volta no lugar ao iniciar).
    /// </summary>
    public static void Write<T>(string path, T value, bool keepBackup)
    {
        var tmp = path + ".tmp";
        using (var file = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            JsonSerializer.Serialize(file, value, Options);
            file.Flush(flushToDisk: true);
        }
        if (File.Exists(path)) File.Replace(tmp, path, keepBackup ? path + ".bak" : null);
        else File.Move(tmp, path);
    }
}
