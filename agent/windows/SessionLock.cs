using System.Runtime.InteropServices;

namespace SwitchMonitor.Agent;

/// <summary>Diz se a sessão do agente está na tela de bloqueio do Windows (WTSQuerySessionInformation, WTSSessionInfoEx).</summary>
public static class SessionLock
{
    const int WTSSessionInfoEx = 25;
    const int WTS_CURRENT_SESSION = -1;
    const int WTS_SESSIONSTATE_LOCK = 0;

    /// <summary>true só quando o Windows diz que a sessão está bloqueada; qualquer falha devolve false.</summary>
    public static bool IsLocked()
    {
        var buffer = IntPtr.Zero;
        try
        {
            if (!WTSQuerySessionInformationW(IntPtr.Zero, WTS_CURRENT_SESSION, WTSSessionInfoEx, out buffer, out _) || buffer == IntPtr.Zero)
                return false;
            var info = Marshal.PtrToStructure<WTSINFOEXW>(buffer);
            return info.Level == 1 && info.Data.SessionFlags == WTS_SESSIONSTATE_LOCK;
        }
        catch (Exception) { return false; }
        finally
        {
            if (buffer != IntPtr.Zero) WTSFreeMemory(buffer);
        }
    }

    [DllImport("wtsapi32.dll", SetLastError = true)]
    static extern bool WTSQuerySessionInformationW(IntPtr hServer, int sessionId, int infoClass, out IntPtr buffer, out int bytesReturned);

    [DllImport("wtsapi32.dll")]
    static extern void WTSFreeMemory(IntPtr memory);

    // Lido com PtrToStructure, nunca por deslocamento fixo: os campos long fazem Data começar no byte 8.
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct WTSINFOEX_LEVEL1_W
    {
        public int SessionId, SessionState, SessionFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 33)] public string WinStationName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 21)] public string UserName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 18)] public string DomainName;
        public long LogonTime, ConnectTime, DisconnectTime, LastInputTime, CurrentTime;
        public int IncomingBytes, OutgoingBytes, IncomingFrames, OutgoingFrames, IncomingCompressedBytes, OutgoingCompressedBytes;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct WTSINFOEXW { public int Level; public WTSINFOEX_LEVEL1_W Data; }
}
