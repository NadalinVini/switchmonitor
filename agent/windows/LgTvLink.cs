using System.Net.WebSockets;
using System.Text;

namespace SwitchMonitor.Agent;

/// <summary>A TV não fez o que foi pedido, ou parou de responder no meio.</summary>
public class TvException(string message) : Exception(message);

/// <summary>A pessoa recusou a conexão na TV, ou a TV não aceita mais a chave guardada.</summary>
public sealed class TvRefusedException(string message) : TvException(message);

public interface ITvLink
{
    /// <summary>
    /// Conecta e se identifica. <c>clientKey</c> null = conexão nova, e o prazo tem de dar para a pessoa aceitar na TV.
    /// null = não conectou no prazo: TV fora da rede ou desligada (com o início rápido, ela aceita a conexão e fica muda).
    /// Lança <see cref="TvRefusedException"/> se a TV recusou.
    /// </summary>
    Task<ITvSession?> ConnectAsync(string address, string? clientKey, TimeSpan timeout);
}

public interface ITvSession : IAsyncDisposable
{
    string ClientKey { get; }
    /// <summary>null = a TV não tem essa consulta.</summary>
    Task<string?> PowerStateAsync();
    /// <summary>null = não deu para saber.</summary>
    Task<string?> ForegroundAppAsync();
    Task SetInputAsync(int hdmi);
    Task TurnOffAsync();
}

/// <summary>Fala com a TV pela porta segura (3001) ou, nas mais antigas, pela 3000. Não registra nada em log: as mensagens levam a chave.</summary>
public sealed class LgTvLink(int securePort = 3001, int plainPort = 3000, TimeSpan? requestTimeout = null) : ITvLink
{
    readonly TimeSpan _requestTimeout = requestTimeout ?? TimeSpan.FromSeconds(3);

    public async Task<ITvSession?> ConnectAsync(string address, string? clientKey, TimeSpan timeout)
    {
        using var cts = new CancellationTokenSource(timeout);
        var ws = await OpenAsync(new Uri($"wss://{address}:{securePort}"), cts.Token)
            ?? await OpenAsync(new Uri($"ws://{address}:{plainPort}"), cts.Token);
        if (ws is null) return null;
        var keep = false;
        try
        {
            await SendAsync(ws, Ssap.Register(clientKey), cts.Token);
            while (true)
            {
                var m = await ReceiveAsync(ws, cts.Token);
                if (m is null) return null;
                if (m.Type == "error") throw new TvRefusedException(m.Error ?? "A TV recusou a conexão.");
                if (m.Type == "registered" && m.Text("client-key") is { } key)
                {
                    keep = true;
                    return new Session(ws, key, _requestTimeout);
                }
                // Com chave, a TV só pergunta de novo se não a reconhece mais. Um modo não pode ficar esperando a pessoa aceitar.
                if (clientKey is not null && m.Text("pairingType") is not null) throw new TvRefusedException("A TV não reconhece mais a chave.");
            }
        }
        catch (Exception e) when (e is OperationCanceledException or WebSocketException) { return null; }
        finally { if (!keep) ws.Dispose(); }
    }

    static async Task<ClientWebSocket?> OpenAsync(Uri uri, CancellationToken ct)
    {
        var ws = new ClientWebSocket();
        // A TV usa um certificado próprio, que nenhuma autoridade assina. Vale só para esta conexão.
        ws.Options.RemoteCertificateValidationCallback = (_, _, _, _) => true;
        try
        {
            await ws.ConnectAsync(uri, ct);
            return ws;
        }
        catch (Exception e) when (e is WebSocketException or OperationCanceledException)
        {
            ws.Dispose();
            return null;
        }
    }

    static Task SendAsync(ClientWebSocket ws, string text, CancellationToken ct) =>
        ws.SendAsync(Encoding.UTF8.GetBytes(text), WebSocketMessageType.Text, endOfMessage: true, ct);

    /// <summary>null = a TV fechou a conexão.</summary>
    static async Task<SsapMessage?> ReceiveAsync(ClientWebSocket ws, CancellationToken ct)
    {
        var buffer = new byte[8192];
        using var text = new MemoryStream();
        while (true)
        {
            var r = await ws.ReceiveAsync(buffer, ct);
            if (r.MessageType == WebSocketMessageType.Close) return null;
            text.Write(buffer, 0, r.Count);
            if (r.EndOfMessage) return Ssap.Parse(Encoding.UTF8.GetString(text.GetBuffer(), 0, (int)text.Length));
        }
    }

    sealed class Session(ClientWebSocket ws, string clientKey, TimeSpan timeout) : ITvSession
    {
        int _lastId;

        public string ClientKey => clientKey;

        public async Task<string?> PowerStateAsync()
        {
            var m = await AskAsync("ssap://com.webos.service.tvpower/power/getPowerState");
            return m.Error is null ? m.Text("state") : null;
        }

        public async Task<string?> ForegroundAppAsync()
        {
            try { return (await AskAsync("ssap://com.webos.applicationManager/getForegroundAppInfo")).Text("appId"); }
            catch (TvException) { return null; }
        }

        public Task SetInputAsync(int hdmi) => DoAsync("ssap://tv/switchInput", new { inputId = $"HDMI_{hdmi}" });

        public Task TurnOffAsync() => DoAsync("ssap://system/turnOff");

        async Task DoAsync(string uri, object? payload = null)
        {
            var m = await AskAsync(uri, payload);
            if (m.Error is not null || m.Denied) throw new TvException($"A TV recusou o comando ({m.Error ?? "sem motivo"}).");
        }

        async Task<SsapMessage> AskAsync(string uri, object? payload = null)
        {
            var id = (++_lastId).ToString();
            using var cts = new CancellationTokenSource(timeout);
            try
            {
                await SendAsync(ws, Ssap.Request(id, uri, payload), cts.Token);
                while (await ReceiveAsync(ws, cts.Token) is { } m)
                    if (m.Id == id) return m;
            }
            catch (Exception e) when (e is OperationCanceledException or WebSocketException) { }
            throw new TvException("A TV parou de responder.");
        }

        public ValueTask DisposeAsync()
        {
            ws.Dispose();
            return ValueTask.CompletedTask;
        }
    }
}
