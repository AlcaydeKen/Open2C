# Open2C — Phase 0: Protocol Discovery Spike

- Status: Draft for approval
- Date: 2026-12-29
- Owner: Ken
- Branch: `feat/open2c-phase-0-protocol`
- Related: [Roadmap](00-roadmap.md), [System overview](../architecture/system-overview.html)

## 1. Goal

Find out what the 8BitDo Ultimate 2C lets a browser read and write over WebHID.

The spike must answer one question before any feature code: **can stock firmware accept stick and trigger settings from the browser without a firmware change?**

This spec defines the spike. It does not add app code.

## 2. Why this gate exists

Public reverse-engineering already points to a risk:

- Stock Ultimate 2C firmware 1.09/1.14 has no host-side setting channel for deadzones, trigger ranges, vibration, button maps, or profiles. Settings live in the firmware image only.
- The vendor HID interface on the wireless model (`2dc8:310a`) uses usage page `0xFF7A`, with output report `0x81` and input report `0x02` (63-byte payloads, 64-byte packets).
- One toolkit (arithon-f / padok) has a live Tuning tab. Its docs say it works **only after a firmware tweak is installed**. That tweak is out of scope for Open2C v1.
- Through the 2.4 GHz dongle, some report `0x81` commands stop at the receiver. The receiver answers identify, RF address, and rumble itself.

These claims come from other people's captures and firmware analysis. They are not yet proven on our hardware. The spike must test them and record evidence.

## 3. Reference review

Check these sources first. Do not copy code or firmware. Record what each source says and how it differs from our captures.

| Source | What it covers | Limits to check |
| --- | --- | --- |
| [ascendedent/8bitdo-Linux-Software](https://github.com/ascendedent/8bitdo-Linux-Software/blob/main/spec/protocol.md) | Ultimate 2C USB identities, HID descriptors, baseline probes, firmware findings | Linux focus; read-only tools; says 2C has no host config channel |
| [vomba/8bitdo-ultimate-2c-apple](https://github.com/vomba/8bitdo-ultimate-2c-apple/blob/main/docs/PROTOCOL.md) | Bluetooth input report, normal vs boot mode PIDs and offsets | Covers firmware patching, not settings; firmware patch is out of scope |
| [arithon-f/8bitdo-ultimate-2c-toolkit](https://github.com/arithon-f/8bitdo-ultimate-2c-toolkit) | Live settings via firmware tweak; dongle and controller firmware versions | Settings need a firmware mod; check exact versions and transport |
| [padok/8bit-modkit](https://github.com/padok/8bit-modkit) | Browser WebHID port of the toolkit; supported modes; controller and dongle protocol crates | Firmware mod focus; GPL-3.0; do not copy code |
| [OpenJoystickDriver test notes](https://github.com/xsyetopz/OpenJoystickDriver/blob/main/docs/testing/8bitdo-ultimate-2c.md) | Input report sizes for `310A` and `301C` receiver modes | Input only, no settings |
| [padctl Ultimate 2C wired](https://github.com/BANANASJIM/padctl/blob/main/devices/8bitdo/ultimate2c-wired.toml) | Input field layout for `301d` | Input only |
| [SDL hidapi driver](https://github.com/libsdl-org/SDL/blob/main/src/joystick/hidapi/SDL_hidapi_8bitdo.c) | Known PIDs, no rumble or sensor on 2C | Input only |

If a source has a license, note it. Code from these sources is not used in Open2C.

## 4. Known device identities to verify

Verify these on our own hardware. Add rows when a new mode appears.

| Mode | Mode / state | VID | PID | HID usage page | Writes allowed in v1 |
| --- | --- | --- | --- | --- | --- |
| Wired | D-Input (normal) | `2dc8` | `301d` | `0xFF7A` vendor app `0x01` plus standard gamepad collection | Yes, after the go/no-go gate |
| Wired | XInput / WUKONG variant | `2dc8` | `310a` or `301b` | XInput on interface 0 (`0xFF`? verify), vendor on interface 2 | Check first |
| 2.4 GHz dongle | Controller on, XInput | `2dc8` | `310a` | Verify per interface | Yes, after the go/no-go gate |
| 2.4 GHz dongle | Controller off | `2dc8` | `301c` | `0xFFA0` (verify) | No (idle receiver) |
| 2.4 GHz dongle | Controller on, D-Input | `2dc8` | `301c` | `0x01` gamepad (verify) | Check first |
| Bluetooth | D-Input | `2dc8` | `301b` | `0x01` gamepad | No (read-only in v1) |
| Bootloader | Update mode | `2dc8` | `3208` | `0x008C` | Never. Not touched by Open2C. |

## 5. Windows interface checks

Windows can block WebHID on XInput interfaces. Check every device mode on Windows before we choose filters.

For each connection mode, record:

1. **Device list via Windows.** Use Device Manager or USBView to list USB interfaces.
2. **VID/PID and product string.** Match the table above.
3. **Interface class and HID usage page per interface.** Look for:
   - Interface 0 as XInput (`FF/5D/01` vendor usage collection, not a plain HID gamepad). Windows' XUSB driver owns it. Windows gives WebHID a substitute XInput layout instead of the raw vendor interface. Expect no config report access here.
   - Standard D-Input gamepad collection: Usage Page `0x01` Generic Desktop, Usage `0x05` Game Pad (or `0x04` Joystick).
   - Vendor collection: Usage Page `0xFF7A`, Usage `0x01` on the wireless model. Also check `0xFFA0` on the dongle when the pad is off.
   - Bootloader: Usage Page `0x008C`.
4. **WebHID filter test.** In a throwaway local HTML page (not committed to the app), call `navigator.hid.requestDevice({ filters: [{ vendorId: 0x2dc8 }] })` and log every `HIDDevice` field: `vendorId`, `productId`, `productName`, `collections` (usage page and usage), and opened report IDs.
5. **What Windows hides.** Record when only the XInput substitute appears, when output reports are rejected, and when the vendor interface is selectable.
6. **Mode switch check.** Test X+Home and B+Home mode switching on the controller. Record how each switch changes VID/PID and usage pages. Confirm the documented Windows path.

Expected outcome to test: standard XInput mode gives Gamepad API input but blocks vendor config over WebHID. D-Input mode on wired USB exposes the vendor interface and is our best write path. The 2.4 GHz dongle must be checked in both controller states.

Do not send any output report during this section.

## 6. Spike tasks and safe sequence

Timebox: 2 to 3 focused sessions with the hardware. Stop when a gate answer is clear.

### Task 0 — Capture setup

- Prepare a local, uncommitted capture page. It logs descriptor bytes and reports as hex.
- Never log or commit serial numbers, RF addresses, or firmware images.
- Keep all work read-only until Task 4.

### Task 1 — Enumerate and read descriptors

- For wired D-Input, wired XInput (if available), dongle XInput, dongle D-Input, and Bluetooth: record VID/PID, firmware/bcdDevice, product string, and every interface.
- Save raw report descriptors as hex in the evidence folder. Do not commit them if they contain a serial or RF address.
- Record which reports exist: report ID, size, direction, and usage page.

### Task 2 — Read-only probes

- Send only known-safe read commands, one at a time, with a timeout of 500 ms:
  - Identify `81 05 00 21 01` and `81 05 c1 00` on the vendor interface.
  - Read descriptor and `getDevices()` output.
- Record replies byte for byte.
- Confirm that a read probe gets a reply on wired D-Input and on the dongle. Note when the dongle answers for itself.
- Do not send erase, program, reset, or bootloader commands. Do not enter update mode.

### Task 3 — Test whether stock firmware has a config channel

Try to find a read path for stick deadzone, trigger range, or trigger mode on stock firmware.

- Use only read requests for addresses that match known layouts from the references.
- If all read requests time out or are refused, record that result. Do not move to blind writes. Go to Section 8.
- If a read path exists, record the exact request and reply for version, firmware, and defaults.

### Task 4 — Write candidates (only if Task 3 finds a channel)

- Only after a read path exists.
- Back up the current value first.
- Change one field by one safe step.
- Read it back.
- Reset to the captured default.
- Try to power-cycle and check if the value survives. Record if the setting is RAM-only or saved.
- Test wired first, then dongle. Do not test Bluetooth writes.

### Task 5 — Support matrix and evidence

- Fill the support matrix: mode, firmware version, usage page, read works, write works, settings save persists.
- Save evidence as short hex snippets and a changelog in the spec. Do not commit raw captures that contain RF addresses or serials.

## 7. Evidence record format

Use one row per test in the final spec:

| ID | Mode | Firmware | Usage page | Request | Reply | Result | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-01 | Wired D-Input | `bcdDevice` | `0xFF7A` | `81 05 00 21 01` | (hex) | Reply | Baseline identify |

For each setting, record:

- Name, report, byte offsets, width, endianness, min, max, step.
- Default value as read from our unit.
- Checksum or sequence field, if any.
- Whether the value is RAM-only or saved to flash.
- A safe write and read-back sequence.

## 8. Go / no-go gate

After Task 3, answer:

- **GO:** Stock firmware exposes a readable and writable path for stick and trigger settings over wired USB or the 2.4 GHz dongle. Phase 3 proceeds as planned.
- **NO-GO:** Stock firmware has no such path, or it needs a firmware mod. Stop. Report to the owner. Do not build fake or browser-only settings that claim to change the controller.

If NO-GO, the owner chooses one option:

1. Narrow the product to read-only driver features and input testing.
2. Move the goal to browser-side input processing (it affects only the app's tester, not games or the OS).
3. Re-scope to a different 8BitDo model that has a documented host config channel.
4. Allow a firmware-mod workflow in a later version, with clear warnings and backups.

This gate needs owner approval before any Phase 2 or Phase 3 work starts.

## 9. Deliverables

- Updated `docs/specs/01-protocol.md` (this file) with:
  - Reference review table.
  - Windows interface check results.
  - Device identity table verified on hardware.
  - Verified protocol section with commands, offsets, ranges, defaults, and checksums.
  - Support matrix for connection modes and firmware versions.
  - Go/no-go decision.
- Small hex evidence snippets and a changelog table. No secrets, RF addresses, or serials.
- Optional local capture page, uncommitted and ignored.

## 10. Out of scope

- Firmware updates, bootloader entry, flash erase, flash program, or reset commands.
- Bluetooth configuration writes.
- App UI, stores, or profile code.
- Copying code or firmware from reference projects.
- Any write without a read path and a backup.

## 11. Approval gate

No Phase 0 capture code or app source files are created until this spec is approved.

After approval, the first code is a small local capture helper only. It reads descriptors and sends the identify probe. It is not part of the app.
