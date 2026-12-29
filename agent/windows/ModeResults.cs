namespace SwitchMonitor.Agent;

public static class StepKind { public const string Screens = "screens", Input = "input", Audio = "audio", Steam = "steam", Hydra = "hydra", Tv = "tv"; }

public static class StepStatus { public const string Ok = "ok", Fail = "fail", Skip = "skip"; }

/// Reason: "locked" | "video-driver" (telas), "not-found" | "unavailable" (som), ou null.
public sealed record StepResult(string Kind, string Label, string Status, string? Message = null, string? Reason = null);

public sealed record ModeRunResult(DateTimeOffset At, string Origin, string ModeId, string ModeName,
    bool Ok, bool Locked, string? Error, List<StepResult> Steps);
