using System.Security.Cryptography;
using System.Text;

namespace SwitchMonitor.Agent;

public record InputRequest(int Input);
public record SwitchItem(string MonitorId, int Input);
public record SwitchRequest(List<SwitchItem>? Inputs);
/// <summary>Modo: telas ligadas no Windows + saída de áudio padrão. Campo nulo = não mexe naquilo.</summary>
public record ModeRequest(List<string>? Displays, string? Primary, string? AudioDeviceId);

/// <summary>Servidor HTTP do agente (contrato em docs/arquitetura.md).</summary>
public static class AgentHost
{
    public static string Version => typeof(AgentHost).Assembly.GetName().Version?.ToString(3) ?? "0.0.0";

    public static WebApplication Build(AgentConfig config, string[] args, bool console)
    {
        var builder = WebApplication.CreateBuilder(args);
        builder.WebHost.UseUrls($"http://0.0.0.0:{config.Port}");
        builder.Services.AddSingleton(config);
        builder.Services.AddSingleton<MonitorService>();
        builder.Services.AddSingleton<DisplayService>();
        builder.Services.AddSingleton<AudioService>();
        builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));
        builder.Logging.ClearProviders();
        if (console) builder.Logging.AddSimpleConsole(o => { o.SingleLine = true; o.TimestampFormat = "HH:mm:ss "; });
        builder.Logging.AddProvider(new FileLoggerProvider(Path.Combine(AgentConfig.Folder, "agent.log")));
        builder.Logging.AddFilter("Microsoft.AspNetCore", LogLevel.Warning);

        var app = builder.Build();
        app.UseCors();

        // Token compartilhado: tudo exceto /health exige X-Switch-Token. Lido a cada requisição,
        // então "Gerar novo token" no launcher derruba na hora os aparelhos pareados.
        app.Use(async (ctx, next) =>
        {
            if (HttpMethods.IsOptions(ctx.Request.Method) || ctx.Request.Path.StartsWithSegments("/health"))
            {
                await next();
                return;
            }
            var token = ctx.Request.Headers["X-Switch-Token"].ToString();
            if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(token), Encoding.UTF8.GetBytes(config.Token)))
            {
                ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                await ctx.Response.WriteAsJsonAsync(new { error = "Token inválido ou ausente (header X-Switch-Token)." });
                return;
            }
            await next();
        });

        app.MapGet("/health", () => new
        {
            id = config.Id,
            name = config.Name,
            os = "windows",
            hostname = Network.HostName,
            // IP atual na LAN: quem achou o agente por <hostname>.local guarda o IP (e continua podendo varrer a sub-rede).
            address = Network.LanAddress()?.ToString(),
            version = Version,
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

        app.MapGet("/displays", async (DisplayService svc) => await svc.ListAsync());

        app.MapGet("/audio", (AudioService svc) => svc.List());

        // Primeiro as telas (a saída HDMI da TV só aparece com a tela ligada), depois o áudio.
        app.MapPost("/mode", async (ModeRequest req, DisplayService displays, AudioService audio, CancellationToken ct) =>
        {
            if (req.Displays is { Count: 0 }) return Results.BadRequest(new { error = "Escolha pelo menos uma tela." });
            DisplayApplyResult? d = null;
            AudioApplyResult? a = null;
            if (req.Displays is not null) d = await displays.ApplyAsync(req.Displays, req.Primary, ct);
            if (!string.IsNullOrWhiteSpace(req.AudioDeviceId))
            {
                try { a = await audio.SetDefaultAsync(req.AudioDeviceId, TimeSpan.FromSeconds(8), ct); }
                catch (Exception ex) { a = new AudioApplyResult(false, ex.Message, req.AudioDeviceId, null); }
            }
            return Results.Ok(new { ok = (d?.Ok ?? true) && (a?.Ok ?? true), displays = d, audio = a });
        });

        return app;
    }
}
