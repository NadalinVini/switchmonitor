using Microsoft.Extensions.Logging;

namespace SwitchMonitor.Agent;

/// <summary>history.json: as 50 aplicações de modo mais recentes.</summary>
public sealed class HistoryStore
{
    public const int Limit = 50;

    readonly string _path;
    readonly ILogger<HistoryStore> _log;
    readonly object _lock = new();
    readonly List<ModeRunResult> _entries;   // do mais antigo para o mais recente

    public HistoryStore(string folder, ILogger<HistoryStore> log)
    {
        _path = Path.Combine(folder, "history.json");
        _log = log;
        _entries = Load();
    }

    /// <summary>Mais recente primeiro.</summary>
    public IReadOnlyList<ModeRunResult> List()
    {
        lock (_lock) return Enumerable.Reverse(_entries).ToList();
    }

    public void Add(ModeRunResult entry)
    {
        lock (_lock)
        {
            _entries.Add(entry);
            if (_entries.Count > Limit) _entries.RemoveRange(0, _entries.Count - Limit);
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
                JsonFile.Write(_path, _entries, keepBackup: false);
            }
            catch (Exception ex) { _log.LogWarning(ex, "Não deu para gravar o histórico."); }
        }
    }

    List<ModeRunResult> Load()
    {
        if (!File.Exists(_path)) return [];
        if (JsonFile.TryRead<List<ModeRunResult>>(_path, out var list)) return list!.TakeLast(Limit).ToList();
        var bad = $"{_path}.bad-{DateTime.Now:yyyyMMdd-HHmmss}";
        try { File.Move(_path, bad, overwrite: true); }
        catch (Exception ex) { _log.LogWarning(ex, "Não deu para separar o history.json ilegível."); }
        _log.LogWarning("history.json ilegível; começando com o histórico vazio (guardado em {Bad}).", bad);
        return [];
    }
}
