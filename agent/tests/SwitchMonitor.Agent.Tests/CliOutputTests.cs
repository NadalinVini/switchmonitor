using System.Text.Json;
using SwitchMonitor.Cli;

namespace SwitchMonitor.Agent.Tests;

public class CliOutputTests
{
    static JsonElement J(string json) => JsonDocument.Parse(json).RootElement;

    [Fact]
    public void Modes_OneLinePerModeWithStarOnActive()
    {
        var text = CliOutput.Modes(J("""
            [{"id":"mesa","name":"Mesa","computerId":"pc","computerName":"PC","active":true},
             {"id":"trabalho","name":"Trabalho","computerId":"mac","computerName":"Mac mini","active":false}]
            """));
        Assert.Equal("* Mesa (mesa) — PC\n  Trabalho (trabalho) — Mac mini", text);
    }

    [Theory]
    [InlineData("""{"error":"Modo não encontrado."}""", "Modo não encontrado.")]
    [InlineData("""{"error":null}""", "O SwitchMonitor recusou o pedido.")]
    [InlineData("""{"error":42}""", "O SwitchMonitor recusou o pedido.")]
    [InlineData("""{"error":{"a":1}}""", "O SwitchMonitor recusou o pedido.")]
    [InlineData("""[1,2]""", "O SwitchMonitor recusou o pedido.")]
    public void RefusedMessage_NeverThrows(string json, string expected) =>
        Assert.Equal(expected, CliOutput.RefusedMessage(J(json)));

    [Fact]
    public void RefusedMessage_UndefinedBody() =>
        Assert.Equal("O SwitchMonitor recusou o pedido.", CliOutput.RefusedMessage(default));

    [Fact]
    public void Modes_Empty() =>
        Assert.Equal("Nenhum modo cadastrado. Abra o app no celular uma vez.", CliOutput.Modes(J("[]")));

    [Fact]
    public void Run_Ok() =>
        Assert.Equal(("Mesa: tudo certo.", 0), CliOutput.Run(J("""
            {"modeId":"mesa","modeName":"Mesa","ok":true,"locked":false,"error":null,"steps":[{"kind":"screens","label":"Telas","status":"ok"}]}
            """)));

    [Fact]
    public void Run_FailedStep()
    {
        var (text, code) = CliOutput.Run(J("""
            {"modeId":"mesa","modeName":"Mesa","ok":false,"locked":false,"error":null,
             "steps":[{"kind":"screens","label":"Telas","status":"ok"},{"kind":"audio","label":"Som","status":"fail","message":"A saída não mudou."}]}
            """));
        Assert.Equal(1, code);
        Assert.Equal("Mesa: deu errado.\n  Som: A saída não mudou.", text);
    }

    [Fact]
    public void Run_Locked()
    {
        var (text, code) = CliOutput.Run(J("""
            {"modeId":"mesa","modeName":"Mesa","ok":false,"locked":true,"error":"PC bloqueado: ...","steps":[]}
            """));
        Assert.Equal(1, code);
        Assert.Contains("PC bloqueado", text);
    }

    [Fact]
    public void Status_ActiveModesAndScreensOn()
    {
        var text = CliOutput.Status(J("""
            {"locked":false,"activeModes":["mesa"],
             "displays":[{"id":"MON1","name":"Monitor1","active":true,"primary":true},{"id":"TV","name":"ACME TV","active":false,"primary":false},
                         {"id":"MON2","name":"Monitor2","active":true,"primary":false}],
             "displaysError":null}
            """));
        Assert.Equal("Modos ativos: mesa\nTelas ligadas: Monitor1 (principal), Monitor2", text);
    }

    [Fact]
    public void Status_LockedNoModesAndDisplaysError()
    {
        var text = CliOutput.Status(J("""{"locked":true,"activeModes":[],"displays":null,"displaysError":"Sem acesso às telas."}"""));
        Assert.Equal("PC bloqueado.\nModos ativos: nenhum\nTelas: Sem acesso às telas.", text);
    }
}

public class CliShutdownTests
{
    static JsonElement J(string json) => JsonDocument.Parse(json).RootElement;

    [Fact]
    public void Shutdown_NoSwitch() =>
        Assert.Equal("O PC vai desligar em 5 s.", CliOutput.Shutdown(J("""{"modeId":"desligar","ok":true,"steps":[]}""")));

    [Fact]
    public void Shutdown_OneLinePerMonitorSentToTheMac() =>
        Assert.Equal("O PC vai desligar em 5 s.\n  Monitor1 → Mac\n  Monitor2 → Mac: não respondeu ao DDC", CliOutput.Shutdown(J("""
            {"modeId":"desligar","ok":false,"steps":[{"kind":"input","label":"Monitor1 → Mac","status":"ok"},
             {"kind":"input","label":"Monitor2 → Mac","status":"fail","message":"não respondeu ao DDC"}]}
            """)));
}
