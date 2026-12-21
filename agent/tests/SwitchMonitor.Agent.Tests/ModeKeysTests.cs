namespace SwitchMonitor.Agent.Tests;

public class ModeKeysTests
{
    [Theory]
    [InlineData("Jogar na TV", "jogar-na-tv")]
    [InlineData("Mesa + TV", "mesa-tv")]
    [InlineData("  Ação Rápida! ", "acao-rapida")]
    [InlineData("Só a TV", "so-a-tv")]
    [InlineData("???", "modo")]
    public void Slug_IsReadable(string name, string expected) => Assert.Equal(expected, ModeKeys.Slug(name));

    [Fact]
    public void Slug_HasAtMost40Chars() => Assert.Equal(40, ModeKeys.Slug(new string('a', 60)).Length);

    [Fact]
    public void NewId_AddsNumberWhenTaken()
    {
        Assert.Equal("mesa-2", ModeKeys.NewId("Mesa", ["mesa"]));
        Assert.Equal("mesa-3", ModeKeys.NewId("Mesa", ["mesa", "MESA-2"]));
    }

    [Fact]
    public void NewId_NeverGeneratesReservedDesligar() => Assert.Equal("desligar-2", ModeKeys.NewId("Desligar", []));

    [Theory]
    [InlineData("jogar-na-tv")]
    [InlineData("Jogar na TV")]
    [InlineData("JOGAR NA TV")]
    [InlineData(" jógar  na tv ")]
    public void Find_AcceptsIdOrName(string key) =>
        Assert.Equal("jogar-na-tv", ModeKeys.Find(Fixtures.UserSetup(), key)?.Id);

    [Fact]
    public void Find_RenamedModeKeepsItsId()
    {
        var s = Fixtures.UserSetup();
        s = s with { Modes = [.. s.Modes.Select(m => m.Id == "jogar-na-tv" ? m with { Name = "Sala" } : m)] };
        Assert.Equal("jogar-na-tv", ModeKeys.Find(s, "sala")?.Id);
        Assert.Equal("jogar-na-tv", ModeKeys.Find(s, "jogar-na-tv")?.Id);
    }

    [Fact]
    public void Find_UnknownIsNull() => Assert.Null(ModeKeys.Find(Fixtures.UserSetup(), "cinema"));

    /// <summary>Um modo só, com o id "modo": o que o slug dá a um nome sem letras nem números.</summary>
    static Setup OnlyModo(string name) => Fixtures.UserSetup() with { Modes = [Fixtures.TudoNoPc with { Id = "modo", Name = name }] };

    [Fact]
    public void Find_KeyWithoutLettersOrDigits_DoesNotFallBackToModo() => Assert.Null(ModeKeys.Find(OnlyModo("🎮"), "!!!"));

    [Theory]
    [InlineData("🎮")]
    [InlineData("!!!")]
    public void Find_KeyWithoutLettersOrDigits_StillMatchesTheName(string name) =>
        Assert.Equal("modo", ModeKeys.Find(OnlyModo(name), name)?.Id);

    [Fact]
    public void Find_KeyModo_StillMatchesTheId() => Assert.Equal("modo", ModeKeys.Find(OnlyModo("🎮"), "modo")?.Id);
}
