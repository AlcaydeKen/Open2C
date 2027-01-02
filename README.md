# Open2C

Open2C is a local-first, browser-based diagnostics studio for modern controllers. It reads controller identity, probe replies, and live input in the browser, and it offers app-only tools for trigger curves, profiles, button remap preview, guided calibration, visual macros, and a controller health scorecard. The v2.0.0 release adds a multi-controller driver registry, a controller explorer, Sony DualSense telemetry with volatile LED/rumble preview, and a guarded onboard write engine with a backup, diff, read-back, commit, and restore flow. The v2.1.0 release moves device facts into declarative JSON manifests, adds a connected-device switcher and 4-step readiness pipeline on `#/onboard`, and adds a read-only Probe & Ready New Device wizard. The v2.2.0 release adds bootloader detection and guided recovery: a declarative `bootloader` manifest block, automatic `2DC8:3208` detection in a locked `Bootloader Mode` status, an entry wizard, baseline backup snapshots, backup SHA-256 validation, and recovery receipt export. The v2.3.0 release adds a four-stage guarded WebHID firmware flasher and stock backup/restore engine on `#/onboard` with a hard `[0x6000, 0x19000)` address firewall. Persistent writes stay disabled until hardware verification gates G1 and G2 pass for a driver, firmware, and descriptor.

## v2.3.0 features

- **Guarded USB firmware flasher (`#/onboard`)**: heading **Guarded USB firmware flasher (2DC8:3208)** with four numbered stage cards (Locked, Ready, In progress, Verified, Blocked, Failed). The hard address firewall refuses every erase or program target below `0x6000` or at or above `0x19000`; bootloader `0x0000–0x5FFF` and upper flash stay read-only.
- **Stage 1 — stock flash readback**: reads `[0x6000, 0x19000)` in 46-byte chunks, downloads a raw `0x13000` `.bin` and an `open2c-flash-backup-receipt` v1 `.json` with image, payload, and tail SHA-256 values, then requires the downloaded `.bin` to be re-selected and SHA-256 verified. Read-only; no erase or program command is sent.
- **Stage 2 — image verification, patch catalog, and sector diff**: accepts full `.bin` (`0x13000`), app-only `.bin` (`0x12400`), and vendor `.dat` (`0x1241C`) up to 1 MiB, checks target/header/`KNLT`, requires the metadata-only verified allowlist or an exact session-only SHA-256 pin with a separate confirmation checkbox, and shows an aligned 19-sector diff plus an exact byte diff. No binaries are bundled.
- **Built-in community patch catalog**: when the Stage 1 backup payload matches stock v1.09 SHA-256, Stage 2 shows verified upstream tweaks from `8bitdo-ultimate-2c-toolkit` and `Pad8Lab` with descriptions, address ranges inside `[0x6000, 0x19000)`, computed output SHA-256, and direct GitHub source links. The catalog stays locked for other stock digests; local `.bin`/`.dat` loading remains available.
- **Stage 3 — sector erase/program and readback**: requires one active `2DC8:3208` bootloader, verified Stage 1 backup, valid differing Stage 2 image, typed `FLASH`, and the warning checkbox. Erases only differing sectors, blank-checks them, programs in 46-byte chunks without crossing 256-byte pages, reads each sector back, and verifies the full footprint SHA-256. No automatic retry or reset on failure. **Flash verified image** stays hard-blocked while `firmwareFlasherVerified` is `false`; **Restore Stage 1 stock backup** uses the verified backup.
- **Stage 4 — reset and normal-mode check**: sends reset once, closes the bootloader session, and requires normal-mode `2DC8:310A` re-enumeration within 15 seconds. No automatic retry; **Check again** polls only.
- **Hardware gate G3**: the built-in `8bitdo-u2c` manifest keeps `firmwareFlasherVerified: false` until the owner completes the real-hardware backup/write/restore/reset test. A dev-only mock HID hook lets E2E tests exercise the pipeline; production builds cannot enable Stage 3 writes.

## v2.2.0 features

- **Declarative bootloader definitions**: the manifest schema adds an optional strict `bootloader` block (`bootloaderPid`, `usagePage`, `entryComboSteps`, `restoreProtocolVerified`, optional read-only probes and display copy). Only the built-in `8bitdo-u2c` manifest declares one: `2DC8:3208` on usage page `0x008C`, with `restoreProtocolVerified: false`.
- **Bootloader driver matching**: a device matching a manifest's `bootloader.bootloaderPid` and `bootloader.usagePage` resolves to that manifest's driver (`8bitdo-u2c` / `8BitDo Ultimate 2C`) with the `Bootloader Mode` tier. Normal read-only probes and onboard writes stay locked in this mode.
- **Bootloader recovery panel (`#/onboard`, `#/support`)**: auto-detects `2DC8:3208` on page `0x008C`, offers a bootloader-only **Connect Bootloader Device** picker, and shows the model-specific entry wizard (**Unplug USB** -> **Hold L1 + R1 while connecting wired USB** -> **Check for bootloader 2DC8:3208**).
- **Baseline backup and recovery receipt**: **Download baseline backup** writes a local `open2c-backup` v1 JSON labelled as a baseline configuration and probe snapshot (not raw flash firmware bytes). **Validate backup file** checks SHA-256 and model match. **Export recovery checklist & checksum receipt** downloads a local JSON receipt with no firmware bytes.
- **No unverified writes**: the panel never sends unknown, erase, program, or flash commands. In-browser restore stays disabled until a manifest sets `restoreProtocolVerified: true` with hardware evidence.

## v2.1.0 features

- **Declarative device manifests**: VID/PID filters, HID usage pages, read-only probe commands, capability flags, and onboard slot schemas come from strict Zod-validated JSON manifests (`open2c-device-manifest` v1). Four built-in manifests ship with the app and drive the driver registry in the same order: `8bitdo-u2c`, `sony-dualsense`, `8bitdo-u2-wireless`, `universal-gamepad`.
- **Custom manifests (`#/controllers`)**: the **Device manifests** panel lists built-in and custom manifests, imports a `device-manifest.json` file (64 KiB cap, strict schema, max 32 stored, built-in ids rejected), exports, and deletes custom entries. Custom manifests appear in the catalog and Device Switcher with a **Custom (unverified)** badge. They never enable persistent writes and never run probes on connect.
- **Connected device switcher (`#/onboard`)**: tracks multiple WebHID controllers in one session, shows each device with its driver label and VID:PID, lets you switch the active device, and adds **Connect another controller**. Each device keeps its own backup state; disconnect removes only that device and selects the next one.
- **4-step readiness pipeline (`#/onboard`)**: **Manifest Matched** -> **Channel Verified** -> **Backup & SHA-256 Verified** -> **Ready to Write**, with text plus icon for each step and a clear blocked reason. Custom or unverified manifests stop at Channel Verified and stay at Ready to Write = false.
- **Probe & Ready New Device wizard (`#/onboard`)**: **Inspect device** reads only WebHID metadata and descriptors (collections, usage pages, report IDs/lengths from `reportMap`). **Run read-only probes** is opt-in and sends only allowlisted `readOnly: true` manifest commands (custom manifests need explicit confirmation). **Export device-manifest.json** downloads a validated custom draft (`generated-draft`, `writeVerified: false`) that never invents onboard offsets.
- **IndexedDB `open2c` v3**: adds a `manifests` store. Existing profiles and macros survive the v2 -> v3 upgrade unchanged.

## v2.0.0 features

- **Controller explorer (`#/controllers`)**: searchable, filterable catalog of every supported driver with Overview, Capabilities, Protocol, and Safety tabs, plus a Connect action. Works with no hardware connected.
- **Device Switcher**: the Hardware Stage device menu uses the driver catalog. Selecting an entry previews it only and never fakes a connection.
- **Driver registry**: four drivers in match order: `8bitdo-u2c`, `sony-dualsense`, `8bitdo-u2-wireless`, `universal-gamepad`. Capability tiers are evidence-based.
- **Sony DualSense telemetry (`054c:0ce6`)**: battery and charging state, touchpad points, hardware trigger status, firmware from feature report `0x20`, and an opt-in volatile LED/rumble/trigger preview on output report `0x02`. The preview sends a neutral report on stop, disconnect, or close. No persistent config writes.
- **8BitDo Ultimate 2 Wireless (`2dc8:6012`, `2dc8:310b`, `2dc8:6013`)**: config record read and guarded write engine for profile names and trigger ranges. `2dc8:6012` is the DInput identity with no proven config channel, so it stays read-only or on the Gamepad API fallback with a clear reason. Persistent writes need usage page `0xFF7A` on wired `2dc8:310b` or `0xFFA0` on dongle `2dc8:6013` and stay disabled until G1 and G2 pass.
- **Onboard writer (`#/onboard`)**: full backup download as `open2c-backup` v1 JSON with SHA-256 checks, re-verification of the downloaded file, byte-level diff with a protected-byte allowlist, strict typed confirmation (`WRITE`), read-back before commit, full-record verify, and restore. Stock and read-only devices show why writes are disabled.
- **Ultimate 2C unlock and recovery**: opt-in, advanced workflow with warranty and brick warnings, preflight, stock backup gate, plain-text guide, and bootloader recovery guidance (`2dc8:3208`, page `0x008C`). Open2C never bundles, downloads, or flashes firmware images. Bootloader read/write paths stay disabled until verified.
- **Universal brand**: device-agnostic copy across the Landing, App shell, Connection, Support, and logo. All v1.x routes, storage keys, labels, and data attributes stay unchanged.

## v1.x features

- **Connection**: WebHID session, device info, and the two approved read-only probes (`identify` and `c1`) with firmware label.
- **Input tester**: live buttons, D-pad, stick positions, and trigger bars from the Gamepad API.
- **Diagnostics**: stick circularity analyzer, Gamepad API polling rate analyzer, and the universal 15-second health scorecard with A–D grades and a local JSON report.
- **Trigger curves**: app-only trigger response curves with a live chart, presets, and custom points.
- **Profiles**: local profile CRUD in IndexedDB, apply to curves and remap, and local JSON export/import.
- **Button remap**: app-only one-to-one remap preview saved in profiles.
- **Calibration**: guided app-only stick and trigger checks.
- **Macros (`#/macros`)**: 60 fps / ms visual macro timeline with button, stick, and trigger steps; 3 loop modes; Zod-validated IndexedDB `macros` store; live Combo Timing Trainer. Macros are app-only unless written through the guarded onboard flow on a verified device.
- **Report log**: opt-in, in-memory log of probe traffic and input changes (capped at 5000 entries, off after reload), with clear and local export. Onboard write actions log metadata and hashes only, never full backup contents.
- **Support**: live browser checks, firmware limits, and bootloader recovery notes.
- **Light and dark theme**: warm alabaster light theme and neutral obsidian dark theme, saved in `localStorage`.
- **Driver registry and capability detection**: `src/device/drivers/` classifies any WebHID or Gamepad API controller into `Onboard Read/Write`, `Vendor Read-Only Telemetry`, or `Universal Gamepad Fallback`.

## Browser and hardware support

| Area | Support |
| --- | --- |
| WebHID device inspection | Desktop Chromium browsers: Chrome, Edge, Brave, Opera. Needs HTTPS or `localhost`. No Firefox, Safari, or mobile WebHID support. |
| Gamepad API input | Other modern browsers where the Gamepad API is available. Covers the input tester, diagnostics, macros, health scorecard, and trigger curves for any controller. WebHID is still required for probes. |
| 8BitDo Ultimate 2C | 8BitDo Ultimate 2C, VID:PID `2DC8:310A`, usage page `0xFF7A`. Stock v1.09: Vendor Read-Only Telemetry. Bootloader `2DC8:3208` on `0x008C` resolves to `8bitdo-u2c` with the locked `Bootloader Mode` tier for guided recovery only. |
| 8BitDo Ultimate 2 Wireless | `2DC8:6012`, `2DC8:310B`, `2DC8:6013`. Read-only telemetry on wired `310b` / dongle `6013`; guarded onboard writes disabled until G1 and G2 pass. Bare `6012` falls back with a reason. |
| Sony DualSense | `054C:0CE6` USB with input report `0x01` and feature report `0x20`. Vendor Read-Only Telemetry plus volatile preview. Bluetooth DualSense uses the Gamepad API fallback. |
| Generic controller | Any Gamepad API controller works through the Universal Gamepad Fallback. WebHID vendor probes stay limited to registered drivers. |
| Firmware | 8BitDo Ultimate 2C stock v1.09 (`0x6d`). |

Connection modes:

| Mode | Status |
| --- | --- |
| Wired USB Ultimate 2C (`2dc8:310a`, firmware v1.09) | Tested on 2026-12-29. Identify and c1 probes answer. No host settings channel was found. |
| Ultimate 2C bootloader (`2dc8:3208`, page `0x008C`) | Owner hardware test on 2027-01-02 confirmed detection, baseline backup download, and SHA-256 validation. v2.3.0 Stage 1 readback/backup is available; Stage 3 erase/program and Stage 4 reset stay hard-blocked until `firmwareFlasherVerified` is enabled after hardware gate G3. |
| 2.4 GHz dongle | Untested on hardware. Spec notes say some `0x81` commands stop at the receiver. |
| Bluetooth | Untested. Read-only v1 does not test Bluetooth writes. |
| DualSense USB (`054c:0ce6`) | Protocol reference; hardware capture is pending (G1). Preview output length and offsets need hardware confirmation. |
| Ultimate 2 Wireless `310b` / `6013` | Protocol reference; hardware capture is pending (G1). Writes need G1 and G2. |

## Release gates for onboard writes

- **G0 — Safe scaffolding (done):** drivers, catalog, explorer, branding, read-only telemetry, backup/diff planners, and disabled write UI.
- **G1 — Hardware capture (pending):** owner-approved captures, descriptors, firmware labels, and fixture tests. Until G1 passes, every persistent-write `writeVerified` flag stays `false`.
- **G2 — Write enablement (pending):** backup → diff → confirm → write → read-back → restore is proven on real hardware for one driver. Mocks and unit tests do not satisfy G2.
- **G3 — Bootloader flasher enablement (pending):** Stage 1 backup, Stage 3 sector flash, stock restore, and Stage 4 reset are proven on a real Ultimate 2C bootloader. Mocks and E2E tests do not satisfy G3; `firmwareFlasherVerified` stays `false` until G3 passes.

Until G2 passes, the write engine and the Ultimate 2C unlock workflow show blocked states with the reason. A dev-only mock HID hook lets E2E tests exercise the write flow; production builds cannot enable writes.

## Local development

```bash
npm install
npx playwright install chromium   # once, for E2E tests
npm run dev                       # local dev server
```

Checks:

```bash
npm run lint
npm run typecheck
npm test             # unit tests (no hardware needed)
npm run build        # production build + CSP check
npm run test:e2e     # Playwright Chromium suite
npm run preview      # serve dist/ with the strict CSP headers
```

`npm run build` also runs `scripts/check-csp.mjs`. It fails if built files need `'unsafe-inline'` or `'unsafe-eval'`.

## Static hosting

Open2C uses hash routes, so deep links work on any static host without rewrites. See [Deployment](docs/deployment.md) for details.

- **GitHub Pages**: push to `main` runs `.github/workflows/deploy.yml`, which checks, builds with the project base path, and deploys `dist/`. Set `VITE_BASE` for custom paths (`base: process.env.VITE_BASE ?? '/'` in `vite.config.ts`).
- **Vercel**: import the repository. `vercel.json` sets the build command, `dist` output, and CSP headers.
- **Cloudflare Pages**: build command `npm run build`, output directory `dist`. `public/_headers` supplies the CSP and security headers.

No deployment is run by this repository on its own.

## Limits, privacy, and app-only labels

- Persistent onboard writes are disabled by default until G1 and G2 pass. No firmware is downloaded, bundled, or flashed in the app. Bootloader mode resolves to the owning driver with all writes locked.
- The stock v1.09 limit notice stays visible on every page. Guarded writes require a verified driver, a saved and re-verified backup, and explicit opt-in.
- Open2C makes no network requests and uses no accounts, analytics, external fonts, or external images.
- Profiles, macro timelines, and custom manifests stay in the browser's IndexedDB (`open2c` version 3 adds the `manifests` store; version 2 added `macros`) and are never sent to the controller without the guarded write flow. Manifest import and wizard exports use local JSON files only.
- Backups, baseline snapshots, and recovery receipts are local JSON files. They can contain unique device identifiers, so keep them local. The app never uploads them.
- The light/dark theme choice is the only `localStorage` value (`open2c-theme`). Calibration, macros, the health scorecard, and the report log never touch `localStorage`, `sessionStorage`, or cookies. Health reports stay in memory except for the local JSON download.
- Profile export and import use local JSON files only. Import checks the whole file first, accepts at most 256 KB and 100 profiles, rejects unknown keys at every nested level, and never overwrites existing profiles.
- Trigger curves, button remap preview, and guided calibration are app-only. They do not change the controller unless a verified driver passes the guarded onboard flow.
- The DualSense preview is volatile. It sends a neutral report on stop, disconnect, or close and is never stored.
- The report log is opt-in, stays in memory only, is capped at 5000 entries, and is off after every reload. Export writes a local file only.
- Production builds serve a strict Content Security Policy as an HTTP header. See [Security review](docs/security-review.md).

## Docs

- [Roadmap](docs/specs/00-roadmap.md)
- [Phase 0 protocol spike and decision](docs/specs/01-protocol.md)
- [Phase 2 connection and input tester](docs/specs/02-phase2-connection-and-input.md)
- [Phase 3 diagnostics and curves](docs/specs/03-phase3-diagnostics-and-curves.md)
- [Phase 4 driver tools](docs/specs/04-phase4-driver-tools.md)
- [Phase 5 hardening and release](docs/specs/05-phase5-hardening-and-release.md)
- [v1.2 universal capabilities](docs/specs/06-v1-2-universal-capabilities.md)
- [v2.0.0 multi-controller and writes](docs/specs/07-v2-0-multi-controller-and-writes.md)
- [v2.1.0 multi-device readiness](docs/specs/08-v2-1-multi-device-readiness.md)
- [v2.2.0 bootloader detection and guided recovery](docs/specs/09-v2-2-bootloader-recovery.md)
- [v2.3.0 guarded WebHID firmware flasher](docs/specs/10-v2-3-guarded-webhid-flasher.md)
- [Ultimate 2C unlock and recovery](docs/recovery/8bitdo-u2c-unlock.md)
- [System overview](docs/architecture/system-overview.html)
- [Security review](docs/security-review.md)
- [Deployment](docs/deployment.md)
- [UI critique](docs/ui-critique.md)
