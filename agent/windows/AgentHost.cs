using System.Runtime.InteropServices;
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

public record TvPairRequest(string? Id);
/// <summary><c>Input</c>: HDMI escolhido à mão (1 a 4) ou null = o que a TV informa.</summary>
public record TvInputRequest(int? Input);
public record TvPowerRequest(string? Action);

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
        builder.Services.AddSingleton(sp => new SetupStore(AgentConfig.Folder, sp.GetRequiredService<ILogger<SetupStore>>()));
        builder.Services.AddSingleton(sp => new HistoryStore(AgentConfig.Folder, sp.GetRequiredService<ILogger<HistoryStore>>()));
        builder.Services.AddSingleton(sp => new DeskMemory(AgentConfig.Folder, sp.GetRequiredService<ILogger<DeskMemory>>()));
        builder.Services.AddSingleton(sp => new TvStore(AgentConfig.Folder, sp.GetRequiredService<ILogger<TvStore>>()));
        builder.Services.AddSingleton<ITvFinder, TvFinder>();
        builder.Services.AddSingleton<ITvLink>(_ => new LgTvLink());
        builder.Services.AddSingleton<IWakeOnLan, WakeOnLan>();
        builder.Services.AddSingleton<ITvClock, TvClock>();
        builder.Services.AddSingleton<ITvDisplays>(sp => sp.GetRequiredService<DisplayService>());
        builder.Services.AddSingleton<TvService>();
        builder.Services.AddSingleton<IModeHardware, WindowsModeHardware>();
        // Teclas de atalho: o launcher põe o HotkeyService aqui no modo bandeja; no --console fica vazio.
        builder.Services.AddSingleton<HotkeyHolder>();
        // Um executor só: a fila dele é o que faz os pedidos de modo esperarem a vez.
        builder.Services.AddSingleton(sp => new ModeRunner(sp.GetRequiredService<SetupStore>(), sp.GetRequiredService<HistoryStore>(),
            sp.GetRequiredService<IModeHardware>(), config.Id, sp.GetRequiredService<ILogger<ModeRunner>>()));
        builder.Services.AddSingleton<IShutdown, ShutdownExe>();
        builder.Services.AddSingleton(sp => new PowerService(sp.GetRequiredService<SetupStore>(), sp.GetRequiredService<HistoryStore>(),
            sp.GetRequiredService<IModeHardware>(), sp.GetRequiredService<ModeRunner>(), sp.GetRequiredService<IShutdown>(),
            sp.GetRequiredService<ILogger<PowerService>>()));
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
            // MAC da mesma placa, para o Wake-on-LAN.
            mac = Network.LanMac(),
            version = Version,
            api = 2,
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

        // Desligar pelo SwitchMonitor: espera a vez na fila dos modos, passa a mesa para o Mac (regra "ao desligar"),
        // grava o histórico e responde; o shutdown.exe roda logo depois da resposta. Sem CancellationToken de propósito.
        app.MapPost("/power/shutdown", async (string? origin, PowerService power) => Results.Ok(await power.ShutdownAsync(origin)));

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

        // ---------------- API v2 (v0.5.0): cadastro e modos guardados no PC ----------------

        app.MapGet("/setup", async (SetupStore store, MonitorService monitors) =>
        {
            var seen = await monitors.ListAsync();
            // Com cadastro, entram os monitores DDC novos; o arquivo só é regravado se algo mudou.
            if (store.Update(s => SetupRules.WithDiscoveredMonitors(s, seen, config.Id)) is { } setup)
                return new { initialized = true, setup };
            // Sem cadastro: o que a importação de um celular vazio criaria, sem gravar nada.
            return new { initialized = false, setup = LegacyImport.Build(new("", [], [], []), config.Id, config.Name, seen) };
        });

        app.MapPut("/setup", (Setup body, SetupStore store) =>
        {
            var check = SetupRules.Validate(body, config.Id, store.Current);   // sem power: mantém o guardado (app antigo)
            if (check.Error is not null) return Results.BadRequest(new { error = check.Error });
            try { return Results.Ok(new { initialized = true, setup = store.Save(check.Setup!, body.Revision) }); }
            catch (SetupConflictException ex)
            {
                // setup null = o PC ficou sem cadastro (setup.json apagado) depois que o app o leu.
                return Results.Conflict(new { error = "O cadastro mudou no PC. Recarregue e tente de novo.", setup = ex.Current });
            }
        });

        // Migração do cadastro do celular. Duas importações ao mesmo tempo (o app reabriu antes da resposta, ou dois
        // celulares) passam uma de cada vez: a segunda recebe 409 e o app relê o cadastro.
        const string alreadySetUp = "O PC já tem cadastro.";
        var importLock = new object();
        app.MapPost("/setup/import", async (LegacyImportRequest body, SetupStore store, MonitorService monitors) =>
        {
            var seen = await monitors.ListAsync();
            lock (importLock)
            {
                if (store.Current is { } current) return Results.Conflict(new { error = alreadySetUp, setup = current });
                JsonFile.Write(Path.Combine(AgentConfig.Folder, "importado-do-celular.json"), body, keepBackup: false);
                var check = SetupRules.Validate(LegacyImport.Build(body, config.Id, config.Name, seen), config.Id);
                if (check.Error is not null) return Results.BadRequest(new { error = check.Error });
                try { return Results.Ok(new { initialized = true, setup = store.Save(check.Setup!, 0) }); }
                catch (SetupConflictException ex) { return Results.Conflict(new { error = alreadySetUp, setup = ex.Current }); }
            }
        });

        app.MapGet("/modes", async (SetupStore store, DisplayService displays, AudioService audio, MonitorService monitors, DeskMemory desk) =>
        {
            if (store.Current is not { } setup) return Results.Ok(Array.Empty<object>());
            var (live, _) = await CaptureLiveAsync(displays, audio, monitors);
            var active = LiveRules.ActiveModes(setup, live, desk.List());
            return Results.Ok(setup.Modes.Select(m => new
            {
                id = m.Id,
                name = m.Name,
                computerId = m.ComputerId,
                computerName = setup.Computers.FirstOrDefault(c => string.Equals(c.Id, m.ComputerId, StringComparison.OrdinalIgnoreCase))?.Name ?? m.ComputerId,
                active = active.Contains(m.Id),
            }).ToList());
        });

        app.MapGet("/status", async (SetupStore store, DisplayService displays, AudioService audio, MonitorService monitors, HotkeyHolder hotkeys, DeskMemory desk) =>
        {
            var (live, displaysError) = await CaptureLiveAsync(displays, audio, monitors);
            List<string> activeModes = store.Current is { } setup ? LiveRules.ActiveModes(setup, live, desk.List()) : [];
            return new
            {
                locked = SessionLock.IsLocked(),
                activeModes,
                displays = live.Displays,
                displaysError,
                audio = live.Audio,
                monitors = live.Monitors,
                hotkeys = hotkeys.States,
                // Última entrada mandada a cada monitor: o app usa quando o DDC não lê (tela desligada no Windows).
                desk = desk.List(),
            };
        });

        // Sem CancellationToken de propósito: se o celular desistir no meio (bloqueou, app em segundo plano),
        // o PC termina o modo inteiro do mesmo jeito.
        app.MapPost("/modes/{key}/apply", async (string key, string? origin, SetupStore store, ModeRunner runner) =>
        {
            if (store.Current is not { } setup)
                return Results.Conflict(new { error = "O PC ainda não tem cadastro: abra o app SwitchMonitor no celular uma vez." });
            // Chave em branco nunca é id nem nome de modo: 404 sem procurar.
            var mode = ModeKeys.Normalize(key).Length == 0 ? null : ModeKeys.Find(setup, key);
            if (mode is null) return Results.NotFound(new { error = $"Modo \"{key}\" não existe." });
            return Results.Ok(await runner.ApplyAsync(mode, ModeOrigins.Normalize(origin)));
        });

        app.MapGet("/history", (HistoryStore history) => history.List());

        // ---------------- TV LG na rede (v0.10.0). A chave, o endereço e os MACs dela nunca saem daqui. ----------------

        app.MapGet("/tv", async (TvService tv) => await tv.StatusAsync());

        app.MapPost("/tv/search", async (TvService tv) => (await tv.SearchAsync()).Select(d => new { id = d.Id, name = d.Name }).ToList());

        // Só conecta a uma TV da última busca: não aceita endereço. Espera até 60 s a pessoa aceitar na TV.
        app.MapPost("/tv/pair", async (TvPairRequest body, TvService tv) =>
        {
            var (status, error) = await tv.PairAsync(body.Id ?? "");
            return error is null ? Results.Ok(status) : Results.BadRequest(new { error });
        });

        app.MapPut("/tv/input", (TvInputRequest body, TvService tv) =>
        {
            if (body.Input is < 1 or > 4) return Results.BadRequest(new { error = "Escolha de HDMI 1 a HDMI 4." });
            return tv.SetInput(body.Input) is { } status ? Results.Ok(status) : Results.NotFound(new { error = "Nenhuma TV conectada." });
        });

        // Na fila dos modos: um teste pelo app não se mistura com um modo em andamento.
        app.MapPost("/tv/power", async (TvPowerRequest body, TvService tv, ModeRunner runner) =>
        {
            if (body.Action is not (TvAction.On or TvAction.Off)) return Results.BadRequest(new { error = "Ação da TV inválida." });
            var r = await runner.RunExclusiveAsync(() => tv.RunAsync(body.Action));
            return Results.Ok(new { status = r.Status, message = r.Message });
        });

        app.MapDelete("/tv", async (TvService tv) => { tv.Forget(); return await tv.StatusAsync(); });

        return app;
    }

    /// <summary>Estado real do PC, para o modo ativo e o /status. O que não deu para ler fica null.</summary>
    internal static async Task<(LiveState Live, string? DisplaysError)> CaptureLiveAsync(DisplayService displays, AudioService audio, MonitorService monitors)
    {
        IReadOnlyList<DisplayDto>? screens = null;
        string? displaysError = null;
        try { screens = await displays.ListAsync(); }
        catch (DisplayUnavailableException ex) { displaysError = ex.Message; }

        IReadOnlyList<AudioDeviceDto>? outputs = null;
        // Logo depois de mudar as telas, o Windows recria as saídas HDMI e a lista pode falhar.
        try { outputs = audio.List(); }
        catch (Exception ex) when (ex is COMException or InvalidCastException) { }

        return (new LiveState(screens, outputs, await monitors.ListAsync()), displaysError);
    }
}
