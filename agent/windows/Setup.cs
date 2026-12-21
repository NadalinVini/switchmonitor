namespace SwitchMonitor.Agent;

public sealed record NamedRef(string Id, string Name);

public sealed record ScreensSpec(List<NamedRef> On, string? Primary);

/// Desk: monitorId -> computerId (monitor ausente = não mexer). Screens, Audio e Steam null = não mexer.
/// Audio: saídas em ordem de preferência. Steam: SteamAction.Open, SteamAction.Close ou null.
/// Hotkey: tecla de atalho global no formato canônico (Hotkeys.Format) ou null = sem tecla.
public sealed record Mode(string Id, string Name, string ComputerId, Dictionary<string, string> Desk,
    ScreensSpec? Screens, List<NamedRef>? Audio, string? Steam, string? Hotkey = null);

public sealed record SetupComputer(string Id, string Name, string Kind);

/// Inputs: computerId -> código MCCS. Chave ausente = ainda sem sugestão; null = o usuário escolheu "nenhuma".
public sealed record SetupMonitor(string Id, string Model, int[] SupportedInputs, Dictionary<string, int?> Inputs);

/// Version = formato (1). Revision sobe a cada gravação (0 = nunca gravado).
public sealed record Setup(int Version, int Revision, List<SetupComputer> Computers, List<SetupMonitor> Monitors, List<Mode> Modes);

public static class ComputerKind { public const string Windows = "windows", Mac = "mac"; }

public static class SteamAction { public const string Open = "open", Close = "close"; }
