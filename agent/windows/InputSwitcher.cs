namespace SwitchMonitor.Agent;

/// <summary>
/// Troca a entrada de um monitor mesmo quando um modo o desligou no Windows (ex.: "Jogar na TV" deixa só a
/// TV ligada). O DDC só funciona com a tela ligada na área de trabalho, então: liga a tela, espera ela voltar
/// a responder DDC (~5 s no AW2518HF) e troca a entrada. Com <c>restoreDisplay</c> (a entrada leva a outro
/// computador), desliga a tela de novo depois, para o PC não ganhar um pedaço de área de trabalho invisível.
/// </summary>
public sealed class InputSwitcher(MonitorService monitors, DisplayService displays, ILogger<InputSwitcher> log)
{
    private static readonly TimeSpan DdcWait = TimeSpan.FromSeconds(10);

    /// <summary>null = este PC não tem esse monitor conectado (nem desligado).</summary>
    public async Task<SwitchResult?> SetInputAsync(string monitorId, int input, bool restoreDisplay, CancellationToken ct)
    {
        var result = await monitors.SetInputAsync(monitorId, input, ct);
        if (result is not null) return result;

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

        // Logo depois de ligar, o monitor demora alguns segundos para aparecer no Dxva2 e responder DDC.
        var deadline = DateTime.UtcNow + DdcWait;
        while (true)
        {
            result = await monitors.SetInputAsync(monitorId, input, ct);
            if (result is { Ok: true } || DateTime.UtcNow >= deadline) break;
            await Task.Delay(1000, ct);
        }

        if (restoreDisplay && before.Count > 0)
        {
            var off = await displays.ApplyAsync(before, primary, ct);
            if (!off.Ok) log.LogWarning("Monitor {Id}: não consegui desligar a tela de novo: {Error}", monitorId, off.Error);
        }
        return result ?? new SwitchResult(monitorId, input, false, 0, null, "A tela ligou, mas não respondeu DDC a tempo.");
    }
}
