using Microsoft.Extensions.Logging.Abstractions;
using SwitchMonitor.Agent;
using Xunit;

namespace SwitchMonitor.Agent.Tests;

/// <summary>`expoHost`: o app vem do servidor do Expo de outro computador (o Mac), para abrir com o PC desligado.</summary>
public class ExpoHostTests
{
    private static AgentConfig Config(string? expoHost) => new() { Id = "pc1", Name = "PC", Token = "abc", ExpoHost = expoHost };

    [Theory]
    [InlineData("mac-mini.local", "exp://mac-mini.local:8081/--/pair?")]
    [InlineData("  mac-mini.local  ", "exp://mac-mini.local:8081/--/pair?")]
    [InlineData("mac-mini.local:8090", "exp://mac-mini.local:8090/--/pair?")]
    public void Link_do_Expo_Go_aponta_para_o_outro_computador(string host, string esperado)
    {
        var links = PairingLinks.Build(Config(host));
        Assert.StartsWith(esperado, links.ExpoLink);
        // O agente continua sendo o PC: só o servidor do app muda de lugar.
        Assert.Contains(Uri.EscapeDataString(links.AgentUrl), links.ExpoLink);
        Assert.Contains($"host={Uri.EscapeDataString(Network.HostName)}", links.ExpoLink);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("  ")]
    public void Sem_expoHost_o_link_continua_no_PC(string? host) =>
        Assert.StartsWith($"exp://{Network.HostName.ToLowerInvariant()}.local:8081/--/pair?", PairingLinks.Build(Config(host)).ExpoLink);

    [Fact]
    public void Com_expoHost_o_launcher_nao_sobe_o_Expo_no_PC()
    {
        using var expo = new ExpoRunner(Config("mac-mini.local"), NullLogger.Instance);
        expo.Start();
        Assert.Equal(ExpoRunner.State.External, expo.Status);
        Assert.Contains("mac-mini.local:8081", expo.Detail);
    }

    [Fact]
    public void Baixado_pronto_fora_do_repositorio_nao_ha_app_para_servir_e_nao_e_erro()
    {
        var config = Config(null);
        config.ExpoPort = 1; // ninguém escuta nela: um Metro aberto na 8081 não muda o resultado
        using var expo = new ExpoRunner(config, NullLogger.Instance, Path.GetPathRoot(Path.GetTempPath())!);
        expo.Start();
        Assert.Equal(ExpoRunner.State.NotNeeded, expo.Status);
    }

    [Fact]
    public void Pasta_do_app_configurada_e_errada_continua_sendo_erro()
    {
        var config = Config(null);
        config.ExpoPort = 1;
        config.AppDir = Path.Combine(Path.GetTempPath(), "nao-existe");
        using var expo = new ExpoRunner(config, NullLogger.Instance, Path.GetPathRoot(Path.GetTempPath())!);
        expo.Start();
        Assert.Equal(ExpoRunner.State.NotFound, expo.Status);
    }
}
