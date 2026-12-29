using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace SwitchMonitor.Agent.Tests;

/// <summary>A conversa de verdade, por WebSocket, com uma TV de mentira em 127.0.0.1.</summary>
public sealed class LgTvLinkTests : IAsyncLifetime
{
    static readonly TimeSpan Long = TimeSpan.FromSeconds(10);
    readonly List<string> _received = [];
    /// <summary>Resposta da TV a cada mensagem; null = fica muda.</summary>
    Func<SsapMessage, string?> _reply = _ => null;
    WebApplication _app = null!;
    TcpListener _noTls = null!;
    LgTvLink _link = null!;

    public async Task InitializeAsync()
    {
        var b = WebApplication.CreateBuilder();
        b.Logging.ClearProviders();
        b.WebHost.UseUrls("http://127.0.0.1:0");
        _app = b.Build();
        _app.UseWebSockets();
        _app.Run(async ctx =>
        {
            using var ws = await ctx.WebSockets.AcceptWebSocketAsync();
            var buffer = new byte[16384];
            try
            {
                while (true)
                {
                    var r = await ws.ReceiveAsync(buffer, ctx.RequestAborted);
                    if (r.MessageType == WebSocketMessageType.Close) return;
                    var text = Encoding.UTF8.GetString(buffer, 0, r.Count);
                    lock (_received) _received.Add(text);
                    if (_reply(Ssap.Parse(text)) is { } answer)
                        await ws.SendAsync(Encoding.UTF8.GetBytes(answer), WebSocketMessageType.Text, true, ctx.RequestAborted);
                }
            }
            catch (Exception e) when (e is WebSocketException or OperationCanceledException) { }
        });
        await _app.StartAsync();
        // Porta segura que atende e desliga na hora: cai para a porta antiga sem esperar.
        _noTls = new TcpListener(IPAddress.Loopback, 0);
        _noTls.Start();
        _ = Task.Run(async () => { try { while (true) (await _noTls.AcceptTcpClientAsync()).Dispose(); } catch (Exception e) when (e is SocketException or ObjectDisposedException) { } });
        _link = new LgTvLink(((IPEndPoint)_noTls.LocalEndpoint).Port, new Uri(_app.Urls.First()).Port, TimeSpan.FromMilliseconds(500), promptTimeout: TimeSpan.FromMilliseconds(500));
    }

    public async Task DisposeAsync()
    {
        _noTls.Stop();
        using var stop = new CancellationTokenSource(100);
        await _app.StopAsync(stop.Token);
        await _app.DisposeAsync();
    }

    static string Registered => """{"type":"registered","id":"register_0","payload":{"client-key":"CHAVE"}}""";
    static string Prompt => """{"type":"response","id":"register_0","payload":{"pairingType":"PROMPT","returnValue":true}}""";
    static string Answer(SsapMessage m, string payload) => $$"""{"type":"response","id":"{{m.Id}}","payload":{{payload}}}""";

    [Fact]
    public async Task Connect_ThenSwitchesInputAndReadsState()
    {
        _reply = m => m.Type == "register" ? Registered : Answer(m, """{"returnValue":true,"state":"Active","appId":"com.webos.app.hdmi2"}""");
        await using var tv = await _link.ConnectAsync("127.0.0.1", "CHAVE", Long);
        Assert.Equal("CHAVE", tv!.ClientKey);
        await tv.SetInputAsync(2);
        Assert.Equal("Active", await tv.PowerStateAsync());
        Assert.Equal("com.webos.app.hdmi2", await tv.ForegroundAppAsync());
        Assert.Contains(_received, t => t.Contains("ssap://tv/switchInput") && t.Contains("HDMI_2"));
    }

    [Theory]
    [InlineData("""{"state":"Active","processing":"Prepare Active Standby","returnValue":true}""", false)]   // apagando: ainda diz Active
    [InlineData("""{"state":"Active","processing":"Request Power Off","returnValue":true}""", false)]
    [InlineData("""{"state":"Active","processing":"Request Suspend","returnValue":true}""", false)]
    [InlineData("""{"state":"Suspend","processing":"Screen On","returnValue":true}""", false)]   // acordando: ainda não chegou
    [InlineData("""{"state":"Active","processing":"Screen On","returnValue":true}""", true)]
    public async Task PowerState_WhileChanging(string payload, bool awake)
    {
        _reply = m => m.Type == "register" ? Registered : Answer(m, payload);
        await using var tv = await _link.ConnectAsync("127.0.0.1", "CHAVE", Long);
        Assert.Equal(awake, TvRules.IsAwake(await tv!.PowerStateAsync()));
    }

    [Fact]
    public async Task Connect_SilentTv_GivesUpInTime()   // é assim que a TV se comporta desligada, com o início rápido
    {
        var sw = Stopwatch.StartNew();
        Assert.Null(await _link.ConnectAsync("127.0.0.1", "CHAVE", TimeSpan.FromSeconds(1)));
        Assert.InRange(sw.Elapsed.TotalSeconds, 0.5, 3);
        Assert.Single(_received);   // conectou e mandou o registro; quem ficou muda foi a TV
    }

    [Fact]
    public async Task Connect_PersonRefuses_Throws()
    {
        _reply = _ => """{"type":"error","id":"register_0","error":"403 User denied access"}""";
        await Assert.ThrowsAsync<TvRefusedException>(() => _link.ConnectAsync("127.0.0.1", null, Long));
    }

    [Fact]
    public async Task Pair_SilentTv_DoesNotWaitForThePerson()   // desligada: o pedido nem aparece
    {
        var sw = Stopwatch.StartNew();
        Assert.Null(await _link.ConnectAsync("127.0.0.1", null, Long));
        Assert.InRange(sw.Elapsed.TotalSeconds, 0.3, 3);
    }

    [Fact]
    public async Task Pair_NobodyAnswersThePrompt_Throws()
    {
        _reply = _ => Prompt;
        await Assert.ThrowsAsync<TvUnansweredException>(() => _link.ConnectAsync("127.0.0.1", null, TimeSpan.FromSeconds(1)));
    }

    [Theory]
    [InlineData("403 forbidden", true)]
    [InlineData("401 unauthorized", true)]
    [InlineData("500 internal error", false)]   // a TV ainda está subindo: não é motivo para esquecer a chave
    public async Task Connect_ErrorWithKey_OnlyAccessErrorsAreRefusals(string error, bool refused)
    {
        _reply = _ => $$"""{"type":"error","id":"register_0","error":"{{error}}"}""";
        if (refused) await Assert.ThrowsAsync<TvRefusedException>(() => _link.ConnectAsync("127.0.0.1", "CHAVE", Long));
        else Assert.Null(await _link.ConnectAsync("127.0.0.1", "CHAVE", Long));
    }

    [Fact]
    public async Task Connect_OldKeyNoLongerValid_ThrowsInsteadOfPrompting()   // a TV pede para aceitar de novo
    {
        _reply = _ => Prompt;
        await Assert.ThrowsAsync<TvRefusedException>(() => _link.ConnectAsync("127.0.0.1", "ANTIGA", Long));
    }

    [Fact]
    public async Task Requests_ErrorsAndSilence()
    {
        _reply = m => m.Type == "register" ? Registered
            : _received[^1].Contains("switchInput") ? $$"""{"type":"error","id":"{{m.Id}}","error":"401 insufficient permissions"}"""
            : _received[^1].Contains("getPowerState") ? $$"""{"type":"error","id":"{{m.Id}}","error":"404 no such service"}"""
            : null;
        await using var tv = await _link.ConnectAsync("127.0.0.1", "CHAVE", Long);
        Assert.Contains("401", (await Assert.ThrowsAsync<TvException>(() => tv!.SetInputAsync(2))).Message);
        Assert.Null(await tv!.PowerStateAsync());
        Assert.Null(await tv.ForegroundAppAsync());                         // muda: não dá para saber
        await Assert.ThrowsAsync<TvException>(() => tv.TurnOffAsync());     // muda: não dá para dizer que desligou
    }
}
