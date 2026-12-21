using Microsoft.Extensions.Logging;

namespace SwitchMonitor.Agent;

public sealed record DeskEntry(string MonitorId, int Input, DateTimeOffset At);

/// <summary>
/// desk.json: a última entrada que este PC mandou, com sucesso, para cada monitor. Serve para o app saber com quem
/// está a mesa quando o DDC não lê (o PC desliga no Windows a tela que foi para o Mac e perde a leitura).
/// </summary>
public sealed class DeskMemory
{
    record Saved(int Input, DateTimeOffset At);

    readonly string _path;
    readonly ILogger<DeskMemory> _log;
    readonly object _lock = new();
    readonly Dictionary<string, Saved> _entries;

    public DeskMemory(string folder, ILogger<DeskMemory> log)
    {
        _path = Path.Combine(folder, "desk.json");
        _log = log;
        _entries = JsonFile.TryRead<Dictionary<string, Saved>>(_path, out var d)
            ? new(d!, StringComparer.OrdinalIgnoreCase)
            : new(StringComparer.OrdinalIgnoreCase);
    }

    public IReadOnlyList<DeskEntry> List()
    {
        lock (_lock) return _entries.Select(kv => new DeskEntry(kv.Key, kv.Value.Input, kv.Value.At)).OrderBy(e => e.MonitorId).ToList();
    }

    /// <summary>Só grava trocas que deram certo; null ou falha é ignorado.</summary>
    public void Record(SwitchResult? result, DateTimeOffset? at = null)
    {
        if (result is not { Ok: true }) return;
        lock (_lock)
        {
            _entries[result.MonitorId] = new(result.Input, at ?? DateTimeOffset.Now);
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
                JsonFile.Write(_path, _entries, keepBackup: false);
            }
            catch (Exception ex) { _log.LogWarning(ex, "Não deu para gravar o desk.json."); }
        }
    }
}
