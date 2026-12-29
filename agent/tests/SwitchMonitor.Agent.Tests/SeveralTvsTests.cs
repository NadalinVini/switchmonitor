namespace SwitchMonitor.Agent.Tests;

/// <summary>Mais de uma TV no mesmo PC (v0.12.0). Com uma só, nada muda: ver TvServiceTests.</summary>
public sealed class SeveralTvsTests : IDisposable
{
    const string Room = "uuid:tv-sala", Bed = "uuid:tv-quarto";
    static readonly SavedTv RoomTv = new(Room, "TV da sala", "192.168.1.20", ["AA:BB:CC:DD:EE:01"], "CHAVE-1", 1, null, "TELA-SALA");
    static readonly SavedTv BedTv = new(Bed, "TV do quarto", "192.168.1.30", ["AA:BB:CC:DD:EE:02"], "CHAVE-2", 2, null, "TELA-QUARTO");

    readonly string _dir = Directory.CreateTempSubdirectory("sm-tvs-").FullName;
    readonly FakeTv _room = new() { Address = "192.168.1.20", App = "com.webos.app.hdmi1" }, _bed = new() { Address = "192.168.1.30", App = "com.webos.app.hdmi2" };
    readonly TvStore _store;
    readonly TvService _service;

    sealed class ByAddress(params FakeTv[] tvs) : ITvLink
    {
        public Task<ITvSession?> ConnectAsync(string address, string? clientKey, TimeSpan timeout) =>
            tvs.FirstOrDefault(t => t.Address == address)?.ConnectAsync(address, clientKey, timeout) ?? Task.FromResult<ITvSession?>(null);
    }

    public SeveralTvsTests()
    {
        _store = NewStore();
        _room.Displays = [new("TELA-SALA", "LG TV", "GSM", "HDMI", true, false, 1), new("TELA-QUARTO", "LG TV", "GSM", "HDMI", true, false, 2)];
        _service = new TvService(_store, _room, new ByAddress(_room, _bed), _room, _room, _room, NullLogger<TvService>.Instance);
    }
    public void Dispose() => Directory.Delete(_dir, recursive: true);
    TvStore NewStore() => new(_dir, NullLogger<TvStore>.Instance);
    void SaveBoth() { _store.Save(RoomTv); _store.Save(BedTv); }

    [Fact]
    public void As_duas_ficam_guardadas_na_ordem()
    {
        SaveBoth();
        Assert.Equal([Room, Bed], NewStore().All.Select(t => t.Id));
        Assert.Equal(Room, NewStore().Current!.Id);
    }

    [Fact]
    public void Quem_ja_tinha_uma_TV_continua_com_o_mesmo_arquivo()
    {
        _store.Save(RoomTv);
        Assert.False(File.Exists(Path.Combine(_dir, "tvs.json")));
        Assert.Contains("\"clientKey\"", File.ReadAllText(Path.Combine(_dir, "tv.json")));
        _store.Save(BedTv);
        Assert.DoesNotContain("CHAVE-2", File.ReadAllText(Path.Combine(_dir, "tv.json")));   // um agente antigo ainda lê a primeira
    }

    [Fact]
    public void Esquecer_a_primeira_promove_a_segunda()
    {
        SaveBoth();
        _service.Forget(Room);
        Assert.Equal([Bed], NewStore().All.Select(t => t.Id));
        _service.Forget(Bed);
        Assert.Empty(NewStore().All);
        Assert.Empty(Directory.GetFiles(_dir));
    }

    [Fact]
    public void Tvs_json_estragado_nao_perde_a_primeira()
    {
        SaveBoth();
        File.WriteAllText(Path.Combine(_dir, "tvs.json"), "{ lixo");
        Assert.Equal([Room], NewStore().All.Select(t => t.Id));
    }

    [Fact]
    public async Task Cada_comando_vai_so_para_a_TV_pedida()
    {
        SaveBoth();
        var r = await _service.RunAsync(TvAction.Off, Bed);
        Assert.Equal((StepStatus.Ok, "TELA-QUARTO", "TV do quarto"), (r.Status, r.DisplayId, r.Name));
        Assert.Equal(["off"], _bed.Calls);
        Assert.Empty(_room.Calls);
    }

    [Fact]
    public async Task Sem_dizer_qual_vale_a_primeira()
    {
        SaveBoth();
        await _service.RunAsync(TvAction.Off);
        Assert.Equal(["off"], _room.Calls);
        Assert.Empty(_bed.Calls);
    }

    [Fact]
    public async Task TV_que_nao_esta_conectada_falha_com_explicacao() =>
        Assert.Equal(StepStatus.Fail, (await _service.RunAsync(TvAction.On, "uuid:outra")).Status);

    [Fact]
    public async Task A_segunda_TV_fica_com_a_tela_que_sobrou()
    {
        _store.Save(RoomTv);
        _store.Save(BedTv with { DisplayId = null, DetectedInput = null });
        var tvs = await _service.ListAsync();
        Assert.Equal([1, 2], tvs.Select(t => t.Input!.Value));
        Assert.Equal(["TELA-SALA", "TELA-QUARTO"], _store.All.Select(t => t.DisplayId));
    }

    [Fact]
    public async Task Duas_novas_ao_mesmo_tempo_nao_adivinha()
    {
        _store.Save(RoomTv with { DisplayId = null, DetectedInput = null });
        _store.Save(BedTv with { DisplayId = null, DetectedInput = null });
        Assert.All(await _service.ListAsync(), t => Assert.Null(t.Input));
    }

    /// <summary>A TV desligada pode sumir da lista do Windows: a que aparece não é necessariamente a primeira.</summary>
    [Fact]
    public async Task Duas_novas_e_so_uma_visivel_tambem_nao_adivinha()
    {
        _store.Save(RoomTv with { DisplayId = null, DetectedInput = null });
        _store.Save(BedTv with { DisplayId = null, DetectedInput = null });
        _room.Displays = [new("TELA-QUARTO", "LG TV", "GSM", "HDMI", true, false, 2)];
        Assert.All(await _service.ListAsync(), t => Assert.Null(t.Input));
        Assert.All(_store.All, t => Assert.Null(t.DisplayId));
    }

    /// <summary>"tv" quer dizer "a primeira TV": sem isto, o modo passaria a ligar a TV do quarto.</summary>
    [Fact]
    public void Esquecer_a_primeira_nao_faz_os_modos_dela_mexerem_na_outra()
    {
        SaveBoth();
        var setups = new SetupStore(_dir, NullLogger<SetupStore>.Instance);
        var mode = new Mode("jogar", "Jogar", Fixtures.Pc, [], null, null, null, Tv: TvAction.On);
        setups.Save(Fixtures.UserSetup() with { Revision = 0, Modes = [mode] }, 0);
        _service.Forget(Room, setups);
        var after = setups.Current!.Modes.Single();
        Assert.Null(after.Tv);
        Assert.Equal(TvAction.On, after.Tvs![Room]);
    }

    [Fact]
    public void Esquecer_a_unica_ou_a_segunda_nao_mexe_nos_modos()
    {
        var setups = new SetupStore(_dir, NullLogger<SetupStore>.Instance);
        var mode = new Mode("jogar", "Jogar", Fixtures.Pc, [], null, null, null, Tv: TvAction.On);
        var saved = setups.Save(Fixtures.UserSetup() with { Revision = 0, Modes = [mode] }, 0);
        SaveBoth();
        _service.Forget(Bed, setups);
        _service.Forget(Room, setups);
        Assert.Equal(saved.Revision, setups.Current!.Revision);
        Assert.Equal(TvAction.On, setups.Current.Modes.Single().Tv);
    }

    [Fact]
    public void Escolher_a_entrada_muda_so_uma()
    {
        SaveBoth();
        Assert.Equal(4, _service.SetInput(4, Bed)!.Input);
        Assert.Equal([1, 4], _store.All.Select(t => t.Input!.Value));
    }

    // ---- nos modos ----

    static Mode WithTvs(params (string Id, string Action)[] tvs) =>
        new("m", "Duas", Fixtures.Pc, [], null, null, null, Tvs: tvs.ToDictionary(t => t.Id, t => t.Action));

    async Task<(ModeRunResult Result, FakeHardware Hw)> Run(Mode mode, FakeHardware? hw = null)
    {
        hw ??= new FakeHardware();
        var setup = new SetupStore(_dir, NullLogger<SetupStore>.Instance);
        setup.Save(Fixtures.UserSetup() with { Revision = 0 }, 0);
        var runner = new ModeRunner(setup, new HistoryStore(_dir, NullLogger<HistoryStore>.Instance), hw, Fixtures.Pc, NullLogger<ModeRunner>.Instance);
        return (await runner.ApplyAsync(mode, "app"), hw);
    }

    [Fact]
    public async Task Modo_liga_uma_no_comeco_e_desliga_a_outra_no_fim()
    {
        var (r, hw) = await Run(WithTvs((Bed, TvAction.Off), (Room, TvAction.On)) with { Steam = BigPictureAction.Open });
        Assert.Equal([$"tv:on:{Room}", "steam:open", $"tv:off:{Bed}"], hw.Calls);
        Assert.Equal(["tv", "steam", "tv"], r.Steps.Select(s => s.Kind));
    }

    [Fact]
    public async Task Com_duas_o_passo_diz_qual_TV()
    {
        var hw = new FakeHardware { TvReply = new(StepStatus.Ok, null, null, "TV do quarto") };
        var (r, _) = await Run(WithTvs((Room, TvAction.Off), (Bed, TvAction.Off)), hw);
        Assert.All(r.Steps, s => Assert.Equal("TV do quarto", s.Label));
    }

    [Fact]
    public void O_cadastro_aceita_e_confere_as_acoes_por_TV()
    {
        var s = Fixtures.UserSetup();
        Setup With(Mode m) => s with { Modes = [m] };
        var ok = SetupRules.Validate(With(WithTvs((Room, TvAction.On))), Fixtures.Pc);
        Assert.Null(ok.Error);
        Assert.Equal(TvAction.On, ok.Setup!.Modes[0].Tvs![Room]);
        Assert.Contains("ação da TV", SetupRules.Validate(With(WithTvs((Room, "explodir"))), Fixtures.Pc).Error);
        Assert.Contains("não muda nada", SetupRules.Validate(With(WithTvs()), Fixtures.Pc).Error);
    }
}
