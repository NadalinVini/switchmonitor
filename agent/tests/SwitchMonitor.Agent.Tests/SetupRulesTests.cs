namespace SwitchMonitor.Agent.Tests;

public class SetupRulesTests
{
    const string Self = Fixtures.Pc;

    static Setup WithModes(params Mode[] extra)
    {
        var s = Fixtures.UserSetup();
        return s with { Modes = [.. s.Modes, .. extra] };
    }

    static Mode NewMode(string name) => new("", name, Self, new() { [Fixtures.Mon1] = Self }, null, null, null);

    [Fact]
    public void Validate_AcceptsTheUserSetup()
    {
        var r = SetupRules.Validate(Fixtures.UserSetup(), Self);
        Assert.Null(r.Error);
        Assert.Equal(5, r.Setup!.Modes.Count);
    }

    [Fact]
    public void Validate_RequiresThisPc() =>
        Assert.Equal("O cadastro precisa do computador deste PC.",
            SetupRules.Validate(Fixtures.UserSetup() with { Computers = [new(Fixtures.Mac, "Mac", ComputerKind.Mac)] }, Self).Error);

    [Fact]
    public void Validate_GivesNewModesAReadableIdAndKeepsExistingIds()
    {
        var modes = SetupRules.Validate(WithModes(NewMode("Só a TV"), NewMode("Mesa 2") with { Id = "mesa" }), Self).Setup!.Modes;
        Assert.Contains(modes, m => m.Id == "so-a-tv");
        Assert.Contains(modes, m => m.Id == "mesa-2" && m.Name == "Mesa 2");   // "mesa" já era de outro modo
        Assert.Equal("Jogar na TV", modes.Single(m => m.Id == "jogar-na-tv").Name);
    }

    [Fact]
    public void Validate_RejectsReservedDesligarId() =>
        Assert.Equal("O id \"desligar\" é reservado.", SetupRules.Validate(WithModes(NewMode("Algo") with { Id = "desligar" }), Self).Error);

    [Fact]
    public void Validate_ModeNamedDesligarGetsDesligar2() =>
        Assert.Contains(SetupRules.Validate(WithModes(NewMode("Desligar")), Self).Setup!.Modes, m => m.Id == "desligar-2");

    [Fact]
    public void Validate_RejectsSameNameIgnoringCaseAndAccents() =>
        Assert.Equal("Já existe um modo chamado \"Mesa\".", SetupRules.Validate(WithModes(NewMode("mésa")), Self).Error);

    [Fact]
    public void Validate_RejectsModeThatChangesNothing() =>
        Assert.Equal("O modo \"Nada\" não muda nada: escolha monitores, telas, som, TV, Steam ou Hydra.",
            SetupRules.Validate(WithModes(NewMode("Nada") with { Desk = new() }), Self).Error);

    [Fact]
    public void Validate_RejectsUnknownComputerEmptyScreensAndBadBigPicture()
    {
        Assert.Equal("O modo \"X\" é de um computador que não está no cadastro.",
            SetupRules.Validate(WithModes(NewMode("X") with { ComputerId = "ninguem" }), Self).Error);
        Assert.Equal("O modo \"X\": escolha pelo menos uma tela ou \"não mexer\".",
            SetupRules.Validate(WithModes(NewMode("X") with { Screens = new([], null) }), Self).Error);
        Assert.Equal("O modo \"X\": ação do Steam inválida.",
            SetupRules.Validate(WithModes(NewMode("X") with { Steam = "pular" }), Self).Error);
        Assert.Equal("O modo \"X\": ação do Hydra inválida.",
            SetupRules.Validate(WithModes(NewMode("X") with { Hydra = "pular" }), Self).Error);
        Assert.Equal("O modo \"X\": ação da TV inválida.",
            SetupRules.Validate(WithModes(NewMode("X") with { Tv = "abrir" }), Self).Error);
    }

    [Fact]
    public void Validate_KeepsModeWithOnlyHydra()
    {
        var saved = SetupRules.Validate(WithModes(NewMode("X") with { Desk = new(), Hydra = BigPictureAction.Open }), Self);
        Assert.Null(saved.Error);
        Assert.Equal(BigPictureAction.Open, saved.Setup!.Modes.Single(m => m.Name == "X").Hydra);
    }

    [Theory]
    [InlineData(TvAction.On)]
    [InlineData(TvAction.Off)]
    public void Validate_KeepsModeWithOnlyTv(string action)
    {
        var saved = SetupRules.Validate(WithModes(NewMode("X") with { Desk = new(), Tv = action }), Self);
        Assert.Null(saved.Error);
        Assert.Equal(action, saved.Setup!.Modes.Single(m => m.Name == "X").Tv);
    }

    [Fact]
    public void Validate_CleansReferences()
    {
        var mode = NewMode("X") with
        {
            Desk = new() { [Fixtures.Mon1] = Self, ["sumiu"] = Self, [Fixtures.Mon2] = "ninguem" },
            Screens = new([new(Fixtures.Mon1, "Monitor1")], Fixtures.Tv),
            Audio = [new("headset", "Headset"), new("Headset", "Headset (de novo)")],
        };
        var saved = SetupRules.Validate(WithModes(mode), Self).Setup!.Modes.Single(m => m.Name == "X");
        Assert.Equal(new Dictionary<string, string> { [Fixtures.Mon1] = Self }, saved.Desk);
        Assert.Null(saved.Screens!.Primary);
        Assert.Single(saved.Audio!);
    }

    [Fact]
    public void Validate_RejectsInputCodeOutOfRange()
    {
        var s = Fixtures.UserSetup();
        s = s with { Monitors = [s.Monitors[0] with { Inputs = new() { [Self] = 70000 } }, s.Monitors[1]] };
        Assert.Equal("Código de entrada inválido no monitor Monitor1.", SetupRules.Validate(s, Self).Error);
    }

    [Fact]
    public void FillInputs_SuggestsOnlyMissingKeys()
    {
        var m = new SetupMonitor("X", "Novo", [15, 17, 18], new() { [Fixtures.Mac] = null });
        var filled = SetupRules.FillInputs(m, Fixtures.UserSetup().Computers, Self, seen: null);
        Assert.Equal(15, filled.Inputs[Self]);        // PC: DisplayPort 1
        Assert.Null(filled.Inputs[Fixtures.Mac]);     // "nenhuma", escolhida pelo usuário, fica
    }

    [Fact]
    public void WithDiscoveredMonitors_AddsNewDdcMonitorWithSuggestedCodes()
    {
        var seen = new MonitorDto("NOVO1", "ACM", "U2723QE", "NOVO1", "DisplayPort", @"\\.\DISPLAY3", true, 15, [15, 17, 18]);
        var m = SetupRules.WithDiscoveredMonitors(Fixtures.UserSetup(), [seen], Self).Monitors.Single(x => x.Id == "NOVO1");
        Assert.Equal("U2723QE", m.Model);
        Assert.Equal(15, m.Inputs[Self]);
        Assert.Equal(17, m.Inputs[Fixtures.Mac]);
    }

    [Fact]
    public void WithDiscoveredMonitors_IgnoresNoDdcAndKeepsInstanceWhenNothingChanges()
    {
        var setup = Fixtures.UserSetup();
        var tv = new MonitorDto(Fixtures.Tv, "ACM", "ACME TV", null, "HDMI", @"\\.\DISPLAY2", false, null, []);
        var mon1 = new MonitorDto(Fixtures.Mon1, "ACM", "Monitor1", "x", "DisplayPort", @"\\.\DISPLAY1", true, 17, [15, 17, 18]);
        Assert.Same(setup, SetupRules.WithDiscoveredMonitors(setup, [tv, mon1], Self));
    }
}

public class SetupRulesHotkeyTests
{
    const string Self = Fixtures.Pc;

    static Mode NewMode(string name, string? hotkey) =>
        new("", name, Self, new() { [Fixtures.Mon1] = Self }, null, null, null, hotkey);

    static SetupCheck Check(params Mode[] extra)
    {
        var s = Fixtures.UserSetup();
        return SetupRules.Validate(s with { Modes = [.. s.Modes, .. extra] }, Self);
    }

    [Fact]
    public void Validate_RejectsInvalidHotkey() =>
        Assert.Equal("O modo \"X\": Ctrl+Alt sem Shift não pode: no teclado ABNT2 é o AltGr.", Check(NewMode("X", "Ctrl+Alt+Q")).Error);

    [Fact]
    public void Validate_RejectsSameHotkeyTwice() =>
        Assert.Equal("O modo \"B\" usa a mesma tecla que \"A\".",
            Check(NewMode("A", "ctrl+alt+shift+1"), NewMode("B", "Ctrl+Alt+Shift+1")).Error);

    [Fact]
    public void Validate_StoresHotkeyCanonical()
    {
        var r = Check(NewMode("X", " ctrl + alt + shift + 2 "), NewMode("Y", null));
        Assert.Null(r.Error);
        Assert.Equal("Ctrl+Alt+Shift+2", r.Setup!.Modes.Single(m => m.Name == "X").Hotkey);
        Assert.Null(r.Setup!.Modes.Single(m => m.Name == "Y").Hotkey);
    }
}

public class SetupPowerTests
{
    const string Self = Fixtures.Pc;

    [Fact]
    public void PutWithoutPower_KeepsTheStoredOne()
    {
        var stored = Fixtures.UserSetup() with { Power = new(false, "Ctrl+Shift+F12") };
        var r = SetupRules.Validate(Fixtures.UserSetup(), Self, stored);
        Assert.Equal(new PowerSettings(false, "Ctrl+Shift+F12"), r.Setup!.Power);
    }

    [Fact]
    public void PutWithPower_Replaces()
    {
        var stored = Fixtures.UserSetup() with { Power = new(false, "Ctrl+Shift+F12") };
        var r = SetupRules.Validate(Fixtures.UserSetup() with { Power = new(true, null) }, Self, stored);
        Assert.Equal(new PowerSettings(true, null), r.Setup!.Power);
    }

    [Fact]
    public void ShutdownHotkey_IsNormalized() =>
        Assert.Equal("Ctrl+Shift+F12", SetupRules.Validate(Fixtures.UserSetup() with { Power = new(true, "shift+ctrl+f12") }, Self).Setup!.Power!.ShutdownHotkey);

    [Fact]
    public void ShutdownHotkey_Invalid_Fails() =>
        Assert.StartsWith("Tecla de desligar:", SetupRules.Validate(Fixtures.UserSetup() with { Power = new(true, "Q") }, Self).Error);

    [Fact]
    public void ShutdownHotkey_SameAsMode_Fails()
    {
        var s = Fixtures.UserSetup();
        s = s with { Modes = [s.Modes[0] with { Hotkey = "Ctrl+Shift+1" }, .. s.Modes.Skip(1)], Power = new(true, "Shift+Ctrl+1") };
        Assert.Equal("A tecla de desligar é a mesma do modo \"Mesa\".", SetupRules.Validate(s, Self).Error);
    }
}
