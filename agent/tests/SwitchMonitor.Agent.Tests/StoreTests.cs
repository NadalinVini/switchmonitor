using System.Text.Json;

namespace SwitchMonitor.Agent.Tests;

public class StoreTests : IDisposable
{
    readonly string _dir = Directory.CreateTempSubdirectory("sm-store-").FullName;
    public void Dispose() => Directory.Delete(_dir, recursive: true);

    SetupStore NewStore() => new(_dir, NullLogger<SetupStore>.Instance);
    static Setup First() => Fixtures.UserSetup() with { Revision = 0 };

    [Fact]
    public void StartsWithoutSetup()
    {
        var st = NewStore();
        Assert.False(st.Exists);
        Assert.Null(st.Current);
    }

    [Fact]
    public void Save_IncrementsRevisionAndPersists()
    {
        Assert.Equal(1, NewStore().Save(First(), expectedRevision: 0).Revision);
        var reloaded = NewStore();
        Assert.True(reloaded.Exists);
        Assert.Equal(1, reloaded.Current!.Revision);
        Assert.Equal(5, reloaded.Current.Modes.Count);
    }

    [Fact]
    public void Save_RejectsStaleRevision()
    {
        var st = NewStore();
        st.Save(First(), 0);
        var ex = Assert.Throws<SetupConflictException>(() => st.Save(First(), expectedRevision: 0));
        Assert.Equal(1, ex.Current!.Revision);
    }

    [Fact]
    public void Save_OnEmptyStoreWithStaleRevision_ConflictsWithoutSetup()
    {
        var st = NewStore();
        var ex = Assert.Throws<SetupConflictException>(() => st.Save(First(), expectedRevision: 5));
        Assert.Null(ex.Current);
        Assert.False(st.Exists);
        Assert.False(File.Exists(Path.Combine(_dir, "setup.json")));
    }

    [Fact]
    public void Changed_FiresAfterEachSaveOnly()
    {
        var st = NewStore();
        var seen = new List<int>();
        st.Changed += s => seen.Add(s!.Revision);
        st.Save(First(), 0);
        st.Update(s => s);
        st.Update(s => s with { Modes = s.Modes.Take(1).ToList() });
        Assert.Throws<SetupConflictException>(() => st.Save(First(), 0));
        Assert.Equal([1, 2], seen);
    }

    [Fact]
    public void Update_SavesOnlyWhenChanged()
    {
        var st = NewStore();
        st.Save(First(), 0);
        st.Update(s => s);
        Assert.Equal(1, st.Current!.Revision);
        st.Update(s => s with { Modes = s.Modes.Take(1).ToList() });
        Assert.Equal(2, st.Current!.Revision);
        Assert.Equal(2, NewStore().Current!.Revision);
    }

    [Fact]
    public void Load_FallsBackToTheBackupWhenTheFileIsCorrupt()   // desligamento no meio da gravação
    {
        var st = NewStore();
        st.Save(First(), 0);          // revisão 1
        st.Save(st.Current!, 1);      // revisão 2; o .bak fica com a 1
        File.WriteAllText(Path.Combine(_dir, "setup.json"), "{ quebrado");
        Assert.Equal(1, NewStore().Current!.Revision);
        Assert.Equal(1, NewStore().Current!.Revision);   // o setup.json voltou: o próximo início não começa vazio
        Assert.Single(Directory.GetFiles(_dir, "setup.json.bad-*"));
    }

    [Fact]
    public void Load_SetsAsideAnUnreadableFileAndStartsEmpty()
    {
        File.WriteAllText(Path.Combine(_dir, "setup.json"), "{ quebrado");
        Assert.False(NewStore().Exists);
        Assert.Single(Directory.GetFiles(_dir, "setup.json.bad-*"));
    }

    [Fact]
    public void Load_PutsACompleteTmpBackWhenTheFileIsMissing()   // desligamento entre as duas trocas de nome do File.Replace
    {
        var path = Path.Combine(_dir, "setup.json");
        var st = NewStore();
        st.Save(First(), 0);          // revisão 1
        st.Save(st.Current!, 1);      // revisão 2; o .bak fica com a 1
        File.WriteAllText(path + ".tmp", JsonSerializer.Serialize(st.Current! with { Revision = 3 }, JsonFile.Options));
        File.Move(path, path + ".bak", overwrite: true);   // a gravação da revisão 3 parou: o setup.json já virou .bak

        var loaded = NewStore();
        Assert.True(loaded.Exists);
        Assert.Equal(3, loaded.Current!.Revision);
        Assert.True(File.Exists(path));
        Assert.False(File.Exists(path + ".tmp"));
        Assert.Equal(3, NewStore().Current!.Revision);   // o próximo início lê o setup.json
    }

    [Fact]
    public void Load_IgnoresAnUnreadableTmpWhenTheFileIsMissing()
    {
        File.WriteAllBytes(Path.Combine(_dir, "setup.json.tmp"), new byte[256]);   // zerado: os dados não chegaram ao disco
        var st = NewStore();
        Assert.False(st.Exists);
        Assert.Null(st.Current);
        Assert.False(File.Exists(Path.Combine(_dir, "setup.json")));
    }

    [Fact]
    public void Load_IgnoresALeftoverTmpWhenTheFileExists()
    {
        NewStore().Save(First(), 0);   // revisão 1
        File.WriteAllText(Path.Combine(_dir, "setup.json.tmp"),
            JsonSerializer.Serialize(First() with { Revision = 9, Modes = [] }, JsonFile.Options));
        var st = NewStore();
        Assert.Equal(1, st.Current!.Revision);
        Assert.Equal(5, st.Current.Modes.Count);
    }

    [Fact]
    public void History_Keeps50NewestFirst()
    {
        var h = new HistoryStore(_dir, NullLogger<HistoryStore>.Instance);
        for (var i = 0; i < 55; i++) h.Add(new ModeRunResult(DateTimeOffset.UtcNow, "app", $"m{i}", $"m{i}", true, false, null, []));
        var list = new HistoryStore(_dir, NullLogger<HistoryStore>.Instance).List();
        Assert.Equal(50, list.Count);
        Assert.Equal("m54", list[0].ModeId);
    }
}
