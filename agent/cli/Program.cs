using System.Text;
using System.Text.Json;

namespace SwitchMonitor.Cli;

/// <summary>
/// Comando switchmonitor: fala com o agente deste PC por HTTP (porta e token do agent.json).
///   switchmonitor modos               lista os modos (* = ativo)
///   switchmonitor modo &lt;id ou nome&gt;  aplica um modo
///   switchmonitor estado              modos ativos e telas ligadas
///   switchmonitor desligar            desliga o PC (passa antes a mesa para o Mac), sem confirmação
/// Saída: 0 = tudo certo; 1 = o modo voltou com falha; 2 = o agente não respondeu ou recusou o pedido.
/// </summary>
internal static class Program
{
    const string NotRunning = "O SwitchMonitor não está rodando neste PC.";

    const string Help = """
        Uso:
          switchmonitor modos               lista os modos (* = ativo agora)
          switchmonitor modo <id ou nome>   aplica um modo (nome com espaço vai entre aspas)
          switchmonitor estado              mostra os modos ativos e as telas ligadas
          switchmonitor desligar            desliga o PC agora (sem confirmação)
        """;

    private static async Task<int> Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;
        var command = args.Length > 0 ? args[0].ToLowerInvariant() : "";
        if (command is not ("modos" or "estado" or "modo" or "desligar") || (command == "modo") != (args.Length >= 2) || (command == "desligar" && args.Length > 1))
        {
            Console.Error.WriteLine(Help);
            return 2;
        }

        if (!TryReadConfig(out var port, out var token, out var configError))
        {
            Console.Error.WriteLine(configError);
            return 2;
        }

        using var http = new HttpClient { BaseAddress = new Uri($"http://127.0.0.1:{port}/"), Timeout = TimeSpan.FromSeconds(command is "modo" or "desligar" ? 90 : 20) };
        http.DefaultRequestHeaders.Add("X-Switch-Token", token);

        try
        {
            switch (command)
            {
                case "modos":
                {
                    var (ok, body) = await SendAsync(http, HttpMethod.Get, "modes");
                    if (!ok) return Refused(body);
                    if (body.ValueKind != JsonValueKind.Array) return Unexpected();
                    Console.WriteLine(CliOutput.Modes(body));
                    return 0;
                }
                case "desligar":
                {
                    // Código 0 se o agente aceitou, mesmo com troca de monitor falhando: o PC desliga do mesmo jeito.
                    var (ok, body) = await SendAsync(http, HttpMethod.Post, "power/shutdown?origin=cli");
                    if (!ok) return Refused(body);
                    if (body.ValueKind != JsonValueKind.Object) return Unexpected();
                    Console.WriteLine(CliOutput.Shutdown(body));
                    return 0;
                }
                case "estado":
                {
                    var (ok, body) = await SendAsync(http, HttpMethod.Get, "status");
                    if (!ok) return Refused(body);
                    if (body.ValueKind != JsonValueKind.Object) return Unexpected();
                    Console.WriteLine(CliOutput.Status(body));
                    return 0;
                }
                default:
                {
                    var key = string.Join(' ', args.Skip(1));
                    var (ok, body) = await SendAsync(http, HttpMethod.Post, $"modes/{Uri.EscapeDataString(key)}/apply?origin=cli");
                    if (!ok) return Refused(body);
                    if (body.ValueKind != JsonValueKind.Object) return Unexpected();
                    var (text, code) = CliOutput.Run(body);
                    (code == 0 ? Console.Out : Console.Error).WriteLine(text);
                    return code;
                }
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            Console.Error.WriteLine(ex is TaskCanceledException ? "O SwitchMonitor não respondeu a tempo." : NotRunning);
            return 2;
        }
        catch (Exception ex) when (ex is JsonException or InvalidOperationException or FormatException)
        {
            return Unexpected();   // 2xx com JSON de formato errado
        }
    }

    static async Task<(bool Ok, JsonElement Body)> SendAsync(HttpClient http, HttpMethod method, string path)
    {
        using var response = await http.SendAsync(new HttpRequestMessage(method, path));
        var text = await response.Content.ReadAsStringAsync();
        JsonElement body = default;
        if (text.Length > 0)
        {
            try { body = JsonDocument.Parse(text).RootElement.Clone(); }
            catch (JsonException) { }
        }
        if (response.IsSuccessStatusCode) return (true, body);
        if (body.ValueKind != JsonValueKind.Object || !body.TryGetProperty("error", out _))
            body = JsonDocument.Parse(JsonSerializer.Serialize(new { error = $"O SwitchMonitor recusou o pedido (HTTP {(int)response.StatusCode})." })).RootElement.Clone();
        return (false, body);
    }

    static int Refused(JsonElement body)
    {
        Console.Error.WriteLine(CliOutput.RefusedMessage(body));
        return 2;
    }

    static int Unexpected()
    {
        Console.Error.WriteLine(CliOutput.Unexpected);
        return 2;
    }

    /// <summary>Mesmo arquivo do agente: SWITCHMONITOR_CONFIG ou %USERPROFILE%\.switchmonitor\agent.json.</summary>
    static bool TryReadConfig(out int port, out string token, out string? error)
    {
        port = 7480;
        token = "";
        error = null;
        var path = Environment.GetEnvironmentVariable("SWITCHMONITOR_CONFIG") is { Length: > 0 } custom
            ? custom
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".switchmonitor", "agent.json");
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            foreach (var p in doc.RootElement.EnumerateObject())
            {
                if (p.NameEquals("port") || p.Name.Equals("Port", StringComparison.OrdinalIgnoreCase))
                    if (p.Value.ValueKind == JsonValueKind.Number) port = p.Value.GetInt32();
                if (p.Name.Equals("token", StringComparison.OrdinalIgnoreCase) && p.Value.ValueKind == JsonValueKind.String)
                    token = p.Value.GetString() ?? "";
            }
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            error = File.Exists(path)
                ? $"Não deu para ler {path}: {ex.Message}"
                : NotRunning;
            return false;
        }
    }
}
