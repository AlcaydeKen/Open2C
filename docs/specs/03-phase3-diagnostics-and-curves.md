# Open2C — Phase 3: Diagnostics, Trigger Curves, and Local Profiles

- Status: Approved (2026-12-29) — implemented, browser-verified by owner, automated gates green
- Date: 2026-12-29
- Owner: Ken
- Branch: `feat/phase-3-diagnostics-and-curves`
- Related: [Roadmap](00-roadmap.md), [Phase 0 protocol](01-protocol.md), [Phase 2](02-phase2-connection-and-input.md)

## 1. Goal

Ship the core read-only diagnostics value of v1:

1. **Stick diagnostics and circularity analyzer**: live X/Y trajectory plot, average circularity error %, min/max reach, and polling-rate/interval measurement in Hz and ms.
2. **Trigger curve visualizer and simulator**: plot live raw L2/R2 trigger input against app-only response curves (linear, aggressive/hair-trigger, progressive, custom control points), with a live input-to-output preview.
3. **Local profiles in IndexedDB (`idb`) with Zod validation**: create, rename, apply to the visualizer, delete, and reset to defaults.

v1 stays read-only. No new HID probe or write is added. The stock v1.09 limit notice stays visible on every page.

## 2. Acceptance criteria

1. **Diagnostics page** keeps two tabs: **Stick circularity** and **Polling rate**. Both show a clear "No gamepad detected" state when no gamepad is connected and keep listening for one.
2. **Circularity analyzer**:
   - Left/Right stick selector, **Start**, **Pause**, and **Clear** buttons.
   - Live SVG plot of recorded X/Y points (Y up in the plot, with the existing input convention handled at draw time) plus an ideal unit circle.
   - Stats: average circularity error %, min reach, max reach, edge-sample count, and 12-sector coverage (0–12).
   - Formula: record a sample when the stick radius `r = sqrt(x² + y²)` is `≥ 0.15` (center deadzone). Edge samples are those with `r ≥ 0.70`. Let `R` be the mean radius of edge samples. Average circularity error % = `mean(|r − R| / R × 100)` over edge samples. Min/max reach = min/max `r` over recorded samples. Sector coverage = number of 30° angle sectors hit by edge samples.
   - With no edge samples, show "Move the stick around the outer edge to measure." and no error number (never `NaN` or `Infinity`).
   - Trace buffer caps at 5000 samples; drawing may decimate older points, but stats use the full buffer.
3. **Polling-rate analyzer**:
   - **Start**, **Stop**, and **Clear** controls. Rolling window of the last 120 samples.
   - Shows sample rate (Hz), mean interval (ms), min interval (ms), max interval (ms), and interval jitter (standard deviation, ms).
   - When fewer than 2 samples exist, show "Collecting samples..." for rate and intervals.
   - Label says the sample rate comes from the Gamepad API poll loop and is capped by the display refresh rate.
   - Also shows device update rate (Hz) from changes in `Gamepad.timestamp`, or "Not reported by this browser" when timestamps do not change.
4. **Trigger curve visualizer**:
   - SVG chart of raw input (0–1) on X and output (0–1) on Y, with grid lines and the selected curve path.
   - Curve choices: **Linear** (`y = x`), **Aggressive / hair-trigger** (`y = sqrt(x)`), **Progressive** (`y = x²`), and **Custom** (piecewise-linear points). All curves clamp to 0–1.
   - Custom curve: 2–8 control points, first point fixed at `(0, 0)`, last point fixed at `(1, 1)`, X strictly increasing, every X and Y in 0–1. Add point and remove point buttons; X/Y numeric inputs with step 0.05. Invalid edits keep the last valid curve and show an inline message.
   - Live readout for L2 and R2: raw %, mapped output %, and a live marker on the chart for each trigger. Uses the same curve for both triggers.
   - Visible label: "App-only curve. Does not change the controller." Also a **Reset curve to Linear** button.
   - With no gamepad, the chart and curve controls still work; raw/output show 0% and the page notes that no gamepad is detected.
5. **Local profiles**:
   - IndexedDB database `open2c`, version 1, object store `profiles`, key path `id`, through `idb` in `src/lib/storage.ts`.
   - First load seeds 3 default profiles: **Linear**, **Hair-trigger**, and **Progressive**.
   - Profiles page: list with name and curve kind; **New profile** (name + base curve; for Custom, edit points after create); **Rename**; **Apply**; **Delete**; **Reset to defaults**.
   - **Apply** sets the selected curve in the Trigger curves page and marks the profile as active. The active profile is in memory and defaults to Linear on reload.
   - Deleting the active profile falls back to Linear. Reset to defaults asks for confirmation, then replaces all profiles with the 3 defaults.
   - Profile name: trimmed, 1–60 characters. Duplicate names are allowed.
   - Zod schema validates every write and every read. Invalid stored records are skipped and a non-blocking warning shows how many were skipped. A corrupt database or failed write never crashes the page.
   - When IndexedDB is unavailable, show a clear message; the curve visualizer still works with the in-memory presets.
6. **Schema fields** (`v1`): `id` (UUID string), `name`, `curve` (`kind` plus `points` for custom), `createdAt`, `updatedAt` (ISO strings). No other fields are stored.
7. **Read-only guarantee**: no new report sends exist. `MockHidDevice.sentReports` still shows only the two Phase 2 probes. The global stock v1.09 notice stays on all pages.
8. **Checks**: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e` all pass.

## 3. Files to modify

- `src/device/gamepad/poller.ts` — add `sampledAt` (`performance.now()`) and `deviceTimestamp` (`gamepad.timestamp`) to samples; keep empty snapshots valid.
- `src/domain/input.ts` — add `sampledAt` and `deviceTimestamp` fields to `InputSnapshot` and `createEmptySnapshot`.
- `src/device/gamepad/poller.test.ts` — cover the new timing fields.
- `src/lib/storage.ts` — add `idb` database open and profile list/get/put/delete/clear functions. Validate with Zod on read and write.
- `src/app/providers.tsx` — load profiles once on app start.
- `src/features/diagnostics/DiagnosticsPage.tsx` — replace the placeholder with the two analyzer tabs.
- `src/features/trigger-curves/TriggerCurvesPage.tsx` — replace the placeholder with the visualizer.
- `src/features/profiles/ProfilesPage.tsx` — replace the placeholder with the profile manager.
- `tests/e2e/helpers.ts` — extend the mock gamepad to set trigger values, axes, and a stable `timestamp` per state change.
- `README.md` — add the Phase 3 spec link and a short note that profiles stay local and curves are app-only.

## 4. Files to create

- `src/domain/diagnostics.ts` — pure circularity and polling-stat math, sample buffers, constants (`DEADZONE`, `EDGE_THRESHOLD`, `POLL_WINDOW`).
- `src/domain/diagnostics.test.ts` — edge and round cases for circularity, reach, sectors, poll stats, and empty inputs.
- `src/domain/curves.ts` — curve kinds, presets, custom point validation helpers, piecewise-linear evaluation, `sampleCurve`.
- `src/domain/curves.test.ts` — preset math, custom interpolation, clamping, point-order checks.
- `src/domain/schemas.ts` — Zod `ProfileSchema` and `TriggerCurveSchema`.
- `src/domain/schemas.test.ts` — valid profile, bad name, out-of-range points, unsorted or missing endpoint points, unknown curve kind.
- `src/stores/profileStore.ts` — Zustand store: profiles, active profile, active curve, `load`, `create`, `rename`, `apply`, `remove`, `resetDefaults`, error and warning state.
- `src/stores/profileStore.test.ts` — actions with `lib/storage` mocked; apply/delete fallback; reset defaults; storage failures.
- `src/features/diagnostics/CircularityAnalyzer.tsx`, `src/features/diagnostics/PollingAnalyzer.tsx` — analyzer panels.
- `src/features/trigger-curves/CurveChart.tsx` — SVG chart with grid, curve path, and live trigger markers.
- `tests/e2e/diagnostics.spec.ts` — circular trace, stats, polling readouts, empty state.
- `tests/e2e/trigger-curves.spec.ts` — presets, custom point edit, live L2/R2 mapping, reset to linear.
- `tests/e2e/profiles.spec.ts` — seed defaults, create, rename, apply, delete, reset, and persistence across reload.

## 5. Step-by-step tasks

1. **Timing fields.** Extend `InputSnapshot` with `sampledAt` and `deviceTimestamp`. Update `sampleGamepad` and tests. Keep the rAF loop unchanged and read-only.
2. **Diagnostics math.** Add `domain/diagnostics.ts`: circularity state (`addSample`, stats), poll-window stats, and formatting helpers. Unit-test formulas and empty/degenerate cases first.
3. **Schemas.** Add `domain/schemas.ts` with path-level refinements for custom points and tests. Export inferred TypeScript types.
4. **Curves.** Add `domain/curves.ts` with presets, custom validation, evaluation, and chart sampling. Test clamping and invalid inputs.
5. **Storage and store.** Add profile CRUD in `lib/storage.ts` with Zod validation. Add `profileStore` with load, create, rename, apply, remove, reset. Load profiles in `Providers`.
6. **Circularity UI.** Build the analyzer with Start/Pause/Clear, stick selector, SVG plot, stats, and empty/missing-input states. Cap buffer and clean up on unmount.
7. **Polling UI.** Build the polling analyzer with Start/Stop/Clear, rolling stats, and honest refresh-rate label.
8. **Trigger curve UI.** Build the chart and controls: presets, custom point add/remove/edit, live L2/R2 markers and readouts, app-only label, reset to Linear, and active profile name.
9. **Profiles UI.** Build the list and actions: create, rename, apply, delete, reset with confirmation, warnings, and IndexedDB-unavailable message.
10. **E2E.** Extend the mock gamepad controls, then add Playwright flows for diagnostics, curves, and profiles, including an IndexedDB reload check.
11. **Checks.** Run all five gates until green. Confirm by code search that no new HID write or probe exists and all pages still show the stock limit notice.

## 6. Security and edge-case notes

- No new device commands, writes, probes, or firmware paths. Analyzers read only `inputStore` snapshots.
- Profile data from IndexedDB is untrusted input: parse with Zod, bound names and point counts, and never use `dangerouslySetInnerHTML` or dynamic HTML. React escapes displayed names.
- No network calls, accounts, telemetry, or cloud sync. Profiles stay in the local browser database.
- Handle: NaN/Infinity in stick or trigger values (clamp to 0–1), no gamepad, gamepad disconnect while recording, fewer than 2 poll samples, zero edge samples, IndexedDB blocked or full, invalid stored records, and rapid Start/Clear clicks.
- Limit memory: 5000-sample trace cap, 120-sample poll window, 101-point chart sampling.
- Accessibility: labelled buttons and inputs, keyboard access for all controls, SVG charts with `role="img"` and a text summary, and stats shown as text, not color alone.
- Keep layer rules: analyzers and curve math are pure TypeScript in `domain/`; storage is in `lib/storage.ts`; state is in `stores/`; UI is in `features/`.

## 7. Out of scope

- Profile export/import as JSON, local report log, PWA offline shell, accessibility polish pass, and hosting (Phase 4–5).
- Any controller setting write, firmware action, or bootloader path (v2 or never).
- Separate curves per trigger, deadzone settings, or button remapping.
- Stick circularity for recorded fixture files (live input only in this phase; fixture replay can come later if needed).

## 8. Approval gate

No Phase 3 source file is created or edited until the owner approves this spec.
