using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;

namespace SwitchMonitor.Agent;

/// <summary>Resposta a um desafio: o nonce que o app usa no próximo pedido e a prova de que este PC conhece o token.</summary>
public sealed record AuthAnswer(string Nonce, string Proof);

/// <summary>
/// Autenticação sem mandar o token pela rede (contrato em docs/arquitetura.md, "Autenticação"; valores de teste em
/// agent/tests/autenticacao.json). O PC prova que conhece o token respondendo ao desafio do app, e o app assina cada
/// pedido com um nonce que vale uma vez. O nonce leva a marca deste processo: gerar milhares deles não ocupa memória,
/// porque só os que chegaram num pedido bem assinado são lembrados.
/// </summary>
public sealed class RequestAuth(string id, Func<string> token, TimeProvider? time = null)
{
    public static readonly TimeSpan NonceLife = TimeSpan.FromSeconds(60);
    const int StampSize = 8, RandomSize = 16, TagSize = 16;

    readonly TimeProvider _time = time ?? TimeProvider.System;
    readonly byte[] _processKey = RandomNumberGenerator.GetBytes(32);
    /// <summary>Nonces já usados, com a hora em que foram criados.</summary>
    readonly ConcurrentDictionary<string, long> _used = new();

    /// <summary>null se o desafio não tem o formato combinado (16 a 64 letras, números, "-" ou "_").</summary>
    public AuthAnswer? Answer(string? challenge)
    {
        if (challenge is not { Length: >= 16 and <= 64 } || !challenge.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_')) return null;
        var nonce = NewNonce();
        return new AuthAnswer(nonce, Prove(token(), id, challenge, nonce));
    }

    /// <summary>Confere o cabeçalho X-Switch-Auth ("nonce assinatura") de um pedido. Aceita cada nonce uma vez.</summary>
    public bool Accept(string? header, string method, string target, byte[] bodyHash)
    {
        if (header?.Split(' ') is not [var nonce, var mac] || ReadStamp(nonce) is not { } created) return false;
        if (!SameText(mac, Sign(token(), method, target, nonce, bodyHash))) return false;
        foreach (var (old, stamp) in _used)
            if (Expired(stamp)) _used.TryRemove(old, out _);
        return _used.TryAdd(nonce, created);
    }

    /// <summary>O nonce é deste processo e ainda vale. Barato: serve para recusar antes de ler o corpo.</summary>
    public bool IsFresh(string? header) => header?.Split(' ') is [var nonce, _] && ReadStamp(nonce) is not null;

    public static string Prove(string token, string id, string challenge, string nonce) =>
        Mac(token, "switchmonitor/pc/1", id, challenge, nonce);

    public static string Sign(string token, string method, string target, string nonce, byte[] bodyHash) =>
        Mac(token, "switchmonitor/pedido/1", method, target, nonce, Convert.ToHexStringLower(bodyHash));

    public static bool SameText(string a, string b) =>
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(a), Encoding.UTF8.GetBytes(b));

    static string Mac(string token, params string[] parts) =>
        Convert.ToHexStringLower(HMACSHA256.HashData(Encoding.UTF8.GetBytes(token), Encoding.UTF8.GetBytes(string.Join('\n', parts))));

    string NewNonce()
    {
        var raw = new byte[StampSize + RandomSize + TagSize];
        BinaryPrimitives.WriteInt64BigEndian(raw, _time.GetTimestamp());
        RandomNumberGenerator.Fill(raw.AsSpan(StampSize, RandomSize));
        Tag(raw).CopyTo(raw, StampSize + RandomSize);
        return Convert.ToHexStringLower(raw);
    }

    /// <summary>A hora de criação de um nonce deste processo; null se ele não é daqui ou venceu.</summary>
    long? ReadStamp(string nonce)
    {
        if (nonce.Length != 2 * (StampSize + RandomSize + TagSize) || !nonce.All(char.IsAsciiHexDigitLower)) return null;
        var raw = Convert.FromHexString(nonce);
        if (!CryptographicOperations.FixedTimeEquals(Tag(raw), raw.AsSpan(StampSize + RandomSize))) return null;
        var stamp = BinaryPrimitives.ReadInt64BigEndian(raw);
        return Expired(stamp) ? null : stamp;
    }

    byte[] Tag(byte[] raw) => HMACSHA256.HashData(_processKey, raw.AsSpan(0, StampSize + RandomSize))[..TagSize];

    bool Expired(long stamp) => _time.GetElapsedTime(stamp) > NonceLife;
}
