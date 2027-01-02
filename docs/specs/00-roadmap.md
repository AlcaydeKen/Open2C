# Open2C — Project Roadmap

- Status: Approved (2026-12-29); v1 scope revised after Phase 0 NO-GO (2026-12-29); v1.1.0 shipped (2026-12-31); v1.2.0 shipped and live (2026-12-31); v2.0.0 shipped (2027-01-01); v2.1.0 shipped (2027-01-01); v2.2.0 shipped (2027-01-02); v2.3.0 shipped (2027-01-02; owner browser review approved, hardware gate G3 pending); v2.4.0–v2.6.0 queued for future releases
- Date: 2027-01-02
- Owner: Ken
- Branch: `feat/v2-3-guarded-webhid-flasher` (v2.3.0 released and merged), merged baseline `main` (v2.3.0 released)

## 1. Goal

Open2C is a browser-based driver and diagnostics tool for the 8BitDo Ultimate 2C controller. Users can open a web app, connect the controller, and inspect or tune input without installing vendor software.

The v1.2 release expanded Open2C into a multi-controller platform. It added a plug-in driver registry with capability detection, a visual macro timeline and combo timing trainer, and a universal controller health scorecard. v1.2 stays read-only. v2.0.0 ships the universal multi-controller rebrand, a controller explorer, DualSense telemetry and volatile preview, a guarded onboard write engine, and the opt-in Ultimate 2C unlock and recovery workflow. Persistent writes stay disabled until hardware verification gates G1 and G2 pass.

Phase 0 proved a hardware limit: stock v1.09 firmware has no host-side config channel for stick or trigger settings. See [Phase 0 protocol spike](01-protocol.md).

Revised scope:

- **v1 (read-only diagnostics):** WebHID device inspection, live Gamepad API input tester, stick circularity analyzer, polling-rate analyzer, trigger-curve visualizer (raw stock trigger input compared with custom response curves in the app only), local IndexedDB profiles, and JSON export/import. v1 sends no config writes to the controller and says so clearly in the app.
- **v1.2 (shipped):** Universal capability engine, app-only visual macro timeline and Combo Timing Trainer, and universal controller health scorecard. Still read-only.
- **v2.0.0 (shipped 2027-01-01):** Universal multi-controller brand identity, controller explorer, DualSense telemetry and preview, and guarded onboard writes for verified drivers with mandatory backups, SHA-256 verification, diff previews, and bootloader recovery. Spec: [07-v2-0-multi-controller-and-writes.md](07-v2-0-multi-controller-and-writes.md).
- **v2.1.0 (shipped 2027-01-01):** Seamless multi-device readiness engine for the onboard writer: declarative JSON device manifests with custom manifest import, a multi-device switcher and 4-step readiness checklist on `#/onboard`, and a read-only Probe & Ready New Device wizard. Spec: [08-v2-1-multi-device-readiness.md](08-v2-1-multi-device-readiness.md).
- **v2.2.0 (shipped 2027-01-02):** Bootloader Detection & Guided Recovery. Declarative `bootloader` manifest block, bootloader driver matching and locked `Bootloader Mode` status, auto-detection and 1-click bootloader connect, model-specific entry wizard, baseline backup download, and backup validation with gated restore or recovery receipt export. Spec: [09-v2-2-bootloader-recovery.md](09-v2-2-bootloader-recovery.md).
- **v2.3.0 (shipped 2027-01-02; owner browser review approved, hardware gate G3 pending):** Guarded WebHID USB Bootloader Flasher & Stock Backup/Restore Engine. Four-stage guarded flasher on `#/onboard`: full stock application flash readback and mandatory SHA-256 backup, verified allowlist or user SHA-256 pinned image with sector diff, sector-only erase/program with byte-for-byte readback verification, and bootloader reset with normal-mode `2DC8:310A` re-enumeration. Includes a hard address firewall for bootloader `0x0000–0x5FFF` and non-application flash. Spec: [10-v2-3-guarded-webhid-flasher.md](10-v2-3-guarded-webhid-flasher.md).
- **v2.4.0 (queued, not started):** Outer-Range & Max-Reach Recalibration 75% -> 100%. Expand calibration targets and outer-ring reach guidance.
- **v2.5.0 (queued, not started):** Universal Macro Bytecode Compiler. Compile app macro timelines into allowlisted on-device macro payloads for verified drivers.
- **v2.6.0 (queued, not started):** Live WebHID Reverse-Engineering & Packet Diff Workbench. Inspect live reports and compare packet captures on device.

## 2. Product principles

- **Local-first:** v1 runs fully in the browser. No account, no server, no telemetry, no cloud sync.
- **Read-only by design in v1.x:** v1, v1.1, and v1.2 do not write settings to the controller. Custom response curves, macros, remap previews, and calibration apply only inside the app. Show the stock firmware limit in the UI.
- **Honest support:** Tell users which browsers and connection modes work, and what stock firmware can and cannot do.
- **Universal by capability:** Any controller works through the Gamepad API fallback. Vendor features appear only when a registered driver proves support.
- **Small MVP:** Connection, live input, and the analyzers come first. Profiles and export/import follow.

## 3. Scope for v1

### Must have

1. Device connection and inspection through WebHID in a desktop Chromium browser: connection state, VID/PID, product name, usage pages, firmware/report info if readable, and supported read-only probes.
2. Clear in-app notice of the stock v1.09 limit: no stick or trigger config writes from the browser; curves apply in the app only.
3. Live input tester with live axes, triggers, and buttons through the Gamepad API.
4. Stick circularity analyzer: trace the stick edge, show coverage and error shape.
5. Polling-rate analyzer: show Gamepad API sample rate and interval stability.
6. Trigger-curve visualizer: compare raw stock trigger input with custom response curves in the app.
7. Local profiles in IndexedDB: create, rename, apply, delete.
8. Profile export and import as JSON.
9. Browser-support page and clear error states.

### Should have

- Optional local report log for troubleshooting (local only, opt-in).
- Offline app shell after first load.
- Keyboard navigation and accessible labels for all controls.

### Out of scope for v1

- Device config writes of any kind (stick, trigger, vibration, remapping).
- Firmware updates, bootloader entry, flash access, or firmware tweaks. These are deferred to v2.
- User accounts, backend API, database server, or cloud sync.
- Config writes from Firefox, Safari, or mobile browsers.
- Button remapping, guided calibration, macros, combo scripting, and RGB customization. (v1.1 added app-only remap and calibration; v1.2 adds app-only macros at `#/macros`. Onboard macro writes stay in v2.0.0.)
- Bluetooth configuration writes.

## 4. Constraints and risks

| Risk | Impact | Response |
| --- | --- | --- |
| WebHID is limited to desktop Chromium browsers. | Firefox, Safari, and mobile users cannot inspect devices over WebHID. | Gate features by capability. The input tester can work read-only through Gamepad API. State limits clearly. |
| Stock Ultimate 2C firmware has no host-side stick/trigger config channel. Proven on our hardware in Phase 0. | Browser cannot change controller stick or trigger settings. | Done: Phase 0 gate closed as NO-GO. v1 is read-only diagnostics. Firmware tweak workflow is deferred to v2 and needs owner approval. |
| Controller modes differ: 2.4 GHz dongle, wired USB, Bluetooth. | One mode may expose different reports than another. | Handle each mode as read-only in v1. Record VID/PID and descriptors as devices are seen. |
| Firmware versions and hardware revisions may differ. | A probe that works on one unit may fail on another. | Read version info first. Treat probe failures as normal states. Add compatibility notes. |
| Browser or OS may hold the device busy. | Connection can fail or drop. | Add clear retry and disconnect states. Always release the device on unmount. |
| Permission is per origin and can be revoked. | Saved profile cannot reach the device until access is granted again. | Use `getDevices()` for known devices and `requestDevice()` only after a user gesture. |
| Custom curves shown in the app could be mistaken for controller changes. | Users think a game responds differently. | Label curves as app-only. Do not send them to the device in v1. |

## 5. Proposed tech stack

The app is a static single-page application. It needs no backend in v1.

| Area | Choice | Reason |
| --- | --- | --- |
| Build tool | Vite | Fast local startup and simple static builds. |
| UI | React + TypeScript | Strong component model and type safety for protocol and diagnostics code. |
| Styling | Tailwind CSS | Small design surface without a heavy CSS framework. |
| UI primitives | Radix UI | Accessible dialogs, tabs, sliders, and switches. |
| Client state | Zustand | Small store for connection and input state. |
| Validation | Zod | One schema for profiles and imported JSON. |
| Persistence | IndexedDB via `idb` | Store profiles locally without a server. |
| Device APIs | WebHID + Gamepad API | WebHID for read-only device inspection; Gamepad API for live input. |
| Unit tests | Vitest + React Testing Library | Fast tests for protocol decode, analyzers, schemas, and UI logic. |
| End-to-end tests | Playwright (Chromium) with a mock HID adapter | Repeatable tests without physical hardware. |
| Quality | ESLint + Prettier | One lint and format baseline in CI. |
| CI | GitHub Actions | Lint, typecheck, unit tests, build, and Playwright on Chromium. |
| Hosting | Static hosting provider chosen in Phase 5 | Client-only app; no server runtime is required. |

### Proposed folder structure

```text
open2c/
├─ .github/
│  └─ workflows/
│     └─ ci.yml
├─ docs/
│  ├─ architecture/
│  │  └─ system-overview.html
│  └─ specs/
│     ├─ 00-roadmap.md
│     └─ 01-protocol.md
├─ public/
│  └─ icons/
├─ src/
│  ├─ app/
│  │  ├─ App.tsx
│  │  ├─ routes.tsx
│  │  └─ providers.tsx
│  ├─ features/
│  │  ├─ connection/
│  │  ├─ input-tester/
│  │  ├─ diagnostics/
│  │  ├─ trigger-curves/
│  │  └─ profiles/
│  ├─ device/
│  │  ├─ hid/
│  │  │  ├─ transport.ts
│  │  │  └─ permissions.ts
│  │  ├─ protocol/
│  │  │  ├─ reports.ts
│  │  │  └─ codecs.ts
│  │  └─ gamepad/
│  │     └─ poller.ts
│  ├─ domain/
│  │  ├─ diagnostics.ts
│  │  ├─ curves.ts
│  │  └─ schemas.ts
│  ├─ stores/
│  │  ├─ connectionStore.ts
│  │  ├─ inputStore.ts
│  │  └─ profileStore.ts
│  ├─ components/
│  │  └─ ui/
│  ├─ lib/
│  │  ├─ storage.ts
│  │  └─ utils.ts
│  └─ test/
│     ├─ mockHid.ts
│     └─ fixtures/
├─ tests/
│  └─ e2e/
├─ index.html
├─ package.json
├─ tsconfig.json
├─ vite.config.ts
├─ eslint.config.js
├─ .prettierrc
└─ README.md
```

### Layer rules

- `device/protocol` holds pure decode functions. It must not import React.
- `device/hid` owns WebHID permission, open/close, and read-only report transport.
- `device/gamepad` owns polling and maps raw state to a normalized input model.
- `features/*` holds screens and feature UI. It calls stores and device services.
- `domain` holds shared types, limits, analyzer math, and Zod schemas.
- `stores` holds client state only. Persistent data goes through `lib/storage.ts`.
- `components/ui` holds reusable primitives with no device logic.

## 6. Architecture summary

See the [system overview diagram](../architecture/system-overview.html).

The app is a static site loaded into the browser. The UI talks to a connection manager, which gets WebHID permission and opens a session. A read-only HID adapter reads device info, descriptors, and probe replies. A separate gamepad monitor polls mapped input through the Gamepad API for the input tester and analyzers. Profiles and local settings stay in IndexedDB on the user's device. No device config writes exist in v1.

## 7. Roadmap

### Phase 0 — Protocol discovery spike (complete)

Goal: Learn the real 8BitDo Ultimate 2C report format before building UI.

Outcome (2026-12-29): NO-GO for stock config writes on wired `2dc8:310a` v1.09. The gate closed with v1 narrowed to read-only diagnostics and the firmware tweak workflow deferred to v2. Evidence is in [01-protocol.md](01-protocol.md).

### Phase 1 — Foundation

Goal: A clean app shell with quality gates.

Tasks:

- Scaffold Vite, React, TypeScript, Tailwind, and Radix UI.
- Add ESLint, Prettier, Zustand, Zod, `idb`, Vitest, React Testing Library, and Playwright.
- Add CI for lint, typecheck, unit tests, build, and Chromium smoke test.
- Create the folder structure and layer boundaries.
- Build browser-support detection, app shell, routing, error states, and the stock limit notice.
- Add mock HID adapter for tests.

Exit criteria:

- App builds and serves locally.
- CI passes on a pull request.
- The browser-support page explains WebHID and Gamepad API limits.
- The stock v1.09 limit notice is visible.

### Phase 2 — Connection and read-only input

Goal: Connect to the controller safely and prove the input path.

Tasks:

- Implement WebHID connection manager with permission, connect, disconnect, and reconnect.
- Read device info, report descriptors, usage pages, and read-only probe replies.
- Build protocol decoder for input and status reports.
- Build Gamepad API monitor.
- Build input tester with live buttons, triggers, and stick axes.
- Add connection status and error messages.

Exit criteria:

- A user can connect a supported device, see device info, and move controls in the tester.
- Disconnect and permission-denied paths are covered by mock tests.
- No settings writes exist.

### Phase 3 — Diagnostics MVP

Goal: Ship the core read-only diagnostics value.

Tasks:

- Add stick circularity analyzer with edge trace and coverage metrics.
- Add polling-rate analyzer with sample-rate and interval statistics.
- Add trigger-curve visualizer with raw stock trigger input and custom response curves that apply in the app only.
- Add local profiles in IndexedDB for analyzer and curve settings.
- Add clear labels that app-only curves do not change the controller.

Exit criteria:

- Each analyzer works on live input and on recorded fixture data.
- Unit tests cover analyzer math and curve transforms.
- Playwright flow covers the main analyzer path with the mock HID adapter.

### Phase 4 — Profiles, portability, and polish

Goal: Complete the v1 toolset.

Tasks:

- Add profile export and import as JSON with schema validation.
- Add optional local report log for troubleshooting.
- Add accessibility pass and keyboard checks.

Exit criteria:

- Profile export/import works in tests.
- Imported invalid files fail safely.
- All controls have labels and keyboard access.

### Phase 5 — Hardening and v1 release

Goal: Production-ready release for supported users.

Tasks:

- Run security review for local-only data and file import.
- Add browser and connection-mode support copy.
- Add end-to-end regression tests for the main flows.
- Choose static hosting provider and enable HTTPS deploy.
- Update README and architecture diagram if the system changes.
- Tag release after manual hardware check.

Exit criteria:

- CI is green on the release branch.
- Manual hardware test passes on the documented support matrix.
- Known limits (including the stock v1.09 limit) are visible in the app and README.

### v1.1.0 — Landing page and dense control studio (shipped 2026-12-31)

Goal: Give Open2C a public landing page and a dense, controller-focused studio.

Outcome: Shipped on `main`, pushed to `origin`, tagged `v1.1.0`, and live at `https://open2c.vercel.app`. Includes the public landing page (`#/`), self-hosted Space Grotesk and JetBrains Mono fonts, Open2C emblem, light/dark themes, layered Ultimate 2C diagram with chassis finishes, Hardware Stage sidebar, and dense workspace controls. v1.1.0 stays read-only.

### v1.2.0 — Universal Capability Engine, Visual Macro Timeline & Controller Health Scorecard (shipped 2026-12-31)

Goal: Make any WebHID or Gamepad API controller work in Open2C and add two app-only workflow tools. Spec: [06-v1-2-universal-capabilities.md](06-v1-2-universal-capabilities.md).

Outcome: Shipped on `main` (commit `0d5ef2a`, merge `a1c39b6`), tagged `v1.2.0`, pushed to `origin`, and live in production at `https://open2c.vercel.app`. All five checks passed, and the owner browser-reviewed the new pages before release.

Deliverables:

- **Plug-in driver registry and capability detection** in `src/device/drivers/`. Classify controllers into `Onboard Read/Write`, `Vendor Read-Only Telemetry`, or `Universal Gamepad Fallback` from `VID:PID`, HID usage pages/report descriptor data, and Gamepad API metadata. Ship the `8bitdo-u2c` and `universal-gamepad` drivers.
- **Visual macro timeline builder** at `#/macros` with 60 fps / ms timing, button, stick, and trigger steps, loop modes, Zod-validated IndexedDB persistence, and a live Combo Timing Trainer. Compiled macro payloads are previews for v2 only.
- **Universal Controller Health Scorecard** in `#/diagnostics`: a guided 15-second check that measures resting stick drift, axial deadzone asymmetry, outer-ring circularity error, and trigger noise floor, then shows a health grade and report for any controller.
- **Honest universal support copy and device badge** so the app shows the resolved controller and capability tier. The universal rebrand stays in v2.0.0.

Exit criteria:

- All existing v1.1.0 tests pass; new unit and E2E tests cover driver classification, macro validation/timing/scoring, macro persistence, and the health scorecard.
- All five checks pass: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e`.
- v1.2 stays read-only: no new HID reports or writes, no onboard macro sends, and the stock v1.09 limit notice stays on every page.
- Owner approves the spec and browser-reviews the release before tagging `v1.2.0`.

### v2.0.0 — Multi-Controller Expansion, Guarded Onboard Writes & Universal Brand (shipped 2027-01-01)

Goal: Expand Open2C with Sony DualSense telemetry and preview, 8BitDo Ultimate 2 Wireless onboard profiles and macros, a controller explorer, an opt-in Ultimate 2C unlock workflow, and universal branding. Spec: [07-v2-0-multi-controller-and-writes.md](07-v2-0-multi-controller-and-writes.md).

Outcome: Shipped on `main` and tagged `v2.0.0`. All five checks passed, and the owner browser-reviewed the new pages before release. Persistent writes remain disabled by default until hardware gates G1 and G2 pass; mocks and tests do not count as hardware verification. Docs updated: README, architecture overview, recovery notes, and this roadmap.

Scope:

- **Drivers and explorer:** `sony-dualsense` (`054c:0ce6`) with battery/charging, touchpad, and trigger status readouts plus volatile LED/rumble preview; `8bitdo-u2-wireless` (`2dc8:6012` family) with `Onboard Read/Write` for profiles, trigger ranges, and compiled macros; existing `8bitdo-u2c` and `universal-gamepad`; `#/controllers` explorer and Device Switcher.
- **Guarded write engine:** full backup download and re-verification, byte-level diff, SHA-256 checks, explicit confirmation modal, read-back verification, commit, and restore path. Persistent writes stay disabled until hardware verification gates G1 and G2 pass.
- **Ultimate 2C unlock:** opt-in custom firmware workflow with warranty and safety warnings, stock firmware backup export, post-unlock verification, and bootloader recovery instructions.
- **Universal brand:** device-agnostic copy and identity while keeping existing routes, storage keys, and tests backward-compatible.
- **Evidence gate:** public protocol notes place the Ultimate 2 config channel on `2dc8:310b` (wired) and `2dc8:6013` (2.4 GHz dongle), not on the `2dc8:6012` DInput identity. The tier is evidence-based; the owner must confirm this rule in the spec.

### v2.1.0 — Seamless Multi-Device Readiness Engine for the Onboard Writer (shipped 2027-01-01)

Goal: Make the onboard writer ready for more controllers without weakening its safety gates. Spec: [08-v2-1-multi-device-readiness.md](08-v2-1-multi-device-readiness.md).

Outcome: Shipped on `main` and tagged `v2.1.0`. All five checks passed, and the owner browser-reviewed `#/onboard` and `#/controllers` before release. Persistent writes remain disabled until hardware gates G1 and G2 pass; mocks and tests do not count as hardware verification. Docs updated: README, architecture overview, this roadmap, and the v2.1.0 spec.

Scope:

- **Declarative device manifests:** move VID/PID filters, HID usage pages, read-probe commands, capability flags, and onboard memory slot schemas into validated JSON manifests. Built-in manifests ship with the app; custom manifests import into IndexedDB `open2c` v3 (`manifests` store).
- **Multi-device readiness:** connected controller switcher and a 4-step pipeline on `#/onboard`: Manifest Matched -> Channel Verified -> Backup & SHA-256 Verified -> Ready to Write.
- **Probe & Ready New Device wizard:** read-only discovery of collections and reports, opt-in non-destructive probes, and export of a `device-manifest.json` draft.
- **Safety:** custom manifests never enable persistent writes. Writes stay gated on hardware-verified built-in manifests, matching firmware and descriptors, backups, and read-back verification.

## 8. Decisions (approved 2026-12-29)

1. Desktop Chromium-only WebHID in v1: approved.
2. Firmware updates: strictly out of scope for v1. v2 milestone may revisit with guardrails.
3. Writes: none in v1 after the Phase 0 NO-GO. v1 is read-only diagnostics.
4. Hardware: the owner has the Ultimate 2C and the 2.4 GHz dongle.
5. JSON profile export/import: in v1, Phase 4.
6. PWA offline shell: deferred until after the Phase 3 diagnostics MVP works.
7. Phase 0 checklist completed: Windows XInput vs D-Input/vendor checks and open-source review are in `docs/specs/01-protocol.md`.
8. v1 scope (options 1 and 2): WebHID + Gamepad API diagnostics, live input tester, stick circularity and polling-rate analyzers, trigger-curve visualizer (app-only curves), IndexedDB profiles, JSON export/import. The app states the stock v1.09 hardware limit.
9. v2 scope (option 4): opt-in firmware tweak workflow with flash backups, SHA-256 verification, and bootloader recovery. Deferred.
10. v1.2.0 scope (approved and shipped 2026-12-31): universal capability engine, visual macro timeline and Combo Timing Trainer, and universal health scorecard. App-only and read-only. Spec: [06-v1-2-universal-capabilities.md](06-v1-2-universal-capabilities.md). Shipped as `v1.2.0`.
11. v2.0.0 scope (approved and shipped 2027-01-01): multi-controller drivers and explorer, guarded onboard write engine, Ultimate 2C custom firmware unlock workflow, and universal brand. Spec: [07-v2-0-multi-controller-and-writes.md](07-v2-0-multi-controller-and-writes.md). Shipped as `v2.0.0`; persistent writes stay disabled until G1 and G2 pass.
12. v2.1.0 scope (approved 2027-01-01): declarative device manifests and custom manifest import, multi-device readiness checklist and switcher on `#/onboard`, and a read-only Probe & Ready New Device wizard. Spec: [08-v2-1-multi-device-readiness.md](08-v2-1-multi-device-readiness.md). Custom manifests never enable persistent writes; the IndexedDB `open2c` database moves to version 3 with a `manifests` store.
13. Queued future milestones (logged 2027-01-01, not started): **v2.2.0** Outer-Range & Max-Reach Recalibration 75% -> 100%; **v2.3.0** Universal Macro Bytecode Compiler; **v2.4.0** Live WebHID Reverse-Engineering & Packet Diff Workbench. Each needs its own spec and approval before implementation. Revised 2027-01-01: **v2.2.0** is now Bootloader Detection & Guided Recovery (spec [09-v2-2-bootloader-recovery.md](09-v2-2-bootloader-recovery.md), shipped 2027-01-02); Outer-Range & Max-Reach Recalibration moves to **v2.3.0**; Universal Macro Bytecode Compiler moves to **v2.4.0**; Live WebHID Reverse-Engineering & Packet Diff Workbench moves to **v2.5.0**. Revised 2027-01-02: **v2.3.0** is now Guarded WebHID USB Bootloader Flasher & Stock Backup/Restore Engine (spec [10-v2-3-guarded-webhid-flasher.md](10-v2-3-guarded-webhid-flasher.md), approved, implemented, browser-reviewed, and released as v2.3.0 on 2027-01-02; G3 pending); Outer-Range & Max-Reach Recalibration moves to **v2.4.0**; Universal Macro Bytecode Compiler moves to **v2.5.0**; Live WebHID Reverse-Engineering & Packet Diff Workbench moves to **v2.6.0**.

## 9. Approval gate

The roadmap and the architecture diagram were approved on 2026-12-29. The v1/v2 scope revision was approved on 2026-12-29. The v1.1.0 release was approved and shipped on 2026-12-31. The v1.2.0 spec [06-v1-2-universal-capabilities.md](06-v1-2-universal-capabilities.md) was approved, implemented, and shipped as `v1.2.0` on 2026-12-31. The v2.0.0 spec [07-v2-0-multi-controller-and-writes.md](07-v2-0-multi-controller-and-writes.md) was approved, implemented, browser-reviewed, and shipped as `v2.0.0` on 2027-01-01. Persistent writes stay disabled until the hardware verification gates G1 and G2 in the spec pass. The v2.1.0 spec [08-v2-1-multi-device-readiness.md](08-v2-1-multi-device-readiness.md) was approved as written on 2027-01-01, implemented on `feat/v2-1-multi-device-readiness`, browser-reviewed by the owner, and shipped as `v2.1.0` on 2027-01-01. Implementation stayed strictly scoped to v2.1.0. On 2027-01-01 the v2.2.0 spec [09-v2-2-bootloader-recovery.md](09-v2-2-bootloader-recovery.md) was approved and implemented on `feat/v2-2-bootloader-recovery`. Owner hardware tests on 2027-01-02 confirmed `2DC8:3208` on page `0x008C` detection and baseline backup SHA-256 validation. v2.2.0 was released on 2027-01-02. Outer-Range & Max-Reach Recalibration shifted to v2.3.0, and the remaining milestones to v2.4.0 and v2.5.0. On 2027-01-02 the v2.3.0 spec [10-v2-3-guarded-webhid-flasher.md](10-v2-3-guarded-webhid-flasher.md) was approved, implemented on `feat/v2-3-guarded-webhid-flasher`, browser-reviewed by the owner, and released as `v2.3.0`. Hardware gate G3 remains pending; `firmwareFlasherVerified` stays `false` for `8bitdo-u2c` until G3 passes. Outer-Range & Max-Reach Recalibration shifts to v2.4.0; Universal Macro Bytecode Compiler shifts to v2.5.0; Live WebHID Reverse-Engineering & Packet Diff Workbench shifts to v2.6.0.
