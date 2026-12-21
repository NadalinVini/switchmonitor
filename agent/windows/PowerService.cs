using System.Diagnostics;

namespace SwitchMonitor.Agent;

/// <summary>Começa o desligamento do Windows. A real chama shutdown.exe; os testes usam um falso.</summary>
public interface IShutdown
{
    /// <summary>`onFailed` é chamado se o desligamento não começou (erro ou código de saída diferente de 0).</summary>
    void Start(string origin, Action onFailed);
}

/// <summary>
/// shutdown.exe /s /f /t 5, nunca /hybrid. Roda numa tarefa à parte, um instante depois, para a resposta HTTP sair antes.
/// /f: com a mesa já no Mac ninguém vê "programas impedindo o desligamento".
/// </summary>
public sealed class ShutdownExe(ILogger<ShutdownExe> log) : IShutdown
{
    public void Start(string origin, Action onFailed) => _ = Task.Run(async () =>
    {
        await Task.Delay(500);
        try
        {
            using var p = Process.Start(new ProcessStartInfo("shutdown.exe",
                $"/s /f /t 5 /d p:0:0 /c \"SwitchMonitor: desligamento pedido ({origin})\"") { UseShellExecute = false, CreateNoWindow = true });
            p!.WaitForExit(5000);
            if (p.ExitCode != 0)
            {
                log.LogError("shutdown.exe saiu com código {Code}", p.ExitCode);
                onFailed();
            }
            else log.LogWarning("Desligamento do PC pedido ({Origin}, em 5 s)", origin);
        }
        catch (Exception ex)
        {
            log.LogError(ex, "Não deu para chamar o shutdown.exe");
            onFailed();
        }
    });
}

/// <summary>
/// Desligar pelo SwitchMonitor: na fila do ModeRunner, aplica a regra "ao desligar", grava o histórico e
/// chama o desligamento, mesmo que uma troca falhe.
/// </summary>
public sealed class PowerService(SetupStore store, HistoryStore history, IModeHardware hw, ModeRunner runner, IShutdown shutdown, ILogger<PowerService> log)
{
    public const string ModeId = "desligar", ModeName = "Desligar o PC";

    static readonly StringComparer Cmp = StringComparer.OrdinalIgnoreCase;
    long _startedTicks;

    /// <summary>Quando este agente pediu o desligamento (null = nunca): o launcher não aplica a regra de novo.</summary>
    public DateTimeOffset? StartedAt => Interlocked.Read(ref _startedTicks) is var t and > 0 ? new DateTimeOffset(t, TimeSpan.Zero) : null;

    public async Task<ModeRunResult> ShutdownAsync(string? origin)
    {
        var o = ModeOrigins.Normalize(origin);
        // Pedido repetido (tecla, bandeja, app): já há um desligamento em andamento, não roda a regra nem chama o Start de novo.
        // O carimbo é tomado antes da regra, de forma atômica, para dois pedidos simultâneos não passarem juntos.
        var nowTicks = DateTimeOffset.UtcNow.UtcTicks;
        while (true)
        {
            var prev = Interlocked.Read(ref _startedTicks);
            if (prev > 0 && nowTicks - prev < ExternalShutdown.AgentWindow.Ticks)
            {
                log.LogInformation("Desligar (origem {Origin}): já há um desligamento em andamento; pedido ignorado", o);
                return new ModeRunResult(DateTimeOffset.Now, o, ModeId, ModeName, Ok: true, Locked: false, Error: null, Steps: []);
            }
            if (Interlocked.CompareExchange(ref _startedTicks, nowTicks, prev) == prev) break;
        }
        var result = await runner.RunExclusiveAsync(async () =>
        {
            var steps = new List<StepResult>();
            try { await ApplyRuleAsync(steps); }
            catch (Exception ex) { log.LogError(ex, "Falha inesperada na regra ao desligar"); }
            var r = new ModeRunResult(DateTimeOffset.Now, o, ModeId, ModeName,
                Ok: !steps.Any(s => s.Status == StepStatus.Fail), Locked: false, Error: null, Steps: steps);
            history.Add(r);
            return r;
        });
        log.LogInformation("Desligar (origem {Origin}): {Count} monitor(es) para o Mac{Failed}", o,
            result.Steps.Count(s => s.Status == StepStatus.Ok), result.Ok ? "" : " [com falhas]");
        Interlocked.Exchange(ref _startedTicks, DateTimeOffset.UtcNow.UtcTicks);
        shutdown.Start(o, () =>
        {
            Interlocked.Exchange(ref _startedTicks, 0);
            log.LogWarning("O desligamento não começou; o pedido do agente foi descartado");
        });
        return result;
    }

    /// <summary>Só a regra, sem histórico nem desligamento (o desligamento por fora usa esta).</summary>
    public Task<List<StepResult>> ApplyRuleOnlyAsync() => runner.RunExclusiveAsync(async () =>
    {
        var steps = new List<StepResult>();
        await ApplyRuleAsync(steps);
        return steps;
    });

    async Task ApplyRuleAsync(List<StepResult> steps)
    {
        if (store.Current is not { } setup) return;
        IReadOnlyList<DisplayDto> displays;
        try { displays = await hw.ListDisplaysAsync(); }
        catch (Exception ex)
        {
            // Sem a lista não dá para saber o que está ligado: não troca nada (a regra nunca liga tela).
            log.LogWarning("Regra ao desligar: lista de telas indisponível ({Error})", ex.Message);
            return;
        }
        var active = displays.Where(d => d.Active).Select(d => d.Id).ToList();
        var mac = setup.Computers.FirstOrDefault(c => c.Kind == ComputerKind.Mac);
        foreach (var (monitorId, code) in ShutdownRule.Plan(setup, active))
        {
            var model = setup.Monitors.FirstOrDefault(m => Cmp.Equals(m.Id, monitorId))?.Model ?? monitorId;
            var label = $"{model} → {mac?.Name ?? "Mac"}";
            try
            {
                var r = await hw.SetInputWhenReadyAsync(monitorId, code);
                steps.Add(r is null ? new(StepKind.Input, label, StepStatus.Fail, "não respondeu ao DDC")
                    : r.Ok ? new(StepKind.Input, label, StepStatus.Ok, r.Verified == false ? "o monitor não confirmou a troca" : null)
                    : new(StepKind.Input, label, StepStatus.Fail, r.Error));
            }
            catch (Exception ex)
            {
                log.LogWarning(ex, "Regra ao desligar: falha em {Monitor}", label);
                steps.Add(new(StepKind.Input, label, StepStatus.Fail, ex.Message));
            }
        }
    }
}
