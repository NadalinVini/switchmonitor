using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace SwitchMonitor.Agent.Tests;

/// <summary>Prova do PC e assinatura dos pedidos: o token nunca passa pela rede (docs/arquitetura.md, "Autenticação").</summary>
public class RequestAuthTests
{
    const string Id = "a1b2c3d4e5f6", Challenge = "00112233445566778899aabbccddeeff";

    sealed class FakeTime : TimeProvider
    {
        long _seconds = 1000;
        public void Advance(int seconds) => _seconds += seconds;
        public override long TimestampFrequency => 1;
        public override long GetTimestamp() => _seconds;
    }

    readonly FakeTime _time = new();
    string _token = "TokenDeTeste23456789Abcd";
    readonly RequestAuth _auth;

    public RequestAuthTests() => _auth = new RequestAuth(Id, () => _token, _time);

    static byte[] Hash(string body = "") => SHA256.HashData(Encoding.UTF8.GetBytes(body));

    /// <summary>O que o app faz: pega um nonce do PC e assina o pedido com ele.</summary>
    string Header(string method, string target, string body = "", string? token = null)
    {
        var nonce = _auth.Answer(Challenge)!.Nonce;
        return $"{nonce} {RequestAuth.Sign(token ?? _token, method, target, nonce, Hash(body))}";
    }

    [Fact]
    public void Prova_e_assinaturas_batem_com_o_contrato()
    {
        var v = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "autenticacao.json"))).RootElement;
        var token = v.GetProperty("token").GetString()!;
        var p = v.GetProperty("proof");
        Assert.Equal(p.GetProperty("mac").GetString(), RequestAuth.Prove(token, p.GetProperty("id").GetString()!,
            p.GetProperty("challenge").GetString()!, p.GetProperty("nonce").GetString()!));
        foreach (var r in v.GetProperty("requests").EnumerateArray())
            Assert.Equal(r.GetProperty("mac").GetString(), RequestAuth.Sign(token, r.GetProperty("method").GetString()!,
                r.GetProperty("target").GetString()!, r.GetProperty("nonce").GetString()!, Hash(r.GetProperty("body").GetString()!)));
    }

    [Fact]
    public void A_prova_do_PC_usa_o_desafio_de_quem_pergunta()
    {
        var a = _auth.Answer(Challenge)!;
        Assert.Equal(RequestAuth.Prove(_token, Id, Challenge, a.Nonce), a.Proof);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("curto")]
    [InlineData("tem espaço e acento aqui")]
    [InlineData("0011223344556677\n8899aabbccddeeff")]
    public void Desafio_fora_do_formato_nao_tem_prova(string? challenge) => Assert.Null(_auth.Answer(challenge));

    [Fact]
    public void Pedido_assinado_vale_uma_vez_so()
    {
        var header = Header("POST", "/power/shutdown?origin=app");
        Assert.True(_auth.Accept(header, "POST", "/power/shutdown?origin=app", Hash()));
        Assert.False(_auth.Accept(header, "POST", "/power/shutdown?origin=app", Hash()));
    }

    [Theory]
    [InlineData("GET", "/setup", "{}")]
    [InlineData("PUT", "/setup?x=1", "{}")]
    [InlineData("PUT", "/setup", "{ }")]
    public void Assinatura_nao_serve_para_outro_pedido(string method, string target, string body) =>
        Assert.False(_auth.Accept(Header("PUT", "/setup", "{}"), method, target, Hash(body)));

    [Fact]
    public void Assinatura_com_outro_token_e_recusada() =>
        Assert.False(_auth.Accept(Header("GET", "/status", token: "OutroToken"), "GET", "/status", Hash()));

    [Fact]
    public void Gerar_token_novo_derruba_o_que_foi_assinado_com_o_antigo()
    {
        var header = Header("GET", "/status");
        _token = "TokenNovo";
        Assert.False(_auth.Accept(header, "GET", "/status", Hash()));
    }

    [Fact]
    public void Nonce_vale_por_um_minuto()
    {
        string inTime = Header("GET", "/status"), late = Header("GET", "/status");
        _time.Advance(60);
        Assert.True(_auth.Accept(inTime, "GET", "/status", Hash()));
        _time.Advance(1);
        Assert.False(_auth.Accept(late, "GET", "/status", Hash()));
    }

    [Fact]
    public void Nonce_inventado_ou_de_outro_agente_e_recusado()
    {
        var foreign = new RequestAuth(Id, () => _token, _time).Answer(Challenge)!.Nonce;
        foreach (var nonce in new[] { foreign, "bm9uY2UtZGUtdGVzdGU", "" })
            Assert.False(_auth.Accept($"{nonce} {RequestAuth.Sign(_token, "GET", "/status", nonce, Hash())}", "GET", "/status", Hash()));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("so-uma-parte")]
    [InlineData("tres partes aqui")]
    public void Cabecalho_malformado_e_recusado(string? header) => Assert.False(_auth.Accept(header, "GET", "/status", Hash()));

    [Fact]
    public void A_prova_do_PC_nao_serve_como_assinatura()
    {
        var a = _auth.Answer(Challenge)!;
        Assert.False(_auth.Accept($"{a.Nonce} {a.Proof}", "GET", "/status", Hash()));
    }
}
