using Microsoft.Extensions.Logging;

namespace SwitchMonitor.Agent;

public sealed class SetupConflictException(Setup? current) : Exception("O cadastro mudou no PC.")
{
    /// <summary>null = o PC não tem cadastro agora.</summary>
    public Setup? Current { get; } = current;
}

/// <summary>setup.json com revisão e cópia anterior (setup.json.bak).</summary>
public sealed class SetupStore
{
    readonly string _path;
    readonly ILogger<SetupStore> _log;
    readonly object _lock = new();
    Setup? _current;

    public SetupStore(string folder, ILogger<SetupStore> log)
    {
        _path = Path.Combine(folder, "setup.json");
        _log = log;
        _current = Load();
    }

    public bool Exists { get { lock (_lock) return _current is not null; } }

    public Setup? Current { get { lock (_lock) return _current; } }

    /// <summary>Depois de cada gravação (PUT, importação, monitores descobertos), fora do lock. Chega numa thread qualquer.</summary>
    public event Action<Setup?>? Changed;

    /// <summary>Grava se expectedRevision for a revisão atual (0 sem cadastro); devolve o gravado, com Revision + 1.</summary>
    public Setup Save(Setup next, int expectedRevision)
    {
        Setup saved;
        lock (_lock)
        {
            var currentRevision = _current?.Revision ?? 0;
            if (expectedRevision != currentRevision) throw new SetupConflictException(_current);
            saved = Persist(next with { Revision = currentRevision + 1 });
        }
        Changed?.Invoke(saved);
        return saved;
    }

    /// <summary>Aplica change ao atual e grava (Revision + 1) só se vier outra instância. Sem cadastro, não faz nada.</summary>
    public Setup? Update(Func<Setup, Setup> change)
    {
        Setup saved;
        lock (_lock)
        {
            if (_current is null) return null;
            var changed = change(_current);
            if (ReferenceEquals(changed, _current)) return _current;
            saved = Persist(changed with { Revision = _current.Revision + 1 });
        }
        Changed?.Invoke(saved);
        return saved;
    }

    Setup Persist(Setup setup)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
        JsonFile.Write(_path, setup, keepBackup: true);
        _current = setup;
        return setup;
    }

    Setup? Load()
    {
        if (!File.Exists(_path)) return LoadTmp();   // apagar o arquivo é uma escolha do usuário: não olha o .bak, só um .tmp
        if (JsonFile.TryRead<Setup>(_path, out var setup)) return setup;

        var bad = $"{_path}.bad-{DateTime.Now:yyyyMMdd-HHmmss}";
        try { File.Move(_path, bad, overwrite: true); }
        catch (Exception ex) { _log.LogWarning(ex, "Não deu para separar o setup.json ilegível."); }

        var bak = _path + ".bak";
        if (JsonFile.TryRead<Setup>(bak, out var previous))
        {
            try { File.Copy(bak, _path, overwrite: true); }   // senão o próximo início acharia só o .bak
            catch (Exception ex) { _log.LogWarning(ex, "Não deu para restaurar o setup.json a partir da cópia."); }
            _log.LogWarning("setup.json ilegível; usando a cópia anterior (guardado em {Bad}).", bad);
            return previous;
        }
        _log.LogWarning("setup.json ilegível; começando sem cadastro (guardado em {Bad}).", bad);
        return null;
    }

    /// <summary>
    /// Sem setup.json. Se o PC desligou no meio da troca do JsonFile.Write, o setup.json já virou .bak e o .tmp
    /// completo ainda não tomou o lugar dele: um .tmp legível é o cadastro mais novo e volta para o lugar.
    /// Sem .tmp legível, o PC fica sem cadastro (como quando o usuário apaga os arquivos).
    /// </summary>
    Setup? LoadTmp()
    {
        var tmp = _path + ".tmp";
        if (!JsonFile.TryRead<Setup>(tmp, out var setup)) return null;
        try { File.Move(tmp, _path); }
        catch (Exception ex) { _log.LogWarning(ex, "Não deu para pôr o setup.json.tmp no lugar do setup.json."); }
        _log.LogWarning("setup.json não existe; usando o setup.json.tmp, que ficou de uma gravação interrompida.");
        return setup;
    }
}
