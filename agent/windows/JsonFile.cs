using System.Text.Json;

namespace SwitchMonitor.Agent;

/// <summary>Lê e grava JSON de forma atômica, no mesmo formato camelCase da API.</summary>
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

    /// <summary>Grava em path.tmp e troca; assim um desligamento no meio nunca deixa o arquivo pela metade.</summary>
    public static void Write<T>(string path, T value, bool keepBackup)
    {
        var tmp = path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(value, Options));
        if (File.Exists(path)) File.Replace(tmp, path, keepBackup ? path + ".bak" : null);
        else File.Move(tmp, path);
    }
}
