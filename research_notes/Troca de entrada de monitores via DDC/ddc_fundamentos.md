# DDC/CI input switching (MCCS VCP 0x60): fundamentals and failure modes

Context for the report writer: the user has a Mac (HDMI into both monitors) and a Windows PC (DisplayPort into both monitors) and wants software-only input switching. Research done 2026-12-13. Most primary evidence is GitHub issues and wikis (ddcutil, m1ddc, display-switch, ddcctl, MonitorControl). Dates are given where the source gives them. Several issues have comments dated 2026, which shows the problems are still current.

## 1. How DDC/CI works, the standard 0x60 values, and how reliable the standard is across vendors

### Takeaway
DDC/CI is a small I2C-based command protocol. It runs over dedicated DDC wires on HDMI/DVI and over the AUX channel on DisplayPort. Input switching is MCCS VCP feature 0x60. The common values are 0x0F DP1, 0x10 DP2, 0x11 HDMI1, 0x12 HDMI2, plus a USB-C value that varies (0x1B is common). These values are a convention, not a guarantee: Microsoft warns that many monitors don't fully implement MCCS, and real monitors use non-standard codes, mislabel them, or ignore 0x60.

### Cited Findings
- DDC/CI was introduced in August 1998. It is a bidirectional link that lets the host send commands to the monitor. The command vocabulary is defined separately in VESA MCCS. MCCS versions: 1.0 (Sep 1998), 2.0 (Oct 2003), V3 (Jul 2006, "did not gain enough industry attention"), 2.2a (Jan 2011, the latest V2). DDC/CI 1.1 was adopted in Oct 2004. — [Wikipedia: Display Data Channel](https://en.wikipedia.org/wiki/Display_Data_Channel)
- The transport differs by connector. DVI and HDMI have dedicated DDC wires. DisplayPort has none and carries EDID/MCCS traffic over its bidirectional AUX channel (added in E-DDC 1.2, Dec 2007). EDID sits at 7-bit I2C address 0x50. — [Wikipedia: Display Data Channel](https://en.wikipedia.org/wiki/Display_Data_Channel)
- Most monitors implement only a few MCCS commands, and some add undocumented ones. Nearly all handle brightness and contrast. — [Wikipedia: Display Data Channel](https://en.wikipedia.org/wiki/Display_Data_Channel)
- Windows API: `SetVCPFeature(HANDLE hMonitor, BYTE bVCPCode, DWORD dwNewValue)` lives in Dxva2.dll (lowlevelmonitorconfigurationapi.h) and has been available since Vista. It takes about 50 ms to return. The handle comes from `GetPhysicalMonitorsFromHMONITOR`. Microsoft's own warning: "Many monitors don't fully implement that standard; so your use of these commands might result in undefined monitor behavior", and it advises physically validating each monitor. — [Microsoft Learn: SetVCPFeature](https://learn.microsoft.com/en-us/windows/win32/api/lowlevelmonitorconfigurationapi/nf-lowlevelmonitorconfigurationapi-setvcpfeature)
- Standard 0x60 values as used by m1ddc (macOS, Apple Silicon): DP1 = 15 (0x0F), DP2 = 16 (0x10), HDMI1 = 17 (0x11), HDMI2 = 18 (0x12), USB-C = 27 (0x1B). — [m1ddc README](https://github.com/waydabber/m1ddc)
- The Rust crate `monitor-input` defines DisplayPort1 = 15, DisplayPort2 = 16, Hdmi1 = 17, Hdmi2 = 18, UsbC1 = 25 (0x19), UsbC2 = 27 (0x1B). This USB-C mapping differs from m1ddc's single USB-C = 27. — [docs.rs monitor-input InputSource](https://docs.rs/monitor-input/0.5.0/monitor_input/enum.InputSource.html)
- display-switch (Rust, cross-platform) accepts named inputs `Hdmi1`, `Hdmi2`, `DisplayPort1`, `DisplayPort2`, `Dvi1`, `Dvi2`, `Vga1`, or raw codes such as `0x10`. It notes that monitor USB-C ports usually report as `DisplayPort2`. — [haimgel/display-switch README](https://github.com/haimgel/display-switch)
- Wikipedia's MCCS article: "Some monitors will only take VCP commands from the active input source, others will take commands from any connected input source." — [Wikipedia: Monitor Control Command Set](https://Www.Wikipedia.org/wiki/Monitor_Control_Command_Set) (from a search snippet)
- MCCS 3.0 pitfall: on a Philips monitor reporting MCCS 3.0, feature 0x60 is typed as "Table" instead of "Non-Continuous". getvcp then reads it incorrectly and setvcp fails. The workaround forces the MCCS version: `ddcutil --mccs 2.2 --display 2 setvcp 60 0x0f`. The same monitor uses 0x00 for USB-C, a value "not listed in any MCCS specification". — [ddcutil wiki: Phillips](https://github.com/rockowitz/ddcutil/wiki/Phillips) (from a search snippet)
- AOC example of non-standard codes: an ddccontrol-db entry lists Input Source Select as 01 = D-SUB, 03 = HDMI, 04 = DisplayPort, which are not the MCCS 0x11/0x0F codes. — [ddccontrol-db AOC2260.md](https://sources.debian.org/src/ddccontrol-db/20251102-1/doc/monitors/AOC2260.md) (from a search snippet)
- Dell U2723QE uses the standard codes: capabilities list 0x0F DP-1, 0x11 HDMI-1, and 0x1B (shown by ddcutil as "Unrecognized value") for USB-C. Users switched successfully with `ddcutil setvcp 60 <value>`. — [Dell community: U2723QE KVM shortcut on Linux](https://www.dell.com/community/en/conversations/monitors/u2723qe-kvm-using-a-keyboard-shortcut-to-switch-in-linux/647fa06af4ccf8a8de56ccc8); [tumfatig.net 2025](https://www.tumfatig.net/2025/software-control-a-dell-monitor-kvm-from-linux/)

### Inferences
- In practice the "standard" is reliable mainly for the 0x0F/0x10/0x11/0x12 codes on mainstream office monitors (Dell U-series, for example). USB-C codes vary (0x19, 0x1B, 0x00, or reported as DP2).
- Software should let users override the code per monitor. display-switch (raw codes), BetterDisplay (customizable codes) and m1ddc (`input` vs `input-alt`) all do this.
- Windows' Dxva2 API only talks to the standard DDC/CI slave with the host as source 0x51. It has no parameter for an alternate source address (see LG below).

### Gaps
- I did not obtain the VESA MCCS 2.2a table itself (it is behind a paywall). The full official list of 0x60 values, including the official USB-C code, is unverified. The 0x19 vs 0x1B USB-C discrepancy between tools remains unresolved.
- The DDC/CI slave address 0x37 (0x6E in 8-bit form) and host source address 0x51 are well known, but no fetched page stated them explicitly. The ddcutil LG wiki does confirm that 0x51 is the normal source address and 0x50 the alternate (see section 2).

## 2. Brands with non-standard values or special handling (LG, Dell, Samsung, ASUS, BenQ, Gigabyte, MSI)

### Takeaway
LG is the most notorious case. Many recent LG models ignore standard 0x60 (the screen blinks and returns to the same input), and they need the vendor VCP 0xF4 sent with I2C source address 0x50 instead of 0x51, using values 0x90/0x91 (HDMI1/2), 0xD0/0xD1 (DP1/DP2 or USB-C), with per-model variations. Samsung has several broken or mislabelled 0x60 implementations, and some models (G9 family) have no DDC on DisplayPort at all. Dell generally follows the standard. Gigabyte M27Q has an open, unsolved 0x60 issue. I found no concrete documented quirks for ASUS, BenQ or MSI.

### Cited Findings

**LG**
- The ddcutil wiki says recent LG monitors "no longer support channel switching via the standard setvcp methods". Some support a non-standard service/factory side channel, "DDC2AB", at source address 0x50 instead of 0x51. Example: `ddcutil -d 1 setvcp xF4 x0090 --i2c-source-addr=x50 --noverify`. `--noverify` "seems required" because these commands don't report back whether the switch succeeded. — [ddcutil wiki: Switching input source on LG monitors](https://github.com/rockowitz/ddcutil/wiki/Switching-input-source-on-LG-monitors)
- LG side-channel 0xF4 values: AUTO 0x00, DP1 0xD0, DP2 0xD1, DP3 0xD2, USB-C 0xD2 (the wiki collides this with DP3), HDMI1 0x90, HDMI2 0x91. — [ddcutil wiki: LG](https://github.com/rockowitz/ddcutil/wiki/Switching-input-source-on-LG-monitors)
- Values confirmed per model on the same wiki:
  - 27UK500-B, 27UL550-W, 27US500-W, 29WN600, 40U990A-W: HDMI1 0x90, HDMI2 0x91, DP 0xD0.
  - 27UN850-W(Y), 27UP850-W, 38BR85QC, 40WP95C-W, 45GX950A-B: same, plus USB-C/TB 0xD1.
  - 32GP750-B, 32GP850-B, 34WN750-B: HDMI1 0x90, HDMI2 0x91, DP1 0xD0.
  - Outliers: 29UM69G uses DP 0xC0 and USB-C 0xE0; 32UD99-W uses DP 0xE0 and USB-C 0xC0.
  - "Explicitly unsupported (according to LG)": GP850, UQ750, GQ900. GP850 also appears in the wiki's "theoretically supported" list, which contradicts this.
  - The wiki is internally inconsistent: one section says 0x50 is used for input and 0x51 for PBP, but the 45GX950A-B note says the reverse.
  - — [ddcutil wiki: LG](https://github.com/rockowitz/ddcutil/wiki/Switching-input-source-on-LG-monitors)
- m1ddc exposes `input-alt` for "some LG displays" with DP1 = 208 (0xD0), DP2 = 209 (0xD1), HDMI1 = 144 (0x90), HDMI2 = 145 (0x91), USB-C/DP3 = 210 (0xD2). — [m1ddc README](https://github.com/waydabber/m1ddc)
- ddcutil issue #100 (opened Dec 14, 2019), LG 29UM69G: `getvcp 60` returns 0x00 and `setvcp 60` only blinks the screen, even with the values listed in the capabilities string (0x0f/0x10/0x11). Brightness, contrast and volume work over the non-active input; only input switching fails. The maintainer concluded it is "clearly a hardware problem in the monitor" with no software fix (Dec 17, 2019). — [ddcutil issue #100](https://github.com/rockowitz/ddcutil/issues/100)
- Later comments on the same issue:
  - 38GN950-B and 39GN950-B fail (Nov 4, 2026): brief black, then back to the original input.
  - 38WR85QC switching works from the inactive HDMI (Jan 12, 2026).
  - 38WN95C works only via PBP control VCP 0xD7 from source 0x51 (value 5 = PBP on; 2 = PBP off showing the sub input; 1 = PBP off keeping the main input). The 0x50/0xF4 trick doesn't work on that model "due to a firmware bug" (Nov 21, 2026).
  - A user ported the 0x50 source-address approach to Windows using Intel's IGCL library (Jul 6, 2026). Another listed Windows tools by GPU vendor (Aug 1, 2026).
  - — [ddcutil issue #100](https://github.com/rockowitz/ddcutil/issues/100)
- LG 32GK850F-B: Mac→PC (`ddcctl -i 17`) worked but switching back did nothing (Sep 2020). LG 27GN950-B: blinks and returns for every value tried (May 2021). — [kfix/ddcctl issue #78](https://github.com/kfix/ddcctl/issues/78)

**Samsung**
- From the ddcutil Samsung wiki:
  - Odyssey G6 and SyncMaster 213T have no DDC.
  - CRG9, G9 and G9 Neo implement DDC/CI only on HDMI, not DisplayPort. For the LC49G95T, a firmware update as of 12/2020 did not fix this, and Samsung support reportedly said DDC/CI isn't implemented on DP.
  - Odyssey G7: DDC works on HDMI and both DPs, but switching between DP1 and DP2 is unreliable.
  - LS32A70: 0x60 reads 0x05 on HDMI; on DP, setvcp needs 0x06 but getvcp reports 0x0f.
  - U32H750: capabilities advertise 0x11/0x12/0x0f, but the observed values are 0x05/0x06/0x0f (MCCS "Composite 1/2" codes), and the capabilities string is malformed.
  - LC49G95T: capabilities list VGA (0x01) and DVI (0x03), though the monitor has 2×DP + HDMI.
  - S32D850: returns a zero-length capabilities string.
  - SyncMaster 730B: capability values are in decimal, not hex.
  - — [ddcutil wiki: Samsung](https://github.com/rockowitz/ddcutil/wiki/Samsung)
- Samsung U28E570 with Mac on HDMI and PC on DP (the same topology as the user's): switching back and forth from the Mac worked (Nov 2020). — [kfix/ddcctl issue #78](https://github.com/kfix/ddcctl/issues/78)
- A Samsung user reported DDC/CI only works from the laptop on HDMI 1, and another got switching working with value 5 for input select. — [Samsung community thread](https://r1.community.samsung.com/t5/monitor/ddc-ci-support/m-p/23232337/highlight/true) (from a search summary)

**Dell**
- U2723QE / U3821DW: standard codes work (0x0F, 0x11, 0x1B for USB-C). — [Dell community U2723QE](https://www.dell.com/community/en/conversations/monitors/u2723qe-kvm-using-a-keyboard-shortcut-to-switch-in-linux/647fa06af4ccf8a8de56ccc8)
- Older Dell models (U2414H) accept DDC/CI only over the active input. A Dell forum answer: to switch back from HDMI to VGA, the command must be sent over the HDMI connection. — [Dell community: DDM cannot switch back](https://www.dell.com/community/Monitors/DDM-cannot-switch-back-to-previous-input/td-p/6176002) (from a search summary)
- Dell 2412M: Mac→Windows worked, Windows→Mac did not (Dec 2020). — [kfix/ddcctl issue #78](https://github.com/kfix/ddcctl/issues/78)
- Dell PBP/PIP: writing 0x60 changes only the primary input, and a read returns whichever input was changed last. m1ddc has separate `pbp-input` and `kvm` controls for Dell. — [m1ddc README](https://github.com/waydabber/m1ddc); ddcutil search snippet via [ddcutil issue #163](https://github.com/rockowitz/ddcutil/issues/163)
- U2723QE users report monitors changing input on their own until auto-switch is turned off in the OSD (2025). — [Dell community: U2723QE two-on-four computers auto switch](https://dell.com/community/en/conversations/monitors/u2723qe-two-on-four-computers-auto-switch-issue/67b1efabe285725a69dcfadc) (from a search summary)

**Gigabyte**
- M27Q: `ddcutil setvcp 60 0x12` doesn't switch, although power/sleep over DDC works (May 2024). The maintainer suggested the monitor may not follow MCCS values and to try others. The issue was still open in Dec 2024 with no solution. — [ddcutil issue #421](https://github.com/rockowitz/ddcutil/issues/421)

**ViewSonic / Lenovo / others**
- ViewSonic VX3480 on a Mac mini: choosing HDMI in BetterDisplay gave a black screen and a return to DP. A custom value was the workaround. A Lenovo L24 worked fine. — [BetterDisplay issue #3132](https://github.com/waydabber/betterdisplay/issues/3132) (from a search summary)
- Lunar's developer: some monitors report 0x60 as implemented but "blink" (go black for a second and return) for any value. "There's no software fix for these monitors." He also saw some DDC command sequences hard-lock monitors until the power cable was pulled (Aug 2022). — [Alin Panaitiu, "Weird monitor bugs"](https://notes.alinpanaitiu.com/Weird%20monitor%20bugs)

### Inferences
- The "blink and return" symptom is the signature of a firmware that accepts 0x60 but won't switch. For LG, the next step is to try 0xF4 via source 0x50. For other brands, try alternative codes taken from the capabilities string or found by trial (0x01–0x06 range).
- On Windows, the LG 0x50 side channel can't be reached through Dxva2 (it has no source-address parameter). It needs GPU-vendor I2C APIs (NVAPI, AMD ADL, Intel IGCL), as the Jul 2026 IGCL port in issue #100 shows. On macOS, m1ddc/BetterDisplay already implement `input-alt`.

### Gaps
- I found no concrete, citable per-model quirks for ASUS, BenQ or MSI input switching. Searches returned nothing brand-specific. The user should test their exact models.
- Whether ViewSonic/AOC alternative codes generalize is unknown.

## 3. Can a non-active-input computer send the switch-back command? Standby and auto-input behavior

### Takeaway
This is the main feasibility risk. Behavior is model-specific. Many monitors (several LG and Dell models) process DDC/CI, or at least 0x60, only from the currently active input, so the Mac on HDMI cannot pull the monitor back from DP. Others (Samsung U28E570, LG 38WR85QC, ASUS PG32UCDM via USB-C) do accept it. Robust designs do a "push" from the active machine: each machine runs the software and switches the monitor away from itself, coordinated by a hotkey, the network, or a USB-event trigger, rather than relying on "pull".

### Cited Findings
- ddcctl issue #78 ("Can switch display from Mac to Windows but not back", Sep 2020):
  - A commenter says that on his monitors DDC is only accepted on the active input, speculating that only the active input's I2C bus is routed to the microcontroller.
  - The maintainer (kfix) agreed it matched his experience.
  - Counter-example: Samsung U28E570 worked both ways from the Mac.
  - — [kfix/ddcctl issue #78](https://github.com/kfix/ddcctl/issues/78)
- ddcutil maintainer (May 2024): 0x60 skips verification because "the monitor may not respond on the input it just left". — [ddcutil issue #421](https://github.com/rockowitz/ddcutil/issues/421)
- LG 38WN95C firmware analysis (Nov 2026): DDC/CI replies only come from the active input's port, and inactive inputs return a null message. On 29UM69G, other VCPs (brightness, volume) work on the inactive input but 0x60 doesn't. On 38WR85QC, switching from the inactive HDMI works. — [ddcutil issue #100](https://github.com/rockowitz/ddcutil/issues/100)
- m1ddc: displays on another input may vanish from macOS's display list while their DDC link still works. `m1ddc display list all` scans DDC services directly and can show entries marked "no matching macOS display". Whether a monitor answers on an inactive input "depends on the model". ASUS PG32UCDM is cited as answering over USB-C. — [m1ddc README](https://github.com/waydabber/m1ddc)
- display-switch: switching on disconnect is unreliable because "if the other computer has put the monitors to sleep, they can immediately switch back to the original input". The author recommends installing the app on every computer. Its model: watch a USB device (e.g. a USB switch for keyboard/mouse), switch to input X on connect and Y on disconnect. — [haimgel/display-switch README](https://github.com/haimgel/display-switch)
- Windows treats a monitor moved to another input as unplugged and collapses the desktop. Switching back to a DP PC that slept while the monitor was on HDMI can fail to re-sync (Dell S2716DG). The workaround was to have the DP input selected before waking. — [Dell community: DisplayPort auto detect](https://www.dell.com/community/en/conversations/monitors/displayport-auto-detect-windows-7/647f3207f4ccf8a8de83de81); [Dell community: S2716DG DP will not wake](https://www.dell.com/community/Monitors/S2716DG-A07-DP-will-not-wake-with-two-inputs/td-p/6072794) (from search summaries; older threads)
- Monitor OSD options such as "DP Hot-Plug Detection", "Input Priority" or "Auto-Switch Input" affect whether an input stays alive or the monitor hunts for a signal. — [HP community: Monitor Auto Switching](https://h30434.www3.hp.com/t5/Desktop-Video-Display-and-Touch/Monitor-Auto-Switching/m-p/9400907) (from a search summary)
- Dell G-Sync gaming monitors: "the Nvidia G-sync module will be turned off after the monitor enters sleep mode" to meet power limits. — [Dell FAQ for Gaming and Alienware monitors](https://www.dell.com/support/kbdoc/en-us/000131796) (from a search summary)

### Inferences
- Recommended architecture: an agent on both the Mac and the PC.
  - To go Mac→PC, the Mac (active on HDMI) sends 0x60 = DP1 (0x0F).
  - To go PC→Mac, the PC (active on DP) sends 0x60 = HDMI1 (0x11).
  - The trigger crosses machines via a LAN message, a shared hotkey, or a USB-switch event, as in display-switch.
  - This avoids the "inactive input" problem entirely and works on far more monitors than single-machine pull.
- Auto-input-switch should probably be OFF. Otherwise a monitor that loses signal (for example, the other machine sleeps) will hunt back to the other input, as display-switch describes.
- On Windows, when the monitor is showing the Mac, the DP display may be removed from the desktop topology, so `GetPhysicalMonitorsFromHMONITOR` may not yield a handle. Pull from Windows may be impossible even on monitors that would accept it, unless lower-level GPU I2C APIs are used. This is inference and was not directly verified.

### Gaps
- No systematic compatibility database of "accepts 0x60 on inactive input" exists. Evidence is per-issue anecdotes.
- I did not verify whether Windows keeps a DP monitor enumerated (and DDC-reachable) while it displays another input. The answer likely depends on the monitor's HPD behavior and the GPU driver.

## 4. Does DDC/CI need OSD enabling? Failures over cables, adapters, MST hubs and docks (including Mac ports)

### Takeaway
Yes. Many monitors have an OSD "DDC/CI" toggle, sometimes off by default, and it must be on. DDC breaks most often through MST hubs and docks, some converters, cheap extenders and switches, and certain Mac HDMI ports. Direct GPU-to-monitor DP or HDMI is the reliable baseline. This matters for the user because the Mac is on HDMI.

### Cited Findings
- MonitorControl troubleshooting: some monitors have a DDC setting in the OSD, which must be enabled. Compatibility depends on monitor and cable makers. DisplayPort has the highest reported success rate and HDMI the lowest. — [MonitorControl wiki: Monitor Troubleshooting](https://github.com/MonitorControl/MonitorControl/wiki/Monitor-Troubleshooting)
- Mac ports where MonitorControl reports no DDC: 2018 Intel Mac mini HDMI, M1 and entry-level M2 Mac mini HDMI, Mac Studio HDMI, M1 MacBook Pro 14/16" HDMI, and M2 Pro/Max Macs (both USB-C and HDMI). The same page says BetterDisplay supports these (all DDC features free) and Lunar supports them except the 2018 Mac mini HDMI. This is old info, likely improved since; it is MonitorControl's limitation list, not Apple's. — [MonitorControl wiki: Monitor Troubleshooting](https://github.com/MonitorControl/MonitorControl/wiki/Monitor-Troubleshooting)
- Lunar's developer said Lunar 4.5.1 had full DDC on M1 "except for the HDMI port of the Mac Mini, that port has never worked" (2021 era). — [MacRumors thread](https://forums.macrumors.com/threads/lunar-monitor-control-brightness-not-working-with-m1.2269179/); [TidBITS 2021](https://tidbits.com/2021/08/05/total-eclipse-of-the-mac-lunar-controls-third-party-displays/) (from a search summary)
- m1ddc: Intel Macs are unsupported. Supported paths are USB-C/DP Alt Mode and "supported built-in HDMI ports". Reads default to a 50 ms wait, and "no valid reply" errors may need a higher `--read-wait`. — [m1ddc README](https://github.com/waydabber/m1ddc)
- Docks and MST:
  - Docks using DisplayPort MST "don't properly work with DDC on Mac". — [MonitorControl issue #1403 mirror](https://git.tdem.in/MonitorControl/MonitorControl/issues/1403) (from a search summary)
  - On Linux with i915, I2C over AUX fails through docking stations but works when connected directly (2017). — [freedesktop intel-gfx list](https://lists.freedesktop.org/archives/intel-gfx/2017-May/127395.html) (from a search summary)
  - ddcutil-related report: Lenovo TB dock ports lacked DDC/CI while the laptop's HDMI worked, and a USB-C→HDMI adapter lacks DDC/CI "only if it is an MST device". — source as summarized by search (Launchpad/freedesktop threads; not fetched directly)
- Dell DDM guidance: "some low-cost extenders, hubs or converters may not support DDC/CI properly". A switcher without explicit DDC/CI or CEC support is incompatible with DDM. — [Dell community: DDM not supported with HDMI switcher](https://www.dell.com/community/en/conversations/monitors/ddm-not-supported-with-hdmi-switcher/647f7d62f4ccf8a8debd0687); [Dell P2421D manual p.20](https://www.manualslib.com/manual/2718023/Dell-P2421d.html?page=20) (from search summaries)
- Twinkle Tray (Windows) notes that DDC/CI "may be off by default" and that some hubs and converters strip DDC/CI. — [Twinkle Tray wiki: Display Detection & Support Issues](https://github.com/xanderfrangos/twinkle-tray/wiki/Display-Detection-&-Support-Issues) (from a search summary)
- Long or marginal Thunderbolt/DP cables: holding the data channel busy for more than a few ms can drop the signal or force a lower resolution/refresh. — [Alin Panaitiu, "Weird monitor bugs"](https://notes.alinpanaitiu.com/Weird%20monitor%20bugs)
- On one monitor, DDC worked only on the HDMI 1.4 port, while the HDMI 2.0 port gave "DDC communication failed". The ddcutil maintainer notes failures are often malformed packets, fixable with longer delays (`--sleep-multiplier`). — [ddcutil issue #424](https://github.com/rockowitz/ddcutil/issues/424); [ddcutil discussion #402](https://www.github.com/rockowitz/ddcutil/discussions/402) (from a search summary)

### Inferences
- For the user: if the Mac is an M1 or entry-level M2 Mac mini, or a Mac Studio, the built-in HDMI port may give no DDC. Using a USB-C/Thunderbolt→HDMI (non-MST) or USB-C→DP cable instead is the commonly reported fix.
- The Windows PC's direct DP links from a discrete GPU are the most reliable path.
- Avoid daisy-chaining (MST) and docks for the monitors that need switching.

### Gaps
- I couldn't confirm the current (2026) status of DDC on M2 Pro/Max/M3/M4 HDMI ports with first-party sources. MonitorControl's list may be outdated, and BetterDisplay claims broader support.
- I found no hard data on "cheap HDMI cables" breaking DDC. Passive cables normally carry the DDC pins; the evidence of breakage involves active devices (switches, extenders, MST, docks).

## 5. Does reading VCP 0x60 report the current input correctly? Are capability strings reliable?

### Takeaway
Not reliably. Reads can return 0x00 (LG), a different code from the one that must be written (Samsung LS32A70: write 0x06, read 0x0f), the last-changed PBP input (Dell), or nothing at all from an inactive port. Capability strings are a starting hint but are often wrong, malformed or empty. Treat them as suggestions and let users calibrate codes empirically.

### Cited Findings
- LG 29UM69G: `getvcp 60` returns "Invalid value (sl=0x00)". The maintainer explains that LG UltraWides answer unsupported codes with "No Error" and all-zero bytes. In the Nov 2026 analysis, polling 0x60 can still detect OSD input changes on the 38WN95C because inactive ports return null. — [ddcutil issue #100](https://github.com/rockowitz/ddcutil/issues/100)
- Samsung mismatches:
  - LS32A70: read and write codes differ.
  - U32H750: capabilities advertise 0x11/0x12/0x0f but the monitor uses 0x05/0x06/0x0f, and the caps string is malformed.
  - LC49G95T: capabilities list VGA/DVI on a DP/HDMI monitor, and some features answer even though they are not declared.
  - S32D850: zero-length capabilities.
  - Several models report inconsistent MCCS versions between the caps string and VCP 0xDF.
  - — [ddcutil wiki: Samsung](https://github.com/rockowitz/ddcutil/wiki/Samsung)
- LG 29UM69G advertises 0x0f/0x10/0x11 in its capabilities string but ignores them. — [ddcutil issue #100](https://github.com/rockowitz/ddcutil/issues/100)
- Dell U2723QE's working USB-C code 0x1B is shown as "Unrecognized value" by ddcutil's capabilities parser. — [Dell community U2723QE](https://www.dell.com/community/en/conversations/monitors/u2723qe-kvm-using-a-keyboard-shortcut-to-switch-in-linux/647fa06af4ccf8a8de56ccc8)
- Philips: a 0x00 USB-C value and the MCCS 3.0 "Table" typing break reads. ddcutil's own guidance is to take values from capabilities, while noting the capabilities string is sometimes wrong. — [ddcutil wiki: Phillips](https://github.com/rockowitz/ddcutil/wiki/Phillips) (from a search snippet)
- m1ddc: `get input` may need a longer `--read-wait` (e.g. 80 ms). Reads retry up to 4 times, and a failed read exits with status 1. — [m1ddc README](https://github.com/waydabber/m1ddc)
- Dell PBP: a read of 0x60 returns the most recently changed input. — ddcutil search snippet via [ddcutil issue #163](https://github.com/rockowitz/ddcutil/issues/163)
- The LG side channel (0xF4 @ 0x50) gives no confirmation, so `--noverify` is required. — [ddcutil wiki: LG](https://github.com/rockowitz/ddcutil/wiki/Switching-input-source-on-LG-monitors)

### Inferences
- Don't build the switch logic on "read current input, then toggle". Use explicit target codes per monitor, write without verifying (fire and forget), and optionally confirm through the OS (the display appearing or disappearing) rather than a 0x60 readback.
- Provide a calibration step where the user tries the candidate codes from the caps string plus the common alternatives (0x0F/0x10/0x11/0x12/0x1B; 0x01–0x06; LG 0x90/0x91/0xD0/0xD1 via 0xF4@0x50).

### Gaps
- No quantitative data on how often 0x60 reads are correct across the market.

## 6. Gaming monitors with G-Sync modules: is DDC/CI supported?

### Takeaway
I found no authoritative source. The evidence is thin and mixed: Dell excludes G-Sync gaming monitors from its DDC-based Display Manager, and one report on an ASUS G-Sync module monitor says only brightness and contrast work over DDC. Treat DDC input switching on hardware G-Sync module monitors as uncertain and test it.

### Cited Findings
- Dell documentation lists "Gaming monitors using Nvidia-based G-sync technology" among monitors where Dell Display Manager (DDC-based) may not work, and lists the AW3418DW as not supported by DDM. — [Dell C3422WE manual p.20](https://www.manualslib.com/manual/2872862/Dell-C3422we.html?page=20); [Dell Gaming/Alienware FAQ](https://www.dell.com/support/kbdoc/en-us/000131796) (from search summaries)
- G-Sync (module) replaces the monitor's usual scaler with an Nvidia-made module. — [Wikipedia: Nvidia G-Sync](https://Www.Wikipedia.org/wiki/Nvidia_G-Sync) (from a search summary)
- A Blur Busters user with an ASUS PG27AQN (G-Sync module) reports only brightness and contrast working via DDC commands. — [Blur Busters forum](https://forums.blurbusters.com/viewtopic.php?p=98437) (from a search summary; not fetched directly)
- An older (2018-era) Linux report on the ASUS PG279Q (G-Sync module): ddccontrol found "no monitor supporting DDC/CI". This may have been an NVIDIA Linux driver issue rather than the monitor. — [NVIDIA forums: GDDCcontrol survey](https://forums.developer.nvidia.com/t/survey-gddccontrol-issues-with-nvidia-drivers-i2c-monitor-display-ddc/63901) (from a search summary)
- On Dell G-Sync monitors the module powers off in sleep mode. — [Dell Gaming/Alienware FAQ](https://www.dell.com/support/kbdoc/en-us/000131796) (from a search summary)

### Inferences
- Classic G-Sync module monitors (v1) often have few inputs (sometimes a single DP plus HDMI), and the module limits OSD and DDC features. Input switching via 0x60 on them is high-risk.
- Newer "G-Sync Compatible" monitors (no module, standard scalers) and the 2024+ MediaTek-integrated G-Sync scalers are probably closer to normal scaler behavior. This is unverified.

### Gaps
- I found no primary source (NVIDIA or a monitor maker) stating whether G-Sync module firmware implements DDC/CI or VCP 0x60. Per-model testing is required.
- No data on 2024–2026 MediaTek "G-Sync Pulsar" scalers and DDC.
