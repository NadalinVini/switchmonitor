# macOS (Apple Silicon) — DDC/CI input switching: APIs, tools, limitations

Context: Mac (work) connected to 2 monitors via HDMI; Windows PC connected to the same 2 monitors via DisplayPort. Goal: custom software to switch both monitors' input (VCP 0x60) without extra hardware. Research date: 2026-12-13.

## 1. How DDC works on Apple Silicon vs Intel; private API status and implications

### Takeaway
On Intel Macs, DDC goes through IOFramebuffer I2C (`IOFBCopyI2CInterfaceForBus` / `IOI2CSendRequest`). On Apple Silicon, those calls stopped working. Every tool (Lunar, MonitorControl, BetterDisplay, m1ddc) instead uses the undocumented `IOAVService*` functions on `DCPAVServiceProxy` IOKit services. A custom app can do the same, or simply link/shell out to m1ddc (MIT, ships a static lib). It must live outside the Mac App Store, and it depends on undocumented symbols that Apple could change.

### Cited Findings
- **Intel path:** Lunar used private APIs to find the monitor's framebuffer and send I2C data. The calls were `CGSServiceForDisplayNumber`, `IOFBCopyI2CInterfaceForBus`, `IOI2CInterfaceOpen` and `IOI2CSendRequest`, with send address 0x6E and the DDC payload and checksum built by hand. — [Alin Panaitiu, "The journey to controlling external monitors on M1 Macs" (2021-07-16)](https://alinpanaitiu.com/blog/journey-to-ddc-on-m1-macs/)
- **What changed on M1:** M1 has a different kernel and I/O structure. The framebuffer became `IOMobileFramebuffer`, and the old `IOI2C*` functions stopped working. — [alinpanaitiu.com](https://alinpanaitiu.com/blog/journey-to-ddc-on-m1-macs/)
- **Apple Silicon write function:** `IOAVServiceWriteI2C(IOAVServiceRef service, uint32_t chipAddress, uint32_t dataAddress, void* inputBuffer, uint32_t inputBufferSize)`. The matching read is `IOAVServiceReadI2C(avService, 0x50, 0x0, ...)` (EDID). The API was found by reverse engineering; GitHub user @zhuowei surfaced it. — [alinpanaitiu.com](https://alinpanaitiu.com/blog/journey-to-ddc-on-m1-macs/)
- **DDC addressing:** chip address 0x37 is the monitor's DDC/CI address, data address 0x51, EDID at 0x50. — [alinpanaitiu.com](https://alinpanaitiu.com/blog/journey-to-ddc-on-m1-macs/)
- **Multi-monitor mapping:** the code walks the IORegistry for `AppleCLCD2` nodes and matches each to a display using `CoreDisplay_DisplayCreateInfoDictionary`. — [alinpanaitiu.com](https://alinpanaitiu.com/blog/journey-to-ddc-on-m1-macs/)
- **MonitorControl's implementation:** `Arm64DDC.swift` matches IOKit `DCPAVServiceProxy` entries, keeps the external ones (`Location == "External"`) and wraps each with `IOAVServiceCreateWithService`. — [MonitorControl Arm64DDC.swift](https://github.com/MonitorControl/MonitorControl/blob/main/MonitorControl/Support/Arm64DDC.swift)
- **Fragility of class-name matching:** in m1ddc PR #60, the maintainer flagged exact framebuffer class names like `AppleCLCD2` as fragile. The final code instead identifies the framebuffer through `displayInfos->adapter`'s registry entry ID and `IOMobileFramebuffer` conformance. — [m1ddc PR #60](https://github.com/waydabber/m1ddc/pull/60)
- **Known M1-era quirks** (2021; may be outdated):
  - Some monitors flicker or lose signal when I2C data is sent.
  - Reading the current input "never works on M1".
  - Reads failed about 30% of the time.
  — [alinpanaitiu.com](https://alinpanaitiu.com/blog/journey-to-ddc-on-m1-macs/)
- **Read reliability in m1ddc today:**
  - m1ddc has a `--read-wait` option (default 50 ms, max 1000 ms) for `no valid reply` errors.
  - PR #81 (merged 2026-11-20) added validation of DDC read replies plus a 50 ms wait.
  — [m1ddc README](https://github.com/waydabber/m1ddc); [m1ddc PR #60 page, which references #81](https://github.com/waydabber/m1ddc/pull/60)
- **m1ddc as a library:** MIT-licensed. Apple Silicon only (no Intel). Builds with `make`, `make install` installs to /usr/local/bin, and `make lib` produces `library/libm1ddc.a` plus `libm1ddc.h`. The README has no Homebrew instructions. — [m1ddc README](https://github.com/waydabber/m1ddc)

### Inferences
- The `IOAVService*` symbols are not in Apple's public SDK documentation; they were found by reverse engineering. In practice they are private API, so an app using them:
  - will almost certainly be rejected from the Mac App Store and can't use App Sandbox;
  - must be distributed directly (Developer ID + notarization; notarization checks malware and signing, not private API use, though this was not verified in a source here);
  - can break on any macOS update.
  Every major tool (BetterDisplay, Lunar, MonitorControl) is distributed outside the App Store, which is consistent with this.
- **Practical recommendation:** for the Mac side, shelling out to `m1ddc` (or linking `libm1ddc.a`) avoids reimplementing IORegistry matching, the HDMI-bridge quirks (0xB7, see §2) and the read retries.
- **Intel fallback (`ddcctl` / `IOFramebuffer`):** only needed if the Mac turns out to be Intel.

### Gaps
- I found no Apple primary source (developer docs or forums) explicitly calling IOAVService private, or saying how App Review or notarization treat it.
- I did not verify ddcctl (kfix/ddcctl) syntax or maintenance status in this session; it is Intel-only per general knowledge.
- I did not confirm whether macOS 26/27 changed `IOAVService` behavior. MonitorControl needs v4.4.0+ for "macOS 27 Golden Gate", which hints at some breakage. — [MonitorControl README](https://github.com/MonitorControl/MonitorControl)

## 2. Built-in HDMI port DDC limitation: which Macs/ports work today

### Takeaway
The problem is specific to **first-gen M1-family Macs** (M1 Mac mini, M1 Pro/Max MacBook Pro 14"/16", M1 Max/Ultra Mac Studio), the **entry-level M2 Mac mini** and the 2018 Intel mini. Their HDMI port is driven by a DP→HDMI MCDP29xx converter that blocks or garbles DDC at the standard 0x37 address. These are probably the same machines as the AppleDCPMCDP29XX bridge from the newer fix; the sources don't map that one-to-one.

- **Workarounds:** BetterDisplay claims its own workaround for these ports. m1ddc gained support in Aug 2026 (PR #60, chip address 0xB7), tested on one M1 mini.
- **Newer chips:** the Lunar changelog (M2 Pro/Max HDMI) and DisplayBuddy (M2 HDMI) say the newer chips' HDMI ports work. I found no source covering M3/M4/M5 HDMI input switching specifically.
- **Safest connection:** USB-C/Thunderbolt → DP (or a good USB-C→HDMI dongle).
- **DisplayLink:** never passes DDC.

### Cited Findings
- **MonitorControl README (current):**
  - DDC over the built-in HDMI port is **not supported** on: the 2018 Intel Mac mini; M1 Macs (MacBook Pro 14"/16", Mac mini, Mac Studio); the entry-level M2 Mac mini.
  - It suggests USB-C instead, or BetterDisplay for DDC over HDMI.
  - DisplayLink docks and dongles don't allow DDC on Macs (software dimming only).
  — [MonitorControl README](https://github.com/MonitorControl/MonitorControl)
- **Root cause, per a MonitorControl maintainer (2021-10-29):** on these Macs a DP signal is converted to HDMI by an **MCDP2900** chip. I2C traffic appears to be cut off in firmware after the EDID exchange. A fix would likely need signed Apple firmware. — [MonitorControl Discussion #750](https://github.com/MonitorControl/MonitorControl/discussions/750)
- **Same thread, 2023-03-03 update:** BetterDisplay supports DDC over built-in HDMI on "all versions of M1 and M2 chips" plus the 2018 Intel mini. Lunar supports it on Apple Silicon. MonitorControl had no support. — [Discussion #750](https://github.com/MonitorControl/MonitorControl/discussions/750)
- **BetterDisplay's free/Pro page:** "DDC works through the built-in HDMI port on M1 Macs and the entry-level M2 Mac mini, and on the 2018 Intel Mac mini" (free feature). It also warns: "Some docks and adapters do not pass DDC commands." — [BetterDisplay Free and Pro features](https://betterdisplay.pro/guide/licensing/free-and-pro-features/)
- **Older, conflicting maintainer comment:** the BetterDisplay maintainer once said the HDMI port of recent Macs does not pass DDC and recommended USB-C/DP for input switching. This is undated in my notes and likely outdated given the later claims above. — [BetterDisplay Discussion #1266](https://github.com/waydabber/BetterDisplay/discussions/1266)
- **Lunar changelog:**
  - v5.2.0 (2021-12-29): auto-switch to Gamma on the M1 Pro/Max MacBook HDMI port.
  - v5.3.0 (2022-02-04): detects that port and disables DDC on it.
  - v5.9.0 (2022-12-22): "Adds compatibility for the built-in HDMI port of the newer Apple Silicon Mac devices", with a new adaptive-speed DDC algorithm.
  - v5.9.5 (2023-01-26): "Both Thunderbolt/DP and HDMI connections on M2 Pro/Max should support DDC."
  - Later M3/M4/M5 entries add chip support but don't mention HDMI.
  - Latest version: v6.11.3 (2026-10-25).
  — [Lunar changelog](https://lunar.fyi/changelog)
- **DisplayBuddy (third-party vendor):**
  - The built-in HDMI on M1/M1 Pro/M1 Max/M1 Ultra does not pass DDC/CI cleanly.
  - "the HDMI port of M2 Macs also work fine"
  - Thunderbolt/USB4 ports work fine.
  — [DisplayBuddy troubleshooting](https://displaybuddy.app/troubleshooting); [DisplayBuddy brightness guide](https://displaybuddy.app/control-external-monitor-brightness-on-mac)
- **Recent third-party guide (Dec 2026):** says the HDMI port on every M1 Mac, the entry-level M2 mini and the 2018 Intel mini doesn't pass DDC/CI, and calls USB-C/DP the most reliable connection. — [Halo guide](https://halo-mac.com/guides/what-is-ddc-ci/)
- **New in 2026: m1ddc PR #60, "Add DDC support for M1 built-in HDMI"** (by Krydix, merged by waydabber 2026-08-02):
  - Detects `AppleDCPMCDP29XX` display proxies.
  - Uses chip address **0xB7** for MCDP29xx instead of 0x37, with a longer read delay.
  - Tested only on an **M1 Mac mini + LG HDR 4K over built-in HDMI**.
  — [m1ddc PR #60](https://github.com/waydabber/m1ddc/pull/60)
- **Independent confirmation on M1 Pro MacBook Pro HDMI** (Dell P2723DE, macOS 27.2.1, Nov 2026):
  - `ioreg` shows `DCPAVServiceProxy` with `EPICProviderClass = "AppleDCPMCDP29XX"`.
  - 0x37 reads fail; 0xB7 reads and writes work.
  - m1ddc 1.3.2 controls the display.
  - MonitorControl 4.4.0 still only software-dims; the reporter proposed a patch. No maintainer response yet.
  — [MonitorControl Issue #1942](https://github.com/MonitorControl/MonitorControl/issues/1942)
- **A separate project hit the same thing:** the display answers on 0xB7 instead of 0x37 through the built-in HDMI, and a USB-C hub's HDMI output still blocked DDC. — [lumac issue #1](https://github.com/eliorpom-cmd/lumac/issues/1)
- **Apple's HDMI support page** covers resolution and HDMI-CEC (e.g. Mac mini M4/M4 Pro supports CEC), not DDC/CI. — [Apple Support 108928](https://support.apple.com/en-us/108928)
- **BetterDisplay with a Thunderbolt→DP connection:** a user on an M4 Mac mini had brightness DDC working, but switching to another input showed a black screen and then the monitor returned to the Mac's DP input. The maintainer said input codes vary by monitor and the firmware may not implement the feature (2024-12-14). — [BetterDisplay Issue #3792](https://github.com/waydabber/BetterDisplay/issues/3792)
- **Adapter advice:** a direct USB-C→DisplayPort cable is generally the best option (MonitorControl maintainer). Better USB-C→HDMI dongles relay DDC properly; cheap hubs and adapters often don't. — [Discussion #750](https://github.com/MonitorControl/MonitorControl/discussions/750); [BetterDisplay Discussion #942](https://github.com/waydabber/BetterDisplay/discussions/942); [alikhil.dev](https://alikhil.dev/posts/monitor-input-source-control-mac/)

### Inferences
- **For this user:**
  - **M2 Pro/Max or newer MacBook Pro / Mac mini / Studio (M3/M4/M5):** built-in HDMI DDC very likely works. Lunar and DisplayBuddy say it does for M2-class; nothing says M3+ regressed. Still, test with `m1ddc get input` / `m1ddc set input 15` before coding.
  - **M1-family or entry M2 mini:** use the newest m1ddc (≥ the Aug 2026 build with PR #60) or BetterDisplay; otherwise move the Mac to USB-C→DP or USB-C→HDMI.
  - **Two monitors on one MacBook Air M1/M2:** a base M1/M2 Air natively drives only one external display, so it may already be using a dock. If that dock is DisplayLink, DDC is impossible.
- **Distinguishing feature:** M1-era HDMI goes through the `AppleDCPMCDP29XX` bridge, visible in `ioreg -l | grep EPICProviderClass`. This is a quick diagnostic a custom app can also perform.

### Gaps
- I found no first-party or forum source that explicitly tests **input switching (0x60)** over the built-in HDMI of M3, M4 or M5 Macs. Evidence for M2 Pro/Max+ HDMI is changelog-level ("should support DDC"), not per-model test reports.
- I did not verify whether the BetterDisplay built-in-HDMI workaround on M1 relies on the same 0xB7 trick.
- No source gave a definitive list of USB-C→HDMI adapters or docks that pass DDC. Apple's own USB-C Digital AV Multiport Adapter was not confirmed in this session.

## 3. Existing tools and CLI usage for VCP 0x60

### Takeaway
**m1ddc** (free, MIT, CLI/static lib, Apple Silicon only) and **BetterDisplay** (input switching is a free feature; CLI/URL/HTTP free) are the best building blocks. **Lunar** has input hotkeys, a CLI and LG-specific inputs, but its DDC is free only up to a daily limit (per a 2023 source). **MonitorControl** never shipped input switching: brightness and volume only.

### Cited Findings
- **m1ddc usage:**
  - Commands: `m1ddc set input 15`, `m1ddc get input`, `m1ddc display <UUID> set input 15`, `m1ddc display serial=SALMQS134621 set input 27`.
  - `input` (alias `i`) is VCP 0x60.
  - Common codes: DP1 = 15 (0x0F), DP2 = 16 (0x10), HDMI1 = 17 (0x11), HDMI2 = 18 (0x12), USB-C = 27 (0x1B).
  — [m1ddc README](https://github.com/waydabber/m1ddc)
- **m1ddc display listing:** `display list` lists displays from the macOS scan (online displays). `display list all` scans up to 8 external DDC services directly and reads their EDID, and its numbering is independent of `display list`. — [m1ddc README (raw)](https://raw.githubusercontent.com/waydabber/m1ddc/main/README.md)
- **BetterDisplay (free vs Pro):**
  - Free: DDC input switching, input customization, power control, capability detection, the CLI, the HTTP interface and the custom URL scheme.
  - Free: basic custom keyboard shortcuts. Pro: advanced shortcuts and user-defined custom DDC controls.
  - The 14-day trial includes Pro.
  — [BetterDisplay Free and Pro features](https://betterdisplay.pro/guide/licensing/free-and-pro-features/)
- **BetterDisplay CLI example (2024-10-16):**
  - Command: `/Applications/BetterDisplay.app/Contents/MacOS/BetterDisplay set -ddc=<value> -vcp=inputSelect`, bound to hotkeys with skhd.
  - Codes are shown in Settings → Displays → [monitor] → DDC Input Sources. On a Dell S2722QC: HDMI-2 = 18, USB-C-1 = 25.
  - Requires Accessibility permission.
  — [alikhil.dev](https://alikhil.dev/posts/monitor-input-source-control-mac/)
- **BetterDisplay troubleshooting:** some displays have DDC disabled by default. The fix is to configure the display as a third-party (non-Apple) display under Advanced control settings. — [BetterDisplay Discussion #4160](https://github.com/waydabber/BetterDisplay/discussions/4160)
- **Lunar input switching:**
  - Input Hotkeys exist (redesigned in v5.5.1; v5.3.3 added a 1 s delay before applying brightness after an input switch).
  - CLI: `lunar displays lg input lgHdmi1` (v6.2.0, 2023-07-17) and `lunar set input "HDMI 1 (LG specific)"` (v6.9.6, 2026-01-30).
  - v6.9.2 (2025-10-08) added a CLI toggle to enable or disable DDC per display.
  — [Lunar changelog](https://lunar.fyi/changelog)
- **Lunar pricing:** DDC features free for up to 100 adjustments per day; BetterDisplay DDC free with no limits (as of 2023-03-03; may have changed). — [MonitorControl Discussion #750](https://github.com/MonitorControl/MonitorControl/discussions/750)
- **MonitorControl:**
  - The README describes brightness/volume control with native OSD and does not list input switching. Several open feature requests ask for it.
  - Status: v4.4.0 needed for macOS 27; on Tahoe the native OSD percentage doesn't update.
  — [MonitorControl README](https://github.com/MonitorControl/MonitorControl); [Ecosyste.ms issue listing](https://opencollective.ecosyste.ms/collectives/monitorcontrol/issues?page=3)

### Inferences
- The "MonitorControl removed input switching" premise is not supported by what I found. It appears it was never a shipped feature.
- **Simplest no-code MVP on the Mac:** a hotkey tool (skhd / Shortcuts / Hammerspoon) running `m1ddc display <id> set input 15` for each of the two monitors. Use `display serial=` or the UUID to target each one. A custom Swift app can embed `libm1ddc.a`.

### Gaps
- I did not verify current m1ddc releases or Homebrew availability. The README shows none, though issue #1942 references "m1ddc 1.3.2".
- I did not verify ddcctl (Intel) CLI syntax in this session.
- I did not verify current Lunar pricing, or whether input hotkeys are Pro-only, in 2026.

## 4. Can the Mac switch a monitor back to HDMI while it is showing the PC's DP input?

### Takeaway
This is monitor-dependent and often fails. Most monitors only accept DDC on the active input, and a monitor on another input may disappear from macOS's display list. The robust design is symmetric: **the machine that currently owns the screen sends the switch command** (Mac sends "go to DP"; Windows sends "go to HDMI"), or the Windows side handles both directions if its monitors accept DDC on the inactive input.

### Cited Findings
- **BetterDisplay maintainer:**
  - Some displays accept DDC input switching over a connection that isn't active, but most don't, or only in specific cases (e.g. DDC arriving over DP while the display is in HDMI mode).
  - USB-C is also DP, and a display usually listens to only one DP input at a time.
  - In that thread the user could switch Mac→PC but not back; only the monitor's OSD worked (2023-04-26).
  — [BetterDisplay Discussion #1789](https://github.com/waydabber/BetterDisplay/discussions/1789)
- **Same point in another thread:** "some displays won't accept DDC input change when they are on a different input, but some do"; a user could switch away but not back to the Mac. — [BetterDisplay Discussion #1685](https://github.com/waydabber/BetterDisplay/discussions/1685)
- **m1ddc README:**
  - "Whether a monitor accepts DDC/CI on an inactive input depends on the model."
  - A monitor on another input may not appear in `display list`; `display list all` scans DDC services directly and may still reach it.
  — [m1ddc README](https://github.com/waydabber/m1ddc)
- **Reading the current input:** most displays don't report the current input reliably; m1ddc can be used to test whether one does. — [BetterDisplay Discussion #1789](https://github.com/waydabber/BetterDisplay/discussions/1789); [alinpanaitiu.com](https://alinpanaitiu.com/blog/journey-to-ddc-on-m1-macs/)
- **Bounce-back symptom:** after a DDC switch to the other input, the screen went black and then returned to the Mac's DP input. — [BetterDisplay Issue #3792](https://github.com/waydabber/BetterDisplay/issues/3792)

### Inferences
- The user's topology is favorable for the symmetric design. The Mac uses HDMI and the PC uses DP, which is the "DDC over DP while display is in HDMI mode" case the maintainer called out as sometimes working. So the Windows PC may well be able to switch the monitors from HDMI to DP even while they show the Mac. The reverse (Mac on HDMI pulling them back from DP) is the less likely direction to work.
- **Recommended workflow:** a "send both monitors to the other computer" hotkey on each machine, plus optionally `m1ddc display list all` to try reaching an inactive monitor.
- **Bounce-back:** likely caused by the monitor's auto input detection, since the target input had no signal or was in standby. Turning off "Auto Input Select" in the monitor OSD is a common mitigation. This is a general-knowledge inference, not cited.
- **PC asleep:** when the PC is off or asleep, switching to DP leaves a blank screen and may trigger auto-switch back.

### Gaps
- I found no per-model compatibility list of monitors that accept DDC on an inactive HDMI input from a Mac.
- I found no source on whether macOS keeps the `DCPAVServiceProxy` for an HDMI monitor alive while that monitor is on its DP input (it depends on whether the monitor keeps HPD asserted).

## 5. LG monitors and non-standard input values

### Takeaway
Many LG monitors ignore or "blink" on standard 0x60 values. Mac tools expose an LG-specific "alternate input" path: m1ddc `input-alt` (`I`) with values DP1 = 208, DP2 = 209, HDMI1 = 144, HDMI2 = 145, USB-C/DP3 = 210, and BetterDisplay and Lunar have LG-specific input entries. Exact on-wire details (the alternate VCP code 0xF4 / source address 0x50) are not documented in the sources I read.

### Cited Findings
- **m1ddc `input-alt`** (alias `I`): "Alternate input control on some LG displays." Values: DP1 = 208, DP2 = 209, HDMI1 = 144, HDMI2 = 145; the GitHub page also lists USB-C / DP3 = 210. — [m1ddc README](https://github.com/waydabber/m1ddc); [raw README](https://raw.githubusercontent.com/waydabber/m1ddc/main/README.md)
- **Lunar v6.2.0 (2023-07-17)** added LG-specific inputs for models where "input switching only blinks the monitor but doesn't actually switch the input". Follow-up fixes:
  - v6.2.5/6.2.7: missing LG inputs added to Shortcuts.
  - v6.3.0: stopped caching `isLG` so LG inputs would show.
  - v6.9.6: inputs can be passed to the CLI as shown in the UI, e.g. `lunar set input "HDMI 1 (LG specific)"`.
  — [Lunar changelog](https://lunar.fyi/changelog)
- **BetterDisplay:**
  - Has an LG "alt" input method. Issue #3284 reports LG input switching breaking after an update and regressing again in v3.3.0; the maintainer shipped a test-build fix.
  — [BetterDisplay Issue #3284](https://github.com/waydabber/BetterDisplay/issues/3284)
  - The UI has an "LG" section in the input list (it had no effect on a ViewSonic).
  — [BetterDisplay Issue #3792](https://github.com/waydabber/BetterDisplay/issues/3792)
- **0xF4 elsewhere:** another project's issue refers to "Input Switching (0xF4)", consistent with LG's alternate VCP. — [nubless-monitor-control Issue #13](https://github.com/winb1g/nubless-monitor-control/issues/13)
- **m1ddc HDMI test hardware:** the m1ddc HDMI fix was tested with an LG HDR 4K over M1 mini HDMI. — [m1ddc PR #60](https://github.com/waydabber/m1ddc/pull/60)

### Inferences
- If the user's monitors are LG: try the standard `m1ddc set input 15` first. If the monitor only blinks, use `m1ddc set input-alt 208`. Note that 208/144 = 0xD0/0x90 are LG's alternate codes.
- The Windows side will need the equivalent LG path. Windows `SetVCPFeature` with the default source address may not work for 0xF4; this is consistent with community reports, but not verified here.

### Gaps
- I did not confirm the exact LG alternate protocol from a primary source (VCP 0xF4 and/or I2C source address 0x50 instead of 0x51), nor which LG models need it.
- I found no list of non-LG brands with non-standard 0x60 values. The BetterDisplay maintainer only says codes vary by monitor and suggests reading them from the DDC capability (auto-detection) report. — [BetterDisplay Issue #3792](https://github.com/waydabber/BetterDisplay/issues/3792)
