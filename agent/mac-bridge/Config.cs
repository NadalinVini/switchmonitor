using System.Security.Cryptography;
using System.Text.Json;

namespace SwitchMonitor.MacBridge;

/// <summary>~/.switchmonitor/ponte.json: porta, token e o último MAC do PC.</summary>
public sealed class PonteConfig
{
    public int Port { get; set; } = 7482;
    public string Token { get; set; } = "";
    public string? PcMac { get; set; }

    static readonly JsonSerializerOptions Json = new() { WriteIndented = true, PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
    static readonly object Gate = new();

    public static string DefaultPath =>
        Environment.GetEnvironmentVariable("SWITCHMONITOR_PONTE_CONFIG")
        ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".switchmonitor", "ponte.json");

    /// <summary>Lê o arquivo; se não existir (ou faltar o token), cria com um token aleatório.</summary>
    public static PonteConfig LoadOrCreate(string path)
    {
        PonteConfig cfg;
        try { cfg = File.Exists(path) ? JsonSerializer.Deserialize<PonteConfig>(File.ReadAllText(path), Json) ?? new() : new(); }
        catch (JsonException) { cfg = new(); }
        if (string.IsNullOrWhiteSpace(cfg.Token) || cfg.Port <= 0)
        {
            if (string.IsNullOrWhiteSpace(cfg.Token)) cfg.Token = NewToken();
            if (cfg.Port <= 0) cfg.Port = 7482;
            cfg.Save(path);
        }
        return cfg;
    }

    public static string NewToken() => Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();

    public void Save(string path)
    {
        lock (Gate)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            var tmp = path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(this, Json));
            File.Move(tmp, path, true);
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        }
    }

    /// <summary>Compara o token em tempo constante.</summary>
    public bool TokenMatches(string? given) =>
        !string.IsNullOrEmpty(given) &&
        CryptographicOperations.FixedTimeEquals(System.Text.Encoding.UTF8.GetBytes(given), System.Text.Encoding.UTF8.GetBytes(Token));
}
