namespace SwitchMonitor.Agent.Tests;

/// <summary>O cadastro da spec (Parte 1, tabela de exemplos), com ids curtos. Não altere as instâncias nos testes.</summary>
public static class Fixtures
{
    public const string Pc = "pc", Mac = "mac", Aw = "AW", P24 = "P24", Tv = "TV";

    public static readonly Mode Mesa = new("mesa", "Mesa", Pc, new() { [Aw] = Pc, [P24] = Pc },
        new([new(Aw, "AW2518HF"), new(P24, "P2419H")], Aw),
        [new("g935", "Headset G935"), new("aw-audio", "DELL AW2518HF (NVIDIA High Definition Audio)")], null);

    public static readonly Mode JogarNaTv = new("jogar-na-tv", "Jogar na TV", Pc, new() { [Aw] = Mac, [P24] = Mac },
        new([new(Tv, "LG TV")], Tv), [new("tv-audio", "LG TV SSCR2 (NVIDIA High Definition Audio)")], SteamAction.Open);

    public static readonly Mode MesaTv = new("mesa-tv", "Mesa + TV", Pc, new() { [Aw] = Pc, [P24] = Pc },
        new([new(Aw, "AW2518HF"), new(P24, "P2419H"), new(Tv, "LG TV")], Aw), Mesa.Audio, null);

    public static readonly Mode Trabalho = new("trabalho", "Trabalho", Mac, new() { [Aw] = Mac, [P24] = Mac }, null, null, null);

    public static readonly Mode TudoNoPc = new("tudo-no-pc", "Tudo no PC", Pc, new() { [Aw] = Pc, [P24] = Pc }, null, null, null);

    public static Setup UserSetup() => new(1, 1,
        [new(Pc, "PC", ComputerKind.Windows), new(Mac, "Mac", ComputerKind.Mac)],
        [new(Aw, "AW2518HF", [15, 17, 18], new() { [Pc] = 15, [Mac] = 17 }),
         new(P24, "P2419H", [15, 17], new() { [Pc] = 15, [Mac] = 17 })],
        [Mesa, JogarNaTv, MesaTv, Trabalho, TudoNoPc]);

    public static DisplayDto Display(string id, bool active, bool primary = false) =>
        new(id, id == Tv ? "LG TV" : id, "?", "?", active, primary);

    /// <summary>"Mesa": AW2518HF ligado e principal; TV desligada no Windows; P2419H sem cabo (não aparece).</summary>
    public static List<DisplayDto> MesaDisplays() => [Display(Aw, true, primary: true), Display(Tv, false)];

    /// <summary>"Jogar na TV": só a TV ligada; AW2518HF desligado no Windows.</summary>
    public static List<DisplayDto> TvDisplays() => [Display(Aw, false), Display(Tv, true, primary: true)];

    public static AudioDeviceDto Audio(string id, string name, string state = "active", bool isDefault = false) =>
        new(id, name, state, isDefault);
}
