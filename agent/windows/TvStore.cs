using System.Text.Json.Serialization;

namespace SwitchMonitor.Agent;

/// <summary>
/// A TV conectada. <c>DetectedInput</c>: HDMI em que a própria TV diz que o PC está; <c>ManualInput</c>: o escolhido no app, que
/// vale mais. <c>DisplayId</c>: a tela dela no Windows, guardada porque uma TV desligada pode sumir da lista.
/// <c>KeyRefused</c>: a TV não aceita mais a chave; até conectar de novo, o agente não a procura, para não abrir pedidos na tela dela.
/// </summary>
public sealed record SavedTv(string Id, string Name, string Address, string[] Macs, string ClientKey,
    int? DetectedInput, int? ManualInput, string? DisplayId, bool KeyRefused = false)
{
    [JsonIgnore]
    public int? Input => ManualInput ?? DetectedInput;

    /// <summary>Sem a chave: este texto pode ir para um log.</summary>
    public override string ToString() => $"TV {Name}";
}

/// <summary>tv.json, ao lado do agent.json. É o único lugar em que fica a chave de acesso da TV.</summary>
public sealed class TvStore
{
    readonly string _path;
    readonly ILogger<TvStore> _log;
    readonly object _lock = new();
    SavedTv? _current;

    public TvStore(string folder, ILogger<TvStore> log)
    {
        _path = Path.Combine(folder, "tv.json");
        _log = log;
        if (JsonFile.TryRead<SavedTv>(_path, out var tv) && tv is { Id: not null, Address: not null, Macs: not null, ClientKey: not null }) _current = tv;
        else if (File.Exists(_path)) log.LogWarning("Não deu para ler o tv.json: conecte a TV de novo pelo app.");
    }

    public SavedTv? Current { get { lock (_lock) return _current; } }

    public void Save(SavedTv tv)
    {
        lock (_lock) Write(tv);
    }

    /// <summary>Muda a TV guardada, se ainda for a mesma: quem a esqueceu no meio de um modo não a vê voltar. Devolve a que vale.</summary>
    public SavedTv? Update(string id, Func<SavedTv, SavedTv> change)
    {
        lock (_lock)
        {
            if (_current?.Id != id) return null;
            var next = change(_current);
            if (next != _current) Write(next);
            return next;
        }
    }

    public void Forget()
    {
        lock (_lock)
        {
            _current = null;
            File.Delete(_path);
        }
    }

    void Write(SavedTv tv)
    {
        _current = tv;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
            JsonFile.Write(_path, tv, keepBackup: false);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { _log.LogWarning(ex, "Não deu para gravar o tv.json."); }
    }
}
