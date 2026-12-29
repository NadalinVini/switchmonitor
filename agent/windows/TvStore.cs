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

/// <summary>
/// As TVs conectadas, com a chave de acesso de cada uma (só aqui). A primeira fica em tv.json, no formato de sempre, que um agente
/// anterior à v0.12.0 ainda lê; as outras, em tvs.json, que só existe com mais de uma.
/// </summary>
public sealed class TvStore
{
    sealed record MoreTvs(List<SavedTv> Tvs);

    readonly string _path, _morePath;
    readonly ILogger<TvStore> _log;
    readonly object _lock = new();
    List<SavedTv> _tvs = [];

    public TvStore(string folder, ILogger<TvStore> log)
    {
        _path = Path.Combine(folder, "tv.json");
        _morePath = Path.Combine(folder, "tvs.json");
        _log = log;
        if (JsonFile.TryRead<SavedTv>(_path, out var tv) && IsValid(tv)) _tvs.Add(tv!);
        else if (File.Exists(_path)) log.LogWarning("Não deu para ler o tv.json: conecte a TV de novo pelo app.");
        if (JsonFile.TryRead<MoreTvs>(_morePath, out var more) && more!.Tvs is { } others) _tvs.AddRange(others.Where(IsValid));
        else if (File.Exists(_morePath)) log.LogWarning("Não deu para ler o tvs.json: conecte as outras TVs de novo pelo app.");
    }

    static bool IsValid(SavedTv? tv) => tv is { Id: not null, Address: not null, Macs: not null, ClientKey: not null };

    public IReadOnlyList<SavedTv> All { get { lock (_lock) return _tvs; } }

    /// <summary>A primeira TV: a que os modos e os apps de uma TV só usam.</summary>
    public SavedTv? Current { get { lock (_lock) return _tvs.FirstOrDefault(); } }

    /// <summary>Troca a TV de mesmo id ou acrescenta no fim.</summary>
    public void Save(SavedTv tv)
    {
        lock (_lock) Write(_tvs.Any(t => t.Id == tv.Id) ? _tvs.Select(t => t.Id == tv.Id ? tv : t).ToList() : [.. _tvs, tv]);
    }

    /// <summary>Muda a TV guardada, se ainda existir: quem a esqueceu no meio de um modo não a vê voltar. Devolve a que vale.</summary>
    public SavedTv? Update(string id, Func<SavedTv, SavedTv> change)
    {
        lock (_lock)
        {
            if (_tvs.FirstOrDefault(t => t.Id == id) is not { } old) return null;
            var next = change(old);
            if (next != old) Write(_tvs.Select(t => t.Id == id ? next : t).ToList());
            return next;
        }
    }

    /// <summary>null = a primeira TV.</summary>
    public void Forget(string? id = null)
    {
        lock (_lock)
        {
            id ??= _tvs.FirstOrDefault()?.Id;
            Write(_tvs.Where(t => t.Id != id).ToList());
        }
    }

    /// <summary>A lista nova é sempre outra instância: quem está percorrendo <see cref="All"/> não a vê mudar.</summary>
    void Write(List<SavedTv> tvs)
    {
        _tvs = tvs;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
            if (tvs.Count > 1) JsonFile.Write(_morePath, new MoreTvs(tvs[1..]), keepBackup: false);
            else File.Delete(_morePath);
            if (tvs.Count > 0) JsonFile.Write(_path, tvs[0], keepBackup: false);
            else File.Delete(_path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { _log.LogWarning(ex, "Não deu para gravar a TV."); }
    }
}
