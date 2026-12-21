using System.Diagnostics;
using System.Diagnostics.Eventing.Reader;
using System.Text.RegularExpressions;

namespace SwitchMonitor.Agent;

/// <summary>Evento 1074 (User32, log System): quem pediu o desligamento e o tipo.</summary>
public sealed record ShutdownEvent(DateTimeOffset At, string Message);

/// <summary>Leitor do evento 1074 mais recente (null = nenhum). Pode lançar se o log não puder ser lido.</summary>
public interface IShutdownEventReader
{
    ShutdownEvent? Latest1074();
}

public static partial class ShutdownKind
{
    public const string Restart = "restart", PowerOff = "power off", Shutdown = "shutdown";

    /// <summary>
    /// O tipo vem em inglês mesmo no Windows em pt-BR ("Tipo de Desligamento: restart"), numa linha "rótulo: tipo".
    /// Devolve "restart", "power off", "shutdown" ou null.
    /// </summary>
    public static string? FromEvent1074(string? message)
    {
        var m = TypeLine().Match(message ?? "");
        return m.Success ? m.Groups[1].Value.ToLowerInvariant() : null;
    }

    [GeneratedRegex(@"^[^:\r\n]+:\s*(restart|power off|shutdown)\s*$", RegexOptions.Multiline | RegexOptions.IgnoreCase)]
    private static partial Regex TypeLine();
}

/// <summary>Desligamento vindo de fora do SwitchMonitor (menu Iniciar, Alt+F4, outro programa).</summary>
public static class ExternalShutdown
{
    /// <summary>Quanto o launcher segura o fim da sessão aplicando a regra.</summary>
    public const int LimitMs = 2000;
    static readonly TimeSpan Recent = TimeSpan.FromMinutes(2);
    /// <summary>Quanto tempo vale "o agente pediu o desligamento" (o shutdown.exe espera 5 s).</summary>
    public static readonly TimeSpan AgentWindow = TimeSpan.FromSeconds(30);

    /// <summary>
    /// Aplica a regra, a não ser que o próprio agente tenha pedido o desligamento (ele já aplicou) ou que o evento 1074
    /// mais recente, dos últimos 2 min, seja um reinício. Sem evento legível, aplica.
    /// </summary>
    public static (bool Apply, string? Kind) Decide(IShutdownEventReader reader, DateTimeOffset now, DateTimeOffset? agentStartedAt)
    {
        if (agentStartedAt is { } started && now - started < AgentWindow) return (false, "agente");
        ShutdownEvent? ev;
        try { ev = reader.Latest1074(); }
        catch { return (true, null); }
        if (ev is null || now - ev.At > Recent) return (true, null);
        var kind = ShutdownKind.FromEvent1074(ev.Message);
        return (kind != ShutdownKind.Restart, kind);
    }
}

/// <summary>Lê o log System do Windows.</summary>
public sealed class WindowsShutdownEventReader : IShutdownEventReader
{
    public ShutdownEvent? Latest1074()
    {
        var query = new EventLogQuery("System", PathType.LogName, "*[System[(EventID=1074)]]") { ReverseDirection = true };
        using var reader = new EventLogReader(query);
        using var record = reader.ReadEvent();
        if (record is null) return null;
        var at = record.TimeCreated is { } t ? new DateTimeOffset(t) : DateTimeOffset.MinValue;
        string message;
        try { message = record.FormatDescription() ?? ""; }
        catch (EventLogException) { message = ""; }
        if (message.Length == 0)
            // Sem a descrição formatada: o tipo é a 5ª propriedade do evento (processo, PC, motivo, código, tipo, ...).
            message = record.Properties.Count > 4 ? $"Tipo: {record.Properties[4].Value}" : "";
        return new ShutdownEvent(at, message);
    }
}

/// <summary>Liga o fim da sessão do Windows à regra "ao desligar", com limite de 2 s; nunca cancela o desligamento.</summary>
public sealed class ExternalShutdownWatcher(PowerService power, IShutdownEventReader reader, ILogger log, Func<DateTimeOffset>? clock = null)
{
    /// <summary>Janela em que um segundo aviso de fim de sessão é ignorado (a regra já rodou).</summary>
    public static readonly TimeSpan Debounce = TimeSpan.FromSeconds(60);

    readonly Func<DateTimeOffset> _now = clock ?? (() => DateTimeOffset.Now);
    readonly object _gate = new();
    DateTimeOffset? _lastRun;

    /// <summary>Chamado no SessionEnding (que vem do WM_QUERYENDSESSION). Só age uma vez e só em desligamento.</summary>
    public void OnSessionEnding(Microsoft.Win32.SessionEndReasons reason)
    {
        if (reason != Microsoft.Win32.SessionEndReasons.SystemShutdown) return;
        var now = _now();
        // Um desligamento vetado (ex.: documento sem salvar) não trava a regra para sempre: só pula se ela rodou há menos de 60 s.
        lock (_gate)
        {
            if (_lastRun is { } last && now - last < Debounce) return;
            _lastRun = now;
        }
        var clock = Stopwatch.StartNew();
        var (apply, kind) = ExternalShutdown.Decide(reader, now, power.StartedAt);
        if (!apply)
        {
            log.LogInformation("Fim da sessão: tipo {Kind}; regra ao desligar não aplicada ({Ms} ms)", kind ?? "?", clock.ElapsedMilliseconds);
            return;
        }
        var task = Task.Run(power.ApplyRuleOnlyAsync);
        bool done;
        try { done = task.Wait(ExternalShutdown.LimitMs); }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Fim da sessão: a regra ao desligar falhou");
            done = true;
        }
        var steps = done && task.IsCompletedSuccessfully ? task.Result : null;
        log.LogInformation("Fim da sessão: tipo {Kind}; regra ao desligar {Outcome} em {Ms} ms{Steps}", kind ?? "desconhecido",
            done ? "aplicada" : "não terminou", clock.ElapsedMilliseconds,
            steps is null ? "" : " [" + string.Join("; ", steps.Select(s => $"{s.Label}: {s.Status}")) + "]");
    }
}
