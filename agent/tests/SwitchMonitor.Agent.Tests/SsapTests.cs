using System.Text.Json;

namespace SwitchMonitor.Agent.Tests;

public class SsapTests
{
    static JsonElement Json(string text) => JsonDocument.Parse(text).RootElement;

    [Fact]
    public void Request_SwitchInput()
    {
        var m = Json(Ssap.Request("1", "ssap://tv/switchInput", new { inputId = "HDMI_2" }));
        Assert.Equal("request", m.GetProperty("type").GetString());
        Assert.Equal("1", m.GetProperty("id").GetString());
        Assert.Equal("ssap://tv/switchInput", m.GetProperty("uri").GetString());
        Assert.Equal("HDMI_2", m.GetProperty("payload").GetProperty("inputId").GetString());
    }

    [Fact]
    public void Register_WithoutKey_AsksForPrompt()
    {
        var p = Json(Ssap.Register(null)).GetProperty("payload");
        Assert.Equal("PROMPT", p.GetProperty("pairingType").GetString());
        Assert.False(p.TryGetProperty("client-key", out _));
        // Sem LAUNCH a TV recusa a troca de entrada (401).
        Assert.Contains("LAUNCH", p.GetProperty("manifest").GetProperty("permissions").EnumerateArray().Select(x => x.GetString()));
    }

    [Fact]
    public void Register_WithKey_SendsIt() =>
        Assert.Equal("CHAVE", Json(Ssap.Register("CHAVE")).GetProperty("payload").GetProperty("client-key").GetString());

    [Fact]
    public void Parse_Registered()
    {
        var m = Ssap.Parse("""{"type":"registered","id":"register_0","payload":{"client-key":"CHAVE"}}""");
        Assert.Equal("registered", m.Type);
        Assert.Equal("register_0", m.Id);
        Assert.Equal("CHAVE", m.Text("client-key"));
    }

    [Fact]
    public void Parse_Error() =>
        Assert.Equal("403 denied", Ssap.Parse("""{"type":"error","id":"1","error":"403 denied"}""").Error);

    [Theory]
    [InlineData("isto não é JSON")]
    [InlineData("[1,2]")]
    [InlineData("")]
    public void Parse_Garbage_IsEmptyMessage(string text)
    {
        var m = Ssap.Parse(text);
        Assert.Equal("", m.Type);
        Assert.Null(m.Text("client-key"));
    }
}
