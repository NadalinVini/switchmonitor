using System.Security.Cryptography;
using Microsoft.AspNetCore.Http.Features;

namespace SwitchMonitor.Agent;

/// <summary>Quem pode falar com o agente e o que ele conta antes disso (docs/arquitetura.md, "Autenticação").</summary>
public static class AgentAccess
{
    /// <summary>O maior corpo é o cadastro (alguns KB).</summary>
    const long MaxBody = 1024 * 1024;

    public static void AddServices(WebApplicationBuilder builder)
    {
        builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = MaxBody);
        // Só a versão web do app, usada em testes, chama o agente de dentro de um navegador. Outro site aberto no PC
        // não pode ler as respostas.
        builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.SetIsOriginAllowed(IsLocalPage).AllowAnyHeader().AllowAnyMethod()));
    }

    /// <summary>Vem antes das outras rotas: exige autorização de tudo, menos de /health, e mapeia /health e /info.</summary>
    public static void Use(WebApplication app, AgentConfig config)
    {
        var auth = new RequestAuth(config.Id, () => config.Token);
        app.UseCors();
        app.Use(async (ctx, next) =>
        {
            if (HttpMethods.IsOptions(ctx.Request.Method) || ctx.Request.Path.StartsWithSegments("/health") || await IsAllowedAsync(ctx, auth, config))
            {
                await next();
                return;
            }
            ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
            await ctx.Response.WriteAsJsonAsync(new { error = "Acesso recusado: assinatura ou token inválido (cabeçalho X-Switch-Auth ou X-Switch-Token)." });
        });

        // Pública: só o que o app precisa para reconhecer o PC. Com ?c=<desafio>, prova que é ele. Nome, IP e MAC ficam em /info.
        app.MapGet("/health", (string? c) =>
        {
            var answer = auth.Answer(c);
            return answer is null
                ? Results.Ok(new { id = config.Id, os = "windows", version = AgentHost.Version, api = AgentHost.ApiVersion })
                : Results.Ok(new { id = config.Id, os = "windows", version = AgentHost.Version, api = AgentHost.ApiVersion, nonce = answer.Nonce, proof = answer.Proof });
        });

        app.MapGet("/info", () => new
        {
            id = config.Id,
            name = config.Name,
            os = "windows",
            hostname = Network.HostName,
            // IP atual na LAN: quem achou o agente por <hostname>.local guarda o IP (e continua podendo varrer a sub-rede).
            address = Network.LanAddress()?.ToString(),
            // MAC da mesma placa, para o Wake-on-LAN.
            mac = Network.LanMac(),
            version = AgentHost.Version,
            api = AgentHost.ApiVersion,
        });
    }

    /// <summary>
    /// Assinatura (o app) ou token no cabeçalho (o comando, os Atalhos do iPhone e a caixa da sala, que não assinam).
    /// Com assinatura no pedido, só ela conta. O token é lido a cada pedido: "Gerar novo token" vale na hora.
    /// </summary>
    static async Task<bool> IsAllowedAsync(HttpContext ctx, RequestAuth auth, AgentConfig config)
    {
        var signature = ctx.Request.Headers["X-Switch-Auth"].ToString();
        if (signature.Length == 0) return RequestAuth.SameText(ctx.Request.Headers["X-Switch-Token"].ToString(), config.Token);
        if (!auth.IsFresh(signature)) return false;
        ctx.Request.EnableBuffering();
        var bodyHash = await SHA256.HashDataAsync(ctx.Request.Body, ctx.RequestAborted);
        ctx.Request.Body.Position = 0;
        var target = ctx.Features.Get<IHttpRequestFeature>()!.RawTarget;
        return auth.Accept(signature, ctx.Request.Method, target, bodyHash);
    }

    static bool IsLocalPage(string origin) => Uri.TryCreate(origin, UriKind.Absolute, out var uri) && uri.IsLoopback;
}
