using System.Runtime.InteropServices;

namespace SwitchMonitor.Agent;

/// O que o executor precisa do Windows. Sem CancellationToken: um modo começado vai até o fim.
public interface IModeHardware
{
    bool IsLocked();
    Task<IReadOnlyList<DisplayDto>> ListDisplaysAsync();          // pode lançar DisplayUnavailableException
    Task<DisplayApplyResult> ApplyDisplaysAsync(IReadOnlyCollection<string> ids, string? primary);
    Task<SwitchResult?> SetInputWhenReadyAsync(string monitorId, int input);   // null = o monitor não apareceu
    IReadOnlyList<AudioDeviceDto> ListAudio();
    AudioApplyResult SetDefaultAudio(AudioDeviceDto device);
    (bool Ok, string? Message) Steam(string action);
    (bool Ok, string? Message) Hydra(string action);
    /// <summary><c>tvId</c> null = a primeira TV.</summary>
    Task<TvResult> TvAsync(string action, string? tvId = null);
    Task DelayAsync(TimeSpan delay);
}

public static class ModeOrigins
{
    public static readonly string[] Known = ["app", "hotkey", "cli", "box", "iphone", "tray"];

    /// Uma das origens conhecidas (sem diferenciar maiúsculas) ou "other".
    public static string Normalize(string? origin) =>
        Known.FirstOrDefault(k => string.Equals(k, origin, StringComparison.OrdinalIgnoreCase)) ?? "other";
}

/// Aplica um modo inteiro: TV, telas, entradas, som, Steam e Hydra. Um pedido de cada vez; um modo começado
/// vai até o fim (não há CancellationToken), mesmo que quem pediu tenha ido embora.
public sealed class ModeRunner(SetupStore store, HistoryStore history, IModeHardware hw, string selfId, ILogger<ModeRunner> log)
{
    public const string LockedMessage = "PC bloqueado: o Windows está na tela de bloqueio. Entre no Windows ou reinicie o PC pelo app.";

    const int AudioLastRound = 16;
    const int TvScreenPolls = 20;   // 10 s
    static readonly TimeSpan AudioPoll = TimeSpan.FromMilliseconds(500), TvScreenPoll = TimeSpan.FromMilliseconds(500);
    static readonly StringComparer Cmp = StringComparer.OrdinalIgnoreCase;
    const string NotConnected = "não está ligado a este PC";

    readonly SemaphoreSlim _gate = new(1, 1);

    /// <summary>Roda work na mesma fila dos modos (o desligar espera um modo em andamento terminar).</summary>
    public async Task<T> RunExclusiveAsync<T>(Func<Task<T>> work)
    {
        await _gate.WaitAsync();
        try { return await work(); }
        finally { _gate.Release(); }
    }

    public async Task<ModeRunResult> ApplyAsync(Mode mode, string origin)
    {
        origin = ModeOrigins.Normalize(origin);
        await _gate.WaitAsync();
        try
        {
            var steps = new List<StepResult>();
            ModeRunResult result;
            try { result = await RunAsync(mode, origin, steps); }
            catch (Exception ex)
            {
                log.LogError(ex, "Falha inesperada ao aplicar o modo {Mode}", mode.Id);
                result = Result(mode, origin, steps, locked: false, error: ex.Message, forceFail: true);
            }
            history.Add(result);
            var failed = result.Steps.Where(s => s.Status == StepStatus.Fail).Select(s => $"{s.Label}: {s.Message}");
            log.LogInformation("Modo {Mode} aplicado (origem {Origin}): {Outcome}{Failed}", mode.Id, origin,
                result.Ok ? "ok" : result.Locked ? "PC bloqueado" : "com falhas",
                result.Steps.Any(s => s.Status == StepStatus.Fail) ? " [" + string.Join("; ", failed) + "]" : "");
            return result;
        }
        finally { _gate.Release(); }
    }

    static ModeRunResult Result(Mode mode, string origin, List<StepResult> steps, bool locked, string? error = null, bool forceFail = false) =>
        new(DateTimeOffset.Now, origin, mode.Id, mode.Name,
            Ok: !locked && !forceFail && !steps.Any(s => s.Status == StepStatus.Fail),
            Locked: locked, Error: error, Steps: steps);

    static ModeRunResult LockedResult(Mode mode, string origin, List<StepResult> steps) =>
        Result(mode, origin, steps, locked: true, error: LockedMessage);

    async Task<ModeRunResult> RunAsync(Mode mode, string origin, List<StepResult> steps)
    {
        if (hw.IsLocked()) return LockedResult(mode, origin, steps);

        var setup = store.Current ?? new Setup(1, 0, [], [], []);

        // A TV liga antes de tudo: desligada, ela pode nem aparecer na lista de telas do Windows.
        var tvs = TvActions(mode);
        if (tvs.Any(t => t.Action == TvAction.On) && await LockScreenAsync()) return LockedResult(mode, origin, steps);
        foreach (var (tvId, _) in tvs.Where(t => t.Action == TvAction.On))
        {
            var tv = await TvStepAsync(TvAction.On, tvId, tvs.Count > 1);
            steps.Add(tv.Step);
            if (tv.Step.Status == StepStatus.Ok && tv.DisplayId is { } id && mode.Screens?.On.Any(s => Cmp.Equals(s.Id, id)) == true)
                await WaitForScreenAsync(id);
        }
        var screensAt = steps.Count;   // o passo "Telas" entra aqui, antes das entradas

        IReadOnlyList<DisplayDto>? displays = null;
        string? listError = null;
        try { displays = await hw.ListDisplaysAsync(); }
        catch (DisplayUnavailableException ex) when (ex.Reason == "locked") { return LockedResult(mode, origin, steps); }
        catch (Exception ex) { listError = ex.Message; }

        var plan = ModePlanner.Plan(setup, mode, displays, selfId);

        var wasActive = displays?.Where(d => d.Active).Select(d => d.Id).ToHashSet(Cmp);
        var screensTurnedOn = wasActive is not null
            && (plan.Before ?? []).Concat(plan.After ?? []).Any(id => !wasActive.Contains(id));

        var screensErrors = new List<string>();
        string? screensReason = null;
        void ScreensFailed(DisplayApplyResult r)
        {
            screensErrors.Add(r.Error ?? "Não foi possível mudar as telas.");
            screensReason ??= r.Reason;
        }

        if (plan.Before is not null)
        {
            var r = await ApplyDisplaysAsync(plan.Before, plan.BeforePrimary);
            if (r.Reason == "locked")
            {
                steps.Insert(screensAt, new StepResult(StepKind.Screens, "Telas", StepStatus.Fail, r.Error, "locked"));
                return LockedResult(mode, origin, steps);
            }
            if (!r.Ok) ScreensFailed(r);
        }

        foreach (var op in plan.Inputs) steps.Add(await SwitchInputAsync(op));

        if (plan.After is not null)
        {
            var r = await ApplyDisplaysAsync(plan.After, plan.AfterPrimary);
            if (!r.Ok) ScreensFailed(r);
        }

        var hasScreensStep = mode.Screens is not null || plan.Before is not null || plan.After is not null;
        if (hasScreensStep)
        {
            if (listError is not null && mode.Screens is not null)
                steps.Insert(screensAt, new StepResult(StepKind.Screens, "Telas", StepStatus.Fail, listError));
            else if (plan.ScreensError is not null)
                steps.Insert(screensAt, new StepResult(StepKind.Screens, "Telas", StepStatus.Fail, plan.ScreensError));
            else if (screensErrors.Count > 0)
                steps.Insert(screensAt, new StepResult(StepKind.Screens, "Telas", StepStatus.Fail, screensErrors[0], screensReason));
            else
                steps.Insert(screensAt, new StepResult(StepKind.Screens, "Telas", StepStatus.Ok,
                    plan.MissingScreens.Count > 0 ? $"Sem {string.Join(", ", plan.MissingScreens)}: {NotConnected}." : null));
        }
        // Sem telas no modo mas a lista falhou: o erro não tem passo próprio; o log abaixo o registra.
        else if (listError is not null) log.LogWarning("Lista de telas indisponível: {Error}", listError);

        if (mode.Audio is { Count: > 0 } prefs) steps.Add(await RunStepAsync(StepKind.Audio, "Som", () => ApplyAudioAsync(mode, prefs, screensTurnedOn)));
        if (mode.Steam is { } steam) steps.Add(await BigPictureAsync(StepKind.Steam, "Steam Big Picture", () => hw.Steam(steam)));
        if (mode.Hydra is { } hydra) steps.Add(await BigPictureAsync(StepKind.Hydra, "Hydra Big Picture", () => hw.Hydra(hydra)));

        // A TV desliga por último, quando a imagem e o som já saíram dela. Se as telas falharam, ela pode ser a única que sobrou.
        foreach (var (tvId, _) in tvs.Where(t => t.Action == TvAction.Off))
            steps.Add(steps.Any(s => s.Kind == StepKind.Screens && s.Status == StepStatus.Fail)
                ? new StepResult(StepKind.Tv, "TV", StepStatus.Skip, "continua ligada, porque as telas não mudaram")
                : (await TvStepAsync(TvAction.Off, tvId, tvs.Count > 1)).Step);

        return Result(mode, origin, steps, locked: false);
    }

    /// A tela de bloqueio às vezes só aparece ao ler as telas. Outra falha não importa aqui: a leitura do modo a explica.
    async Task<bool> LockScreenAsync()
    {
        try { await hw.ListDisplaysAsync(); }
        catch (DisplayUnavailableException ex) { return ex.Reason == "locked"; }
        catch (Exception) { }
        return false;
    }

    /// O que o modo faz com cada TV. Id null = a primeira (o campo Tv, de quem tem uma TV só).
    static List<(string? Id, string Action)> TvActions(Mode mode) =>
        mode.Tvs is { Count: > 0 } tvs ? tvs.Select(t => ((string?)t.Key, t.Value)).ToList() : mode.Tv is { } action ? [(null, action)] : [];

    /// named: o passo leva o nome da TV, porque o modo mexe em mais de uma.
    async Task<(StepResult Step, string? DisplayId)> TvStepAsync(string action, string? tvId, bool named)
    {
        string? displayId = null;
        var step = await RunStepAsync(StepKind.Tv, "TV", async () =>
        {
            var r = await hw.TvAsync(action, tvId);
            displayId = r.DisplayId;
            return new StepResult(StepKind.Tv, named ? r.Name ?? "TV" : "TV", r.Status, r.Message);
        });
        return (step, displayId);
    }

    /// A TV que acabou de ligar leva alguns segundos para aparecer no Windows. Se não aparecer, o modo segue e o passo das telas explica.
    async Task WaitForScreenAsync(string id)
    {
        for (var i = 0; i < TvScreenPolls; i++)
        {
            try { if ((await hw.ListDisplaysAsync()).Any(d => Cmp.Equals(d.Id, id))) return; }
            catch (Exception) { return; }   // a leitura do modo, logo depois, explica
            await hw.DelayAsync(TvScreenPoll);
        }
    }

    Task<StepResult> BigPictureAsync(string kind, string label, Func<(bool Ok, string? Message)> run) => RunStepAsync(kind, label, () =>
    {
        var (ok, message) = run();
        return Task.FromResult(new StepResult(kind, label, ok ? StepStatus.Ok : StepStatus.Fail, message));
    });

    async Task<DisplayApplyResult> ApplyDisplaysAsync(List<string> ids, string? primary)
    {
        try { return await hw.ApplyDisplaysAsync(ids, primary); }
        // Motivo conhecido (driver de vídeo, tela de bloqueio): a mensagem já explica e vai para o resumo no log.
        catch (DisplayUnavailableException ex) { return new DisplayApplyResult(false, ex.Message, [], null, ex.Reason); }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Falha inesperada ao mudar as telas ({Screens})", string.Join(", ", ids));
            return new DisplayApplyResult(false, ex.Message, [], null);
        }
    }

    async Task<StepResult> SwitchInputAsync(InputOp op)
    {
        var label = $"{op.Model} → {op.ComputerName}";
        if (op.Skip is not null || op.Code is null) return new(StepKind.Input, label, StepStatus.Skip, op.Skip);
        return await RunStepAsync(StepKind.Input, label, async () =>
        {
            var r = await hw.SetInputWhenReadyAsync(op.MonitorId, op.Code.Value);
            if (r is null) return new StepResult(StepKind.Input, label, StepStatus.Fail, "não respondeu ao DDC");
            if (r.Ok)
                return new StepResult(StepKind.Input, label, StepStatus.Ok, r.Verified == false ? "o monitor não confirmou a troca" : null);
            return new StepResult(StepKind.Input, label, StepStatus.Fail, r.Error);
        });
    }

    /// Uma exceção dentro do passo vira "fail" e o resto do modo continua. O passo leva só a mensagem;
    /// a exceção inteira, com a pilha, vai para o log.
    async Task<StepResult> RunStepAsync(string kind, string label, Func<Task<StepResult>> run)
    {
        try { return await run(); }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Falha inesperada no passo {Step}", label);
            return new StepResult(kind, label, StepStatus.Fail, ex.Message);
        }
    }

    async Task<StepResult> ApplyAudioAsync(Mode mode, List<NamedRef> prefs, bool screensTurnedOn)
    {
        IReadOnlyList<AudioDeviceDto> devices = [];
        var eval = new AudioEvaluation(null, false);
        for (var round = 0; ; round++)
        {
            try { devices = hw.ListAudio(); }
            catch (Exception ex) when (ex is COMException or InvalidCastException)
            {
                log.LogWarning(ex, "A lista de saídas de som falhou (rodada {Round})", round);
                if (round < AudioLastRound) { await hw.DelayAsync(AudioPoll); continue; }
                devices = [];
            }
            eval = LiveRules.EvaluateAudio(prefs, devices);
            // Tela que acabou de ligar: a saída HDMI dela some do Windows enquanto desligada, então espera até aparecer.
            if (!(eval.WorthWaiting || (screensTurnedOn && eval.Best is null)) || round == AudioLastRound) break;
            await hw.DelayAsync(AudioPoll);
        }

        if (eval.Best is { } best)
        {
            var applied = hw.SetDefaultAudio(best.Device);
            if (!string.Equals(prefs[best.Index].Id, best.Device.Id, StringComparison.OrdinalIgnoreCase))
                try { SaveAudioId(mode.Id, best); }
                catch (Exception ex) { log.LogWarning(ex, "Não foi possível gravar o id novo da saída de som"); }
            return applied.Ok
                ? new StepResult(StepKind.Audio, "Som", StepStatus.Ok, applied.Name ?? best.Device.Name)
                : new StepResult(StepKind.Audio, "Som", StepStatus.Fail, applied.Error, applied.Reason);
        }

        var anyExists = prefs.Any(p => devices.Any(d => Cmp.Equals(d.Id, p.Id) || AudioService.SameName(d.Name, p.Name)));
        var current = devices.FirstOrDefault(d => d.IsDefault)?.Name ?? "outra saída";
        return new StepResult(StepKind.Audio, "Som", StepStatus.Fail,
            $"Nenhuma saída de som deste modo está disponível; o som continua em {current}.",
            anyExists ? "unavailable" : "not-found");
    }

    /// Grava o id novo da saída achada pelo nome. Cria listas novas: a instância recebida não muda.
    void SaveAudioId(string modeId, AudioPick best)
    {
        store.Update(setup =>
        {
            var i = setup.Modes.FindIndex(m => Cmp.Equals(m.Id, modeId));
            if (i < 0) return setup;
            var audio = setup.Modes[i].Audio;
            if (audio is null || best.Index >= audio.Count) return setup;
            var saved = audio[best.Index];
            if (!AudioService.SameName(saved.Name, best.Device.Name) || Cmp.Equals(saved.Id, best.Device.Id)) return setup;
            var newAudio = new List<NamedRef>(audio) { [best.Index] = saved with { Id = best.Device.Id } };
            var modes = new List<Mode>(setup.Modes) { [i] = setup.Modes[i] with { Audio = newAudio } };
            return setup with { Modes = modes };
        });
    }
}
