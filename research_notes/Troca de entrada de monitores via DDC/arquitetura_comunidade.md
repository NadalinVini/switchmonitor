# Software KVM with DDC/CI (Mac on HDMI + Windows PC on DisplayPort, 2 monitors): end-to-end architecture and community experience

Scope: architecture patterns, triggers, the "one-way" problem, keyboard/mouse sharing, real-world reports, and reusable open-source projects. Low-level DDC protocol details and per-OS tooling are covered by other researchers. Research date: Dec 2026.

---

## 1. Trigger mechanisms (hotkey, USB event, LAN, Stream Deck, phone/web)

### Takeaway
The most common zero-hardware pattern is **a global hotkey on each machine** that runs a DDC CLI (Hammerspoon/Raycast/Automator + `m1ddc` on Mac; AutoHotkey/WinHotKey + ControlMyMonitor on Windows). The haimgel/display-switch pattern (USB device connect/disconnect) needs a USB switch. Newer tools (ScreenHandoff) trigger the switch from **software-KVM focus changes** (cursor crossing an edge, hotkey, Stream Deck key) and coordinate over the LAN.

### Cited Findings
**Global hotkey per machine (zero hardware, most common)**
- Mac: Hammerspoon binds `Ctrl+Shift+=` to run `m1ddc` and switch the monitor to the desktop's DP input. Linux: the same shortcut is bound in KDE to `ddcutil setvcp 0x60 0x10` to switch back to the Mac's USB-C input. Each machine triggers the switch in the direction it needs. — [Alex Plescan, "Two computers, one monitor, zero fiddling" (Aug 2025)](https://alexplescan.com/posts/2025/08/16/kvm/)
- Mac + PC with **two** monitors: a Windows batch file uses NirSoft ControlMyMonitor, bound to Win+Alt+A with WinHotKey. The Mac uses an Automator "Run Shell Script" Service running `m1ddc`, bound to a keyboard shortcut. Each script switches **both** monitors in one run, addressing them by index. Some monitors take 2–3 s to respond. — [tianmoul/Monitor-Switching-Guide](https://github.com/tianmoul/Monitor-Switching-Guide)
- That guide has inconsistencies: its Mac script sets both monitors to input 7, but the comment says HDMI and the table lists HDMI as 6. The Chinese section gives HDMI1 as 5, the English one as 6. **Input codes vary by brand and model and must be verified per monitor.** — [tianmoul/Monitor-Switching-Guide](https://github.com/tianmoul/Monitor-Switching-Guide)
- Mac and Windows hotkeys via Raycast script commands (Mac side). Its notes say the hotkeys **don't work while the Mac is locked or on the login window**. The Windows side claims to work on the Windows lock screen. — [slovx2/kvm-ddc](https://github.com/slovx2/kvm-ddc) (summary from search snippet; README not fetched in full)
- Mac + gaming PC: `m1ddc` + Hammerspoon hotkey on the Mac, a desktop shortcut + `ddcutil` on Linux. At the office, a Samsung M7 without DDC/CI is switched through the **SmartThings cloud API** (`curl`, triggered by AutoHotkey v2 on Windows or bash on Mac/Linux). That's an example of a non-DDC network trigger. — [Leo Febey, "The Final KVM"](https://www.leofebey.com/blog/the-final-kvm)
- Lunar (macOS) supports up to 3 hotkeys that switch input over DDC (HN comment). — [HN thread on display-switch](https://news.ycombinator.com/item?id=29608967)
- monctl (`evaera/monkey`): `monctl watch` daemon with global hotkeys for inputs or "modes". It also has "hold hotkeys": a mode stays on while a named .exe is focused (Windows only, ignored on macOS). Startup is via HKCU Run on Windows and a LaunchAgent on macOS. — [evaera/monkey (monctl)](https://github.com/evaera/monkey)
- AutoSwitchMonitor (Go, tray app, Windows+macOS): configurable global hotkeys, defaulting to Ctrl+Alt+1/2/3 for DP1/HDMI1/HDMI2, plus USB-device polling. Native Dxva2.dll on Windows; it calls `m1ddc`/`ddcctl` on macOS. It retries each switch 3 times. — [AnderCMD/AutoSwitchMonitor](https://github.com/AnderCMD/AutoSwitchMonitor)

**USB connect/disconnect (display-switch pattern, needs a USB switch)**
- display-switch watches USB connect/disconnect events for one VID:PID and switches all monitors via DDC/CI. Config keys: `usb_device`, `on_usb_connect`, `on_usb_disconnect` (optional), per-monitor sections matched by `monitor_id` substring (first match wins), and `on_usb_connect_execute` / `on_usb_disconnect_execute` to run external programs. Runs on macOS (Homebrew), Windows, and Linux. About 3.5k stars, MIT. — [haimgel/display-switch](https://github.com/haimgel/display-switch)
- The USB switch button itself emits no event, so detecting the device **disappearing or appearing** is the signal. — [HN thread](https://news.ycombinator.com/item?id=29608967) (user BoorishBears)
- Pitfall: empty `monitor_id` values matched **every** display (including an internal one), so each switch hit all displays in turn and the monitors "alternated". The fix was IDs like `#1`/`#2`. v1.0 added retries for failed DDC/CI transactions. — [display-switch issue #62](https://github.com/haimgel/display-switch/issues/62)
- Polling `lsusb` every second was found laggy. udev events were suggested instead. — [HN thread](https://news.ycombinator.com/item?id=29608967) (ranma42, ur-whale, drran, esjeon)
- **Zero-hardware variants of the USB trigger** (from projects reviewed): the trigger device can be any USB peripheral that already moves between machines. One guide suggests a keyboard with a 2.4 GHz receiver, or a programmable or standalone custom key per computer. — [tianmoul guide](https://github.com/tianmoul/Monitor-Switching-Guide). AutoSwitchMonitor's model is "each PC watches for one USB device that passes through the KVM; a PC not on the KVM uses hotkeys only." — [AutoSwitchMonitor](https://github.com/AnderCMD/AutoSwitchMonitor)

**Software-KVM focus change, network coordination, and Stream Deck**
- ScreenHandoff (free, native C++20, Windows 10/11 and macOS 13+, Linux X11 beta, v0.4.0) moves keyboard and mouse between machines on an edge crossing, a hotkey, or **a Stream Deck key**, and **switches the shared monitor's input (DP/HDMI/USB-C) via DDC/CI when focus moves**. Clipboard sync is encrypted. No account, cloud, or telemetry. The site does not say whether it is open source. — [screenhandoff.com](https://screenhandoff.com/)

### Inferences
- For this user (no hardware purchase), the realistic triggers are: (a) a hotkey on each OS, (b) a hotkey on one OS plus a LAN message to a daemon on the other, (c) the edge-crossing or focus event of a software KVM (ScreenHandoff-style). A phone or web UI is just a variant of (b): an HTTP endpoint on an always-reachable daemon.
- Lock and login screens matter. Mac hotkey tools (Raycast, Hammerspoon, Automator Services) run in the user session, so they won't fire at the login window. A LAN daemon (LaunchDaemon or Windows service) avoids that.

### Gaps
- I found no write-up of a phone or web UI specifically for DDC switching. That's plausible (any HTTP-to-CLI wrapper), but no cited project was found.
- Stream Deck integration is cited only for ScreenHandoff. I didn't search for a dedicated Stream Deck DDC plugin.

---

## 2. The "one-way" problem (can the inactive machine pull the monitor back?)

### Takeaway
**Most monitors only accept DDC/CI on the input currently shown.** The robust pattern is that **the active machine switches the monitor AWAY** to the other machine's input, with a mirrored hotkey or daemon on each side. "Switch to myself" works only on monitors that accept DDC on inactive inputs (some Dells do). For this user there's an extra problem: **many Apple Silicon HDMI ports block DDC writes**, so the Mac may not be able to send *any* DDC over HDMI. The fix is a **LAN relay**: the Mac asks the PC to send the command over its DP link. As a last resort, use the monitor's auto-source or the OSD.

### Cited Findings
- "Most monitors only accept DDC on the input currently on screen." A machine that isn't showing can't pull the monitor to itself. The workaround is that **each machine switches the monitor away** to the other machine's input. `wake_on_connect` wakes the gaining machine's screen before switching, "because a sleeping machine offers no signal and the monitor would bounce back." — [evaera/monkey (monctl) README](https://github.com/evaera/monkey)
- display-switch is "one-directional by design": install it on **every** computer, and each switches the monitors *to itself* on its USB-connect event. Switching on disconnect ("away") is problematic: **if the other computer has put the monitors to sleep, they may immediately switch back**. — [haimgel/display-switch](https://github.com/haimgel/display-switch)
- The monitor must accept the DDC input-switch command "from an input source that is not the currently active source" for the switch-to-self model to work. — [display-switch README, as summarized in search results](https://github.com/haimgel/display-switch); for some displays, setvcp 0x60 works only from the device whose input is selected — [ddcutil issue #100](https://github.com/rockowitz/ddcutil/issues/100)
- Alex Plescan's solution was mirrored bindings: Mac hotkey → DP, Linux hotkey → USB-C. "Each machine can trigger the switch in the direction it needs." — [alexplescan.com](https://alexplescan.com/posts/2025/08/16/kvm/)
- A tester found they could switch to the PC but not back from the Mac, because the monitors only listened to DDC on the active input. — [search summary of related guides (kvm-ddc / Monitor-Switching-Guide context)](https://github.com/slovx2/kvm-ddc)
- On DisplayPort, a monitor dropped the active connection when switched away, so the source couldn't switch back (HN, tjoff). One user runs display-switch on **only one** machine and it still switches both ways (HN, 55873445216111), which shows this behavior varies by monitor. — [HN thread](https://news.ycombinator.com/item?id=29608967)
- **Mac HDMI blocks DDC:** MonitorControl says DDC is not supported on "the built-in HDMI port of all M1 Macs (MacBook Pro 14" and 16", Mac Mini, Mac Studio)" and "the built-in HDMI port of the entry level M2 Mac mini". It suggests USB-C instead, or BetterDisplay, which it says offers "full DDC control over HDMI with these Macs as well". — [MonitorControl README](https://github.com/MonitorControl/MonitorControl)
- Lunar's author (alin23) said recent Mac HDMI ports use a converter chip with DDC/CI blocked in firmware. Another user had Lunar working over USB-C/DP on a 2020 MBP but not over HDMI on a Mac Pro. — [HN thread](https://news.ycombinator.com/item?id=29608967)
- **LAN relay pattern (already implemented):** "Apple Silicon Mac mini HDMI ports block DDC/CI writes." ScreenHandoff sends the switch request over encrypted LAN to the paired Windows PC, which issues the command over its own cable. If a monitor disables DDC/CI on inactive ports, it "falls back to Auto-Source signal switching". — [screenhandoff.com](https://screenhandoff.com/)
- AutoSwitchMonitor: macOS DDC requires an end-to-end USB-C/DP path; HDMI conversions often block the channel. Its README also claims Apple Silicon Macs "generally have no physical HDMI port". **That's inaccurate**: MacBook Pro 14/16, Mac mini, and Mac Studio have HDMI, per the MonitorControl list above. — [AutoSwitchMonitor](https://github.com/AnderCMD/AutoSwitchMonitor) vs [MonitorControl](https://github.com/MonitorControl/MonitorControl)
- Displays that change input when they lose signal create a "timing game" (HN, causi). The monitor reverts to the previous input unless the other computer is woken with a keypress (HN, jabl). — [HN thread](https://news.ycombinator.com/item?id=29608967)
- OSD fallback: the monitor's physical controls remain the last resort, but they mean leaving the keyboard. — [alexplescan.com](https://alexplescan.com/posts/2025/08/16/kvm/)

### Inferences
- **Design for this user (Mac=HDMI, PC=DP, both on both monitors):**
  1. **PC → Mac:** the PC is active on DP and sends "set input = HDMI" (switch away). This is the reliable direction because Windows DDC over DP is well supported.
  2. **Mac → PC:** the Mac is active on HDMI. If the Mac's HDMI DDC works (check the model; BetterDisplay may enable it), the Mac switches away to DP. If not, the options are: (a) the **Mac sends a LAN message to a PC daemon**, which sends "set input = DP" over its DP link. That only works if the monitor accepts DDC on the *inactive* DP input, so test each monitor. (b) The Mac blanks or sleeps its displays (`pmset displaysleepnow`) and relies on the monitor's auto-input detection to fall over to DP. That's effectively ScreenHandoff's "Auto-Source" fallback.
  3. Either way, a **daemon on both machines talking over the LAN** is the most general architecture. Each side can then switch locally when it can, and ask the peer when it can't.
- Before writing code, test each monitor for: (i) does it accept 0x60 writes from the inactive DP input? (ii) does the Mac's HDMI pass DDC (`m1ddc`/BetterDisplay)? (iii) how does auto-input detection behave when one source sleeps?

### Gaps
- I found no definitive list of which newer Apple Silicon Macs (M2 Pro/Max, M3, M4) pass DDC over built-in HDMI. MonitorControl lists only the unsupported M1/entry M2 cases, and BetterDisplay's claim was not independently verified. The other researchers (DDC and per-OS tooling) should confirm.
- The user's Mac model and monitor models are unknown, so feasibility of the Mac→PC direction can't be settled without hands-on tests.

---

## 3. Keyboard and mouse sharing without hardware (software KVMs) and gaming caveats

### Takeaway
**Deskflow** is the active open-source upstream (formerly Synergy). **Input Leap is inactive and Barrier is unmaintained.** Synergy 3 is a paid downstream product and not yet protocol-compatible with Deskflow. Mouse Without Borders is Windows-only, and Universal Control is Apple-only, so neither fits Mac+PC. For gaming, **run the server on the gaming PC** so the game reads local raw input; when gaming on a *client*, you need "relative mouse moves" plus locking the cursor to the screen. None of these tools natively trigger DDC. ScreenHandoff is the one found that combines input sharing with DDC switching.

### Cited Findings
- Deskflow: free, open source, "a software KVM (but without the video)". TLS on by default, Wayland support (libei/libportal), clipboard sharing. Windows 10 1809+, macOS 13+ (Apple Silicon CI builds; 12+ for Intel), Linux, FreeBSD. Needs accessibility permission on macOS for the app and the `deskflow` process. — [deskflow/deskflow](https://github.com/deskflow/deskflow)
- Deskflow vs forks: Synergy is a "downstream commercial fork" that sponsors Deskflow. Deskflow interoperates with Input Leap, Barrier, and Synergy 1. "Synergy 3 isn't compatible yet." Input Leap is described as inactive. — [deskflow/deskflow](https://github.com/deskflow/deskflow). A third-party review says Synergy 3 does not talk to Synergy 1/Deskflow/Input Leap. Consistent, but that page has unreliable dates. — [wbcomdesigns](https://wbcomdesigns.com/synergy-alternatives-and-competitors/)
- The Deskflow README mentions no hooks, scripting, screen-switch events, or external-command triggers, so it can't be used directly to fire DDC. — [deskflow/deskflow](https://github.com/deskflow/deskflow)
- Barrier: Symless describes the old fork as no longer developed. Input Leap's README calls Barrier unmaintained. — [Symless: what happened to the old Barrier fork](https://symless.com/synergy/blog/what-happened-to-the-old-barrier-fork); [input-leap/input-leap](https://www.github.com/input-leap/input-leap). Note: Symless is a partisan source.
- Input Leap: last release reportedly 3.0.3 (June 2025) per a review site. AlternativeTo lists it as discontinued. — [AlternativeTo: Input Leap](https://alternativeto.net/software/input-leap/?p=3). Deskflow (unlike Input Leap) supports Wayland. — [openSUSE forum](https://forums.opensuse.org/t/input-leap-to-replace-barrier/190972)
- Older Barrier problems: handle leaks on Windows, no per-display awareness (HN users). One user pairs Barrier with a dummy HDMI dongle. — [HN thread](https://news.ycombinator.com/item?id=29608967)
- Gaming on a Synergy *client*: the mouse may be far too sensitive, or the cursor may jump to another computer. The fix is "Use relative mouse moves" (Synergy 1: server Advanced tab; Synergy 3: Keyboard & mouse section). — [Symless support 224285448](https://support.symless.com/hc/en-us/articles/224285448-Mouse-is-over-sensitive-in-games-on-the-client)
- Known quirks of relative mode: games that switch between absolute and relative mouse (e.g., opening menus) "might behave oddly"; the cursor sometimes jumps to the center; locking the mouse to the screen and enabling relative mode makes games work. — [Symless forum 5422](https://forums.symless.com/topic/5422-relative-mouse-moves-option-for-gaming-on-clients/); [Unknown Worlds forum](https://forums.unknownworlds.com/discussion/152876/mouse-issue-linux-mint-windowsvm-synergy); [Symless forum 6261](https://forums.symless.com/topic/6261-mouse-spin-in-games-on-client/)
- Real setup: the gaming desktop is the **Synergy host/server**, and the cursor crosses the screen edge to control the MacBook. DDC hotkeys do the video. — [Leo Febey, "The Final KVM"](https://www.leofebey.com/blog/the-final-kvm)
- Mouse Without Borders is not available on macOS (a Microsoft "Garage project", now in PowerToys). ShareMouse works Win↔Mac (freemium, proprietary). Universal Control only covers Apple devices. Lan Mouse is a free open-source Win/Mac/Linux option. — [ShareMouse: Mouse without Borders for Mac](https://www.sharemouse.com/mouse-without-borders-mac); [AlternativeTo: Universal Control alternatives](https://alternativeto.net/software/apple-universal-control); [AlternativeTo: MWB alternatives](https://alternativeto.net/software/mouse-without-borders2/?platform=mac)
- ScreenHandoff combines keyboard/mouse/clipboard sharing with DDC switching on focus change. That's the closest found to an end-to-end "software KVM with video switching". — [screenhandoff.com](https://screenhandoff.com/)

### Inferences
- Recommended topology: **physical keyboard and mouse on the Windows PC, PC as Deskflow server, Mac as client.** Games then get native raw input with no forwarding. The Mac (work) tolerates the forwarded input fine.
- In a "switch the whole desk" design (both monitors flip), edge-crossing is awkward because there's no visible neighbor screen. Use a **hotkey to switch focus**, with screen-lock, plus a DDC switch in the same action. Deskflow has no hook, so the user's own daemon would have to (a) register the hotkey itself, then (b) drive DDC and (c) move Deskflow focus, or watch Deskflow logs. ScreenHandoff already does this.
- Because the gaming PC is the server, anti-cheat concerns about injected input on the PC side mostly disappear. The client is the Mac, which receives synthetic events.

### Gaps
- I found no authoritative source on whether anti-cheat systems (Vanguard, EAC, BattlEye) flag the Synergy/Deskflow server process or its low-level hooks on Windows. Unverified.
- No measured latency figures for Deskflow or ScreenHandoff were found.
- Whether Deskflow ships a "relative mouse moves" option equivalent to Synergy's was not confirmed in the Deskflow README.

---

## 4. Bluetooth multi-host keyboards/mice (Logitech Easy-Switch / Flow) as an alternative

### Takeaway
If the user already owns Logitech MX-class devices, **Easy-Switch (1–3 channel button) or Flow** handles keyboard and mouse with zero new hardware. Flow needs Logi Options+ on both machines on the same LAN subnet, and it still doesn't switch video. The DDC trigger would be a separate hotkey or daemon.

### Cited Findings
- Logitech Flow controls up to 3 Windows/macOS computers on the same local network and requires Logi Options+ on each. The computers must be on the same subnet, awake, signed in, on a private network, and allowed through the firewall. — [Logitech Flow](https://logitech.com/software/features/flow.html); [Logi Options+ support hub](https://support.logi.com/hc/articles/1500006416522-All-about-Logi-Options)
- Requirements: Windows 10 build 1903+ or Windows 11. The macOS minimum is inconsistent across Logitech pages (10.15 vs 13+). — [Logitech Flow (en-ca)](https://logitech.com/en-ca/software/features/flow); [Logi Options+ hub](https://support.logi.com/hc/articles/1500006416522-All-about-Logi-Options)
- Discovery failures are reported even on the same subnet/VLAN (Windows 11 + MX Master 4). — [Logitech hub discussion](https://hub.sync.logitech.com/discussions/post/logitech-flow-issue---mx-master-4-on-windows-11-not-discoverable-tgiDvtOtKyCMiwM)
- A keyboard with a 2.4 GHz receiver paired to each computer is suggested as the input half of a DDC setup. — [tianmoul guide](https://github.com/tianmoul/Monitor-Switching-Guide)

### Inferences
- Easy-Switch (pressing a channel button) is a clean "manual trigger": press the channel, then the hotkey on the newly active machine flips the monitors. Or the reverse: a hotkey flips the monitors, then press the channel. Two actions, but no software KVM is involved.
- For gaming, a Logitech gaming mouse on Lightspeed/USB plugged into the PC, plus Bluetooth to the Mac, avoids any forwarded input.

### Gaps
- No source found on whether Easy-Switch channel changes raise an OS-visible event (e.g., HID device disconnect) usable as a display-switch-style trigger without a USB switch. It would be worth testing: the Bluetooth device disconnecting from the PC could act as the "USB disconnect" signal. Unverified.

---

## 5. Real-world write-ups: what worked, what failed, frustrations

### Takeaway
Long-term users report DDC-based "software KVM" setups as **more reliable than cheap hardware KVMs**. The recurring pain points are monitor-specific DDC quirks (no 0x60 on DP, no DDC on inactive input), **Mac HDMI DDC blocking**, slow switches (2–5+ s), **Windows rearranging windows on hot-unplug**, and **auto-input detection plus sleep bouncing the monitor back**.

### Cited Findings
**Worked**
- About 2.5 years of use with dual Dell monitors plus a USB switch, with few problems (jonathanlydall, GordonS). ddcutil on Linux plus a Python script on Windows was "more reliable than any KVM I've ever used" (intrepidhero). ddcutil scripting was "Trivial to set up and works great" (MegaDeKay). — [HN thread](https://news.ycombinator.com/item?id=29608967)
- A Mac+Linux desktop with hotkeys on both sides and the monitor's built-in KVM USB hub, so keyboard and mouse follow the input. — [alexplescan.com](https://alexplescan.com/posts/2025/08/16/kvm/)
- A Mac+gaming PC with DDC hotkeys plus Synergy gives full-quality direct video for gaming. Streaming (Parsec costs money; Sunshine/Moonlight lowers quality) was rejected. — [leofebey.com](https://www.leofebey.com/blog/the-final-kvm)

**Failed or frustrating**
- **Windows window rearrangement:** when switched away over DP, the OS treats it as a disconnect and rearranges windows: "Insanely frustrating" (tjoff). — [HN thread](https://news.ycombinator.com/item?id=29608967). A Dell P2715Q user: if the GPU driver is slow when switching inputs, all windows are shunted to one screen. — [Dell community](https://www.dell.com/community/en/conversations/monitors/p2715q-desktop-reset-when-switching-input/647f7abef4ccf8a8de8f3d6e)
  - Mitigations: **PersistentWindows** (free; restores window positions after display events; run via Task Scheduler at logon; needs admin for elevated windows; may misbehave with fractional scaling). — [kangyu-california/PersistentWindows](https://redirect.github.com/kangyu-california/PersistentWindows); [Level1Techs thread](https://forum.level1techs.com/t/can-i-force-windows-10-to-not-move-my-windows-when-i-use-my-l1kvm/180651). Microsoft's fix for rearrangement after sleep applies from build 21287 onward, but may not cover hot-plug. — [Microsoft DirectX blog](https://devblogs.microsoft.com/directx/avoid-unexpected-app-rearrangement/)
- **DDC quirks:** a Samsung reads the input but can't set it (mmastrac). Only HDMI accepted 0x60, not DP (KMnO4). Many monitors support other VCP codes but not input switching (rektide, nkrisc). An Acer lacked the needed commands (Rebelgecko). A USB-C→DP adapter blocked DDC entirely (alufers). — [HN thread](https://news.ycombinator.com/item?id=29608967)
- **Latency:** 5 s or longer switch delays (kuon, lardo, milofeynman). — [HN thread](https://news.ycombinator.com/item?id=29608967). 2–3 s on some monitors. — [tianmoul guide](https://github.com/tianmoul/Monitor-Switching-Guide)
- **Sleep and auto-input bounce-back:** the monitor reverts unless the other computer is woken (jabl). Displays that auto-switch on signal loss create a timing game (causi). — [HN thread](https://news.ycombinator.com/item?id=29608967). Switching "away" fails if the other computer has put the monitors to sleep. — [display-switch](https://github.com/haimgel/display-switch). monctl's `wake_on_connect` exists for this reason. — [evaera/monkey](https://github.com/evaera/monkey)
- **Mac-specific:** HDMI DDC is blocked on many Apple Silicon Macs (see section 2). An HDMI port on an extension hub sometimes didn't respond to m1ddc, and the fix was moving that screen to USB-C. The Mac needs terminal accessibility permission, and the Homebrew path must be in PATH. — [tianmoul guide](https://github.com/tianmoul/Monitor-Switching-Guide). m1ddc is Apple Silicon only; Intel Macs need other tools. Scripts hardcode display IDs and binary paths. — [alexplescan.com](https://alexplescan.com/posts/2025/08/16/kvm/)
- **Hardware alternatives also fail:** a $250 TESmart switch failed after 6 months (synergy20), a $30 KM switch fails near-daily (lightbendover), and the MSI built-in KVM is USB 2.0 only and can't wake a sleeping desktop from the keyboard. — [HN thread](https://news.ycombinator.com/item?id=29608967); [leofebey.com](https://www.leofebey.com/blog/the-final-kvm)

### Inferences
- With **both computers always connected to both monitors**, the monitor's auto-input-detection is the main adversary. When the active source sleeps, the monitor will hunt to the other live input. Expect to either disable auto-source in the OSD (then DDC becomes mandatory both ways) or exploit it deliberately as the Mac→PC fallback.
- On Windows, consider PersistentWindows from day one. On macOS, the analogous risk is window reshuffling when the Mac loses its HDMI displays. Disabling the Mac's display sleep, or not letting the monitor drop the link, matters.

### Gaps
- I found few Reddit threads directly. Search engines surfaced GitHub, HN, and blogs instead. No specific r/macsetups or r/Monitors write-up with this exact Mac-HDMI/PC-DP two-monitor topology was retrieved.
- I found no cited source on macOS window rearrangement or display-sleep behavior specifically when monitors are switched away via DDC.

---

## 6. Existing open-source and free projects to reuse or extend

### Takeaway
Nothing open source fully matches "two monitors, Mac on HDMI, PC on DP, LAN-coordinated, plus keyboard/mouse". The best building blocks are **display-switch** (mature Rust, cross-platform DDC, USB trigger, exec hooks), **monctl** (hotkeys, switch-away model, wake-on-connect), **AutoSwitchMonitor** (Go tray app, hotkeys plus USB), and **Deskflow** (keyboard/mouse). **ScreenHandoff** (free, open-source status unclear) is the closest end-to-end product, including the Mac-HDMI LAN relay, and is worth trying before building.

### Cited Findings
| Project | What it gives | Status/notes | Source |
|---|---|---|---|
| haimgel/display-switch | USB event → DDC on all monitors; per-monitor inputs; exec hooks; macOS/Win/Linux | ~3.5k stars, MIT; mature; one-directional by design | [GitHub](https://github.com/haimgel/display-switch) |
| Forks: dkonst/display-switch, charlesmst/display-switch | Variants of the above | Activity not assessed | [dkonst](https://github.com/dkonst/display-switch), [charlesmst](https://github.com/charlesmst/display-switch) |
| evaera/monkey (monctl) | Rust CLI and daemon; hotkeys, modes, USB watcher, `wake_on_connect`, MSI vendor HID layer; Win+macOS | Very small (13 commits, 2 stars), no releases | [GitHub](https://github.com/evaera/monkey) |
| AnderCMD/AutoSwitchMonitor | Go tray app; hotkeys + USB polling; Dxva2 on Windows, m1ddc/ddcctl on macOS; 3 retries | Tiny (18 commits, 1 star); unsigned .exe; no network features | [GitHub](https://github.com/AnderCMD/AutoSwitchMonitor) |
| slovx2/kvm-ddc | Mac/Windows hotkeys via DDC; works on Windows lock screen | Chinese README; details from snippet only | [GitHub](https://github.com/slovx2/kvm-ddc) |
| tianmoul/Monitor-Switching-Guide | Step-by-step Mac+PC two-monitor scripts (m1ddc + ControlMyMonitor) | Guide, not software; has code inconsistencies | [GitHub](https://github.com/tianmoul/Monitor-Switching-Guide) |
| 3urobeat/display-input-switcher, SzozdaK/DDC-Trigger, ybnd/ddc-scripts, cr1901/swmon | Other DDC input switchers and triggers | Not evaluated in depth | [display-input-switcher](https://github.com/3urobeat/display-input-switcher), [DDC-Trigger](https://github.com/SzozdaK/DDC-Trigger), [ddc-scripts](https://github.com/ybnd/ddc-scripts), [swmon](https://github.com/cr1901/swmon) |
| fiddyschmitt SimpleKVM | Windows-only GUI DDC KVM | Earlier licensing and binary concerns, since addressed (per HN) | [HN thread](https://news.ycombinator.com/item?id=29608967) |
| ScreenHandoff | KB/mouse/clipboard over LAN + DDC switch on focus change + **LAN relay for Mac HDMI** + Auto-Source fallback + Stream Deck | Free, v0.4.0, Win/macOS stable, Linux beta; open-source status not stated | [screenhandoff.com](https://screenhandoff.com/) |
| Deskflow | KB/mouse/clipboard (no video), TLS | Active upstream; no DDC hooks | [GitHub](https://github.com/deskflow/deskflow) |
| Lunar / BetterDisplay / MonitorControl (macOS) | DDC from macOS; Lunar has input hotkeys; BetterDisplay claims HDMI DDC on M1 | MonitorControl does brightness, not input switching | [HN](https://news.ycombinator.com/item?id=29608967), [MonitorControl](https://github.com/MonitorControl/MonitorControl) |

### Inferences
- Cheapest validation path, before writing code: (1) install the CLI tools and test each direction manually (PC→HDMI over DP, Mac→DP over HDMI, PC→DP while inactive). (2) Try ScreenHandoff, which may already solve everything, including the Mac HDMI limitation. (3) If building your own, a small cross-platform daemon (e.g., Rust or Go, reusing display-switch's DDC code) with a LAN protocol (mDNS discovery + authenticated HTTP or WebSocket) and a hotkey per side covers all six triggers. Deskflow runs alongside for keyboard and mouse, with the PC as server.
- display-switch's `on_usb_*_execute` hooks could chain to a LAN call, but its core trigger still needs USB hardware. A hotkey or LAN daemon is the better fit for the "no hardware" constraint.

### Gaps
- I couldn't confirm ScreenHandoff's license, source availability, or security model beyond "encrypted LAN".
- The latest display-switch release version and date weren't visible in the fetched page.
- The exact current Deskflow release (a third-party site mentions v1.27.0, Oct 2026) wasn't confirmed from the Deskflow releases page.
