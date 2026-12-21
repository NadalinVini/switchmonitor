using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace SwitchMonitor.Agent;

/// <summary>Id legível do modo e busca por id ou nome.</summary>
public static partial class ModeKeys
{
    /// <summary>Minúsculas, sem acentos, espaços repetidos juntados e pontas aparadas.</summary>
    public static string Normalize(string text)
    {
        var sb = new StringBuilder();
        foreach (var c in text.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            var i = Accented.IndexOf(c);
            sb.Append(i >= 0 ? Plain[i] : c);
        }
        return Spaces().Replace(sb.ToString().ToLowerInvariant(), " ").Trim();
    }

    /// <summary>Normaliza e troca tudo fora de [a-z0-9] por "-"; no máximo 40 caracteres; vazio vira "modo".</summary>
    public static string Slug(string name)
    {
        var slug = NotAlnum().Replace(Normalize(name), "-").Trim('-');
        if (slug.Length > 40) slug = slug[..40].Trim('-');
        return slug.Length == 0 ? "modo" : slug;
    }

    /// <summary>O slug do nome; se já estiver em uso (sem diferenciar maiúsculas), acrescenta -2, -3...</summary>
    public static string NewId(string name, IEnumerable<string> taken)
    {
        // "desligar" é o id reservado da entrada do histórico "Desligar o PC".
        var used = new HashSet<string>(taken, StringComparer.OrdinalIgnoreCase) { PowerService.ModeId };
        var slug = Slug(name);
        if (!used.Contains(slug)) return slug;
        for (var n = 2; ; n++)
        {
            var candidate = $"{slug}-{n}";
            if (!used.Contains(candidate)) return candidate;
        }
    }

    /// <summary>
    /// Acha o modo pelo id, pelo nome ou pelo slug da chave; null se nada bater. Chave sem letras nem números
    /// (ex.: "!!!") não usa o slug: ele cairia no "modo" de reserva e acharia o modo com esse id.
    /// </summary>
    public static Mode? Find(Setup setup, string key)
    {
        key = key.Trim();
        var normalized = Normalize(key);
        var slug = Alnum().IsMatch(normalized) ? Slug(key) : null;
        return setup.Modes.FirstOrDefault(m => string.Equals(m.Id, key, StringComparison.OrdinalIgnoreCase))
            ?? setup.Modes.FirstOrDefault(m => Normalize(m.Name) == normalized)
            ?? (slug is null ? null : setup.Modes.FirstOrDefault(m => m.Id == slug));
    }

    // Com InvariantGlobalization (como no agente) o FormD não decompõe letras acentuadas: esta tabela cobre o Latim-1.
    private const string Accented = "àáâãäåçèéêëìíîïñòóôõöùúûüýÿÀÁÂÃÄÅÇÈÉÊËÌÍÎÏÑÒÓÔÕÖÙÚÛÜÝ";
    private const string Plain = "aaaaaaceeeeiiiinooooouuuuyyAAAAAACEEEEIIIINOOOOOUUUUY";

    [GeneratedRegex("[^a-z0-9]+")]
    private static partial Regex NotAlnum();

    [GeneratedRegex("[a-z0-9]")]
    private static partial Regex Alnum();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();
}
