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
             {"id":"trabalho","name":"Trabalho","computerId":"mac","computerName":"Mac mini M4","active":false}]
            """));
        Assert.Equal("* Mesa (mesa) — PC\n  Trabalho (trabalho) — Mac mini M4", text);
    }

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
             "displays":[{"id":"AW","name":"AW2518HF","active":true,"primary":true},{"id":"TV","name":"LG TV","active":false,"primary":false},
                         {"id":"P24","name":"P2419H","active":true,"primary":false}],
             "displaysError":null}
            """));
        Assert.Equal("Modos ativos: mesa\nTelas ligadas: AW2518HF (principal), P2419H", text);
    }

    [Fact]
    public void Status_LockedNoModesAndDisplaysError()
    {
        var text = CliOutput.Status(J("""{"locked":true,"activeModes":[],"displays":null,"displaysError":"Sem acesso às telas."}"""));
        Assert.Equal("PC bloqueado.\nModos ativos: nenhum\nTelas: Sem acesso às telas.", text);
    }
}
