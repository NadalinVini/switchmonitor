using System.Diagnostics;

namespace SwitchMonitor.Agent;

/// <summary>
/// Sobe o servidor do Expo (Metro) para o Expo Go carregar o app, quando o launcher roda de dentro do repositório.
/// Enquanto o app não tem build próprio na App Store, é isso que permite abrir o app só escaneando o QR code.
/// </summary>
public sealed class ExpoRunner : IDisposable
{
    public enum State { Disabled, External, NotNeeded, NotFound, AlreadyRunning, Starting, Running, Failed }

    private readonly AgentConfig _config;
    private readonly ILogger _log;
    private readonly string _baseDir;
    private Process? _process;

    public State Status { get; private set; } = State.Disabled;
    public string Detail { get; private set; } = "";
    public string LogPath => Path.Combine(AgentConfig.Folder, "expo.log");

    /// <param name="baseDir">Onde está o exe (a busca da pasta app/ começa nele). Só os testes mudam.</param>
    public ExpoRunner(AgentConfig config, ILogger log, string? baseDir = null)
    {
        _config = config;
        _log = log;
        _baseDir = baseDir ?? AppContext.BaseDirectory;
    }

    public void Start()
    {
        if (PairingLinks.ExternalExpo(_config) is { } external) { Set(State.External, $"O app vem de {external}."); return; }
        if (!_config.StartExpo) { Set(State.Disabled, "Desligado na configuração (startExpo)."); return; }
        if (Network.IsListening(_config.ExpoPort)) { Set(State.AlreadyRunning, $"Servidor do Expo já está rodando na porta {_config.ExpoPort}."); return; }

        var appDir = FindAppDir();
        // Baixado pronto, fora do repositório: não há app para servir, e isso não é um erro.
        if (appDir is null && string.IsNullOrWhiteSpace(_config.AppDir)) { Set(State.NotNeeded, "Fora da pasta do projeto: o app já está no celular."); return; }
        if (appDir is null) { Set(State.NotFound, "Pasta app/ do projeto não encontrada."); return; }
        var npx = FindNpx();
        if (npx is null) { Set(State.NotFound, "Node.js (npx) não encontrado."); return; }
        if (!Directory.Exists(Path.Combine(appDir, "node_modules"))) { Set(State.NotFound, $"Rode 'npm install' em {appDir}."); return; }

        try
        {
            File.WriteAllText(LogPath, $"--- {DateTime.Now:yyyy-MM-dd HH:mm:ss} expo start em {appDir}{Environment.NewLine}");
            var psi = new ProcessStartInfo(npx, $"expo start --port {_config.ExpoPort}")
            {
                WorkingDirectory = appDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            };
            psi.Environment["CI"] = "1"; // sem prompts interativos
            psi.Environment["PATH"] = Path.GetDirectoryName(npx) + ";" + Environment.GetEnvironmentVariable("PATH");
            _process = Process.Start(psi)!;
            ChildJob.Attach(_process); // se o launcher morrer de qualquer jeito, o Expo morre junto
            _process.OutputDataReceived += (_, e) => OnOutput(e.Data);
            _process.ErrorDataReceived += (_, e) => OnOutput(e.Data);
            _process.BeginOutputReadLine();
            _process.BeginErrorReadLine();
            _process.EnableRaisingEvents = true;
            _process.Exited += (_, _) => Set(State.Failed, $"O servidor do Expo parou. Veja {LogPath}.");
            Set(State.Starting, "Iniciando o servidor do Expo...");
        }
        catch (Exception ex)
        {
            Set(State.Failed, ex.Message);
        }
    }

    private void OnOutput(string? line)
    {
        if (line is null) return;
        try { File.AppendAllText(LogPath, line + Environment.NewLine); } catch { }
        if (Status == State.Starting && (line.Contains("Waiting on", StringComparison.OrdinalIgnoreCase) || line.Contains("Metro", StringComparison.OrdinalIgnoreCase) && line.Contains("waiting", StringComparison.OrdinalIgnoreCase)))
            Set(State.Running, $"Servidor do Expo rodando na porta {_config.ExpoPort}.");
    }

    private void Set(State state, string detail)
    {
        Status = state;
        Detail = detail;
        _log.LogInformation("Expo: {State} — {Detail}", state, detail);
        Changed?.Invoke();
    }

    public event Action? Changed;

    public bool Ready => Status is State.Running or State.AlreadyRunning or State.Starting;

    private string? FindAppDir()
    {
        if (!string.IsNullOrWhiteSpace(_config.AppDir) && File.Exists(Path.Combine(_config.AppDir, "package.json"))) return _config.AppDir;
        for (var dir = new DirectoryInfo(_baseDir); dir is not null; dir = dir.Parent)
        {
            var candidate = Path.Combine(dir.FullName, "app", "package.json");
            if (File.Exists(candidate) && File.ReadAllText(candidate).Contains("\"expo\"")) return Path.GetDirectoryName(candidate);
        }
        return null;
    }

    private static string? FindNpx()
    {
        var dirs = (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries)
            .Append(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs"));
        return dirs.Select(d => Path.Combine(d.Trim(), "npx.cmd")).FirstOrDefault(File.Exists);
    }

    public void Dispose()
    {
        try
        {
            if (_process is { HasExited: false }) _process.Kill(entireProcessTree: true);
        }
        catch { }
        _process?.Dispose();
    }
}
