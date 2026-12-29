using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace SwitchMonitor.Agent.Tests;

/// <summary>As regras de acesso num servidor de verdade, só em 127.0.0.1, sem monitores nem arquivos do usuário.</summary>
public sealed class AgentHttpAuthTests : IAsyncLifetime
{
    const string Challenge = "00112233445566778899aabbccddeeff";
    readonly AgentConfig _config = new() { Id = "a1b2c3d4e5f6", Name = "PC da sala", Token = "TokenDeTeste23456789Abcd" };
    WebApplication _app = null!;
    HttpClient _http = null!;

    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        AgentAccess.AddServices(builder);
        _app = builder.Build();
        _app.Urls.Add("http://127.0.0.1:0");
        AgentAccess.Use(_app, _config);
        _app.MapPost("/echo", async (HttpRequest r) => await new StreamReader(r.Body).ReadToEndAsync());
        await _app.StartAsync();
        _http = new HttpClient { BaseAddress = new Uri(_app.Urls.First()) };
    }

    public async Task DisposeAsync()
    {
        _http.Dispose();
        await _app.DisposeAsync();
    }

    async Task<JsonElement> GetJson(string path) => JsonDocument.Parse(await _http.GetStringAsync(path)).RootElement;

    async Task<HttpRequestMessage> Signed(HttpMethod method, string target, string body = "")
    {
        var nonce = (await GetJson($"/health?c={Challenge}")).GetProperty("nonce").GetString()!;
        var mac = RequestAuth.Sign(_config.Token, method.Method, target, nonce, SHA256.HashData(Encoding.UTF8.GetBytes(body)));
        var m = new HttpRequestMessage(method, target);
        if (body.Length > 0) m.Content = new StringContent(body, Encoding.UTF8, "application/json");
        m.Headers.Add("X-Switch-Auth", $"{nonce} {mac}");
        return m;
    }

    [Fact]
    public async Task Health_sem_token_nao_conta_nada_do_ambiente()
    {
        var fields = (await GetJson("/health")).EnumerateObject().Select(p => p.Name).Order();
        Assert.Equal(["api", "id", "os", "version"], fields);
    }

    [Fact]
    public async Task Health_com_desafio_prova_que_e_o_PC()
    {
        var h = await GetJson($"/health?c={Challenge}");
        Assert.Equal(RequestAuth.Prove(_config.Token, _config.Id, Challenge, h.GetProperty("nonce").GetString()!), h.GetProperty("proof").GetString());
    }

    [Fact]
    public async Task Nome_IP_e_MAC_so_com_autorizacao()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await _http.GetAsync("/info")).StatusCode);
        var r = await _http.SendAsync(await Signed(HttpMethod.Get, "/info"));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        var info = JsonDocument.Parse(await r.Content.ReadAsStringAsync()).RootElement;
        Assert.Equal("PC da sala", info.GetProperty("name").GetString());
        foreach (var field in new[] { "id", "os", "hostname", "address", "mac", "version", "api" }) Assert.True(info.TryGetProperty(field, out _), field);
    }

    [Fact]
    public async Task Pedido_assinado_chega_inteiro_a_rota()
    {
        var r = await _http.SendAsync(await Signed(HttpMethod.Post, "/echo?origin=app%20x", "{\"nome\":\"Reunião\"}"));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal("{\"nome\":\"Reunião\"}", await r.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Pedido_assinado_e_alterado_no_caminho_e_recusado()
    {
        var m = await Signed(HttpMethod.Post, "/echo", "{\"a\":1}");
        m.Content = new StringContent("{\"a\":2}", Encoding.UTF8, "application/json");
        Assert.Equal(HttpStatusCode.Unauthorized, (await _http.SendAsync(m)).StatusCode);
    }

    [Fact]
    public async Task Assinatura_errada_nao_e_salva_pelo_token_no_mesmo_pedido()
    {
        var m = await Signed(HttpMethod.Get, "/status");
        m.RequestUri = new Uri("/info", UriKind.Relative);
        m.Headers.Add("X-Switch-Token", _config.Token);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _http.SendAsync(m)).StatusCode);
    }

    /// <summary>O comando, os Atalhos do iPhone e a caixa da sala não assinam: continuam com o token.</summary>
    [Theory]
    [InlineData("TokenDeTeste23456789Abcd", HttpStatusCode.OK)]
    [InlineData("errado", HttpStatusCode.Unauthorized)]
    [InlineData("", HttpStatusCode.Unauthorized)]
    public async Task Token_no_cabecalho_continua_valendo(string token, HttpStatusCode expected)
    {
        var m = new HttpRequestMessage(HttpMethod.Get, "/info");
        m.Headers.TryAddWithoutValidation("X-Switch-Token", token);
        Assert.Equal(expected, (await _http.SendAsync(m)).StatusCode);
    }

    [Fact]
    public async Task Corpo_gigante_e_recusado()
    {
        var m = new HttpRequestMessage(HttpMethod.Post, "/echo") { Content = new ByteArrayContent(new byte[2 * 1024 * 1024]) };
        m.Headers.Add("X-Switch-Token", _config.Token);
        // O servidor pode responder 413 ou fechar a conexão no meio do envio.
        try { Assert.Equal(HttpStatusCode.RequestEntityTooLarge, (await _http.SendAsync(m)).StatusCode); }
        catch (HttpRequestException) { }
    }

    /// <summary>Um site qualquer aberto no PC não pode ler a resposta do agente; a versão web do app, em localhost, pode.</summary>
    [Theory]
    [InlineData("https://site-qualquer.example", false)]
    [InlineData("http://localhost.site-qualquer.example", false)]
    [InlineData("null", false)]
    [InlineData("http://localhost:8081", true)]
    [InlineData("http://127.0.0.1:8081", true)]
    public async Task So_a_versao_web_em_localhost_le_as_respostas(string origin, bool allowed)
    {
        foreach (var method in new[] { HttpMethod.Get, HttpMethod.Options })
        {
            var m = new HttpRequestMessage(method, "/health");
            m.Headers.Add("Origin", origin);
            if (method == HttpMethod.Options) m.Headers.Add("Access-Control-Request-Method", "GET");
            var r = await _http.SendAsync(m);
            Assert.Equal(allowed ? [origin] : [], r.Headers.TryGetValues("Access-Control-Allow-Origin", out var v) ? v : []);
        }
    }
}
