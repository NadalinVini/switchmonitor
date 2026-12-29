using SwitchMonitor.MacBridge;

namespace SwitchMonitor.Agent;

public static class TvAction { public const string On = "on", Off = "off"; }

/// <summary><c>Status</c>: um dos <see cref="StepStatus"/>. <c>DisplayId</c>: a tela da TV no Windows, se conhecida. <c>Name</c>: para dizer qual, quando há mais de uma.</summary>
public sealed record TvResult(string Status, string? Message = null, string? DisplayId = null, string? Name = null);

/// <summary>O que o app vê da TV: nunca a chave, o endereço nem os MACs. <c>Reachable</c>: ligada e respondendo; null = não consultado. <c>NeedsPairing</c>: a TV não aceita mais a chave.</summary>
public sealed record TvStatus(bool Paired, string? Name, int? Input, int? DetectedInput, bool? Reachable, bool NeedsPairing = false,
    string? Id = null, string? DisplayId = null);

public interface IWakeOnLan { Task SendAsync(string[] macs); }

public interface ITvClock
{
    DateTimeOffset Now { get; }
    Task DelayAsync(TimeSpan delay);
}

public interface ITvDisplays { Task<IReadOnlyList<DisplayDto>> ListAsync(); }

public sealed class WakeOnLan : IWakeOnLan
{
    public async Task SendAsync(string[] macs)
    {
        var targets = Wol.Targets();
        foreach (var mac in macs.Select(Wol.ParseMac).OfType<byte[]>()) await Wol.SendAsync(mac, targets);
    }
}

public sealed class TvClock : ITvClock
{
    public DateTimeOffset Now => DateTimeOffset.UtcNow;
    public Task DelayAsync(TimeSpan delay) => Task.Delay(delay);
}

/// <summary>Liga a TV na entrada do PC, desliga e conecta. Quem chama (o modo) trata a falha como mais um passo.</summary>
public sealed class TvService(TvStore store, ITvFinder finder, ITvLink link, IWakeOnLan wol, ITvClock clock, ITvDisplays displays, ILogger<TvService> log)
{
    static readonly TimeSpan OnTimeout = TimeSpan.FromSeconds(20), WolEvery = TimeSpan.FromSeconds(3), Retry = TimeSpan.FromSeconds(1),
        ConnectTimeout = TimeSpan.FromSeconds(2), PairTimeout = TimeSpan.FromSeconds(60), InputPoll = TimeSpan.FromMilliseconds(500);
    const int InputPolls = 5;   // por comando; são até dois comandos
    const string NotPaired = "Nenhuma TV conectada. Conecte em Ajustes → TV.";
    const string KeyRefused = "A TV não aceita mais esta conexão. Conecte de novo em Ajustes → TV.";

    readonly SemaphoreSlim _pairing = new(1, 1);
    IReadOnlyList<TvDevice> _lastSearch = [];

    /// <summary>Não lança por causa da TV: a falha vem no resultado.</summary>
    public async Task<TvResult> RunAsync(string action, string? id = null)
    {
        if (Find(id) is not { } saved) return new(StepStatus.Fail, NotPaired);
        // O nome só interessa com mais de uma: com uma, o resultado continua o de sempre.
        var name = store.All.Count > 1 ? saved.Name : null;
        if (saved.KeyRefused) return new(StepStatus.Fail, KeyRefused, saved.DisplayId, name);
        var tv = await DetectAsync(saved);
        TvResult result;
        try { result = action == TvAction.On ? await TurnOnAsync(tv) : await TurnOffAsync(tv); }
        catch (TvRefusedException)
        {
            store.Update(tv.Id, t => t with { KeyRefused = true });
            result = new(StepStatus.Fail, KeyRefused);
        }
        catch (TvException ex) { result = new(StepStatus.Fail, ex.Message); }
        log.LogInformation("TV ({Action}): {Status}{Message}", action, result.Status, result.Message is { } m ? $" ({m})" : "");
        return result with { DisplayId = tv.DisplayId, Name = name };
    }

    /// <summary>null = a primeira TV.</summary>
    SavedTv? Find(string? id) => id is null ? store.Current : store.All.FirstOrDefault(t => t.Id == id);

    async Task<TvResult> TurnOnAsync(SavedTv tv)
    {
        if (tv.Input is not { } input) return new(StepStatus.Fail, "Escolha em Ajustes → TV em qual HDMI o PC está.");
        var start = clock.Now;
        DateTimeOffset? lastWol = null;
        Task<SavedTv?>? search = null;
        for (var misses = 0; ;)
        {
            if (search is { IsCompleted: true })
            {
                tv = await search ?? tv;
                search = null;
            }
            await using (var session = await link.ConnectAsync(tv.Address, tv.ClientKey, ConnectTimeout))
            {
                if (session is not null && await IsAwakeAsync(session)) return await ShowPcAsync(session, input);
                // Fora do ar por várias voltas: pode ser só o endereço, que o roteador trocou. Sem esperar: a TV pode estar acordando.
                if (session is null && ++misses % 3 == 0) search ??= FindAgainAsync(tv);
            }
            if (clock.Now - start >= OnTimeout)
                return new(StepStatus.Fail, "A TV não respondeu. Confira se ela está na tomada e se a opção de ligar pela rede está ativada.");
            if (lastWol is null || clock.Now - lastWol >= WolEvery)
            {
                await wol.SendAsync(tv.Macs);
                lastWol = clock.Now;
            }
            await clock.DelayAsync(Retry);
        }
    }

    /// <summary>No meio da ligação a TV pode parar de responder: conta como ainda desligada.</summary>
    static async Task<bool> IsAwakeAsync(ITvSession session)
    {
        try { return TvRules.IsAwake(await session.PowerStateAsync()); }
        catch (TvException) { return false; }
    }

    async Task<TvResult> ShowPcAsync(ITvSession session, int input)
    {
        // Já aconteceu de a TV aceitar o comando e não trocar: sem confirmação, manda mais uma vez.
        for (var attempt = 0; attempt < 2; attempt++)
        {
            await session.SetInputAsync(input);
            for (var i = 0; i < InputPolls; i++)
            {
                if (await session.ForegroundAppAsync() == TvRules.AppFor(input)) return new(StepStatus.Ok);
                await clock.DelayAsync(InputPoll);
            }
        }
        return new(StepStatus.Ok, "a TV não confirmou a troca de entrada");
    }

    async Task<TvResult> TurnOffAsync(SavedTv tv)
    {
        // Junto, porque a TV costuma já estar desligada e a busca leva uns 4 s.
        var search = FindAgainAsync(tv);
        var session = await link.ConnectAsync(tv.Address, tv.ClientKey, ConnectTimeout)
            ?? await link.ConnectAsync(tv.Address, tv.ClientKey, ConnectTimeout);
        if (session is null && await search is { } moved && moved.Address != tv.Address)
            session = await link.ConnectAsync(moved.Address, tv.ClientKey, ConnectTimeout);
        if (session is null) return new(StepStatus.Ok, "não respondeu; deve estar desligada");
        await using (session)
        {
            if (!TvRules.IsAwake(await session.PowerStateAsync())) return new(StepStatus.Ok, "já estava desligada");
            // Só desliga se ela estiver mostrando o PC: alguém pode estar vendo outra coisa.
            var app = await session.ForegroundAppAsync();
            if (string.IsNullOrEmpty(app) || tv.Input is not { } input) return new(StepStatus.Skip, "não deu para saber o que a TV está mostrando");
            if (app != TvRules.AppFor(input)) return new(StepStatus.Skip, "a TV está em uso em outra entrada");
            await session.TurnOffAsync();
            return new(StepStatus.Ok);
        }
    }

    /// <summary>A mesma TV em outro endereço (o roteador pode trocar o IP). Grava o novo. null = não apareceu.</summary>
    async Task<SavedTv?> FindAgainAsync(SavedTv tv)
    {
        var found = (await finder.SearchAsync()).FirstOrDefault(d => d.Id == tv.Id);
        if (found is null) return null;
        store.Update(tv.Id, t => t.Address == found.Address ? t : t with { Address = found.Address });
        return tv with { Address = found.Address };
    }

    /// <summary>Guarda a tela da TV e a entrada em que o PC está, se o Windows a vê agora.</summary>
    async Task<SavedTv> DetectAsync(SavedTv tv)
    {
        DisplayDto? screen;
        try
        {
            var list = await displays.ListAsync();
            var others = store.All.Where(t => t.Id != tv.Id).ToList();
            // Com mais de uma TV, vale a tela já conhecida. Só palpita se todas as outras já têm a sua: uma TV desligada pode sumir da
            // lista do Windows, e a que sobrou não é necessariamente esta.
            screen = others.Count == 0 ? TvRules.FindDisplay(list)
                : list.FirstOrDefault(d => d.Id == tv.DisplayId)
                    ?? (others.All(t => t.DisplayId is not null) ? TvRules.FindDisplay(list, others.Select(t => t.DisplayId!).ToList()) : null);
        }
        catch (DisplayUnavailableException) { return tv; }
        if (screen is null) return tv;
        SavedTv With(SavedTv t) => t with { DisplayId = screen.Id, DetectedInput = screen.HdmiPort ?? t.DetectedInput };
        return store.Update(tv.Id, With) ?? With(tv);
    }

    /// <summary>Todas as TVs conectadas, consultadas ao mesmo tempo: uma desligada leva uns segundos.</summary>
    public async Task<IReadOnlyList<TvStatus>> ListAsync()
    {
        // As telas primeiro, uma por vez: a tela de uma TV decide qual sobra para a outra.
        foreach (var tv in store.All) await DetectAsync(tv);
        return await Task.WhenAll(store.All.Select(t => StatusAsync(t.Id)));
    }

    public async Task<TvStatus> StatusAsync(string? id = null)
    {
        if (Find(id) is not { } saved) return new(false, null, null, null, null);
        if (saved.KeyRefused) return Describe(saved, null);
        var tv = await DetectAsync(saved);
        try
        {
            await using var session = await link.ConnectAsync(tv.Address, tv.ClientKey, ConnectTimeout);
            return Describe(tv, session is not null && await IsAwakeAsync(session));
        }
        catch (TvRefusedException)
        {
            store.Update(tv.Id, t => t with { KeyRefused = true });
            return Describe(tv with { KeyRefused = true }, null);
        }
    }

    static TvStatus Describe(SavedTv tv, bool? reachable) => new(true, tv.Name, tv.Input, tv.DetectedInput, reachable, tv.KeyRefused, tv.Id, tv.DisplayId);

    public async Task<IReadOnlyList<TvDevice>> SearchAsync() => _lastSearch = await finder.SearchAsync();

    /// <summary>Conecta a uma TV da última busca e espera a pessoa aceitar na tela dela. Nunca recebe endereço de fora.</summary>
    public async Task<(TvStatus? Status, string? Error)> PairAsync(string id)
    {
        if (_lastSearch.FirstOrDefault(d => d.Id == id) is not { } device) return (null, "Procure a TV de novo.");
        if (!await _pairing.WaitAsync(0)) return (null, "Já há um pedido na TV. Aceite ou recuse com o controle.");
        try
        {
            await using var session = await link.ConnectAsync(device.Address, null, PairTimeout);
            if (session is null) return (null, "A TV não mostrou o pedido. Ligue-a com o controle e tente de novo.");
            // A mesma TV conectada de novo mantém a entrada escolhida à mão.
            var manual = Find(device.Id)?.ManualInput;
            var tv = new SavedTv(device.Id, device.Name, device.Address, device.Macs, session.ClientKey, null, manual, null);
            store.Save(tv);
            log.LogInformation("TV conectada");
            return (Describe(await DetectAsync(tv), true), null);
        }
        catch (TvRefusedException) { return (null, "A TV recusou a conexão."); }
        catch (TvUnansweredException) { return (null, "Ninguém aceitou o pedido na TV a tempo."); }
        finally { _pairing.Release(); }
    }

    /// <summary>null = volta à entrada detectada. Devolve null se não há TV conectada.</summary>
    public TvStatus? SetInput(int? hdmi, string? id = null) =>
        Find(id) is { } tv && store.Update(tv.Id, t => t with { ManualInput = hdmi }) is { } saved ? Describe(saved, null) : null;

    /// <summary>
    /// null = a primeira TV. Num modo, <c>tv</c> quer dizer "a primeira": se ela sai e outra toma o lugar, os modos dela passam a citar
    /// o id, para falharem nesse passo em vez de mexer na outra TV.
    /// </summary>
    public void Forget(string? id = null, SetupStore? setups = null)
    {
        var tvs = store.All;
        if (tvs.Count > 1 && (id is null || id == tvs[0].Id)) setups?.Update(s => SetupRules.WithTvPinned(s, tvs[0].Id));
        store.Forget(id);
    }
}
