namespace SwitchMonitor.Agent;

public sealed record NamedRef(string Id, string Name);

public sealed record ScreensSpec(List<NamedRef> On, string? Primary);

/// Desk: monitorId -> computerId (monitor ausente = não mexer). Screens, Audio, Steam, Hydra e Tv null = não mexer.
/// Audio: saídas em ordem de preferência. Steam e Hydra (o Big Picture de cada um): BigPictureAction.Open, BigPictureAction.Close ou null.
/// Tv: TvAction.On (liga a TV na entrada do PC, no começo do modo), TvAction.Off (desliga, no fim) ou null. Vale para a primeira TV.
/// Tvs: com mais de uma TV, id da TV -> ação; preenchido, vale no lugar de Tv.
/// Hotkey: tecla de atalho global no formato canônico (Hotkeys.Format) ou null = sem tecla.
public sealed record Mode(string Id, string Name, string ComputerId, Dictionary<string, string> Desk,
    ScreensSpec? Screens, List<NamedRef>? Audio, string? Steam, string? Hotkey = null, string? Hydra = null, string? Tv = null, Dictionary<string, string>? Tvs = null);

public sealed record SetupComputer(string Id, string Name, string Kind);

/// Inputs: computerId -> código MCCS. Chave ausente = ainda sem sugestão; null = o usuário escolheu "nenhuma".
public sealed record SetupMonitor(string Id, string Model, int[] SupportedInputs, Dictionary<string, int?> Inputs);

/// DeskToMacOnShutdown: ao desligar, passa para o Mac os monitores ligados no Windows. ShutdownHotkey: tecla de desligar (formato canônico) ou null.
public sealed record PowerSettings(bool DeskToMacOnShutdown = true, string? ShutdownHotkey = null);

/// Version = formato (1). Revision sobe a cada gravação (0 = nunca gravado). Power null = padrão (true, sem tecla).
public sealed record Setup(int Version, int Revision, List<SetupComputer> Computers, List<SetupMonitor> Monitors, List<Mode> Modes,
    PowerSettings? Power = null);

public static class ComputerKind { public const string Windows = "windows", Mac = "mac"; }

public static class BigPictureAction { public const string Open = "open", Close = "close"; }
