using System.Runtime.InteropServices;

namespace SwitchMonitor.Agent;

/// <summary>Tela conectada ao PC, ligada ou não na área de trabalho do Windows. <c>HdmiPort</c>: em qual HDMI dela o PC está, se ela informa.</summary>
public sealed record DisplayDto(string Id, string Name, string Manufacturer, string Connection, bool Active, bool Primary, int? HdmiPort = null);

/// <summary><c>Reason</c>: "video-driver" (driver de vídeo travado), "locked" (PC bloqueado) ou null.</summary>
public sealed record DisplayApplyResult(bool Ok, string? Error, string[] Active, string? Primary, string? Reason = null);

/// <summary>O Windows não deixou ler/mudar as telas; a mensagem já vem explicada para o usuário.</summary>
public sealed class DisplayUnavailableException(string message, string? reason) : Exception(message)
{
    public string? Reason { get; } = reason;
}

/// <summary>
/// Liga e desliga telas na área de trabalho do Windows (o mesmo que Win+P / Configurações de vídeo),
/// via QueryDisplayConfig/SetDisplayConfig. Não usa DDC: serve também para a TV, que não tem DDC.
/// Uma tela desligada continua conectada (aparece em QDC_ALL_PATHS), mas some de /monitors.
/// </summary>
public sealed class DisplayService(ILogger<DisplayService> log) : ITvDisplays
{
    private readonly SemaphoreSlim _lock = new(1, 1);

    private sealed record Target(Native.LUID Adapter, uint TargetId, string Id, string Name, string Manufacturer, uint OutputTechnology, int? HdmiPort);

    private sealed record Config(Native.DISPLAYCONFIG_PATH_INFO[] Paths, Native.DISPLAYCONFIG_MODE_INFO[] Modes);

    public async Task<IReadOnlyList<DisplayDto>> ListAsync()
    {
        await _lock.WaitAsync();
        try { return List(); }
        finally { _lock.Release(); }
    }

    /// <summary>Deixa ligadas exatamente as telas pedidas (e desliga as demais).</summary>
    public async Task<DisplayApplyResult> ApplyAsync(IReadOnlyCollection<string> ids, string? primaryId, CancellationToken ct)
    {
        await _lock.WaitAsync(ct);
        try
        {
            var all = Query(Native.QDC_ALL_PATHS);
            if (all is null) return Fail(_lastRc);
            var targets = DescribeTargets(all.Paths);

            var wanted = ids.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            var missing = wanted.Where(id => !targets.Values.Any(t => Same(t.Id, id))).ToList();
            if (missing.Count > 0) return Fail($"Tela não conectada a este PC: {string.Join(", ", missing)}.");
            if (wanted.Count == 0) return Fail("Escolha pelo menos uma tela.");
            if (primaryId is not null && !wanted.Any(id => Same(id, primaryId))) primaryId = null;
            primaryId ??= wanted[0];

            var wantedKeys = targets.Where(kv => wanted.Any(id => Same(kv.Value.Id, id))).Select(kv => kv.Key).ToHashSet();
            var current = ActiveIds(all.Paths, targets);
            var alreadyThere = current.Count == wanted.Count && wanted.All(id => current.Any(c => Same(c, id)));

            if (!alreadyThere)
            {
                // 1º: o Windows lembra o arranjo (resolução, posição, principal) de cada conjunto de telas que já
                // viu; com SDC_TOPOLOGY_SUPPLIED ele reaplica esse arranjo. Falha se o conjunto for inédito.
                var paths = BuildPaths(all, wantedKeys, keepModes: false, primaryId, targets, out _);
                var rc = Native.SetDisplayConfig((uint)paths.Length, paths, 0, null,
                    Native.SDC_APPLY | Native.SDC_TOPOLOGY_SUPPLIED | Native.SDC_ALLOW_PATH_ORDER_CHANGES);
                log.LogInformation("Telas -> {Ids}: SDC_TOPOLOGY_SUPPLIED = {Rc}", string.Join(", ", wanted), rc);

                if (rc != 0)
                {
                    // 2º: monta a configuração na mão. As telas que já estavam ligadas mantêm o modo atual;
                    // as que vão ligar ficam sem modo e o Windows escolhe (SDC_ALLOW_CHANGES).
                    paths = BuildPaths(all, wantedKeys, keepModes: true, primaryId, targets, out var modes);
                    rc = Native.SetDisplayConfig((uint)paths.Length, paths, (uint)modes.Length, modes,
                        Native.SDC_APPLY | Native.SDC_USE_SUPPLIED_DISPLAY_CONFIG | Native.SDC_ALLOW_CHANGES | Native.SDC_SAVE_TO_DATABASE);
                    log.LogInformation("Telas -> {Ids}: SDC_USE_SUPPLIED_DISPLAY_CONFIG = {Rc}", string.Join(", ", wanted), rc);
                    if (rc != 0) return Fail(rc);
                }
                await Task.Delay(1500, ct);
            }

            EnsurePrimary(primaryId);

            var after = Query(Native.QDC_ONLY_ACTIVE_PATHS);
            var afterTargets = after is null ? targets : DescribeTargets(after.Paths);
            var active = after is null ? [] : ActiveIds(after.Paths, afterTargets);
            var primary = after is null ? null : PrimaryId(after, afterTargets);
            var ok = active.Count == wanted.Count && wanted.All(id => active.Any(a => Same(a, id)));
            return new DisplayApplyResult(ok, ok ? null : $"O Windows deixou ligadas: {string.Join(", ", active)}.", active.ToArray(), primary);
        }
        finally { _lock.Release(); }
    }

    // ------------------------------------------------------------------

    private static bool Same(string a, string b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

    private static DisplayApplyResult Fail(string error) => new(false, error, [], null);

    private static DisplayApplyResult Fail(int rc) => new(false, Explain(rc), [], null, ReasonFor(rc));

    /// <summary>
    /// Códigos já vistos em uso: 50 com o driver de vídeo travado
    /// (LiveKernelEvent 141) e 5 logo depois de voltar da hibernação, com o PC na tela de bloqueio.
    /// </summary>
    public static string Explain(int rc) => rc switch
    {
        50 => "O driver de vídeo do PC parou de responder (o Windows não consegue mexer nas telas). No PC, tente Win+Ctrl+Shift+B; se a imagem não voltar, reinicie o PC pelo app.",
        5 => "O PC está na tela de bloqueio (ou em outra sessão): desbloqueie o PC e tente de novo.",
        _ => $"O Windows recusou a configuração de telas (código {rc}).",
    };

    public static string? ReasonFor(int rc) => rc switch { 50 => "video-driver", 5 => "locked", _ => null };

    private static (uint, int, uint) Key(Native.LUID adapter, uint id) => (adapter.LowPart, adapter.HighPart, id);

    private List<DisplayDto> List()
    {
        var all = Query(Native.QDC_ALL_PATHS);
        if (all is null) throw new DisplayUnavailableException(Explain(_lastRc), ReasonFor(_lastRc));
        var targets = DescribeTargets(all.Paths);
        var active = ActiveIds(all.Paths, targets);
        var primary = PrimaryId(all, targets);
        return targets.Values
            .GroupBy(t => t.Id, StringComparer.OrdinalIgnoreCase).Select(g => g.First())
            .Select(t => new DisplayDto(t.Id, t.Name, t.Manufacturer, Native.OutputTechnologyName(t.OutputTechnology),
                active.Any(a => Same(a, t.Id)), primary is not null && Same(primary, t.Id), t.HdmiPort))
            .OrderByDescending(d => d.Active).ThenBy(d => d.Name)
            .ToList();
    }

    /// <summary>Código do Windows da última falha de Query (para explicar o erro).</summary>
    private int _lastRc;

    private Config? Query(uint flags)
    {
        for (var tries = 0; tries < 3; tries++)
        {
            var rc = Native.GetDisplayConfigBufferSizes(flags, out var np, out var nm);
            if (rc != 0) { _lastRc = rc; log.LogWarning("GetDisplayConfigBufferSizes({Flags}) = {Rc}", flags, rc); return null; }
            var paths = new Native.DISPLAYCONFIG_PATH_INFO[np];
            var modes = new Native.DISPLAYCONFIG_MODE_INFO[nm];
            rc = Native.QueryDisplayConfig(flags, ref np, paths, ref nm, modes, IntPtr.Zero);
            if (rc == 0) return new Config(paths.Take((int)np).ToArray(), modes.Take((int)nm).ToArray());
            _lastRc = rc;
            if (rc != 122) { log.LogWarning("QueryDisplayConfig({Flags}) = {Rc}", flags, rc); return null; } // 122 = buffer pequeno (mudou no meio)
        }
        return null;
    }

    /// <summary>Telas com monitor conectado, por (adaptador, alvo).</summary>
    private Dictionary<(uint, int, uint), Target> DescribeTargets(IEnumerable<Native.DISPLAYCONFIG_PATH_INFO> paths)
    {
        var map = new Dictionary<(uint, int, uint), Target>();
        foreach (var p in paths)
        {
            var key = Key(p.targetInfo.adapterId, p.targetInfo.id);
            if (map.ContainsKey(key) || p.targetInfo.targetAvailable == 0) continue;
            var tgt = new Native.DISPLAYCONFIG_TARGET_DEVICE_NAME();
            tgt.header.type = Native.DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME;
            tgt.header.size = (uint)Marshal.SizeOf<Native.DISPLAYCONFIG_TARGET_DEVICE_NAME>();
            tgt.header.adapterId = p.targetInfo.adapterId;
            tgt.header.id = p.targetInfo.id;
            if (Native.DisplayConfigGetDeviceInfo(ref tgt) != 0 || string.IsNullOrWhiteSpace(tgt.monitorDevicePath)) continue;
            var edid = Edid.TryRead(tgt.monitorDevicePath);
            var name = edid?.Name ?? (string.IsNullOrWhiteSpace(tgt.monitorFriendlyDeviceName) ? "Tela" : tgt.monitorFriendlyDeviceName);
            map[key] = new Target(p.targetInfo.adapterId, p.targetInfo.id, MonitorIdentity.For(tgt.monitorDevicePath, edid),
                name, edid?.Manufacturer ?? "?", tgt.outputTechnology, edid?.HdmiPort);
        }
        return map;
    }

    private static List<string> ActiveIds(IEnumerable<Native.DISPLAYCONFIG_PATH_INFO> paths, Dictionary<(uint, int, uint), Target> targets) =>
        paths.Where(p => (p.flags & Native.DISPLAYCONFIG_PATH_ACTIVE) != 0)
            .Select(p => targets.GetValueOrDefault(Key(p.targetInfo.adapterId, p.targetInfo.id))?.Id)
            .OfType<string>().Distinct(StringComparer.OrdinalIgnoreCase).ToList();

    /// <summary>A tela principal é a que tem a origem na posição 0,0.</summary>
    private static string? PrimaryId(Config cfg, Dictionary<(uint, int, uint), Target> targets)
    {
        foreach (var p in cfg.Paths.Where(p => (p.flags & Native.DISPLAYCONFIG_PATH_ACTIVE) != 0))
        {
            var idx = p.sourceInfo.modeInfoIdx;
            if (idx >= cfg.Modes.Length) continue;
            var m = cfg.Modes[idx];
            if (m.infoType == Native.DISPLAYCONFIG_MODE_INFO_TYPE_SOURCE && m.sourcePositionX == 0 && m.sourcePositionY == 0)
                return targets.GetValueOrDefault(Key(p.targetInfo.adapterId, p.targetInfo.id))?.Id;
        }
        return null;
    }

    /// <summary>
    /// Um caminho por tela pedida. As que já estão ligadas reaproveitam o caminho ativo; as outras pegam um
    /// caminho de QDC_ALL_PATHS cuja origem (saída da placa) ainda não está em uso.
    /// </summary>
    private static Native.DISPLAYCONFIG_PATH_INFO[] BuildPaths(Config all, HashSet<(uint, int, uint)> wanted, bool keepModes,
        string primaryId, Dictionary<(uint, int, uint), Target> targets, out Native.DISPLAYCONFIG_MODE_INFO[] modes)
    {
        var chosen = new List<Native.DISPLAYCONFIG_PATH_INFO>();
        var usedSources = new HashSet<(uint, int, uint)>();
        var done = new HashSet<(uint, int, uint)>();

        foreach (var p in all.Paths.Where(p => (p.flags & Native.DISPLAYCONFIG_PATH_ACTIVE) != 0))
        {
            var tk = Key(p.targetInfo.adapterId, p.targetInfo.id);
            if (!wanted.Contains(tk) || !done.Add(tk)) continue;
            chosen.Add(p);
            usedSources.Add(Key(p.sourceInfo.adapterId, p.sourceInfo.id));
        }
        foreach (var p in all.Paths)
        {
            var tk = Key(p.targetInfo.adapterId, p.targetInfo.id);
            var sk = Key(p.sourceInfo.adapterId, p.sourceInfo.id);
            if (!wanted.Contains(tk) || done.Contains(tk) || usedSources.Contains(sk)) continue;
            var np = p;
            np.flags = Native.DISPLAYCONFIG_PATH_ACTIVE;
            np.sourceInfo.modeInfoIdx = Native.DISPLAYCONFIG_PATH_MODE_IDX_INVALID;
            np.targetInfo.modeInfoIdx = Native.DISPLAYCONFIG_PATH_MODE_IDX_INVALID;
            chosen.Add(np);
            done.Add(tk);
            usedSources.Add(sk);
        }

        var result = chosen.ToArray();
        if (!keepModes)
        {
            for (var i = 0; i < result.Length; i++)
            {
                result[i].sourceInfo.modeInfoIdx = Native.DISPLAYCONFIG_PATH_MODE_IDX_INVALID;
                result[i].targetInfo.modeInfoIdx = Native.DISPLAYCONFIG_PATH_MODE_IDX_INVALID;
            }
            modes = [];
            return result;
        }

        // Só os modos usados pelos caminhos escolhidos, com os índices renumerados.
        var newModes = new List<Native.DISPLAYCONFIG_MODE_INFO>();
        var remap = new Dictionary<uint, uint>();
        uint Remap(uint idx)
        {
            if (idx == Native.DISPLAYCONFIG_PATH_MODE_IDX_INVALID || idx >= all.Modes.Length) return Native.DISPLAYCONFIG_PATH_MODE_IDX_INVALID;
            if (!remap.TryGetValue(idx, out var n)) { n = (uint)newModes.Count; newModes.Add(all.Modes[idx]); remap[idx] = n; }
            return n;
        }
        for (var i = 0; i < result.Length; i++)
        {
            result[i].sourceInfo.modeInfoIdx = Remap(result[i].sourceInfo.modeInfoIdx);
            result[i].targetInfo.modeInfoIdx = Remap(result[i].targetInfo.modeInfoIdx);
        }
        modes = newModes.ToArray();
        ShiftToPrimary(result, modes, primaryId, targets, fallbackToFirst: true);
        return result;
    }

    /// <summary>Desloca as origens para que a tela principal fique em 0,0 (é assim que o Windows define a principal).</summary>
    private static bool ShiftToPrimary(Native.DISPLAYCONFIG_PATH_INFO[] paths, Native.DISPLAYCONFIG_MODE_INFO[] modes,
        string primaryId, Dictionary<(uint, int, uint), Target> targets, bool fallbackToFirst)
    {
        var primaryPath = paths.FirstOrDefault(p =>
            targets.GetValueOrDefault(Key(p.targetInfo.adapterId, p.targetInfo.id)) is { } t && Same(t.Id, primaryId)
            && p.sourceInfo.modeInfoIdx < modes.Length);
        // Principal que acabou de ligar (ainda sem modo): ancora numa tela que já estava ligada; EnsurePrimary acerta depois.
        if (primaryPath.flags == 0 && fallbackToFirst) primaryPath = paths.FirstOrDefault(p => p.sourceInfo.modeInfoIdx < modes.Length);
        if (primaryPath.flags == 0) return false;
        var origin = modes[primaryPath.sourceInfo.modeInfoIdx];
        var (dx, dy) = (origin.sourcePositionX, origin.sourcePositionY);
        if (dx == 0 && dy == 0) return false;
        for (var i = 0; i < modes.Length; i++)
        {
            if (modes[i].infoType != Native.DISPLAYCONFIG_MODE_INFO_TYPE_SOURCE) continue;
            modes[i].sourcePositionX -= dx;
            modes[i].sourcePositionY -= dy;
        }
        return true;
    }

    /// <summary>Se a tela principal não for a pedida, desloca a área de trabalho para que ela fique em 0,0.</summary>
    private void EnsurePrimary(string primaryId)
    {
        var cfg = Query(Native.QDC_ONLY_ACTIVE_PATHS);
        if (cfg is null) return;
        var targets = DescribeTargets(cfg.Paths);
        if (PrimaryId(cfg, targets) is { } p && Same(p, primaryId)) return;
        var modes = cfg.Modes.ToArray();
        if (!ShiftToPrimary(cfg.Paths, modes, primaryId, targets, fallbackToFirst: false)) return;
        var rc = Native.SetDisplayConfig((uint)cfg.Paths.Length, cfg.Paths, (uint)modes.Length, modes,
            Native.SDC_APPLY | Native.SDC_USE_SUPPLIED_DISPLAY_CONFIG | Native.SDC_ALLOW_CHANGES | Native.SDC_SAVE_TO_DATABASE);
        log.LogInformation("Tela principal -> {Id}: SetDisplayConfig = {Rc}", primaryId, rc);
    }
}
