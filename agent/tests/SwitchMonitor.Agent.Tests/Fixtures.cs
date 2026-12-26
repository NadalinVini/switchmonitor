namespace SwitchMonitor.Agent.Tests;

/// <summary>Cadastro de exemplo, com ids curtos. Não altere as instâncias nos testes.</summary>
public static class Fixtures
{
    public const string Pc = "pc", Mac = "mac", Mon1 = "MON1", Mon2 = "MON2", Tv = "TV";

    public static readonly Mode Mesa = new("mesa", "Mesa", Pc, new() { [Mon1] = Pc, [Mon2] = Pc },
        new([new(Mon1, "Monitor1"), new(Mon2, "Monitor2")], Mon1),
        [new("headset", "Headset"), new("mon1-audio", "ACME Monitor1 (NVIDIA High Definition Audio)")], null);

    public static readonly Mode JogarNaTv = new("jogar-na-tv", "Jogar na TV", Pc, new() { [Mon1] = Mac, [Mon2] = Mac },
        new([new(Tv, "ACME TV")], Tv), [new("tv-audio", "ACME TV (NVIDIA High Definition Audio)")], BigPictureAction.Open);

    public static readonly Mode MesaTv = new("mesa-tv", "Mesa + TV", Pc, new() { [Mon1] = Pc, [Mon2] = Pc },
        new([new(Mon1, "Monitor1"), new(Mon2, "Monitor2"), new(Tv, "ACME TV")], Mon1), Mesa.Audio, null);

    public static readonly Mode Trabalho = new("trabalho", "Trabalho", Mac, new() { [Mon1] = Mac, [Mon2] = Mac }, null, null, null);

    public static readonly Mode TudoNoPc = new("tudo-no-pc", "Tudo no PC", Pc, new() { [Mon1] = Pc, [Mon2] = Pc }, null, null, null);

    public static Setup UserSetup() => new(1, 1,
        [new(Pc, "PC", ComputerKind.Windows), new(Mac, "Mac", ComputerKind.Mac)],
        [new(Mon1, "Monitor1", [15, 17, 18], new() { [Pc] = 15, [Mac] = 17 }),
         new(Mon2, "Monitor2", [15, 17], new() { [Pc] = 15, [Mac] = 17 })],
        [Mesa, JogarNaTv, MesaTv, Trabalho, TudoNoPc]);

    public static DisplayDto Display(string id, bool active, bool primary = false) =>
        new(id, id == Tv ? "ACME TV" : id, "?", "?", active, primary);

    /// <summary>"Mesa": Monitor1 ligado e principal; TV desligada no Windows; Monitor2 sem cabo (não aparece).</summary>
    public static List<DisplayDto> MesaDisplays() => [Display(Mon1, true, primary: true), Display(Tv, false)];

    /// <summary>"Jogar na TV": só a TV ligada; Monitor1 desligado no Windows.</summary>
    public static List<DisplayDto> TvDisplays() => [Display(Mon1, false), Display(Tv, true, primary: true)];

    public static AudioDeviceDto Audio(string id, string name, string state = "active", bool isDefault = false) =>
        new(id, name, state, isDefault);
}
