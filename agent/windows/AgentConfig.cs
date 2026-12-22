using System.Security.Cryptography;
using System.Text.Json;

namespace SwitchMonitor.Agent;

/// <summary>
/// Config em %USERPROFILE%\.switchmonitor\agent.json (ou SWITCHMONITOR_CONFIG), criada na primeira execução.
/// Fica fora de %APPDATA% de propósito: apps empacotados (MSIX) virtualizam o AppData, e o arquivo
/// ficaria invisível para o usuário.
/// </summary>
public sealed class AgentConfig
{
    /// <summary>Identidade estável do agente: o app usa para reconhecer o mesmo PC ao parear de novo.</summary>
    public string Id { get; set; } = "";
    public string Name { get; set; } = Environment.MachineName;
    public int Port { get; set; } = 7480;
    public string Token { get; set; } = "";

    /// <summary>Sobe o servidor do Expo (para o Expo Go) junto com o launcher, se achar a pasta app/ do repositório.</summary>
    public bool StartExpo { get; set; } = true;
    public int ExpoPort { get; set; } = 8081;
    /// <summary>
    /// Link do Expo Go com `<hostname>.local` em vez do IP: o Expo Go reabre o app mesmo depois de o roteador trocar o IP.
    /// Confirmado no iPhone em 2026-12-15 (docs/descobertas.md). `false` volta ao IP, para redes em que mDNS não funciona.
    /// </summary>
    public bool ExpoUseHostname { get; set; } = true;
    /// <summary>
    /// Outro computador, sempre ligado, que serve o app ao Expo Go (ex.: `mac-mini.local`, ver agent/mac-expo): o app abre
    /// com o PC desligado. Preenchido, o QR aponta para ele e o launcher não sobe o Expo aqui. Aceita `host:porta`.
    /// </summary>
    public string? ExpoHost { get; set; }
    /// <summary>Pasta do app Expo; vazio = procura app/ subindo a partir do executável.</summary>
    public string? AppDir { get; set; }

    /// <summary>Na primeira execução a janela de pareamento abre sozinha; depois o launcher inicia só na bandeja.</summary>
    public bool PairingShown { get; set; }

    public static string Folder =>
        Path.GetDirectoryName(FilePath)!;

    public static string FilePath =>
        Environment.GetEnvironmentVariable("SWITCHMONITOR_CONFIG") is { Length: > 0 } custom
            ? custom
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".switchmonitor", "agent.json");

    /// <summary>Local antigo (v0.1.0), migrado automaticamente.</summary>
    private static string LegacyPath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "SwitchMonitor", "agent.json");

    private static readonly JsonSerializerOptions Json = new() { WriteIndented = true, PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
    private static readonly object FileLock = new();

    public static AgentConfig LoadOrCreate()
    {
        if (!File.Exists(FilePath) && File.Exists(LegacyPath))
        {
            Directory.CreateDirectory(Folder);
            File.Copy(LegacyPath, FilePath);
        }

        var cfg = File.Exists(FilePath)
            ? JsonSerializer.Deserialize<AgentConfig>(File.ReadAllText(FilePath), Json) ?? new AgentConfig()
            : new AgentConfig();

        var changed = !File.Exists(FilePath);
        if (string.IsNullOrWhiteSpace(cfg.Id)) { cfg.Id = Guid.NewGuid().ToString("N")[..12]; changed = true; }
        if (string.IsNullOrWhiteSpace(cfg.Token)) { cfg.Token = NewToken(); changed = true; }
        if (string.IsNullOrWhiteSpace(cfg.Name)) { cfg.Name = Environment.MachineName; changed = true; }
        if (changed) cfg.Save();
        return cfg;
    }

    public void Save()
    {
        lock (FileLock)
        {
            Directory.CreateDirectory(Folder);
            File.WriteAllText(FilePath, JsonSerializer.Serialize(this, Json));
        }
    }

    /// <summary>O token vai no QR code, então pode ser longo: ninguém precisa digitá-lo.</summary>
    public static string NewToken()
    {
        const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
        return string.Concat(Enumerable.Range(0, 24).Select(_ => alphabet[RandomNumberGenerator.GetInt32(alphabet.Length)]));
    }
}
