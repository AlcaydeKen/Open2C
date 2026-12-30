# Open2C — Phase 4: Profiles, Portability, and Driver Tools

- Status: Approved (2026-12-30) — owner approved. Implementation in progress.
- Date: 2026-12-30
- Owner: Ken
- Branch: `feat/phase-4-driver-tools`
- Related: [Roadmap](00-roadmap.md), [Phase 0 protocol](01-protocol.md), [Phase 2](02-phase2-connection-and-input.md), [Phase 3](03-phase3-diagnostics-and-curves.md)

## 1. Goal

Complete the v1 toolset with four read-only, app-only tools:

1. **Profile JSON export and import** with strict Zod validation and clear error states.
2. **Guided stick and trigger calibration** that measures resting center drift, outer bounds, and trigger min/max deadzones.
3. **Interactive button remapping visualizer** with an in-app button layout and a simulated remap preview per profile.
4. **Optional local HID/Gamepad report log** for troubleshooting, with an opt-in toggle, a capped memory buffer, and no persistence unless the user exports it.

v1 stays read-only. No new HID probe or write is added. The only device traffic is still the two Phase 2 probes (`identify` and `c1`). Curves, calibration, remapping, and logs are app-only and never sent to the controller. The stock v1.09 limit notice stays visible on every page. New app-only pages carry a clear label that the feature does not change the controller.

Note: the roadmap listed button remapping and guided calibration as out of scope for v1. This spec adds them only as read-only, in-app measurement and preview tools, per owner request. No controller setting is written.

## 2. Acceptance criteria

### 2.1 Profile JSON export and import

1. The Profiles page adds **Export profiles** and **Import profiles** controls.
2. **Export** downloads a local JSON file named `open2c-profiles.json` with this strict shape:
   `{ "format": "open2c-profiles", "version": 1, "exportedAt": "<ISO datetime>", "profiles": [<Profile>, ...] }`.
   The export contains all local profiles, including the 3 seeded defaults. Export is disabled when there are no profiles.
3. **Import** reads one `.json` file selected by the user. It rejects files larger than 256 KB and files with more than 100 profiles.
4. Import validates the whole file before any write: valid JSON, exact `format` and `version`, ISO `exportedAt`, and every profile through strict `ProfileSchema` (no unknown keys, valid UUID, trimmed name 1–60 chars, valid curve, valid remap, ISO `createdAt` and `updatedAt`).
5. Valid import adds all profiles in one IndexedDB transaction. Existing profiles are never overwritten: if an incoming `id` already exists, the imported profile gets a new UUID. The active profile does not change. A success message shows how many profiles were imported.
6. Invalid files show an inline `role="alert"` message with a clear reason (for example: invalid JSON, unsupported format or version, file too large, invalid profile field). The app does not crash, existing profiles stay unchanged, and no partial import happens.
7. Imported profiles persist and work like local profiles (apply, rename, delete, edit curve, remap). No network call is made.

### 2.2 Profile schema extension for remap

1. `ProfileSchema` gains an optional `remap` field: a one-to-one list of `{ from: ButtonId, to: ButtonId }` entries, 0–15 items, unique `from`, unique `to`, all buttons from the existing 15 `ButtonId` values. Entries equal to identity are omitted. Missing or empty `remap` means identity mapping.
2. `ProfileSchema` is strict: unknown keys are rejected on import and skipped on stored-record load.
3. Existing Phase 3 IndexedDB records without `remap` stay valid. No IndexedDB version bump or migration is needed.
4. Export files include `remap` when present. Import validates it with the same rules.

### 2.3 Button remapping visualizer

1. Add route `#/remap` with nav label **Button remap** and page heading **Button remap**.
2. The page shows a simple labeled controller button layout for all 15 buttons: A, B, X, Y, LB, RB, View, Start, L3, R3, Guide, Up, Down, Left, Right. The layout uses text labels, not a copyrighted image.
3. Live input from `inputStore` highlights each physical button while it is pressed. The preview also highlights the mapped output button and shows a text readout (for example: `Physical A -> B`). Pressed state is shown by text as well as color.
4. The preview uses the active profile's `remap`. It shows **Active profile: <name>** or **None**, matching the Trigger curves page. With no active profile, the preview uses identity mapping and the remap editor is disabled with a note to apply a profile on the Profiles page first.
5. The remap editor lists the 15 source buttons with a target button select. Choosing a target that is already used by another source swaps the two mappings, so the map stays one-to-one. Choosing the same button removes the entry (identity). A **Reset remap** button clears all entries.
6. A valid change saves to the active profile immediately and updates `updatedAt`. A failed write shows an error and leaves the stored profile unchanged.
7. Visible label: **App-only remap preview. Stock v1.09 firmware cannot be remapped from the browser.**
8. Remapping affects only this preview page. The Input tester, diagnostics, curves, and calibration still show physical buttons. No controller write is added.

### 2.4 Guided stick and trigger calibration

1. Add route `#/calibration` with nav label **Calibration** and page heading **Calibration**.
2. With no gamepad, show **No gamepad detected** and disable **Start calibration**. If the gamepad disconnects mid-run, stop the run, discard partial results, and show the empty state again.
3. The guided flow runs three timed steps with live instructions, progress, and `role="status"` text updates. A **Cancel** button stops any run; **Restart** is available after a result.
   - **Step 1 — Stick rest (1.5 s):** keep both sticks untouched. Record left and right stick samples.
   - **Step 2 — Stick outer bounds (2.5 s):** roll each stick fully around its outer edge. Record left and right stick samples.
   - **Step 3 — Trigger rest and full pull (1.2 s rest, then 1.2 s full pull):** release L2/R2, then pull both to full.
4. Pure math in `domain/calibration.ts` computes, per stick:
   - Rest: mean center offset `(meanX, meanY)`, mean drift radius `sqrt(meanX² + meanY²)`, and max drift radius over rest samples. Suggested center deadzone = max drift radius (0–1).
   - Outer bounds: min and max observed X and Y, and max reach radius `sqrt(x² + y²)`.
   - Per trigger: resting max value during rest, full pull max value during pull, and suggested min deadzone = resting max (0–1). Also show full-pull shortfall `1 − full max`.
5. Results show as text with fixed decimals (no `NaN` or `Infinity`). Non-finite inputs are clamped to 0–1 or ignored, matching existing input handling.
6. Results stay in memory for the session only. Leaving the page or reloading clears them. Calibration does not change profiles, curves, or the controller.
7. Visible label: **App-only measurement. Does not change the controller.**

### 2.5 Optional local HID/Gamepad report log

1. Add route `#/report-log` with nav label **Report log** and page heading **Report log**.
2. An **Enable report log** checkbox is off on every reload. When off, the app records nothing. The enabled state is kept in memory for the current session across route changes, so the user can connect and move controls while logging.
3. When enabled, the in-memory buffer records capped entries:
   - **HID entries:** outgoing probe reports and incoming HID input reports that the two read-only probes send and receive. The app still opens HID only for the probes and closes it after; no HID session is kept open.
   - **Gamepad entries:** a compact snapshot summary (active buttons, left/right stick, L2/R2 values, `sampledAt`, `deviceTimestamp`), recorded only when the input changes from the previous snapshot.
4. Each entry has `seq`, `at` (ISO string), `source` (`hid` | `gamepad`), `direction` (`in` | `out`), and the bounded payload: HID `reportId` plus hex data capped at 128 bytes, or the Gamepad snapshot summary.
5. The buffer holds at most 5000 entries. When full, the oldest entry is dropped and a `dropped` count is shown. The page shows the current entry count and the cap.
6. Controls: **Enable report log**, **Clear**, and **Export log**. Export is disabled when empty. Export downloads `open2c-report-log-<timestamp>.json` with `{ "format": "open2c-report-log", "version": 1, "exportedAt": "<ISO>", "dropped": <n>, "entries": [...] }`. Clear empties the buffer and resets `dropped`.
7. The log is never written to IndexedDB, `localStorage`, `sessionStorage`, or cookies. It is only written to a file when the user clicks Export. Reload clears it and leaves logging off.
8. Show a short warning that the log can contain controller input and HID reports, so the user should check it before sharing. No network call is made.
9. Logging adds no HID writes. `MockHidDevice.sentReports` still shows only the two approved probes.

### 2.6 Accessibility and quality

1. Every new control has a visible label or accessible name, works by keyboard, and has a visible focus state. Status and error messages use `role="status"` or `role="alert"`.
2. No state is shown by color alone. Progress and results are shown as text.
3. `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e` all pass.
4. A code search confirms no new HID send path or probe command exists.
5. README links the Phase 4 spec and notes that calibration, remapping preview, and logs are local/app-only. The architecture overview is updated for the new routes and log store.

## 3. Files to modify

- `src/domain/schemas.ts` — make `ProfileSchema` strict, add optional `remap` with one-to-one validation, add `RemapEntrySchema` and `ProfileExportFileSchema`.
- `src/domain/schemas.test.ts` — remap valid/invalid cases, unknown key rejection, export file schema cases.
- `src/domain/input.ts` — export a button-id type or helper only if needed for remap schemas; keep the existing button list as the source of truth.
- `src/domain/curves.ts` — no behavior change; reuse existing curve validation in export/import.
- `src/lib/storage.ts` and `src/lib/storage.test.ts` — add a one-transaction multi-profile insert for import; keep existing CRUD and load validation.
- `src/stores/profileStore.ts` and `src/stores/profileStore.test.ts` — add `setRemap`, `importProfiles(text)`, and export-file builder use; handle errors and ID collisions.
- `src/device/hid/transport.ts` — add an optional report observer callback for outgoing and incoming probe traffic; default off.
- `src/device/hid/probes.ts` — pass an optional report observer through `runReadOnlyProbes`.
- `src/stores/connectionStore.ts` — forward probe reports to the log store when logging is enabled.
- `src/app/routes.tsx`, `src/app/App.tsx`, `src/app/routes.test.ts` — add `remap`, `calibration`, and `report-log` routes and pages.
- `src/features/profiles/ProfilesPage.tsx` — add Export and Import controls, hidden file input, success and error messages.
- `tests/e2e/helpers.ts` — add helpers for file download and upload if needed; keep the mock gamepad and mock HID behavior.
- `tests/e2e/profiles.spec.ts` — extend with export/import happy paths and malformed file errors.
- `README.md` — add the Phase 4 spec link and local/app-only notes.
- `docs/architecture/system-overview.html` — add the new pages, log store, and import/export flow if the diagram covers app modules.

## 4. Files to create

- `src/domain/remap.ts` and `src/domain/remap.test.ts` — identity check, one-to-one validation, swap-on-conflict edit, reset, and `remapPressedButtons(buttons, remap)`.
- `src/domain/profileTransfer.ts` and `src/domain/profileTransfer.test.ts` — build export file, parse and validate import text with size/profile caps, clear error codes/messages.
- `src/domain/calibration.ts` and `src/domain/calibration.test.ts` — step durations, accumulators, rest drift, outer bounds, trigger rest/full stats, empty and NaN-safe results.
- `src/domain/reportLog.ts` and `src/domain/reportLog.test.ts` — entry types, capped append, snapshot-change helpers, export file builder, payload hex cap.
- `src/stores/logStore.ts` and `src/stores/logStore.test.ts` — opt-in state, in-memory buffer, dropped count, gamepad subscription, HID report intake, clear/export.
- `src/features/remap/RemapPage.tsx` — layout, live preview, remap editor, active-profile display, app-only label.
- `src/features/calibration/CalibrationPage.tsx` — guided steps, timers, results, empty and disconnect states.
- `src/features/report-log/ReportLogPage.tsx` — toggle, count, clear, export, warning.
- `tests/e2e/remap.spec.ts` — identity preview, remap edit and swap, live mapped highlight, persistence after reload, reset, app-only label.
- `tests/e2e/calibration.spec.ts` — guided flow with mock gamepad values and result checks, no-gamepad state.
- `tests/e2e/report-log.spec.ts` — default off, enable and capture gamepad/HID entries, clear, export download, reload resets to off and empty.

## 5. Step-by-step tasks

1. **Schema and remap math.** Extend `ProfileSchema` with strict mode and optional one-to-one `remap`. Add `domain/remap.ts` helpers and tests. Confirm existing Phase 3 profiles still parse.
2. **Profile transfer.** Add `domain/profileTransfer.ts` with size caps and strict Zod parsing; add storage multi-insert and profile store import/export actions with ID-collision handling and tests.
3. **Profiles UI.** Add Export and Import controls with success, warning, and `role="alert"` error states; update E2E.
4. **Remap preview.** Add remap route, page, layout, live preview, swap editor, reset, and `setRemap` save path; add E2E.
5. **Calibration math and page.** Add `domain/calibration.ts` accumulators and stats, then the guided page with timers, progress, cancel/restart, disconnect handling, and results; add E2E.
6. **Report log.** Add `domain/reportLog.ts`, `logStore`, HID report observer pass-through, Gamepad change capture, and the Report log page with toggle, cap, dropped count, clear, and export; add E2E.
7. **Nav, docs, and checks.** Add routes and nav labels, update README and architecture overview, run all five gates until green, and confirm by code search that no HID write or extra probe exists.

## 6. Security and edge-case notes

- Imported files are untrusted input. Enforce the file-size cap before parsing, parse only with strict Zod schemas, bound names, arrays, and IDs, never use `eval` or dynamic HTML, and rely on React escaping for displayed names.
- Import is all-or-nothing: validate every profile before the single write transaction. A bad record rejects the whole file with no change to stored profiles.
- Export and import stay local through Blob URLs and file reads. Revoke Blob URLs after download. No network calls, accounts, or telemetry.
- Report log is off by default, in memory only, capped at 5000 entries, and only written when the user exports. Do not log or display serial numbers or RF addresses; device input and probe hex only. Clear the buffer and unsubscribe on disable; never persist logging state.
- Calibration, remap, and the log never call HID send APIs. Only the existing `identify` and `c1` probes send reports.
- Handle: no gamepad, disconnect mid-calibration, non-finite input, empty profile list export, IndexedDB unavailable or full, duplicate imported IDs, unknown keys, wrong format/version, oversized files, and rapid toggle/clear/export clicks.
- Keep memory bounded: 100 imported profiles max, 5000 log entries max, 128-byte hex payload cap per HID entry.
- Keep layer rules: pure math and schemas in `domain/`; storage in `lib/storage.ts`; state in `stores/`; UI in `features/`. No new runtime dependency is needed.

## 7. Out of scope

- Any controller config write, firmware action, bootloader path, or real button remapping on the device (v2 or never).
- Applying calibration values to curves, diagnostics, or profiles as deadzone settings.
- Persisting calibration results or the report log across reloads.
- Cloud sync, accounts, sharing links, or server upload.
- PWA offline shell, hosting, and release tasks (Phase 5).
- Image assets, macros, combo scripting, vibration, or RGB controls.

## 8. Approval gate

No Phase 4 source file is created or edited until the owner approves this spec.
