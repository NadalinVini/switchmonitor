namespace SwitchMonitor.Agent;

/// <summary>Regras puras sobre a TV LG (webOS): qual tela do Windows é ela, em que entrada o PC está e se está ligada.</summary>
public static class TvRules
{
    /// <summary>
    /// A tela da TV: fabricante GSM (LG) e "TV" no nome, porque um monitor LG também é GSM. Com duas candidatas não
    /// adivinha (null): a pessoa escolhe a entrada no app. <c>taken</c>: telas que já são de outras TVs conectadas.
    /// </summary>
    public static DisplayDto? FindDisplay(IReadOnlyList<DisplayDto> displays, IReadOnlyCollection<string>? taken = null)
    {
        var tvs = displays.Where(d => taken?.Contains(d.Id) != true && d.Manufacturer == "GSM" && d.Name.Split(' ', '-').Contains("TV", StringComparer.OrdinalIgnoreCase)).ToList();
        return tvs.Count == 1 ? tvs[0] : null;
    }

    /// <summary>O "aplicativo" que a TV mostra quando está numa entrada HDMI.</summary>
    public static string AppFor(int hdmi) => $"com.webos.app.hdmi{hdmi}";

    /// <summary>
    /// A TV está apagando. Por alguns segundos ela ainda diz <c>state: Active</c>, e só este campo (<c>processing</c>) conta a
    /// verdade: "Prepare Active Standby", "Request Power Off"… Ligar nesse instante, sem esperar, daria uma TV que apaga logo depois.
    /// </summary>
    public static bool IsGoingToSleep(string? processing) =>
        processing is not null && (processing.Contains("Standby") || processing.Contains("Suspend") || processing.Contains("Power Off"));

    /// <summary>Com o início rápido, a TV "desligada" ainda pode responder. null = TV sem essa consulta: responder já é estar ligada.</summary>
    public static bool IsAwake(string? powerState) => powerState is null or "Active" or "Screen Off" or "Screen Saver";
}
