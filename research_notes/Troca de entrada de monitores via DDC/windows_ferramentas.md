# Switching monitor input via DDC/CI on Windows: APIs, tools, practical reports

Context: Mac (HDMI to both monitors) plus Windows gaming PC (DisplayPort to both monitors). Goal is a custom app that switches both monitors between HDMI and DP. Research date: Dec 2026.

## 1. Windows APIs: Dxva2 / Monitor Configuration API, limitations, and NVAPI/ADL alternatives

### Takeaway
The supported path is Dxva2.dll: EnumDisplayMonitors gives an HMONITOR, GetPhysicalMonitorsFromHMONITOR gives a physical handle, and SetVCPFeature(handle, 0x60, value) does the switch. It is simple, but it only reaches monitors Windows has enumerated as part of the desktop (an HMONITOR). It also hardcodes the DDC/CI source address 0x51, which breaks input switching on some LG monitors. NVIDIA NVAPI (NvAPI_I2CWrite) lets you send raw DDC packets and override the source address, and several 2026 tools use it. AMD ADL has an equivalent raw DDC call (ADL_Display_DDCBlockAccess_Get), but I found no input-switch tool built on it.

### Cited Findings
**Dxva2 / Monitor Configuration API**
- `BOOL SetVCPFeature(HANDLE hMonitor, BYTE bVCPCode, DWORD dwNewValue)` is in lowlevelmonitorconfigurationapi.h / Dxva2.lib / Dxva2.dll, with a minimum of Windows Vista (desktop apps only). The handle must be a *physical monitor* handle from `GetPhysicalMonitorsFromHMONITOR` or `GetPhysicalMonitorsFromIDirect3DDevice9`. The call maps to the DDC/CI "Set VCP Feature" command and "takes about 50 milliseconds to return." — [Microsoft Learn: SetVCPFeature](https://learn.microsoft.com/en-us/windows/win32/api/lowlevelmonitorconfigurationapi/nf-lowlevelmonitorconfigurationapi-setvcpfeature)
- Microsoft's own warning says these functions use VESA MCCS over I2C, and many monitors don't fully implement MCCS, so use "might result in undefined monitor behavior." Microsoft does not recommend using them on arbitrary monitors without physically validating them. — [Microsoft Learn: SetVCPFeature](https://learn.microsoft.com/en-us/windows/win32/api/lowlevelmonitorconfigurationapi/nf-lowlevelmonitorconfigurationapi-setvcpfeature)
- Enumeration path: EnumDisplayMonitors / MonitorFromWindow return HMONITOR handles. One HMONITOR can map to several physical monitors, so you must call GetPhysicalMonitorsFromHMONITOR to get a unique physical handle. GetMonitorCapabilities tells which functions a monitor supports. Reading each setting takes about 40 ms. — [Microsoft Learn: Using the High-Level Monitor Configuration Functions](https://learn.microsoft.com/en-us/windows/win32/monitor/using-the-high-level-monitor-configuration-functions)
- If the VCP code is unsupported, the call fails with ERROR_UNSUPPORTED_VCP_CODE. Check GetLastError to tell a monitor rejection apart from a driver or I2C failure. — [Microsoft Learn: GetVCPFeatureAndVCPFeatureReply](https://learn.microsoft.com/en-us/windows/desktop/api/LowLevelMonitorConfigurationAPI/nf-lowlevelmonitorconfigurationapi-getvcpfeatureandvcpfeaturereply) (as summarized by search; also see [Low-level functions guide](https://learn.microsoft.com/en-us/windows/win32/monitor/using-the-low-level-monitor-configuration-functions))
- Error codes 0xC02625xx (for example 0xC0262582) are I2C/DDC transport errors. One log describes 0xC0262582 as a failure to read the capabilities string over I2C. In that Dell thread the fix was a monitor power cycle. — [Dell Community SE2722HX DDM thread](https://www.dell.com/community/en/conversations/monitors/se2722hx-ddm-not-working/647f99fbf4ccf8a8ded80d20); NirSoft also says codes beginning with 0xc02625 usually mean hardware, driver or cable problems — [NirSoft ControlMyMonitor](https://www.nirsoft.net/utils/control_my_monitor.html)
- **Source-address limitation:** Dxva2 hardcodes the DDC/CI source address 0x51 and offers no way to override it. Some LG panels (for example the 45GX950A) list VCP 0x60 as supported, accept the write, and ignore it. They need proprietary VCP 0xF4 with source address 0x50 instead. — [klaidliadon/deskmux](https://github.com/klaidliadon/deskmux); [meer-cha/lg-input-switch](https://github.com/meer-cha/lg-input-switch); [fgarioli/MonitorHop](https://github.com/fgarioli/MonitorHop)

**NVIDIA NVAPI**
- NVAPI has an I2C API (NvAPI_I2CRead/NvAPI_I2CWrite). For DDC the request must set `pI2cInfo->bIsDDCPort = 1`. — [NVAPI Reference: I2C API](https://docs.nvidia.com/nvapi/group__i2capi.html)
- deskmux builds DDC packets by hand, `[source_addr, 0x84, 0x03, vcp_code, value_hi, value_lo, checksum]` with checksum = 0x6E XOR every preceding byte, and writes them with NvAPI_I2CWrite to bypass the OS DDC wrapper. These raw writes are never acknowledged: "input" only confirms the bus accepted the write. After some writes the panel's DDC engine can stop answering Dxva2 reads (ERROR_GRAPHICS_I2C_ERROR_RECEIVING_DATA) until a power cycle, while the raw NVAPI path keeps working. — [klaidliadon/deskmux](https://github.com/klaidliadon/deskmux)
- On hybrid laptops, NVAPI reports no connected outputs once the dGPU parks and the iGPU drives the panel, so input switching fails. NVAPI needs the NVIDIA GPU to be actively driving that output. — [klaidliadon/deskmux](https://github.com/klaidliadon/deskmux)
- MonitorHop v0.1.0 (Rust + Tauri, 2026) requires an active NVIDIA GPU because it uses NVAPI to set source address 0x50, through a bundled helper (writeValueToDisplay.exe from kaleb422's NVapi-write-value-to-monitor). Its README says the AMD ADL path is not implemented, it controls only one display, and multi-monitor display-index handling is a known open risk. — [fgarioli/MonitorHop](https://github.com/fgarioli/MonitorHop)
- Other NVAPI I2C tools: [Jaynik-S/nvAPI-i2c-writer](https://github.com/Jaynik-S/nvAPI-i2c-writer) and [Jaynik-S/LG-Monitor-Input-Switch](https://github.com/Jaynik-S/LG-Monitor-Input-Switch) (NVAPI plus USB HID for LG). These were seen in search results and not inspected in detail.
- The Rust crate `ddc-hi` 0.4.1 exposes a `Backend` enum with `WinApi` (Windows Monitor Configuration API), `Nvapi` (NVIDIA NVAPI driver), `I2cDevice` (Linux) and `MacOS`. One crate therefore covers Windows (two backends) and macOS. — [docs.rs ddc_hi::Backend](https://docs.rs/ddc-hi/latest/ddc_hi/enum.Backend.html); [arcnmx/ddc-hi-rs](https://github.com/arcnmx/ddc-hi-rs)

**AMD ADL**
- `ADL_Display_DDCBlockAccess_Get` / `ADL2_Display_DDCBlockAccess_Get` "send/receive data in the DDC information block via the I2C bus" on Windows 7/10+ (32/64-bit). Option flags include `ADL_DDC_OPTION_SWITCHDDC2`. — [ADL docs: I2C/DDC/EDID APIs](https://gpuopen-librariesandsdks.github.io/adl/group__I2CDDCEDIDAPI.html); [ADL DDCBlockAccess example](https://gpuopen-librariesandsdks.github.io/adl/DDCBlockAccess-example.html)
- AMD driver regression: AMD Adrenalin 26.1.1 (Jan 2026) caused "Error 87: The Parameter is incorrect" in ControlMyMonitor. NirSoft recommended rolling back the driver. — [NirSoft ControlMyMonitor](https://www.nirsoft.net/utils/control_my_monitor.html)

**Monitor behavior on inactive inputs (the central "can I switch it back?" question)**
- ddcutil maintainer: displays differ in how they implement DDC with multiple inputs, and "feature x60 is particularly problematic." On some monitors setvcp 60 only works when sent from the device whose input is currently selected; others accept it from any input. He also said DisplayPort connections are problematic. On an LG 29UM69G, brightness/contrast/volume worked even from a non-active input, but input switching did not. — [ddcutil issue #100](https://github.com/rockowitz/ddcutil/issues/100)
- ddcctl (macOS) issue with a Mac on DP and a Windows PC on HDMI (LG 32GK850F): switching Mac→PC worked, but switching back from the Mac did nothing. A commenter and the maintainer said their monitors "only listen to DDC commands on the active input." Mixed reports from others: a Samsung U28E570 worked from the inactive Mac; a Dell 2412M switched one way only. The issue is still open. — [kfix/ddcctl #78](https://github.com/kfix/ddcctl/issues/78)
- display-switch is designed to be installed on every computer, and each machine switches the monitors only toward itself. Switching on USB *disconnect* is described as problematic, because if the other computer has put the monitors to sleep they can switch straight back. — [haimgel/display-switch](https://github.com/haimgel/display-switch)

### Inferences
- For Dxva2 you need an HMONITOR, and those come only from EnumDisplayMonitors, i.e. displays attached to the desktop ([MS Learn](https://learn.microsoft.com/en-us/windows/win32/monitor/using-the-high-level-monitor-configuration-functions)). If a monitor drops off the Windows desktop after switching to the Mac's HDMI (DP hot-plug deasserted), the Windows app has no handle to send "switch back to DP." Whether the monitor stays enumerated while showing another input depends on the monitor and firmware (some have a "DP hot plug"/"deep sleep" type option). This must be tested on the user's actual monitors.
- NVAPI might reach a DP output the GPU still sees as connected even when Windows' desktop topology changed, but deskmux shows NVAPI fails when the GPU isn't driving the output. I found no confirmation that NVAPI can talk to a monitor that has deasserted HPD. Treat it as unproven.
- Robust architecture for this topology: follow display-switch's symmetric model. The Windows app switches both monitors *to HDMI* (hand off to the Mac), and a Mac-side component (m1ddc/BetterDisplay/Lunar/display-switch) switches both *to DP* (hand back to the PC). Each machine only sends commands while it is the active input, which also avoids the "monitors only listen on the active input" problem.
- Common MCCS 0x60 values (DP1=15/0x0F, DP2=16, HDMI1=17/0x11, HDMI2=18) appear in Monitorian and display-switch, but they vary by vendor. Read them via the capabilities string or GetVCPFeature on each monitor.

### Gaps
- No primary-source documentation found on what Windows/Dxva2 does when the target monitor is showing another input but its DP link is still up (enumerated, but does it answer DDC?). This needs empirical testing per monitor model.
- No AMD ADL-based input-switch project was found. Whether ADL can talk to a monitor not active on the desktop is unknown.
- The ClickMonitorDDC maintenance status could not be verified (no primary page fetched). It is widely believed abandoned (last 7.2), but this is unverified.

## 2. Existing tools and libraries

### Takeaway
For a proof-of-concept, NirSoft ControlMyMonitor (`/SetValue <monitor> 60 <value>`) is the quickest way to test the hardware from a script. display-switch (Rust, cross-platform, USB-triggered) already does almost exactly what the user wants and is the main reference design. Monitorian and Twinkle Tray can set input or arbitrary VCP via CLI. MonitorHop and deskmux (2026) add an NVAPI path for stubborn (mostly LG) monitors. For a custom app: Rust `ddc-hi`, Python `monitorcontrol`, or direct P/Invoke to Dxva2 from C#.

### Cited Findings
**NirSoft ControlMyMonitor**
- Version 1.43 (page copyright 2017–2026). Windows Vista–11, no install. CLI options: `/SetValue <Monitor> <VCP> <Value>`, `/SetValueIfNeeded`, `/GetValue` (result in %errorlevel%), `/ChangeValue`, `/SwitchValue <Monitor> <VCP> <v1> <v2>...` (cycle), `/TurnOn`, `/TurnOff`, `/Wait <ms>` (for chaining commands), `/SaveConfig`/`/LoadConfig`, `/smonitors` and export options. — [NirSoft](https://www.nirsoft.net/utils/control_my_monitor.html)
- Monitor identifiers: `Primary`/`Secondary`, device name (`\\.\DISPLAY1\Monitor0`), serial number, monitor name, monitor ID or short ID (for example `GSM59A4`). Example: `ControlMyMonitor.exe /SetValue "\\.\DISPLAY3\Monitor0" 60 3`. — [NirSoft](https://www.nirsoft.net/utils/control_my_monitor.html)
- Since v1.37 it uses only the first byte of the Input Select value, to work around monitors that report wrong values (config `UseOnlyOneByte`, in the Options menu since v1.41). — [NirSoft](https://www.nirsoft.net/utils/control_my_monitor.html)
- Note: controlmymonitor.com is a third-party site, not NirSoft. It suggests manually switching once via the OSD and refreshing if the monitor disappears from the list. — [controlmymonitor.com blog](https://www.controlmymonitor.com/blog/switching-monitor-inputs-hdmi-to-displayport-via-software) (lower reliability)

**display-switch (haimgel, Rust)**
- macOS, Windows and Linux. Watches for a USB device (vendor:product, for example `1050:0407`) and switches inputs via DDC/CI. INI config: `usb_device`, `on_usb_connect`, optional `on_usb_disconnect`, per-monitor sections with `monitor_id` (case-insensitive substring), and `on_usb_connect_execute`/`on_usb_disconnect_execute`. Inputs: `Hdmi1`, `Hdmi2`, `DisplayPort1`, `DisplayPort2`, `Dvi1`, `Dvi2`, `Vga1`, or raw values like `0x10`. On Windows, generic "Generic PnP Monitor" names can be renamed via the registry `DeviceDesc`. It is meant to be installed on all computers. — [haimgel/display-switch](https://github.com/haimgel/display-switch)
- Issue #62 (v0.3.0): with two monitors, one switched and the other blanked and reconnected. The maintainer pointed to buggy or incomplete DDC/CI implementations and suggested cross-checking with other tools. — [display-switch #62](https://github.com/haimgel/display-switch/issues/62)
- Fork: [charlesmst/display-switch](https://github.com/charlesmst/display-switch).

**Monitorian (emoacht)**
- WPF app, MIT, Windows 7+ / .NET 4.8. Ver 4.16 (2026-09-21). Mainly brightness. Input switching (`/get input`, `/set input` with DP1=15, DP2=16, HDMI1=17, HDMI2=18; USB-C/TB not defined) is a paid add-on available only in the Microsoft Store version (subscription). Up to 10 options can be chained, which works with shortcuts and Task Scheduler. It only lists monitors that support brightness over DDC/CI, and monitors may not respond right after startup or resume. — [emoacht/Monitorian](https://github.com/emoacht/Monitorian)

**Twinkle Tray (xanderfrangos)**
- Windows 10/11 tray app using DDC/CI plus WMI. CLI: `--List`, `--MonitorNum`, `--MonitorID`, `--All`, `--VCP` (arbitrary code and value in decimal or hex, v1.14.4+). Twinkle Tray must already be running. Hotkeys are documented for brightness only. AMD Radeon "Custom Colors" can interfere, and docks may be incompatible. Credits list node-ddcci and win32-displayconfig. — [xanderfrangos/twinkle-tray](https://github.com/xanderfrangos/twinkle-tray)

**MonitorHop / deskmux (2026, NVAPI)**
- MonitorHop: Windows, USB-trigger KVM-style (USB switch or Unifying receiver), tray app with autostart, config in `%APPDATA%\MonitorHop\config.json`, Advanced override for source address and VCP code. v0.1.0 controls only one display, requires NVIDIA, and is unsigned. — [fgarioli/MonitorHop](https://github.com/fgarioli/MonitorHop)
- deskmux: Go, single static exe, no admin rights. Dxva2 for standard VCP plus NVAPI for LG 0xF4/0x50. Has a `watch` daemon reacting to dock connect/disconnect, and a `probe` command for diagnostics. Commit around Sept 2026. — [klaidliadon/deskmux](https://github.com/klaidliadon/deskmux)

**Vendor tools**
- Dell: Dell Display Manager (DDM) reached end of life on 15 May 2025 ([Dell Community FAQ](https://www.dell.com/community/en/conversations/monitors/faq-ddm-dell-display-manager/647f735ff4ccf8a8de126590)). Its replacement, Dell Display and Peripheral Manager (DDPM), supports hotkeys for input switching ([Dell KB 000287285](https://www.dell.com/support/kbdoc/en-us/000287285/dell-display-and-peripheral-manager-for-windows)). Hotkey input switching depends on monitor firmware support, and the DDM hotkey didn't work from the Windows login screen ([Dell community](https://www.dell.com/community/Monitors/DDM-Switch-inputs-from-Windows-Login-screen/m-p/6194381)). Old DDM could be scripted with `ddm.exe /WriteActiveInput` in batch files ([Dell community](https://www.dell.com/community/Monitors/U3417W-Dual-PC-DDM-shortcut-to-swap-input-broke/m-p/6193893)). Dell Auto KVM is a separate monitor feature on select models ([Dell KVM guide](https://www.dell.com/support/contents/article/product-support/self-support-knowledgebase/monitor-screen-video/kvm-setup-guide-dell-monitors)).

**Libraries**
- Rust `ddc-hi` 0.4.1 (WinApi + Nvapi + MacOS + Linux backends) — [docs.rs](https://docs.rs/ddc-hi/latest/ddc_hi/enum.Backend.html). display-switch is also Rust and cross-platform ([repo](https://github.com/haimgel/display-switch)).
- Python `monitorcontrol` (newAM): VESA MCCS over DDC/CI, Linux and Windows (tested on Win10), `pip install monitorcontrol`, MIT, about 248 stars, active CI. — [newAM/monitorcontrol](https://github.com/newAM/monitorcontrol)
- Go: [niluan304/ddcci](https://pkg.go.dev/github.com/niluan304/ddcci); Python CLI [monitor-commander](https://pypi.org/project/monitor-commander/); [unix755/displayController](https://github.com/unix755/displayController) (seen in search, not inspected).

### Inferences
- ddc-hi is the most "portable custom app" choice: one Rust codebase could run on both the Mac and the PC, which display-switch already shows is viable. The Nvapi backend is a fallback if Dxva2 misbehaves on the gaming PC.
- From C#/.NET, Dxva2 via P/Invoke is only a few dozen lines (EnumDisplayMonitors → GetNumberOfPhysicalMonitorsFromHMONITOR → GetPhysicalMonitorsFromHMONITOR → SetVCPFeature → DestroyPhysicalMonitors).
- Recommended validation step before coding: run `ControlMyMonitor.exe /SetValue "<monitor>" 60 17` (HDMI1) on the PC for each monitor, then the equivalent from the Mac (m1ddc/BetterDisplay) with value 15 (DP1). Also test whether the PC can still see and command the monitor while the Mac's input is showing.

### Gaps
- I did not obtain a primary source for LG OnScreen Control "Dual Controller" input-switching behavior (search returned only Dell results).
- ClickMonitorDDC's current status and the specifics of its CLI were not verified.
- No C#-specific DDC wrapper library was verified (none surfaced in searches).
- Twinkle Tray's latest version number and date weren't visible on the README fetch.

## 3. Practical reliability reports (NVIDIA/AMD over DP, window rearranging, games/HDR, sleep)

### Takeaway
DDC/CI over DP works on most NVIDIA/AMD Windows setups when DDC/CI is enabled in the OSD. Failures are mostly monitor-firmware-specific, especially 0x60 and inactive-input behavior. Driver regressions happen: AMD 26.1.1 in Jan 2026, and NVIDIA regressions seen on Linux. When a monitor switches away and Windows loses it, Windows rearranges windows. The Windows 11 "Remember window locations based on monitor connection" setting plus tools like PersistentWindows help. I found no specific reports about HDR or game interaction.

### Cited Findings
- External monitors must have DDC/CI enabled. Failure causes include DDC/CI disabled in the OSD, unreliable DDC/CI, unsupported connectors, and converters or docks. Monitors may not respond right after startup or resume from sleep. — [Monitorian README](https://github.com/emoacht/Monitorian)
- Twinkle Tray: AMD Radeon "Custom Colors" can interfere, VGA/DVI may not work, and docks may not work. — [twinkle-tray README](https://github.com/xanderfrangos/twinkle-tray)
- AMD Adrenalin 26.1.1 broke ControlMyMonitor with Error 87 (Jan 2026). — [NirSoft](https://www.nirsoft.net/utils/control_my_monitor.html)
- NVIDIA: DDC/CI regression in driver 535.43.03 (Linux), fixed by 545.29.06 per a user — [NVIDIA forum](https://forums.developer.nvidia.com/t/nvidia-535-43-03-breaks-ddc-ci-for-some-monitors/257559). Inconsistent DDC/CI detection on external monitors — [NVIDIA forum](https://forums.developer.nvidia.com/t/external-monitor-inconsistent-ddc-ci-detection/316597.md). DP MST daisy-chain DDC problems are mostly reported on Linux — [NVIDIA forum](https://forums.developer.nvidia.com/t/ddc-brightness-control-for-displayport-mst-attached-displays-on-linux/166468). A Quadro P400 on Win10 lost DDC/CI that had worked in ControlMyMonitor on a previous card — [NVIDIA forum](https://forums.developer.nvidia.com/t/ddc-ci-ddccontrol-with-quadro-p400/50244).
- 0x60 quirks: the screen flickers but the input doesn't change (LG); a Samsung U28E510 accepts switching to DP but refuses other inputs; switching back may require selecting another input first. — [ddcutil #100](https://github.com/rockowitz/ddcutil/issues/100); [ddcctl #78](https://github.com/kfix/ddcctl/issues/78)
- Window rearrangement: Windows 11 has "Remember window locations based on monitor connection" (Settings > System > Display > Multiple displays), on by default with multiple displays — [Pureinfotech](https://pureinfotech.com/?p=133278); [ElevenForum tutorial](https://www.elevenforum.com/t/enable-or-disable-remember-window-locations-on-multiple-displays-in-windows-11.47/latest). Users still report windows not restored after a disconnect/reconnect — [MS Tech Community](https://techcommunity.microsoft.com/discussions/windows11/when-windows-11-is-connected-to-an-external-monitor-the-system-cannot-remember-w/4534430). PersistentWindows is a tool for restoring window layout in mixed DP setups — [PersistentWindows](https://redirect.github.com/kangyu-california/PersistentWindows). Plugable reports apps not remembering locations across KVM switches — [Plugable forum](https://support.plugable.com/t/ms-windows-apps-not-remembering-their-locations-through-a-kvm-switch-event/20992).
- Sleep interaction: display-switch warns that if the other computer has put the monitors to sleep, they may switch straight back to the original input (monitor auto input-scan). — [display-switch](https://github.com/haimgel/display-switch)
- deskmux: "power off" via DDC is effectively one-way because the panel stops answering DDC. — [deskmux](https://github.com/klaidliadon/deskmux)

### Inferences
- With both monitors on DP from the PC, switching both to HDMI probably makes Windows see zero displays if the monitors deassert DP HPD. A headless PC may then rearrange windows, move games to... nothing, or change resolution. Fullscreen/HDR games may minimize or crash on display-topology changes (plausible but **not sourced**). Mitigations: disable monitor auto input-scan in the OSD, and consider an HDMI/DP dummy plug or a virtual display so Windows always has a desktop.
- Auto input-scan (monitor setting) should be disabled so the monitor doesn't jump back when a source sleeps. This follows from the display-switch warning.

### Gaps
- No reliable, sourced reports specifically about HDR or fullscreen games when the DP monitor disappears via DDC switching.
- No Reddit threads were fetched directly (search returned none in the specified subs). r/Monitors and r/pcmasterrace anecdotes are not covered.
- No specific data on Windows Modern Standby/sleep and DDC/CI on wake beyond Monitorian's note.

## 4. Hotkey- and USB-trigger-based switching on Windows

### Takeaway
Two dominant patterns. (a) An AutoHotkey script calls ControlMyMonitor `/SetValue` once per monitor, optionally chained with `/Wait`. (b) A background daemon watches a USB device (a cheap USB switch or a receiver) and switches on connect/disconnect, as in display-switch and MonitorHop, installed on both machines. Vendor tools (Dell DDPM) offer hotkeys only for their own monitors.

### Cited Findings
- AHK v1 gist that wraps ControlMyMonitor `/SetValue` in a function bound to hotkeys (single monitor) — [moshen gist](https://gist.github.com/moshen/4f1dd74229f27f07ab3290c483c96501)
- AHK v2 gist that reads the current input with `/GetValue` via RunWait and toggles between two sources — [ReinforceZwei gist](https://gist.github.com/ReinforceZwei/280ef263a4588343ae1af437e3065869)
- Other examples: [Maxim-Mazurok gist](https://gist.github.com/Maxim-Mazurok/e04e0955d79f4924c1b0aa5da78fe6ea), [ZachNo gist](https://gist.github.com/ZachNo/191daf386dca7c1d3e2a760e8889b2f9), [lu0 gist](https://gist.github.com/lu0/6dc1cb094343f7294cf15a303786b06d), [MarcStocker/AutoHotkey](https://www.github.com/MarcStocker/AutoHotkey) (seen in search, not inspected)
- For multiple monitors, ControlMyMonitor supports chaining commands with `/Wait <ms>` between them, and `/SwitchValue` for toggles — [NirSoft](https://www.nirsoft.net/utils/control_my_monitor.html). With Dell DDM, multiple parameter sets on one line switched multiple monitors — [Dell community](https://www.dell.com/community/en/conversations/monitors/ddm-2x-switching-inputs-on-multiple-monitors/67d4613e4b3e4d50e9f2da56)
- USB trigger: display-switch (USB vendor:product, both machines) — [repo](https://github.com/haimgel/display-switch); MonitorHop (USB switch or Logitech Unifying/MX Keys receiver, wizard-configured) — [repo](https://github.com/fgarioli/MonitorHop); deskmux `watch` on dock connect/disconnect — [repo](https://github.com/klaidliadon/deskmux); [SzozdaK/DDC-Trigger](https://github.com/SzozdaK/DDC-Trigger) (seen in search, not inspected)
- Task Scheduler and shortcuts can drive Monitorian's `/set input` — [Monitorian](https://github.com/emoacht/Monitorian)

### Inferences
- Minimum viable prototype with zero code: on the PC, an AHK hotkey runs `ControlMyMonitor.exe /SetValue "<mon1>" 60 17 /Wait 300 /SetValue "<mon2>" 60 17` to send both to HDMI. On the Mac, a hotkey (for example with m1ddc or BetterDisplay) sets both to 15 (DP1). This validates feasibility before writing a custom app.
- For a "single button" UX, the USB-switch pattern (display-switch) avoids the need to send commands from the inactive machine, because each machine reacts when the keyboard/mouse arrives.

### Gaps
- No verified AHK example that switches two monitors at once (the gists are single-monitor). The multi-command syntax above is an inference from the NirSoft docs.
