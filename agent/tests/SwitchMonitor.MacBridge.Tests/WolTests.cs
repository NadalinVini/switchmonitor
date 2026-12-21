using System.Net;

// Só a parte pura: nenhum teste manda pacote na rede.
public class WolTests
{
    static readonly byte[] Expected = { 0xAA, 0xBB, 0xCC, 0x01, 0x02, 0x0F };

    [Theory]
    [InlineData("AA-BB-CC-01-02-0F")]
    [InlineData("aa:bb:cc:01:02:0f")]
    [InlineData("aabbcc01020f")]
    [InlineData("  AABBCC01020F ")]
    public void ParseMac_aceita_os_formatos(string text) => Assert.Equal(Expected, Wol.ParseMac(text));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("AA:BB:CC:01:02")]
    [InlineData("AA:BB-CC:01:02:0F")]
    [InlineData("GG:BB:CC:01:02:0F")]
    [InlineData("aabbcc01020f00")]
    [InlineData("AA.BB.CC.01.02.0F")]
    public void ParseMac_recusa_o_que_nao_e_mac(string? text) => Assert.Null(Wol.ParseMac(text));

    [Fact]
    public void FormatMac_usa_dois_pontos_e_maiusculas() => Assert.Equal("AA:BB:CC:01:02:0F", Wol.FormatMac(Expected));

    [Fact]
    public void MagicPacket_tem_ff_e_16_copias()
    {
        var p = Wol.MagicPacket(Expected);
        Assert.Equal(102, p.Length);
        Assert.All(p.Take(6), b => Assert.Equal(0xFF, b));
        for (var r = 0; r < 16; r++) Assert.Equal(Expected, p.Skip(6 + r * 6).Take(6).ToArray());
    }

    [Fact]
    public void MagicPacket_recusa_mac_de_tamanho_errado() => Assert.Throws<ArgumentException>(() => Wol.MagicPacket(new byte[5]));

    [Theory]
    [InlineData("192.168.1.27", "255.255.255.0", "192.168.1.255")]
    [InlineData("10.0.5.9", "255.255.0.0", "10.0.255.255")]
    [InlineData("172.16.3.130", "255.255.255.128", "172.16.3.255")]
    [InlineData("172.16.3.5", "255.255.255.128", "172.16.3.127")]
    public void Broadcast_da_sub_rede(string ip, string mask, string expected) =>
        Assert.Equal(IPAddress.Parse(expected), Wol.Broadcast(IPAddress.Parse(ip), IPAddress.Parse(mask)));
}

public class PonteConfigTests
{
    [Fact]
    public void Cria_o_arquivo_com_token_aleatorio_e_mantem_na_segunda_leitura()
    {
        var dir = Path.Combine(Path.GetTempPath(), "ponte-teste-" + Guid.NewGuid().ToString("N"));
        var path = Path.Combine(dir, "ponte.json");
        try
        {
            var a = PonteConfig.LoadOrCreate(path);
            Assert.True(File.Exists(path));
            Assert.Equal(7482, a.Port);
            Assert.Equal(48, a.Token.Length);
            var b = PonteConfig.LoadOrCreate(path);
            Assert.Equal(a.Token, b.Token);
            Assert.True(b.TokenMatches(a.Token));
            Assert.False(b.TokenMatches("errado"));
            Assert.False(b.TokenMatches(null));
        }
        finally { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
    }
}
