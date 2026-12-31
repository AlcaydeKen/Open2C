# Open2C — v2.0.0: Multi-Controller Expansion, Guarded Onboard Writes & Universal Brand

- Status: Approved and implemented — released as v2.0.0 (2027-01-01). Persistent writes stay disabled until hardware gates G1 and G2 pass.
- Date: 2026-12-31
- Owner: Ken
- Branch: `feat/v2-0-multi-controller-and-writes`
- Related: [Roadmap](00-roadmap.md), [Phase 0 protocol](01-protocol.md), [v1.2 spec](06-v1-2-universal-capabilities.md)

## 1. Goal

Open2C v2.0.0 expands the read-only studio into a multi-controller platform with guarded hardware writes:

1. **Drivers and explorer:** add Sony DualSense (`054c:0ce6`) read-only telemetry and volatile LED/rumble/trigger preview, add the 8BitDo Ultimate 2 Wireless (`2dc8:6012` family) `Onboard Read/Write` capability for profiles, trigger ranges, and compiled macros, and add a `#/controllers` Device Switcher / Supported Controllers Explorer.
2. **Guarded onboard writes:** add an `Onboard Write Engine` that requires a full backup, byte-level diff, SHA-256 checks, explicit opt-in confirmation, read-back verification, and a restore path. Add the opt-in 8BitDo Ultimate 2C custom firmware unlock and recovery workflow.
3. **Universal identity:** move UI copy from 2C-specific branding to a device-agnostic controller studio while keeping all existing routes, storage keys, data attributes, and tests backward-compatible.

Stock Ultimate 2C v1.09 stays read-only. No write happens without a verified driver, a saved and re-verified backup, an explicit user action, and a confirmed read-back.

## 2. Evidence and release gates

Protocol facts come from public references and must be confirmed on owner hardware before any persistent write is enabled. We do not copy code from reference projects.

| Device | Public evidence | What Open2C must verify on hardware |
| --- | --- | --- |
| Sony DualSense `054c:0ce6` | USB input report `0x01` (64 bytes), output report `0x02`, feature `0x20` for firmware; touchpad, battery, trigger-effect status, LED, rumble, and adaptive trigger fields are documented by the Linux `hid-playstation` driver and community protocol notes. | Exact report lengths, telemetry offsets, preview output bytes, and reset behavior on the owner unit. |
| 8BitDo Ultimate 2 Wireless | Config channel is vendor usage page `0xFF7A` on wired `2dc8:310b` or `0xFFA0` on dongle `2dc8:6013`, with output `0x81` and input `0x02`, 64-byte packets, a 1592-byte config record, 3 slots, trigger ranges at `176 + 8s`, and macro flash commands `0x102`/`0x103`/`0x104` (4 KiB per area, 32-byte transfers). Public notes place the config channel on `310b` and `6013`, not on the `6012` DInput identity. | Which identity and interface the owner unit exposes, firmware allowlist, full record read, write and commit, macro area layout, backup, and restore. |
| 8BitDo Ultimate 2C `2dc8:310a` | Phase 0: stock v1.09 has no host config channel. Bootloader identity is `2dc8:3208`, usage page `0x008C` (untested in Phase 0). | Bootloader read, verified custom-firmware marker, post-unlock config read/write, stock backup restore. |

**Finding for approval:** the request names `2dc8:6012` as the `Onboard Read/Write` identity. Public evidence says `6012` is the controller's DInput/receiver-facing identity with no config interface, and writes use wired `310b` or dongle `6013`. This spec matches the `2dc8:6012` identity as requested, but the capability tier is evidence-based. Writes are enabled only when a matching config endpoint passes hardware verification. If the owner unit exposes only `6012`, it stays read-only or on Gamepad API fallback and the UI says why. Wired `310b`/dongle `6013` may be used for writes instead. Approve this evidence-based tier or reject this spec.

Release gates:

- **G0 — Safe scaffolding:** drivers, catalog, explorer, branding, read-only telemetry, backup/diff planners, and disabled write UI. No persistent write is sent.
- **G1 — Hardware capture:** owner-approved captures, descriptors, firmware labels, and fixture tests for each driver. Until G1 passes, every persistent-write `writeVerified` flag stays `false`.
- **G2 — Write enablement:** backup → diff → confirm → write → read-back → restore is proven on real hardware for one driver. Only then can that exact driver, firmware, and descriptor set enable writes. Mocks and unit tests do not satisfy G2.

## 3. Workstream 1 — Multi-controller drivers and explorer

### 3.1 Driver model

1. Keep detection in pure TypeScript under `src/device/drivers/`. Do not import React or DOM APIs.
2. Keep `8bitdo-u2c` and `universal-gamepad` behavior and the exact `8bitdo-u2c` detection result unchanged. Add only optional fields for new drivers (`telemetryReports`, `previewOutputs`, `onboardWrites`, `writeReason`) so existing assertions stay stable.
3. Registry order: `8bitdo-u2c`, `sony-dualsense`, `8bitdo-u2-wireless`, `universal-gamepad`. The first matching vendor driver wins; the fallback is last.
4. Match rules:
   - `sony-dualsense`: USB `054c:0ce6` plus top-level gamepad collection (`usagePage 0x01`, usage `0x04`/`0x05`); telemetry turns on only when the report map exposes input report `0x01` and feature report `0x20`.
   - `8bitdo-u2-wireless`: `2dc8:6012`, `2dc8:310b`, or `2dc8:6013`; `Onboard Read/Write` only when the config endpoint matches the verified firmware and descriptor digest. A bare `6012` without a verified config endpoint is `Vendor Read-Only Telemetry` when it exposes read-only telemetry, else `Gamepad API` fallback input with a clear reason.
   - `8bitdo-u2c`: unchanged (stock v1.09 = `Vendor Read-Only Telemetry`). Unlocked firmware adds a separate verified variant after G1.
   - `universal-gamepad`: unchanged.
5. WebHID filters add `{ vendorId: 0x054c }` and the Ultimate 2 filter set `{ vendorId: 0x2dc8 }` for pages `0xff7a` and `0xffa0` only where WebHID accepts them; keep the existing generic gamepad filters. Permission errors fall back cleanly.
6. Detection never opens or sends to a device. No driver sends a probe to learn its own tier.

### 3.2 Sony DualSense (`sony-dualsense`)

- Tier: **Vendor Read-Only Telemetry**. No persistent config writes. Preview output is volatile and resets when the user stops it or the session ends.
- **Input telemetry (USB `0x01`, 64 bytes, offsets include report ID):**
  - Battery byte at `53`: low nibble `0–10` (10% steps), high nibble charging state (`0` discharging, `1` charging, `2` full, other = unknown). Show percent, state, and "USB".
  - Touch points at bytes `33–40` (two 4-byte points): bit 7 of byte 0 = no contact, bits 0–6 = id, 12-bit X/Y on a `1920×1080` pad. Show both points as text and an SVG pad trace.
  - Trigger feedback at byte `42` (right) and `43` (left): high nibble effect state, low nibble stop position. Label this "Hardware trigger status". Also show the app's last preview effect as "Preview state" (not a hardware readback).
  - Firmware feature `0x20` (read-only) for version. Do not read `0x09` pairing info, serials, or Bluetooth MAC addresses.
- **Volatile preview (USB `0x02`, fixed length confirmed in G1):** opt-in panel with lightbar RGB, player LEDs, weak/strong rumble (`0–100%`), and left/right trigger effect presets (`off`, `feedback`, `weapon`). Use only fields needed for the preview; keep audio, speaker, haptics, and microphone fields neutral. On stop, disconnect, tab close, or unmount, send the neutral report (`rumble 0`, lightbar off, trigger effects `off`). A preview is never stored and never classified as `Onboard Read/Write`.
- **Bluetooth DualSense** stays on the Gamepad API fallback in v2.0.0. No Bluetooth output reports, CRC, or feature activation in this milestone.
- Round-trip codec tests use captured USB fixtures. A malformed or short report is ignored, not partially applied.

### 3.3 8BitDo Ultimate 2 Wireless (`8bitdo-u2-wireless`)

- Tier: **Onboard Read/Write** only after G1/G2. Otherwise `Vendor Read-Only Telemetry` or fallback, with the reason shown.
- **Protocol contract (verify with G1 fixtures):**
  - Vendor config collection on usage page `0xFF7A` (wired `310b`) or `0xFFA0` (dongle `6013`), or another interface only if the owner capture proves it. Output report `0x81`, input report `0x02`, 64-byte packets including the report ID.
  - Request frame: `81 04 | u16 cmd | u16 sub | u16 len | u16 crc | u32 total | u32 offset | data` (up to 45 data bytes). Answer: `02 04 | u16 4 | u16 cmd | u16 len | u16 crc | u32 total | u32 offset | data`. Integers little-endian; `crc` = CRC-16/MODBUS over data.
  - Commands: device info, read config, write config, commit to flash, pause/resume input reports; macro read/write/erase (`0x102`/`0x103`/`0x104`, 4 KiB per area, 32-byte transfers). Exact command bytes live in one codec module with captured fixtures.
  - Config record: 1592 bytes, 3 profile slots. Allowlisted editable fields: profile name (16 chars, UTF-16BE) and trigger ranges at `176 + 8s` (left/right start/end, `0–255`). All other bytes and flags are preserved byte-for-byte. Protected fields include slot flags, CRC, mode, active slot, unknown feature bits, and any byte not in the allowlist.
  - Compiled macros: map the existing 60 fps `CompiledMacroPayload` to the macro record only for step kinds the hardware format proves it supports. Reject unsupported kinds, excess steps, or excess duration with a clear reason. Never drop or approximate steps silently.
- UI at `#/onboard` (Onboard writer): connected-device summary, three slot cards, profile name, trigger range start/end, macro slot assignment, and "Prepare write". Stock/read-only devices see why writes are disabled.

### 3.4 Device Switcher / Supported Controllers Explorer

1. Add route `controllers` at `#/controllers`, label **Controllers**, in the Device group with a lucide icon. Keep all existing routes and hashes unchanged.
2. Add a pure catalog (`src/device/drivers/catalog.ts`) with one entry per driver: name, driver id, VID/PIDs, connection modes, capability tier, protocol summary, report/command names, telemetry fields, preview fields, write fields, firmware/evidence status (`Hardware verified`, `Protocol reference — capture pending`, `Fallback only`), limitations, and safety notes. No network data.
3. `#/controllers` shows a searchable, filterable card list and a detail panel with tabs **Overview**, **Capabilities**, **Protocol**, **Safety**. A "Connect" button calls the existing connect flow. Users can inspect all controllers with no hardware connected. Do not claim live data without a connected device.
4. Replace the disabled Hardware Stage "Device slot" menu with the catalog list. The connected device and tier are highlighted. Selecting a catalog entry only previews it; it does not fake a connection. Keep existing data attributes (`data-driver-id`, `data-capability-tier`, `data-device-driver`, `data-device-tier`, `data-connection-driver`, `data-connection-tier`) and the default `8BitDo Ultimate 2C` label.
5. Connection page adds a DualSense telemetry summary and an Ultimate 2 slot status card when relevant. Existing U2C probes, labels, and status text stay.

## 4. Workstream 2 — Guarded Onboard Write Engine and Ultimate 2C unlock

### 4.1 Invariants

- A write requires all of: `writeVerified` driver; exact VID/PID, usage page, firmware, and descriptor digest match; full backup downloaded and re-verified; non-empty byte diff; completed opt-in modal; active WebHID session. No fallback, generic HID, Bluetooth, or unknown firmware writes.
- Never write on page load, connect, profile save, macro preview, trainer, or timer. Only the explicit **Write to controller** action sends write/commit commands.
- One write session at a time. Any disconnect, HID error, or unmount cancels before commit and returns to a safe state. A completed commit is never reported as "cancelled".
- Protected bytes cannot be changed. Reject a plan if the diff touches a non-allowlisted byte. No arbitrary hex editor.
- All new persistent writes are disabled by default until G2. E2E and unit tests use a mock transport and never count as hardware verification.

### 4.2 Backup format and checksum

- Use Web Crypto SHA-256. No new dependency.
- Strict Zod schema `open2c-backup`, version 1: `createdAt`, `appVersion`, `driverId`, `controller` (`vendorId`, `productId`, `productName`, `firmwareLabel`, `transport`), `descriptorSha256`, `coverage: 'full'`, `sections[]` (`id`, `offset`, `length`, `encoding: 'base64'`, `data`, `sha256`), and root `sha256`. Cap decoded size at 8 MiB; reject unknown keys and truncated sections.
- Full coverage means the complete config record with every macro area the write can touch, plus every region included in the driver's declared backup manifest. Partial backups are rejected. For bootloader firmware backup, include the full flash image and its manifest.
- Download file name: `open2c-backup-<driverId>-<firmware>-<timestamp>.json` via local Blob and `downloadTextFile`. Warn that backups may contain unique device identifiers; they stay local.
- After download, require the user to re-select that backup file. Recompute SHA-256, compare it with the in-memory capture, and compare the current device read with the backup. Any mismatch blocks the write until a new backup is made.

### 4.3 Byte diff and confirmation

- Diff table: offset, section/field, current hex, proposed hex; group identical bytes; show changed-byte count, affected regions, size, SHA-256 of current and proposed images. The plan preview never sends HID reports.
- Confirmation modal is strict and explicit: summary of changes; checkboxes for "I saved and verified the backup", "This changes hardware settings", "I understand the warranty and online-game risk", and a typed confirmation (`WRITE`). No "don't ask again". Focus trap, labelled controls, Escape cancels before any send. The button stays disabled until every requirement passes.
- Progress shows read, backup, diff, write, read-back, commit, and verify phases. Cancel is available only before commit.

### 4.4 Execution, read-back, and restore

1. Read the complete current record; confirm it matches the backup and plan baseline.
2. Send only changed allowlisted chunks (max 45 data bytes for Ultimate 2); recompute CRC fields in the codec. Pause/resume input reports if the driver requires it; always resume on error.
3. Read back each written region and compare bytes before commit. If mismatch, stop and do not commit.
4. Commit to flash, then re-read the full record and compare its SHA-256 with the proposed image. Show **Verified** only on an exact match.
5. On failure, keep the session and offer **Restore backup** using the same engine and confirmation. Never silently retry, erase, or "fix" values. Restore uses the saved backup as the proposed image.
6. Record operation metadata and results in the local report log, never full backup contents.

### 4.5 8BitDo Ultimate 2C custom firmware unlock workflow

- Available only for wired `2dc8:310a` at `0xFF7A`. Show it as an advanced, opt-in flow, separate from normal writes. Warnings: warranty, brick risk, anti-cheat/online-game risk, and "stock backup is required".
- **Step 1 — Preflight:** identify stock firmware and confirm v1.09; verify descriptor and firmware against the verified fixture. Unknown firmware stops the flow.
- **Step 2 — Stock backup:** read the full flash in verified bootloader mode (`2dc8:3208`, page `0x008C`), hash it, and download the backup file. If the bootloader read path is not verified for this unit, the flow stops and states that a safe stock backup is unavailable. No backup means no unlock.
- **Step 3 — Unlock guide:** in-app step-by-step instructions and external-tool links shown as plain text (no network fetch). Open2C v2.0.0 does not bundle, download, or flash firmware images. If the user chooses to flash externally, they first enter the SHA-256 of the firmware file they selected so it is recorded in the backup record.
- **Step 4 — Post-unlock verification:** reconnect, run identify, confirm the known custom-firmware marker and descriptor digest, and read the config region. Only then does the U2C driver gain a verified write variant for trigger ranges and compiled macros. Writes still use the full engine above.
- **Bootloader recovery:** always available from `#/onboard` and Support. Detect bootloader mode (`2dc8:3208`), block normal writes, show the saved backup name/SHA-256, verified entry/recovery steps, and a "Restore stock firmware" action only when the bootloader write path is verified. Otherwise show documented external recovery steps. Never send unknown bootloader commands, erase, or program commands outside the verified restore path.
- Any trigger curve sent to hardware must be exactly representable by the supported hardware settings. If a multi-point curve cannot be represented, block it with the unsupported points listed. Never flatten a curve silently.

### 4.6 Routes and actions

- Add `#/onboard` route, label **Onboard writer**, in the Studio group. All existing routes stay.
- Macros and Trigger curves pages gain **Prepare onboard write** only for a write-ready device. Otherwise the button is disabled with the reason. It opens `#/onboard` with the selected macro or curve. Existing save, trainer, and preview behavior stay app-only.

## 5. Workstream 3 — Universal brand identity

1. Use device-agnostic marketing copy: "Open2C — Universal Controller Studio" and "Controller diagnostics, telemetry, and guarded onboard tools for modern controllers." Do not make the Ultimate 2C the default identity in the hero, footer, Support intro, or page descriptions.
2. Update Landing, App shell tagline/status, Connection, Support, Open2CLogo tagname, and landing hardware cards to show the driver catalog rather than a single "flagship" device.
3. Preserve backward compatibility:
   - All routes and hashes, including `#/connection`, `#/tester`, `#/diagnostics`, `#/curves`, `#/profiles`, `#/macros`, `#/remap`, `#/calibration`, `#/report-log`, `#/support`.
   - Storage keys: `open2c-theme` in `localStorage` and IndexedDB `open2c` version 2 (`profiles`, `macros`). No new storage keys or DB version bump in v2.0.0. Backups are downloaded files.
   - Test anchors: `Open2C home`, `Launch Driver`, `Supported Hardware`, `Stock v1.09 limit`, `Read-only diagnostics.` note, primary navigation labels, and existing data attributes. Keep the stock notice's lead text and `role="note"`; add that guarded writes require a verified driver, backup, and opt-in.
4. Keep strict CSP, self-hosted fonts, and zero network calls. Bump `package.json` to `2.0.0` only in the release step.

## 6. Security, accessibility, and tests

- Treat backup files, device names, firmware strings, and file metadata as untrusted. Strict Zod validation, size caps, React escaping, no `dangerouslySetInnerHTML`.
- Keep pure layers pure: codecs, detection, backup/diff/plan math, and state transitions in `src/device/` and `src/domain/`. HID send calls live only in transport modules. No send calls in macros, explorer, or tests of pure logic.
- Accessibility: keyboard-operable modals with focus trap and return focus, labelled fields, live status (`role="status"`), text plus color for tiers/status, SVG telemetry with `role="img"` and text alternatives, no timer-only information.
- Bound memory: cap backup size, diff rows, macro steps, telemetry sample buffers; remove HID listeners, rAF loops, timers, and store subscriptions on unmount/disconnect; always send the neutral preview report on exit.
- Unit tests: driver matching and no-throw fallbacks for all four drivers; DualSense codec with synthetic fixtures and malformed/short reports; Ultimate 2 frame/CRC/codec, allowlist, and macro limits; backup schema/hash/rejection of partial or oversized files; diff protection; write-engine state machine blocking missing backup, mismatched backup, stale read, protected byte, cancel, disconnect, read-back mismatch, and restore; U2C unlock gate and recovery state.
- E2E (mock HID): `#/controllers` explorer and Device Switcher without hardware; DualSense battery/touchpad/preview and neutral reset; full mock write flow with backup download/re-upload, diff, modal, read-back, and restore; U2C unlock blocked without backup; branding smoke on existing routes. Keep existing E2E tests passing.
- Hardware validation before G2: capture and record evidence in `docs/specs/01-protocol.md` or a linked protocol note. Do not commit serials, RF addresses, or full firmware images.
- Checks before handoff: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (strict CSP check passes), `npm run test:e2e`, gstack review, and owner browser review. Update README, roadmap, protocol notes, and architecture diagram after implementation.

## 7. Files

**Modify:** `src/device/drivers/{types,registry,8bitdo-u2c,universal-gamepad}.ts` and tests; `src/device/hid/permissions.ts`; `src/stores/connectionStore.ts` and tests; `src/device/protocol/reports.ts`; `src/components/ui/{HardwareStage,Open2CLogo,StockLimitNotice}.tsx`; `src/app/{App,routes}.tsx` and tests; `src/features/connection/{ConnectionPage,SupportPage}.tsx`; `src/features/landing/LandingPage.tsx`; `src/features/macros/MacrosPage.tsx`; `src/features/trigger-curves/TriggerCurvesPage.tsx`; `package.json`; `README.md`; `docs/specs/{00-roadmap,01-protocol}.md`; architecture diagram; affected E2E specs.

**Create:** `src/device/drivers/{sony-dualsense,8bitdo-u2-wireless,catalog}.ts`; `src/device/protocol/{dualsense,ultimate2}.ts`; `src/device/onboard/{types,sha256,backup,diff,engine,8bitdo-u2-wireless,8bitdo-u2c-unlock}.ts`; `src/device/onboard/transport.ts`; `src/domain/onboard.ts`; `src/stores/onboardStore.ts`; `src/features/controllers/{ControllersPage,ControllerExplorer}.tsx`; `src/features/onboard/{OnboardWriterPage,BackupPanel,DiffPreview,ConfirmWriteModal,UnlockWorkflow,RecoveryGuide}.tsx`; colocated unit tests; `tests/e2e/{controllers,onboard-write,u2c-unlock,dualsense}.spec.ts`; `docs/recovery/8bitdo-u2c-unlock.md`; this spec.

## 8. Step-by-step tasks

1. **Drivers and catalog (G0).** Add pure types, DualSense and Ultimate 2 driver definitions, catalog, registry updates, and unit tests. Keep `writeVerified` false for new drivers.
2. **Explorer and branding (G0).** Add `#/controllers`, catalog-driven Device Switcher, telemetry cards, and universal copy. Preserve routes, storage keys, and test anchors. Run shell/route tests.
3. **Read-only protocol codecs (G0).** Add DualSense input/feature parsing and Ultimate 2 frame/record parsing with fixtures. Add DualSense opt-in preview with neutral reset. No persistent writes.
4. **Onboard engine core (G0).** Add backup schema, SHA-256, diff, protected-byte checks, plan/state machine, and tests. Add disabled `#/onboard` UI and backup/diff/confirmation components.
5. **Ultimate 2C unlock UI (G0).** Add warnings, backup gate, guide, recovery guide, and blocked states. Keep bootloader commands and firmware flashing disabled until G1/G2.
6. **G1 hardware capture.** Capture owner hardware evidence for DualSense, Ultimate 2 Wireless (`6012` and any `310b`/`6013` config interface), and U2C bootloader/custom firmware. Confirm the `6012` identity finding. Record firmware and descriptor allowlists.
7. **G2 write enablement.** Enable Ultimate 2 writes only after backup → diff → write → read-back → commit → restore passes on hardware. Then enable U2C unlocked writes only after stock backup and recovery pass. Update safety copy.
8. **Verification and handoff.** Run all five checks, gstack review, browser review, and hardware smoke notes. Stop for owner approval before commit, merge, tag, or deploy.

## 9. Out of scope

- Bluetooth config writes, Bluetooth DualSense output reports, and mobile WebHID.
- Downloading, bundling, or in-app flashing of firmware images; arbitrary bootloader commands; erasing or programming outside the verified restore path.
- Persistent DualSense configuration, audio haptics/speaker/microphone control, or DualSense Edge-specific features.
- Writes for `universal-gamepad`, stock U2C v1.09, unknown firmware, or unverified interfaces.
- Arbitrary byte editing of config records, cloud backups, accounts, telemetry, new storage keys, or new runtime dependencies.
- Additional controller drivers beyond DualSense, Ultimate 2 Wireless family, Ultimate 2C, and Universal Gamepad.

## 10. Approval gate

No v2.0.0 source or test file is created or edited until the owner approves this spec. Approval confirms the evidence-based `2dc8:6012` tier rule in Section 2. Implementation starts with G0 on `feat/v2-0-multi-controller-and-writes`, one small task at a time. Persistent writes stay disabled until G1 and G2 pass.
