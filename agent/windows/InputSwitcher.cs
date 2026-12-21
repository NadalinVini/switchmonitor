namespace SwitchMonitor.Agent;

/// <summary>
/// Troca a entrada de um monitor mesmo quando um modo o desligou no Windows (ex.: "Jogar na TV" deixa só a
/// TV ligada). O DDC só funciona com a tela ligada na área de trabalho, então: liga a tela, espera ela voltar
/// a responder DDC (~5 s no AW2518HF) e troca a entrada. Com <c>restoreDisplay</c> (a entrada leva a outro
/// computador), desliga a tela de novo depois, para o PC não ganhar um pedaço de área de trabalho invisível.
/// </summary>
public sealed class InputSwitcher(MonitorService monitors, DisplayService displays, DeskMemory desk, ILogger<InputSwitcher> log)
{
    private static readonly TimeSpan DdcWait = TimeSpan.FromSeconds(10);

    /// <summary>null = este PC não tem esse monitor conectado (nem desligado).</summary>
    public async Task<SwitchResult?> SetInputAsync(string monitorId, int input, bool restoreDisplay, CancellationToken ct)
    {
        var result = await monitors.SetInputAsync(monitorId, input, ct);
        if (result is not null) { desk.Record(result); return result; }

        IReadOnlyList<DisplayDto> all;
        try { all = await displays.ListAsync(); }
        catch (DisplayUnavailableException ex) { return new SwitchResult(monitorId, input, false, 0, null, ex.Message); }

        var display = all.FirstOrDefault(d => string.Equals(d.Id, monitorId, StringComparison.OrdinalIgnoreCase));
        if (display is null || display.Active) return null;

        var before = all.Where(d => d.Active).Select(d => d.Id).ToList();
        var primary = all.FirstOrDefault(d => d.Primary)?.Id;
        log.LogInformation("Monitor {Id} está desligado no Windows: ligando para trocar a entrada", monitorId);
        var on = await displays.ApplyAsync([.. before, monitorId], primary, ct);
        if (!on.Ok) return new SwitchResult(monitorId, input, false, 0, null, $"Não consegui ligar a tela para trocar a entrada: {on.Error}");

        result = await SetInputWhenReadyAsync(monitorId, input, ct);

        if (restoreDisplay && before.Count > 0)
        {
            var off = await displays.ApplyAsync(before, primary, ct);
            if (!off.Ok) log.LogWarning("Monitor {Id}: não consegui desligar a tela de novo: {Error}", monitorId, off.Error);
        }
        return result ?? new SwitchResult(monitorId, input, false, 0, null, "A tela ligou, mas não respondeu DDC a tempo.");
    }

    /// <summary>
    /// Tenta a troca a cada 1 s até dar certo ou passar <see cref="DdcWait"/>: logo depois de ligar, o monitor demora
    /// alguns segundos para aparecer no Dxva2 e responder DDC. Devolve o último resultado; null = o monitor nunca apareceu.
    /// </summary>
    public async Task<SwitchResult?> SetInputWhenReadyAsync(string monitorId, int input, CancellationToken ct)
    {
        var deadline = DateTime.UtcNow + DdcWait;
        SwitchResult? last = null;
        while (true)
        {
            last = await monitors.SetInputAsync(monitorId, input, ct) ?? last;
            if (last is { Ok: true }) { desk.Record(last); return last; }
            if (DateTime.UtcNow >= deadline) return last;
            await Task.Delay(1000, ct);
        }
    }
}
