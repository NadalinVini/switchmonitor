namespace SwitchMonitor.Agent;

/// <summary>
/// O <see cref="IModeHardware"/> de verdade: só repassa aos serviços do Windows. Sempre com CancellationToken.None,
/// porque um modo começado vai até o fim, mesmo que o celular desista do pedido.
/// </summary>
public sealed class WindowsModeHardware(DisplayService displays, InputSwitcher switcher, AudioService audio, TvService tv) : IModeHardware
{
    public bool IsLocked() => SessionLock.IsLocked();

    public Task<IReadOnlyList<DisplayDto>> ListDisplaysAsync() => displays.ListAsync();

    public Task<DisplayApplyResult> ApplyDisplaysAsync(IReadOnlyCollection<string> ids, string? primary) =>
        displays.ApplyAsync(ids, primary, CancellationToken.None);

    public Task<SwitchResult?> SetInputWhenReadyAsync(string monitorId, int input) =>
        switcher.SetInputWhenReadyAsync(monitorId, input, CancellationToken.None);

    public IReadOnlyList<AudioDeviceDto> ListAudio() => audio.List();

    public AudioApplyResult SetDefaultAudio(AudioDeviceDto device) => audio.SetDefault(device);

    public (bool Ok, string? Message) Steam(string action) => SteamControl.Run(action);

    public (bool Ok, string? Message) Hydra(string action) => HydraControl.Run(action);

    public Task<TvResult> TvAsync(string action, string? tvId = null) => tv.RunAsync(action, tvId);

    public Task DelayAsync(TimeSpan delay) => Task.Delay(delay);
}
