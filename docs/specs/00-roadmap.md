# Open2C — Project Roadmap

- Status: Approved (2026-12-29)
- Date: 2026-12-29
- Owner: Ken
- Branch: `chore/open2c-planning`

## 1. Goal

Open2C is a browser-based driver for the 8BitDo Ultimate 2C controller. Users can open a web app, connect the controller, and change settings without installing vendor software.

The first problem to solve is controller tuning:

- Stick sensitivity and deadzone for both sticks.
- Trigger sensitivity and trigger mode, because the default behavior uses a sensitivity curve.
- Applying changes, reading them back, and resetting to safe defaults.

The app will also include normal web driver features: input tester, button remapping, calibration, local profiles, and profile export/import.

## 2. Product principles

- **Local-first:** v1 runs fully in the browser. No account, no server, no telemetry, no cloud sync.
- **Safe writes:** Validate every value before a device write. Show the exact change. Keep a backup of the current profile. Do not flash firmware in v1.
- **Honest support:** Tell users which browsers and connection modes can write settings and which modes are read-only.
- **Small MVP:** Sensitivity and trigger control must work first. Other driver features follow after that path is stable.

## 3. Scope for v1

### Must have

1. Device connection through WebHID in a desktop Chromium browser.
2. Device status: connection state, firmware/report info if readable, and supported commands.
3. Stick settings: sensitivity curve, deadzone, and range for left and right sticks.
4. Trigger settings: trigger mode, trigger sensitivity, and threshold where supported.
5. Apply, read back, and reset to defaults.
6. Input tester with live axes and buttons through the Gamepad API.
7. Button remapping.
8. Local profiles in IndexedDB: create, rename, apply, delete.
9. Profile export and import as JSON.
10. Clear browser-support page and error states.

### Should have

- Guided calibration flow.
- Report log for troubleshooting (local only, opt-in).
- Offline app shell after first load.
- Keyboard navigation and accessible labels for all controls.

### Out of scope for v1

- User accounts, backend API, database server, or cloud sync.
- Firmware updates.
- Config writes from Firefox, Safari, or mobile browsers.
- Macros, combo scripting, and RGB customization.
- Bluetooth configuration writes, unless the protocol spike proves a safe browser path.

## 4. Constraints and risks

| Risk | Impact | Response |
| --- | --- | --- |
| WebHID is limited to desktop Chromium browsers. | Firefox, Safari, and mobile users cannot write settings. | Gate the app by capability. Keep the input tester read-only where Gamepad API works. State limits clearly. |
| 8BitDo report formats are not publicly documented. | Wrong bytes could change unrelated settings or harm the device. | Run a timeboxed protocol spike with hardware captures. Record commands, checksums, ranges, and safe defaults before feature work. |
| Public research says stock Ultimate 2C firmware may have no host-side stick/trigger config channel. Some live tuning tools need a firmware mod. | The core Phase 3 goal may not be possible on stock firmware over WebHID. | Phase 0 has a go/no-go gate. Test stock firmware first. Do not write firmware in v1. If stock firmware has no channel, stop and approve a scope change. |
| Controller modes differ: 2.4 GHz dongle, wired USB, Bluetooth. | One mode may be configurable while another is read-only. | Test each mode. Record VID/PID and report descriptors per mode. Set a per-mode support matrix. |
| Firmware versions and hardware revisions may differ. | A command that works on one unit may fail on another. | Read version and device info first. Keep protocol handling versioned. Add compatibility warnings. |
| Browser or OS may hold the device busy. | Connection can fail or drop. | Add clear retry and disconnect states. Always release the device on unmount. |
| Permission is per origin and can be revoked. | Saved profile cannot reach the device until access is granted again. | Use `getDevices()` for known devices and `requestDevice()` only after a user gesture. |

## 5. Proposed tech stack

The app is a static single-page application. It needs no backend in v1.

| Area | Choice | Reason |
| --- | --- | --- |
| Build tool | Vite | Fast local startup and simple static builds. |
| UI | React + TypeScript | Strong component model and type safety for protocol and settings code. |
| Styling | Tailwind CSS | Small design surface without a heavy CSS framework. |
| UI primitives | Radix UI | Accessible dialogs, tabs, sliders, and switches. |
| Client state | Zustand | Small store for connection and settings state. |
| Validation | Zod | One schema for settings, profiles, and imported JSON. |
| Persistence | IndexedDB via `idb` | Store profiles locally without a server. |
| Device APIs | WebHID + Gamepad API | WebHID for configuration reports; Gamepad API for standard live input. |
| Unit tests | Vitest + React Testing Library | Fast tests for protocol codecs, schemas, and UI logic. |
| End-to-end tests | Playwright (Chromium) with a mock HID adapter | Repeatable tests without physical hardware. |
| Quality | ESLint + Prettier | One lint and format baseline in CI. |
| CI | GitHub Actions | Lint, typecheck, unit tests, build, and Playwright on Chromium. |
| Hosting | Static hosting provider chosen in Phase 6 | Client-only app; no server runtime is required. |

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
│  │  ├─ controller-settings/
│  │  ├─ input-tester/
│  │  ├─ button-mapping/
│  │  ├─ calibration/
│  │  └─ profiles/
│  ├─ device/
│  │  ├─ hid/
│  │  │  ├─ transport.ts
│  │  │  └─ permissions.ts
│  │  ├─ protocol/
│  │  │  ├─ reports.ts
│  │  │  ├─ commands.ts
│  │  │  └─ codecs.ts
│  │  └─ gamepad/
│  │     └─ poller.ts
│  ├─ domain/
│  │  ├─ settings.ts
│  │  ├─ defaults.ts
│  │  └─ schemas.ts
│  ├─ stores/
│  │  ├─ connectionStore.ts
│  │  └─ settingsStore.ts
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

- `device/protocol` holds pure encode/decode functions. It must not import React.
- `device/hid` owns WebHID permission, open/close, and report transport.
- `device/gamepad` owns polling and maps raw state to a normalized input model.
- `features/*` holds screens and feature UI. It calls stores and device services.
- `domain` holds shared types, defaults, limits, and Zod schemas.
- `stores` holds client state only. Persistent data goes through `lib/storage.ts`.
- `components/ui` holds reusable primitives with no device logic.

## 6. Architecture summary

See the [system overview diagram](../architecture/system-overview.html).

The app is a static site loaded into the browser. The UI talks to a connection manager, which gets WebHID permission and opens a session. The settings engine validates values and sends them to a protocol adapter. The adapter encodes reports and writes them to the controller. The controller sends input and status reports back. A separate gamepad monitor polls mapped input through the Gamepad API for the input tester. Profiles stay in IndexedDB on the user's device.

## 7. Roadmap

### Phase 0 — Protocol discovery spike

Goal: Learn the real 8BitDo Ultimate 2C report format before building UI.

Tasks:

- Capture USB HID descriptors and VID/PID for wired and 2.4 GHz dongle modes.
- Check XInput, D-Input, and vendor HID usage pages on Windows. Windows blocks WebHID on standard XInput interfaces.
- Review existing open-source 8BitDo WebHID/USB reverse-engineering references.
- Capture reports for stick sensitivity, stick deadzone, trigger sensitivity, and trigger mode changes.
- Confirm report sizes, checksums, ranges, defaults, and read-back behavior.
- Identify which settings are safe to write and which need a backup.
- Define the support matrix for connection modes and firmware versions.
- Write `docs/specs/01-protocol.md` with evidence and a go/no-go decision.
- Do not write firmware, erase flash, or enter the bootloader.

Exit criteria:

- The trigger mode and sensitivity commands are documented with captured evidence.
- A safe write/read-back sequence exists for at least one supported connection mode, or the Phase 0 go/no-go gate records a scope change.
- Known limits and unsupported modes are written down.

### Phase 1 — Foundation

Goal: A clean app shell with quality gates.

Tasks:

- Scaffold Vite, React, TypeScript, Tailwind, and Radix UI.
- Add ESLint, Prettier, Vitest, and Playwright.
- Add CI for lint, typecheck, unit tests, build, and Chromium smoke test.
- Create the folder structure and layer boundaries.
- Build browser-support detection, app shell, routing, and error states.
- Add mock HID adapter for tests.

Exit criteria:

- App builds and serves locally.
- CI passes on a pull request.
- The browser-support page explains WebHID limits.

### Phase 2 — Connection and read-only input

Goal: Connect to the controller safely and prove the input path.

Tasks:

- Implement WebHID connection manager with permission, connect, disconnect, and reconnect.
- Read device info and report descriptors.
- Build protocol codec for input and status reports.
- Build Gamepad API monitor.
- Build input tester with live buttons, triggers, and stick axes.
- Add connection status and error messages.

Exit criteria:

- A user can connect a supported device, see device info, and move controls in the tester.
- Disconnect and permission-denied paths are covered by mock tests.
- No settings writes exist yet.

### Phase 3 — Settings MVP

Goal: Ship the main reason for Open2C.

Tasks:

- Add Zod schemas and defaults for stick and trigger settings.
- Build settings engine with validation, diff preview, apply, read-back, and reset.
- Add stick sensitivity/deadzone controls.
- Add trigger mode and trigger sensitivity controls.
- Add backup of current values before the first write.
- Add local profiles in IndexedDB.
- Add confirmation and failure states for device writes.

Exit criteria:

- A user can change stick and trigger settings, apply them, read them back, and reset defaults.
- Invalid values are blocked before any device write.
- Covered by unit tests and Playwright flow with the mock HID adapter.

### Phase 4 — Normal driver features

Goal: Complete the expected web-driver toolset.

Tasks:

- Add button remapping.
- Add calibration flow.
- Add profile export and import as JSON with schema validation.
- Add optional local report log for troubleshooting.
- Add accessibility pass and keyboard checks.

Exit criteria:

- Remap, calibration, and profile portability work in tests.
- Imported invalid files fail safely.
- All controls have labels and keyboard access.

### Phase 5 — Hardening and release

Goal: Production-ready release for supported users.

Tasks:

- Run security review for local-only data, file import, and device writes.
- Add browser and connection-mode support copy.
- Add end-to-end regression tests for the main flows.
- Choose static hosting provider and enable HTTPS deploy.
- Update README and architecture diagram if the system changes.
- Tag release after manual hardware check.

Exit criteria:

- CI is green on the release branch.
- Manual hardware test passes on the documented support matrix.
- Known limits are visible in the app and README.

## 8. Decisions (approved 2026-12-29)

1. Desktop Chromium-only configuration in v1: approved.
2. Firmware updates: strictly out of scope for v1.
3. Writes: wired USB and 2.4 GHz dongle only. Bluetooth is read-only.
4. Hardware: the owner has the Ultimate 2C and the 2.4 GHz dongle.
5. JSON profile export/import: stays in Phase 4.
6. PWA offline shell: deferred until after the Phase 3 settings MVP works.
7. Phase 0 must check XInput vs D-Input/vendor HID usage pages on Windows and review open-source 8BitDo references. See `docs/specs/01-protocol.md`.

## 9. Approval gate

The roadmap and the architecture diagram were approved on 2026-12-29. Phase 0 starts on a `feat/...` branch. Phase 0 source code needs its own spec approval (`docs/specs/01-protocol.md`). If the spike shows that stock firmware has no config channel for stick and trigger settings, work stops at the Phase 0 go/no-go gate until the owner approves a new scope.
