using System.Net;
using SwitchMonitor.MacBridge;

// Ponte no Mac: recebe POST /wol do app do iPhone (que não manda UDP) e manda o Wake-on-LAN para o PC.
var configPath = PonteConfig.DefaultPath;
var config = PonteConfig.LoadOrCreate(configPath);

var builder = WebApplication.CreateSlimBuilder(args);
builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Any, config.Port));
builder.Logging.SetMinimumLevel(LogLevel.Warning);
var app = builder.Build();

Console.WriteLine($"Ponte no Mac v0.1.0 na porta {config.Port} (config: {configPath}).");

app.MapGet("/health", () => Results.Json(new { name = "ponte-mac", version = "0.1.0", hostname = Environment.MachineName, pcMac = config.PcMac }));

app.MapPost("/wol", async (HttpRequest req) =>
{
    if (!config.TokenMatches(req.Headers["X-Switch-Token"].ToString()))
        return Results.Json(new { ok = false, error = "Token inválido." }, statusCode: 401);

    string? macText = null;
    if (req.ContentLength is > 0 || req.HasJsonContentType())
    {
        try
        {
            var body = await req.ReadFromJsonAsync<WolBody>();
            macText = body?.Mac;
        }
        catch (Exception)
        {
            return Results.Json(new { ok = false, error = "Corpo inválido: mande { \"mac\": \"AA:BB:CC:DD:EE:FF\" }." }, statusCode: 400);
        }
    }
    if (string.IsNullOrWhiteSpace(macText)) macText = config.PcMac;
    var mac = Wol.ParseMac(macText);
    if (mac is null)
        return Results.Json(new { ok = false, error = string.IsNullOrWhiteSpace(macText) ? "Nenhum MAC informado e nenhum guardado." : "MAC inválido." }, statusCode: 400);

    var formatted = Wol.FormatMac(mac);
    if (config.PcMac != formatted)
    {
        config.PcMac = formatted;
        try { config.Save(configPath); } catch (IOException) { }
    }

    var targets = Wol.Targets();
    var sent = await Wol.SendAsync(mac, targets);
    Console.WriteLine($"{DateTime.Now:yyyy-MM-dd HH:mm:ss} WoL para {formatted}: {sent} envios ({string.Join(", ", targets)}).");
    return sent > 0
        ? Results.Json(new { ok = true, error = (string?)null })
        : Results.Json(new { ok = false, error = "Não consegui mandar o pacote em nenhuma rede." }, statusCode: 500);
});

app.Run();

record WolBody(string? Mac);
