using System.Text.Json;

namespace SwitchMonitor.Agent;

/// <summary>Mensagem da TV. <c>Type</c> vazio = não deu para ler.</summary>
public sealed record SsapMessage(string Type, string? Id, JsonElement Payload, string? Error)
{
    public string? Text(string name) =>
        Payload.ValueKind == JsonValueKind.Object && Payload.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    /// <summary>A TV respondeu que não fez (<c>returnValue: false</c>).</summary>
    public bool Denied =>
        Payload.ValueKind == JsonValueKind.Object && Payload.TryGetProperty("returnValue", out var v) && v.ValueKind == JsonValueKind.False;
}

/// <summary>Mensagens do SSAP, o protocolo de controle das TVs LG com webOS: JSON por WebSocket. Só monta e lê; não fala com a rede.</summary>
public static class Ssap
{
    public const string RegisterId = "register_0";

    // Só o necessário. LAUNCH parece sobrar, mas sem ela a TV recusa a troca de entrada (401).
    static readonly string[] Permissions =
        ["LAUNCH", "CONTROL_POWER", "CONTROL_INPUT_TV", "READ_POWER_STATE", "READ_RUNNING_APPS", "READ_INPUT_DEVICE_LIST"];

    /// <summary>Pedido de conexão. Sem chave, a TV pergunta à pessoa se aceita.</summary>
    public static string Register(string? clientKey)
    {
        var payload = new Dictionary<string, object>
        {
            ["forcePairing"] = false,
            ["pairingType"] = "PROMPT",
            ["manifest"] = new { manifestVersion = 1, appVersion = "1.1", permissions = Permissions },
        };
        if (clientKey is not null) payload["client-key"] = clientKey;
        return JsonSerializer.Serialize(new { type = "register", id = RegisterId, payload });
    }

    public static string Request(string id, string uri, object? payload) =>
        JsonSerializer.Serialize(new { type = "request", id, uri, payload = payload ?? new { } });

    public static SsapMessage Parse(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return new("", null, default, null);
            string? Text(string name) => root.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
            return new(Text("type") ?? "", Text("id"), root.TryGetProperty("payload", out var p) ? p.Clone() : default, Text("error"));
        }
        catch (JsonException) { return new("", null, default, null); }
    }
}
