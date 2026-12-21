namespace SwitchMonitor.Agent.Tests;

public class HotkeysTests
{
    [Fact]
    public void TryParse_IgnoresCaseAndSpacesAndFormatsCanonically()
    {
        Assert.True(Hotkeys.TryParse("ctrl + alt + shift + 1", out var chord, out var error));
        Assert.Null(error);
        Assert.Equal("Ctrl+Alt+Shift+1", Hotkeys.Format(chord));
        Assert.Equal(0x31u, chord.VirtualKey);
        Assert.Equal(HotkeyChord.MOD_CONTROL | HotkeyChord.MOD_ALT | HotkeyChord.MOD_SHIFT, chord.Modifiers);
    }

    [Fact]
    public void TryParse_AcceptsF13ToF24WithoutModifier()
    {
        Assert.True(Hotkeys.TryParse("F13", out var f13, out _));
        Assert.Equal(0u, f13.Modifiers);
        Assert.Equal(0x7Cu, f13.VirtualKey);
        Assert.True(Hotkeys.TryParse("f24", out var f24, out _));
        Assert.Equal(0x87u, f24.VirtualKey);
        Assert.Equal("F24", Hotkeys.Format(f24));
    }

    [Fact]
    public void TryParse_OrdersModifiersAndAcceptsWin()
    {
        Assert.True(Hotkeys.TryParse("shift+win+ctrl+z", out var chord, out _));
        Assert.Equal("Ctrl+Shift+Win+Z", Hotkeys.Format(chord));
    }

    [Theory]
    [InlineData("Ctrl+Alt+Q", "Ctrl+Alt sem Shift não pode: no teclado ABNT2 é o AltGr.")]
    [InlineData("Q", "Sem Ctrl, Alt, Shift ou Win, só F13 a F24.")]
    [InlineData("Ctrl+Shift", "Tecla inválida.")]
    [InlineData("Ctrl+Ç", "Tecla inválida.")]
    [InlineData("", "Tecla inválida.")]
    public void TryParse_Rejects(string text, string message)
    {
        Assert.False(Hotkeys.TryParse(text, out _, out var error));
        Assert.Equal(message, error);
    }
}

public class HotkeyPlanTests
{
    [Fact]
    public void From_NoSetup_IsEmpty() => Assert.Empty(HotkeyPlan.From(null));

    [Fact]
    public void From_SkipsModesWithoutHotkeyAndKeepsOrder()
    {
        var s = Fixtures.UserSetup();
        s = s with
        {
            Modes = [s.Modes[0] with { Hotkey = "Ctrl+Alt+Shift+2" }, s.Modes[1], s.Modes[2] with { Hotkey = "F13" }, s.Modes[3] with { Hotkey = "Ctrl+Alt+Q" }],
        };
        var plan = HotkeyPlan.From(s);
        Assert.Equal(["mesa", "mesa-tv"], plan.Select(p => p.ModeId));
        Assert.Equal("Ctrl+Alt+Shift+2", plan[0].Text);
        Assert.Equal(0x7Cu, plan[1].Chord.VirtualKey);
    }
}

public class ShutdownHotkeyTests
{
    [Fact]
    public void Plan_IncludesShutdownHotkeyAfterModes()
    {
        var s = Fixtures.UserSetup();
        s = s with { Modes = [s.Modes[0] with { Hotkey = "F13" }], Power = new(true, "Ctrl+Shift+F12") };
        var plan = HotkeyPlan.From(s);
        Assert.Equal(["mesa", HotkeyPlan.ShutdownId], plan.Select(p => p.ModeId));
        Assert.Equal("desligar", HotkeyPlan.ShutdownId);
        Assert.Equal("Ctrl+Shift+F12", plan[1].Text);
    }

    [Fact]
    public void Plan_NoShutdownHotkeyByDefault() =>
        Assert.DoesNotContain(HotkeyPlan.From(Fixtures.UserSetup()), p => p.ModeId == HotkeyPlan.ShutdownId);

    [Fact]
    public void Confirm_FirstPressWarns_SecondWithin3sShutsDown()
    {
        var now = new DateTimeOffset(2026, 12, 21, 22, 0, 0, TimeSpan.Zero);
        var c = new ShutdownConfirm(() => now);
        Assert.False(c.Press());
        now = now.AddSeconds(2.9);
        Assert.True(c.Press());
        now = now.AddSeconds(1);
        Assert.False(c.Press());   // depois de desligar, começa de novo
    }

    [Fact]
    public void Confirm_SecondPressAfter3s_OnlyWarnsAgain()
    {
        var now = new DateTimeOffset(2026, 12, 21, 22, 0, 0, TimeSpan.Zero);
        var c = new ShutdownConfirm(() => now);
        Assert.False(c.Press());
        now = now.AddSeconds(3.5);
        Assert.False(c.Press());
        now = now.AddSeconds(1);
        Assert.True(c.Press());
    }

    [Fact]
    public void Confirm_Notice() => Assert.Equal("Aperte de novo em 3 s para desligar o PC.", ShutdownConfirm.Notice);
}
