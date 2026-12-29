# Open2C — Project Roadmap

- Status: Approved (2026-12-29); v1 scope revised after Phase 0 NO-GO (2026-12-29)
- Date: 2026-12-29
- Owner: Ken
- Branch: `chore/open2c-planning` (working branch: `feat/open2c-phase-0-protocol`)

## 1. Goal

Open2C is a browser-based driver and diagnostics tool for the 8BitDo Ultimate 2C controller. Users can open a web app, connect the controller, and inspect or tune input without installing vendor software.

Phase 0 proved a hardware limit: stock v1.09 firmware has no host-side config channel for stick or trigger settings. See [Phase 0 protocol spike](01-protocol.md).

Revised scope:

- **v1 (read-only diagnostics):** WebHID device inspection, live Gamepad API input tester, stick circularity analyzer, polling-rate analyzer, trigger-curve visualizer (raw stock trigger input compared with custom response curves in the app only), local IndexedDB profiles, and JSON export/import. v1 sends no config writes to the controller and says so clearly in the app.
- **v2 (future milestone):** Opt-in custom firmware tweak workflow with mandatory flash backups, SHA-256 verification, and bootloader recovery.

## 2. Product principles

- **Local-first:** v1 runs fully in the browser. No account, no server, no telemetry, no cloud sync.
- **Read-only by design in v1:** v1 does not write settings to the controller. Custom response curves apply only inside the app's visualizer. Show the stock firmware limit in the UI.
- **Honest support:** Tell users which browsers and connection modes work, and what stock firmware can and cannot do.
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
- Button remapping, guided calibration, macros, combo scripting, and RGB customization.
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

### Future — v2 milestone (option 4)

Goal: Opt-in custom firmware tweak workflow for users who accept the risk. Not part of v1. Starts only after owner approval and a separate spec.

Planned guardrails:

- Mandatory flash backup before any change.
- SHA-256 verification of firmware files and backups.
- Bootloader recovery path and clear warnings.
- No silent updates; explicit user action for every step.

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

## 9. Approval gate

The roadmap and the architecture diagram were approved on 2026-12-29. The v1/v2 scope revision was approved on 2026-12-29. Phase 1 source files need owner approval of the Phase 1 scaffolding plan before they are created.
