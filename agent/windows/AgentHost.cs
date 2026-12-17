using System.Security.Cryptography;
using System.Text;

namespace SwitchMonitor.Agent;

/// <summary><c>RestoreDisplay</c>: se o monitor estiver desligado no Windows e precisar ser ligado para o DDC, desliga de novo depois (a entrada leva a outro computador).</summary>
public record InputRequest(int Input, bool? RestoreDisplay = null);
public record SwitchItem(string MonitorId, int Input, bool? RestoreDisplay = null);
public record SwitchRequest(List<SwitchItem>? Inputs);
/// <summary>
/// Modo: telas ligadas no Windows + saída de áudio padrão. Campo nulo = não mexe naquilo.
/// <c>AudioDeviceName</c>: nome salvo da saída, para achá-la se o id mudou.
/// </summary>
public record ModeRequest(List<string>? Displays, string? Primary, string? AudioDeviceId, string? AudioDeviceName = null);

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
        builder.Services.AddSingleton<InputSwitcher>();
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

        // Se um modo desligou o monitor no Windows, o InputSwitcher liga a tela antes de mandar o DDC.
        app.MapPost("/monitors/{id}/input", async (string id, InputRequest req, InputSwitcher svc, CancellationToken ct) =>
        {
            if (req.Input is < 0 or > 0xFFFF) return Results.BadRequest(new { error = "input fora do intervalo" });
            var result = await svc.SetInputAsync(id, req.Input, req.RestoreDisplay ?? false, ct);
            return result is null
                ? Results.NotFound(new { error = $"Monitor '{id}' não está conectado a este PC." })
                : Results.Ok(result);
        });

        app.MapPost("/switch", async (SwitchRequest req, InputSwitcher svc, CancellationToken ct) =>
        {
            var results = new List<object>();
            foreach (var item in req.Inputs ?? [])
            {
                var r = await svc.SetInputAsync(item.MonitorId, item.Input, item.RestoreDisplay ?? false, ct);
                results.Add(r ?? (object)new { monitorId = item.MonitorId, input = item.Input, ok = false, attempts = 0, verified = (bool?)null, error = "não encontrado" });
            }
            return Results.Ok(results);
        });

        app.MapGet("/displays", async (DisplayService svc) =>
        {
            try { return Results.Ok(await svc.ListAsync()); }
            catch (DisplayUnavailableException ex)
            {
                return Results.Json(new { error = ex.Message, reason = ex.Reason }, statusCode: StatusCodes.Status503ServiceUnavailable);
            }
        });

        // Reinício limpo pelo celular. Em 2026-12-15 o driver de vídeo travou, as telas apagaram e o agente
        // continuou no ar: o PC só voltou com desligamento forçado. /f fecha os programas sem perguntar, porque
        // ninguém vê a tela "programas impedindo o desligamento" com as telas apagadas.
        app.MapPost("/power/restart", (ILoggerFactory lf) =>
        {
            var log = lf.CreateLogger("Power");
            try
            {
                using var p = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("shutdown.exe",
                    "/r /f /t 5 /d p:0:0 /c \"SwitchMonitor: reinício pedido pelo celular\"") { UseShellExecute = false, CreateNoWindow = true });
                p!.WaitForExit(5000);
                if (p.ExitCode != 0) return Results.Json(new { ok = false, error = $"shutdown.exe saiu com código {p.ExitCode}." }, statusCode: 500);
                log.LogWarning("Reinício do PC pedido pelo app (em 5 s)");
                return Results.Ok(new { ok = true, error = (string?)null });
            }
            catch (Exception ex)
            {
                return Results.Json(new { ok = false, error = ex.Message }, statusCode: 500);
            }
        });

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
                try { a = await audio.SetDefaultAsync(req.AudioDeviceId, req.AudioDeviceName, TimeSpan.FromSeconds(8), ct); }
                catch (Exception ex) { a = new AudioApplyResult(false, ex.Message, req.AudioDeviceId, req.AudioDeviceName); }
            }
            return Results.Ok(new { ok = (d?.Ok ?? true) && (a?.Ok ?? true), displays = d, audio = a });
        });

        return app;
    }
}
