namespace SwitchMonitor.Agent.Tests;

public class HydraControlTests
{
    [Theory]
    [InlineData("\"C:\\Programas\\Hydra Neo\\Hydra Neo.exe\" \"%1\"", "C:\\Programas\\Hydra Neo\\Hydra Neo.exe")]
    [InlineData("C:\\Programas\\Hydra Neo\\Hydra Neo.exe %1", "C:\\Programas\\Hydra Neo\\Hydra Neo.exe")]
    [InlineData("  \"C:\\Hydra\\Hydra.EXE\"", "C:\\Hydra\\Hydra.EXE")]
    [InlineData("\"C:\\Hydra\\Hydra.exe", null)]
    [InlineData("\"C:\\Hydra\\script.cmd\" \"%1\"", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void ExeFromCommand_ReadsTheRegisteredProgram(string? command, string? exe) =>
        Assert.Equal(exe, HydraControl.ExeFromCommand(command));

    [Fact]
    public void Run_RejectsUnknownAction() =>
        Assert.Equal((false, "Ação do Hydra desconhecida: pular."), HydraControl.Run("pular"));
}
