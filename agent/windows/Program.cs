using System.Runtime.InteropServices;
using System.Windows.Forms;
using SwitchMonitor.Agent;

/// <summary>
/// Launcher do SwitchMonitor no Windows.
///   (sem argumentos)  ícone na bandeja + agente HTTP + servidor do Expo; primeira vez abre o QR de pareamento.
///   --console         só o agente HTTP, com log no terminal (desenvolvimento).
///   --print-pairing   imprime os links de pareamento e sai.
///   --create-shortcut cria o atalho "SwitchMonitor" na Área de Trabalho (com o ícone do app) e sai.
///   --install-command põe a pasta do exe no Path do usuário (comando switchmonitor) e sai.
/// </summary>
internal static class Program
{
    [DllImport("kernel32.dll")] private static extern bool AttachConsole(int processId);

    [STAThread]
    private static int Main(string[] args)
    {
        var console = args.Contains("--console");
        if (console || args.Contains("--print-pairing") || args.Contains("--create-shortcut") || args.Contains("--install-command")) AttachConsole(-1);

        if (args.Contains("--install-command"))
        {
            try
            {
                Console.WriteLine(CommandInstall.Install()
                    ? "Comando instalado. Abra um terminal novo e rode: switchmonitor modos"
                    : "O comando já está no PATH.");
                return 0;
            }
            catch (FormatException ex)
            {
                Console.Error.WriteLine(ex.Message);
                return 1;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"Não foi possível instalar o comando: {ex.Message}");
                return 1;
            }
        }

        if (args.Contains("--create-shortcut"))
        {
            try
            {
                Console.WriteLine($"Atalho criado: {DesktopShortcut.Create()}");
                return 0;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"Não foi possível criar o atalho: {ex.Message}");
                return 1;
            }
        }

        var config = AgentConfig.LoadOrCreate();

        if (args.Contains("--print-pairing"))
        {
            var links = PairingLinks.Build(config);
            Console.WriteLine(links.AppLink);
            Console.WriteLine(links.ExpoLink);
            return 0;
        }

        // Uma instância por arquivo de config: com SWITCHMONITOR_CONFIG dá para rodar um segundo agente (outra porta) em testes.
        var mutexName = Environment.GetEnvironmentVariable("SWITCHMONITOR_CONFIG") is { Length: > 0 } custom
            ? @"Local\SwitchMonitor.Agent." + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(custom.ToLowerInvariant())))[..16]
            : @"Local\SwitchMonitor.Agent";
        using var mutex = new Mutex(true, mutexName, out var firstInstance);
        if (!firstInstance)
        {
            if (console)
            {
                Console.Error.WriteLine("O SwitchMonitor já está rodando.");
                return 1;
            }
            // Abrir o exe de novo é o jeito natural de "procurar" o app: a instância que já roda mostra o QR code.
            try
            {
                using var show = EventWaitHandle.OpenExisting(TrayContext.ShowEventName);
                show.Set();
            }
            catch (WaitHandleCannotBeOpenedException)
            {
                MessageBox.Show("O SwitchMonitor já está rodando.", "SwitchMonitor");
            }
            return 0;
        }

        var web = AgentHost.Build(config, args.Where(a => !a.StartsWith("--console")).ToArray(), console);
        try
        {
            web.StartAsync().GetAwaiter().GetResult();
        }
        catch (Exception ex)
        {
            var msg = $"Não foi possível abrir a porta {config.Port}: {ex.Message}";
            if (console) Console.Error.WriteLine(msg); else MessageBox.Show(msg, "SwitchMonitor", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 2;
        }

        var log = web.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Launcher");
        var links0 = PairingLinks.Build(config);
        log.LogInformation("Agente '{Name}' v{Version} em {Url}", config.Name, AgentHost.Version, links0.AgentUrl);

        if (console)
        {
            Console.WriteLine();
            Console.WriteLine($"SwitchMonitor Agent '{config.Name}' em {links0.AgentUrl}");
            Console.WriteLine($"  Link de pareamento: {links0.AppLink}");
            Console.WriteLine($"  Config: {AgentConfig.FilePath}");
            Console.WriteLine();
            web.WaitForShutdown();
            return 0;
        }

        ApplicationConfiguration.Initialize();
        using var expo = new ExpoRunner(config, log);
        expo.Start();
        Application.Run(new TrayContext(config, expo, log, web.Services));
        web.StopAsync().GetAwaiter().GetResult();
        return 0;
    }
}
