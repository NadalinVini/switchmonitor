using System.Security.Cryptography;
using System.Text.Json;
using SwitchMonitor.Agent;

var config = AgentConfig.LoadOrCreate();

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls($"http://0.0.0.0:{config.Port}");
builder.Services.AddSingleton<MonitorService>();
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));
builder.Logging.AddSimpleConsole(o => { o.SingleLine = true; o.TimestampFormat = "HH:mm:ss "; });
builder.Logging.AddFilter("Microsoft.AspNetCore", LogLevel.Warning);

var app = builder.Build();
app.UseCors();

// Token compartilhado: tudo exceto /health exige X-Switch-Token.
app.Use(async (ctx, next) =>
{
    if (HttpMethods.IsOptions(ctx.Request.Method) || ctx.Request.Path.StartsWithSegments("/health"))
    {
        await next();
        return;
    }
    var token = ctx.Request.Headers["X-Switch-Token"].ToString();
    if (!CryptographicOperations.FixedTimeEquals(
            System.Text.Encoding.UTF8.GetBytes(token), System.Text.Encoding.UTF8.GetBytes(config.Token)))
    {
        ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
        await ctx.Response.WriteAsJsonAsync(new { error = "Token inválido ou ausente (header X-Switch-Token)." });
        return;
    }
    await next();
});

app.MapGet("/health", () => new
{
    name = config.Name,
    os = "windows",
    hostname = Environment.MachineName,
    version = typeof(Program).Assembly.GetName().Version?.ToString(3) ?? "0.0.0",
});

app.MapGet("/monitors", async (MonitorService svc) => await svc.ListAsync());

app.MapPost("/monitors/{id}/input", async (string id, InputRequest req, MonitorService svc, CancellationToken ct) =>
{
    if (req.Input is < 0 or > 0xFFFF) return Results.BadRequest(new { error = "input fora do intervalo" });
    var result = await svc.SetInputAsync(id, req.Input, ct);
    return result is null
        ? Results.NotFound(new { error = $"Monitor '{id}' não está visível para este agente." })
        : Results.Ok(result);
});

app.MapPost("/switch", async (SwitchRequest req, MonitorService svc, CancellationToken ct) =>
{
    var results = new List<object>();
    foreach (var item in req.Inputs ?? [])
    {
        var r = await svc.SetInputAsync(item.MonitorId, item.Input, ct);
        results.Add(r ?? (object)new { monitorId = item.MonitorId, input = item.Input, ok = false, attempts = 0, verified = (bool?)null, error = "não encontrado" });
    }
    return Results.Ok(results);
});

app.Lifetime.ApplicationStarted.Register(() =>
{
    var ips = System.Net.Dns.GetHostAddresses(System.Net.Dns.GetHostName())
        .Where(a => a.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork && !System.Net.IPAddress.IsLoopback(a));
    Console.WriteLine();
    Console.WriteLine($"SwitchMonitor Agent '{config.Name}' ouvindo na porta {config.Port}");
    foreach (var ip in ips) Console.WriteLine($"  URL para o app: http://{ip}:{config.Port}");
    Console.WriteLine($"  Token: {config.Token}");
    Console.WriteLine($"  Config: {AgentConfig.FilePath}");
    Console.WriteLine();
});

app.Run();

record InputRequest(int Input);
record SwitchItem(string MonitorId, int Input);
record SwitchRequest(List<SwitchItem>? Inputs);

/// <summary>
/// Config em %USERPROFILE%\.switchmonitor\agent.json (ou SWITCHMONITOR_CONFIG), criada na primeira execução.
/// Fica fora de %APPDATA% de propósito: apps empacotados (MSIX) virtualizam o AppData, e o arquivo
/// ficaria invisível para o PowerShell do usuário.
/// </summary>
sealed class AgentConfig
{
    public string Name { get; set; } = "PC";
    public int Port { get; set; } = 7480;
    public string Token { get; set; } = "";

    public static string FilePath =>
        Environment.GetEnvironmentVariable("SWITCHMONITOR_CONFIG") is { Length: > 0 } custom
            ? custom
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".switchmonitor", "agent.json");

    /// <summary>Local antigo (v0.1.0), migrado automaticamente.</summary>
    private static string LegacyPath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "SwitchMonitor", "agent.json");

    private static readonly JsonSerializerOptions Json = new() { WriteIndented = true, PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    public static AgentConfig LoadOrCreate()
    {
        if (!File.Exists(FilePath) && File.Exists(LegacyPath))
        {
            Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
            File.Copy(LegacyPath, FilePath);
        }

        AgentConfig cfg;
        if (File.Exists(FilePath))
            cfg = JsonSerializer.Deserialize<AgentConfig>(File.ReadAllText(FilePath), Json) ?? new AgentConfig();
        else
            cfg = new AgentConfig();

        if (string.IsNullOrWhiteSpace(cfg.Token))
        {
            // 12 caracteres sem ambiguidade: fácil de digitar no iPhone.
            const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
            cfg.Token = string.Concat(Enumerable.Range(0, 12).Select(_ => alphabet[RandomNumberGenerator.GetInt32(alphabet.Length)]));
            Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
            File.WriteAllText(FilePath, JsonSerializer.Serialize(cfg, Json));
        }
        return cfg;
    }
}
