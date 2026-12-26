namespace SwitchMonitor.Agent.Tests;

public class LegacyImportTests
{
    const string AgentId = "agent-123";

    static LegacyImportRequest UserPhone() => new("a1",
        [new("a1", "PC", "windows"), new("m1", "Mac", "mac")],
        [new("SER1", "Monitor1", [15, 17, 18], new() { ["a1"] = 15, ["m1"] = 17, ["sumiu"] = 18 })],
        [new("x1", "Só a TV", "a1", [new("TV1", "ACME TV")], null, new("aud1", "ACME TV")),
         new("x2", "Órfão", "zz", [new("TV1", "ACME TV")], null, null)]);

    [Fact]
    public void Build_MapsThePhoneComputerToThisAgent()
    {
        var s = LegacyImport.Build(UserPhone(), AgentId, "PC-GAMER", []);
        Assert.Equal(new[] { AgentId, "m1" }, s.Computers.Select(c => c.Id));
        Assert.Equal("PC", s.Computers[0].Name);
        Assert.Equal(new Dictionary<string, int?> { [AgentId] = 15, ["m1"] = 17 }, s.Monitors.Single().Inputs);
    }

    [Fact]
    public void Build_ConvertsOldModesAndDropsOrphans()
    {
        var modes = LegacyImport.Build(UserPhone(), AgentId, "PC-GAMER", []).Modes;
        var mode = Assert.Single(modes, m => m.Name == "Só a TV");
        Assert.Equal("so-a-tv", mode.Id);
        Assert.Equal(AgentId, mode.ComputerId);
        Assert.Empty(mode.Desk);
        Assert.Equal(new[] { "TV1" }, mode.Screens!.On.Select(d => d.Id));
        Assert.Equal(new[] { "aud1" }, mode.Audio!.Select(a => a.Id));
        Assert.Null(mode.Steam);
        Assert.DoesNotContain(modes, m => m.Name == "Órfão");
    }

    [Fact]
    public void Build_CreatesAnAllOnModePerComputer()
    {
        var modes = LegacyImport.Build(UserPhone(), AgentId, "PC-GAMER", []).Modes;
        var pc = Assert.Single(modes, m => m.Name == "Tudo no PC");
        Assert.Equal("tudo-no-pc", pc.Id);
        Assert.Equal(new Dictionary<string, string> { ["SER1"] = AgentId }, pc.Desk);
        Assert.Null(pc.Screens);
        Assert.Null(pc.Audio);
        Assert.Null(pc.Steam);
        Assert.Equal(new Dictionary<string, string> { ["SER1"] = "m1" }, Assert.Single(modes, m => m.Name == "Tudo no Mac").Desk);
    }

    [Fact]
    public void Build_AvoidsNameCollisionWithOldModes()
    {
        var phone = UserPhone() with { Modes = [new("x9", "Tudo no PC", "a1", [new("TV1", "ACME TV")], null, null)] };
        var names = LegacyImport.Build(phone, AgentId, "PC-GAMER", []).Modes.Select(m => m.Name).ToList();
        Assert.Contains("Tudo no PC", names);
        Assert.Contains("Tudo no PC 2", names);
    }

    [Fact]
    public void Build_EmptyPhoneGivesThisPcTheMacAndDiscoveredMonitors()
    {
        var mon1 = new MonitorDto("SER1", "ACM", "Monitor1", "SER1", "DisplayPort", @"\\.\DISPLAY1", true, 15, [15, 17, 18]);
        var s = LegacyImport.Build(new LegacyImportRequest("", [], [], []), AgentId, "PC-GAMER", [mon1]);
        Assert.Equal(new[] { (AgentId, "PC-GAMER", "windows"), ("mac", "Mac", "mac") }, s.Computers.Select(c => (c.Id, c.Name, c.Kind)));
        Assert.Equal(new Dictionary<string, int?> { [AgentId] = 15, ["mac"] = 17 }, s.Monitors.Single().Inputs);
        Assert.Equal(new[] { "Tudo no PC-GAMER", "Tudo no Mac" }, s.Modes.Select(m => m.Name));
    }

    [Fact]
    public void Build_ResultPassesValidation() =>
        Assert.Null(SetupRules.Validate(LegacyImport.Build(UserPhone(), AgentId, "PC-GAMER", []), AgentId).Error);

    [Fact]
    public void Build_RenamesOldModesWithSameNameAndSkipsBlankOnes()
    {
        var phone = UserPhone() with { Modes = [
            new("c1", "Cinema", "a1", [new("TV1", "ACME TV")], null, null),
            new("c2", "cinema", "a1", [new("TV1", "ACME TV")], null, null),
            new("c3", "  ", "a1", [new("TV1", "ACME TV")], null, null)] };
        var s = LegacyImport.Build(phone, AgentId, "PC-GAMER", []);
        var old = s.Modes.Where(m => m.Screens is not null).Select(m => m.Name).ToList();
        Assert.Equal(new[] { "Cinema", "cinema 2" }, old);
        Assert.Null(SetupRules.Validate(s, AgentId).Error);
    }

    [Fact]
    public void Build_MessyPhoneStillPassesValidation()
    {
        var phone = new LegacyImportRequest("a1",
            [new("a1", "PC", "windows"), new("m1", "Mac", "mac"), new("m1", "Outro", "mac"),
             new("m2", " ", "mac"), new(AgentId, "Clone", "windows")],
            [new("SER1", "MON1", [15, 17], new() { ["a1"] = 15, ["m1"] = 17 }), new("SER1", "Repetido", null, null)],
            [new("x1", null!, "a1", [new("TV1", "ACME TV")], null, null)]);
        var s = LegacyImport.Build(phone, AgentId, "PC-GAMER", []);
        Assert.Equal(new[] { AgentId, "m1", "m2" }, s.Computers.Select(c => c.Id));
        Assert.Equal("Mac", s.Computers[2].Name);
        Assert.Equal("MON1", Assert.Single(s.Monitors).Model);
        Assert.Null(SetupRules.Validate(s, AgentId).Error);
    }
}
