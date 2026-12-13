namespace SwitchMonitor.Agent;

/// <summary>Log em arquivo para o modo bandeja (sem console). Recomeça o arquivo quando passa de 1 MB.</summary>
public sealed class FileLoggerProvider : ILoggerProvider
{
    private readonly string _path;
    private readonly object _lock = new();

    public FileLoggerProvider(string path)
    {
        _path = path;
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        if (File.Exists(path) && new FileInfo(path).Length > 1_000_000) File.Delete(path);
    }

    public ILogger CreateLogger(string category) => new FileLogger(this, category);

    public void Dispose() { }

    internal void Write(string line)
    {
        lock (_lock)
        {
            try { File.AppendAllText(_path, line + Environment.NewLine); } catch { /* log nunca derruba o agente */ }
        }
    }

    private sealed class FileLogger(FileLoggerProvider owner, string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel level) => level >= LogLevel.Information;

        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? ex, Func<TState, Exception?, string> fmt)
        {
            if (!IsEnabled(level)) return;
            var shortCategory = category[(category.LastIndexOf('.') + 1)..];
            owner.Write($"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {level,-11} {shortCategory}: {fmt(state, ex)}{(ex is null ? "" : " | " + ex)}");
        }
    }
}
