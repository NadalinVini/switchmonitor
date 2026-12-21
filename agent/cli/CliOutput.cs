using System.Text.Json;

namespace SwitchMonitor.Cli;

/// <summary>Texto do comando a partir do JSON do agente (/modes, /modes/{chave}/apply, /status).</summary>
public static class CliOutput
{
    public const string Unexpected = "O SwitchMonitor respondeu algo inesperado.";

    /// <summary>O texto do "error" da recusa; sem ele (ou se não for texto), a mensagem genérica.</summary>
    public static string RefusedMessage(JsonElement body) =>
        body.ValueKind == JsonValueKind.Object && Str(body, "error") is { Length: > 0 } e ? e : "O SwitchMonitor recusou o pedido.";

    public static string Modes(JsonElement modes)
    {
        var lines = modes.EnumerateArray()
            .Select(m => $"{(Bool(m, "active") ? "* " : "  ")}{Str(m, "name")} ({Str(m, "id")}) — {Str(m, "computerName") ?? Str(m, "computerId")}")
            .ToList();
        return lines.Count == 0 ? "Nenhum modo cadastrado. Abra o app no celular uma vez." : string.Join("\n", lines);
    }

    /// <summary>Código 0 se tudo deu certo; 1 se o modo voltou com falha ou com o PC bloqueado.</summary>
    public static (string Text, int Code) Run(JsonElement result)
    {
        var name = Str(result, "modeName") ?? Str(result, "modeId") ?? "Modo";
        if (Bool(result, "locked")) return ($"{name}: PC bloqueado: desbloqueie e tente de novo.", 1);
        if (Bool(result, "ok")) return ($"{name}: tudo certo.", 0);

        var lines = new List<string> { $"{name}: deu errado." };
        if (result.TryGetProperty("steps", out var steps) && steps.ValueKind == JsonValueKind.Array)
            foreach (var s in steps.EnumerateArray().Where(s => Str(s, "status") == "fail"))
                lines.Add($"  {Str(s, "label")}: {Str(s, "message")}");
        if (lines.Count == 1 && Str(result, "error") is { } error) lines.Add($"  {error}");
        return (string.Join("\n", lines), 1);
    }

    /// <summary>Resposta do /power/shutdown: o aviso e uma linha por monitor que foi (ou tentou ir) para o Mac.</summary>
    public static string Shutdown(JsonElement result)
    {
        var lines = new List<string> { "O PC vai desligar em 5 s." };
        if (result.ValueKind == JsonValueKind.Object && result.TryGetProperty("steps", out var steps) && steps.ValueKind == JsonValueKind.Array)
            foreach (var s in steps.EnumerateArray())
                lines.Add(Str(s, "status") == "fail" ? $"  {Str(s, "label")}: {Str(s, "message")}" : $"  {Str(s, "label")}");
        return string.Join("\n", lines);
    }

    public static string Status(JsonElement status)
    {
        var lines = new List<string>();
        if (Bool(status, "locked")) lines.Add("PC bloqueado.");
        var active = status.TryGetProperty("activeModes", out var a) && a.ValueKind == JsonValueKind.Array
            ? a.EnumerateArray().Select(x => x.GetString()).ToList()
            : [];
        lines.Add("Modos ativos: " + (active.Count == 0 ? "nenhum" : string.Join(", ", active)));
        if (status.TryGetProperty("displays", out var d) && d.ValueKind == JsonValueKind.Array)
        {
            var on = d.EnumerateArray().Where(x => Bool(x, "active"))
                .Select(x => Str(x, "name") + (Bool(x, "primary") ? " (principal)" : "")).ToList();
            lines.Add("Telas ligadas: " + (on.Count == 0 ? "nenhuma" : string.Join(", ", on)));
        }
        else lines.Add("Telas: " + (Str(status, "displaysError") ?? "não deu para ler."));
        return string.Join("\n", lines);
    }

    static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    static bool Bool(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.True;
}
