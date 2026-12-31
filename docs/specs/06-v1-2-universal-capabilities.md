# Open2C — v1.2.0: Universal Capability Engine, Visual Macro Timeline & Controller Health Scorecard

- Status: Approved — implemented on branch, awaiting owner browser review
- Date: 2026-12-31
- Owner: Ken
- Branch: `feat/v1-2-universal-capabilities`
- Related: [Roadmap](00-roadmap.md), [Phase 2](02-phase2-connection-and-input.md), [Phase 3](03-phase3-diagnostics-and-curves.md), [Phase 4](04-phase4-driver-tools.md), [Phase 5](05-phase5-hardening-and-release.md)

## 1. Goal

Open2C v1.1.0 works for the 8BitDo Ultimate 2C. v1.2.0 makes it a universal multi-controller platform and adds two app-only workflow tools:

1. **Plug-in driver registry and capability detection** in `src/device/drivers/`. Any WebHID or Gamepad API controller gets a capability tier and a usable input page. Start with the existing `8bitdo-u2c` driver and a `universal-gamepad` fallback driver.
2. **Visual Macro Timeline Builder and Combo Timing Trainer** at `#/macros`. Sequence button presses, stick directions, and trigger pulls on a 60 fps / ms timeline. Save macro profiles locally with Zod validation. Score live controller input against the timeline. Compile a read-only payload for the future v2.0.0 onboard writer.
3. **Universal Controller Health Scorecard** at `#/diagnostics`. Run a guided 15-second check that measures resting stick drift, axial deadzone asymmetry, outer-ring circularity error, and trigger noise floor. Show a clear health grade and report for any controller.

v1.2.0 stays read-only. It sends no controller config writes, no onboard macros, and no firmware commands. The only HID send path stays the existing two read-only probes (`identify` and `c1`, report `0x81`) for the `8bitdo-u2c` driver. The stock v1.09 limit notice stays on every page. The universal brand refresh and real onboard writes are v2.0.0 work.

## 2. Acceptance criteria

### 2.1 Plug-in driver registry and capability detection

1. Add `src/device/drivers/` with pure TypeScript modules. Do not import React or DOM APIs in driver matching and capability logic.
2. Define these capability tiers and display labels:
   - `onboard-read-write` — **Onboard Read/Write**: a registered driver has proven read and write channels for the controller.
   - `vendor-read-only` — **Vendor Read-Only Telemetry**: a registered vendor driver supports read-only probes or telemetry, but no host write channel.
   - `universal-gamepad` — **Universal Gamepad Fallback**: any controller works through the Gamepad API. Vendor features are not claimed.
3. A driver definition has: `id`, `label`, `match(identity)`, `capabilities`, optional read-only probe runner, and optional input hints. Ship two drivers:
   - `8bitdo-u2c`: match 8BitDo Ultimate 2C (`VID:PID` `2dc8:310a`) with vendor usage page `0xff7a` in its HID collections. Keep the existing `identify` and `c1` probes. Stock v1.09 has no host write channel, so it classifies as **Vendor Read-Only Telemetry**, not Onboard Read/Write.
   - `universal-gamepad`: match any connected Gamepad API controller when no vendor driver wins. Map standard-mapping buttons, sticks, and triggers through the existing `InputSnapshot` model. Front-load standard mapping; for non-standard mapping, use the same index map as best effort and show a clear "generic mapping" note.
4. Build one detection function, `detectControllerCapabilities(input)`, that takes available evidence and returns `{ driverId, label, tier, tierLabel, readOnlyProbes, onboardingReady }`. Detection order:
   1. Exact registered driver match from WebHID `VID:PID` and descriptor collections. A known driver wins over fallback only when its descriptor checks pass.
   2. Registered vendor read-only driver when the descriptor matches and the driver has no verified write channel.
   3. `universal-gamepad` for any connected Gamepad API controller, unknown HID controller, or device with missing metadata.
   - `onboard-read-write` is assigned only when a driver declares `readVerified` and `writeVerified`. v1.2.0 ships no such driver and no write transport. The tier exists as a typed slot for v2.0.0 and must be covered with a fixture driver in unit tests.
   - Detection never throws. Missing `collections`, missing `productName`, malformed Gamepad strings, and unknown usage pages fall back cleanly.
5. Inspect evidence with no new dependency:
   - WebHID: `vendorId`, `productId`, `productName`, `collections` (usage pages and usages parsed from the report descriptor), and `reportMap` bytes when present. Do not send a report to inspect a device.
   - Gamepad API: `id`, `mapping`, `buttons.length`, `axes.length`, `connected`, and `timestamp`.
   - Vendor tier claims need WebHID evidence. A Gamepad API string alone must not claim vendor telemetry.
6. Widen WebHID device selection through `getWebHidRequestFilters()`:
   - Include the registered driver filter (`vendorId: 0x2dc8`, `usagePage: 0xff7a`) and generic top-level gamepad/joystick filters (`usagePage: 0x01` with usage `0x04` or `0x05`).
   - Remove the hard-coded single-vendor check in `permissions.ts` and `connectionStore.ts`. Known devices, connect events, and selected devices use capability detection instead.
   - Limit to state clearly: WebHID cannot filter all vendor-defined usage pages with a wildcard. Controllers without a registered filter still work through the Gamepad API fallback.
7. Connection and studio behavior:
   - Run `runReadOnlyProbes` only when the resolved driver declares `readOnlyProbes` (currently `8bitdo-u2c`). Generic HID/Gamepad devices become connected without opening or sending to them.
   - Extend `DeviceInfo` with optional `driverId`, `capabilityTier`, `driverLabel`, and `capabilityLabel`. Keep `vendorId`, `productId`, `productName`, and `usagePages` so existing callers and tests keep working.
   - If WebHID and Gamepad API both see the controller, use the WebHID driver tier for capability display and the Gamepad API for live input.
   - Keep the current U2C default label (`8BitDo Ultimate 2C`) when no other controller is connected, so existing tests and selectors keep passing. Show the resolved device name and tier in the Hardware Stage badge and on the Connection page for any other controller.
   - Add a visible note on Connection: "Read-only in v1.2. Onboard writes are planned for v2.0.0."
8. Update Support and Landing support copy only enough to stay accurate: any Gamepad API controller works for live input, analyzers, macros, and health checks; WebHID vendor probes remain limited to registered drivers; curves, remap, calibration, and macros are app-only. Do not start the universal rebrand in v1.2.0.

### 2.2 Visual Macro Timeline Builder and Combo Timing Trainer (`#/macros`)

1. Add route `macros` with hash `#/macros` and label **Macros** in the Studio sidebar group. Use a lucide-react icon. Add route tests and include the route in shell smoke tests.
2. Macro timing uses integer frames at `MACRO_FPS = 60` (1 frame = 16.667 ms). The UI shows both frames and milliseconds. Edits in ms snap to the nearest frame and show the snapped value. Canonical stored values are integer frames.
   - Limits: `durationFrames` 1–3600 (60 seconds max); `steps` 0–128; `startFrame >= 0`; every step ends at or before `durationFrames`.
3. Add a `MacroProfile` model and strict Zod schema in `src/domain/macros.ts`:
   - Profile fields: `id` (UUID), `name` (trimmed, 1–60), `durationFrames` (integer), `loopMode` (`once`, `repeat`, `ping-pong`), `loopCount` (integer 1–99; must be 1 for `once`), `steps`, `createdAt`, `updatedAt` (ISO timestamps).
   - Step kinds:
     - `button`: `button` (existing `ButtonId`), `startFrame`, `durationFrames`. The button is held during the step, then released.
     - `stick`: `stick` (`left` or `right`), `direction` (one of 8 directions: up, up-right, right, down-right, down, down-left, left, up-left), `startFrame`, `durationFrames`. The stick is neutral before and after the step.
     - `trigger`: `trigger` (`left` or `right`), `value` (0–1, default 1), `startFrame`, `durationFrames`. The trigger holds the value during the step, then returns to 0.
   - Validation rejects: steps past the end, overlapping steps with the same target (`button:<id>`, `stick:<side>`, `trigger:<side>`), duplicate same-target overlap, out-of-range values, unknown keys, and invalid loop counts. Steps for different targets may overlap to make combos.
   - Keep the existing v1 `ProfileSchema` and profile export/import unchanged. Do not add macros to the v1 profile file format in this release.
4. Timeline editor UI:
   - Left panel lists saved macro profiles with **New macro**, rename, delete, and active selection. Empty state gives a clear **New macro** action.
   - Editor has a horizontal frame ruler that shows frame and ms ticks, a moving playhead, and tracks grouped for Buttons, Left stick, Right stick, and Triggers. Blocks sit at their frame positions and show their target and duration.
   - Add steps with kind, target, start frame/ms, and duration frame/ms inputs. Selecting a block shows its fields in the inspector. Support duplicate, delete, and selected-step edits. Invalid edits show an inline message and keep the last valid saved profile.
   - Preview controls: **Play preview**, **Stop**, and **Reset playhead**. Preview loops per `loopMode` and `loopCount` (`once` = 1 pass, `repeat` = N forward passes, `ping-pong` = N passes alternating forward and reverse). Preview is visual only and never sends to the controller.
   - Saved profile edits validate with Zod before write. Persistence uses IndexedDB database `open2c` version 2 with a new `macros` object store, key path `id`. The v1 `profiles` store and data must survive the upgrade unchanged.
   - Invalid stored macro records are skipped and counted in a non-blocking warning, like profiles. If IndexedDB is unavailable or a write fails, show a clear message and keep the editor usable in memory.
5. Combo Timing Trainer:
   - A **Start trainer** action runs the selected macro timeline and listens to live `useInputStore` snapshots. It is disabled when no gamepad is connected and stops cleanly on disconnect or unmount.
   - Expand expected steps for all loop passes. For ping-pong reverse passes, mirror `[start, end)` to `[duration - end, duration - start)`.
   - Fixed timing tolerance: `TRAINER_TOLERANCE_MS = 100`. A step target is active when:
     - button is pressed;
     - stick direction matches its 8-way sector at radius `>= 0.5`;
     - trigger input is `>= max(0.05, value - 0.15)`.
   - For each expected step, find the first inactive-to-active edge in `[expectedStartMs - 100, expectedStartMs + 100]`. If none exists, the step scores 0 and counts as missed. If found, record the falling edge as actual end (or run end if still held).
   - Step score = `clamp(round(100 - 70 * (|startDeltaMs| / 100) - 30 * (|holdDeltaMs| / expectedHoldMs)), 0, 100)`.
   - Show live playhead and input markers; after a run show overall score 0–100, accuracy % (matched steps / total steps), average start error in ms, per-step delta and score, and grade: **S** `>= 95`, **A** `>= 85`, **B** `>= 70`, **C** `>= 50`, **D** `< 50`. Keep attempt history in memory only.
6. V2 payload preview:
   - Add pure `compileMacroPayload(profile)` returning a deterministic strict object: `{ format: 'open2c-macro', version: 1, fps: 60, durationFrames, durationMs, loopMode, loopCount, steps }`.
   - Show it read-only in the Macro page with the label: "Preview only. Not written to your controller. Onboard writes are planned for v2.0.0." Allow local JSON download through `downloadTextFile`. Never call a HID send API from macros code.

### 2.3 Universal Controller Health Scorecard (`#/diagnostics` enhancement)

1. Add a third Diagnostics tab, **Health scorecard**, next to **Stick circularity** and **Polling rate**. Keep existing tabs and tests unchanged. The scorecard works for any Gamepad API controller, including the universal fallback.
2. Run a guided 15-second check with `performance.now()` timing. Show phase name, progress, countdown, instructions, and `Start check` / `Stop` / `Reset` controls. If no gamepad is connected, show a clear waiting state and disable Start.
   - **0–2.5 s — Rest:** keep hands off both sticks and triggers. Collect resting samples.
   - **2.5–8.5 s — Deadzone sweep:** move both sticks slowly out to each edge and back to center (left, right, up, down). Collect axial deadzone radii.
   - **8.5–12.5 s — Outer ring:** rotate both sticks around the outer edge. Collect edge samples.
   - **12.5–15 s — Triggers at rest:** release both triggers and keep them released. Collect trigger noise.
   - If the tab is hidden or the controller disconnects, do not invent data. Mark missing checks as **Not measured** or **Partial**.
3. Pure math lives in `src/domain/health.ts`; sample collection uses existing `InputSnapshot` fields. Reuse circularity math where possible.
   - **Resting stick drift radius:** peak radius `max(hypot(x, y))` per stick during the rest phase; overall metric is the larger stick value. Valid when at least 10 rest samples exist. Score: `<= 0.02` = 100; `<= 0.05` = 80; `<= 0.10` = 50; `> 0.10` = 0. (Drift is in normalized 0–1 stick units.)
   - **Axial deadzone asymmetry:** for each stick and each half-axis (`+X`, `-X`, `+Y`, `-Y`), arm when radius `< 0.02`, then record the first radius where that directional coordinate magnitude is `>= 0.02` and dominates the other axis. If any direction is missing for either stick, mark the check **Not measured**. Per-stick asymmetry = `(maxDeadzone - minDeadzone) / meanDeadzone * 100` (treat mean `< 0.005` as invalid). Overall uses the larger stick asymmetry when both sticks are complete. Score: `<= 15%` = 100; `<= 30%` = 80; `<= 50%` = 50; `> 50%` = 0.
   - **Outer-ring circularity error:** reuse the existing `DEADZONE`/`EDGE_THRESHOLD`/`SECTOR_COUNT` conventions. Use edge samples `r >= 0.70`. Error = mean of `|r - R| / R * 100`, where `R` is mean edge radius. Valid when at least 30 edge samples and at least 6 of 12 sectors are covered. Score: `<= 5%` = 100; `<= 10%` = 80; `<= 20%` = 50; `> 20%` = 0.
   - **Trigger noise floor:** during the trigger rest phase, compute `max - min` per trigger and use the larger value. If either trigger mean is `> 0.10`, mark the check invalid ("Keep triggers released and re-run"). Valid when at least 10 samples exist. Score: `<= 0.01` = 100; `<= 0.03` = 80; `<= 0.06` = 50; `> 0.06` = 0.
4. Report and grade:
   - Weighted overall score: drift 30%, deadzone asymmetry 20%, circularity 30%, trigger noise 20%. If a check is not measured, exclude it and normalize the remaining weights. If fewer than 2 checks are measured, show **Incomplete — no grade**.
   - Grade labels: **A** `>= 90` (Excellent), **B** `>= 75` (Good), **C** `>= 60` (Fair), **D** `< 60` (Needs attention). Show a **Partial** badge when any of the 4 checks is missing.
   - Report includes: generated timestamp, controller name/id text, driver id and capability tier when known, overall score and grade, each metric value plus unit/%, score, status (`measured`, `not measured`, `invalid`), and sample count, plus notes.
   - Label the report "App-only estimate. This does not change your controller." Add a local **Download report JSON** action with `downloadTextFile` (filename prefix `open2c-health-`). Do not persist reports in storage.
5. Accessibility and visuals:
   - Guides use text plus color, live phase announcements (`role="status"` / `aria-live="polite"`), keyboard-accessible buttons, and visible focus.
   - Show simple SVG plots or traces for stick rest and outer-ring samples with `role="img"` and a text alternative. All readings are shown as text.

### 2.4 Cross-cutting checks and guardrails

1. Read-only guarantee: no new `sendReport` or `sendFeatureReport` call exists in v1.2.0. Only `ProbeTransport` sends reports, only from `runReadOnlyProbes`, and only for `8bitdo-u2c`. Run a code search and record the result in the PR notes.
2. Local-only and privacy: no network calls, accounts, telemetry, or external assets. Strict CSP stays unchanged. No new `localStorage`, `sessionStorage`, or cookie keys. Only IndexedDB `open2c` gains the `macros` store in a version 2 migration. Health reports stay in memory except for the local download action.
3. Keep the layer rules: pure detection, macro, trainer, compile, and health math in `src/device/drivers/` and `src/domain/`; storage in `src/lib/storage.ts`; state in `src/stores/`; UI in `src/features/`.
4. Keep all existing routes, button labels, aria labels, stock v1.09 notice, and v1.1.0 visuals working. No new runtime dependency. Use existing React, Zod, Zustand, `idb`, Radix Tabs, lucide-react, and Tailwind.
5. Tests:
   - Unit tests for driver detection (U2C, standard gamepad, non-standard gamepad, unknown HID, missing metadata, Onboard Read/Write fixture driver), registry filters, and "no probe for fallback driver".
   - Unit tests for macro schema, frame/ms conversion, overlap/limit validation, loop expansion (including ping-pong mirror), trainer scoring edge cases, and compile payload determinism.
   - Storage migration tests: existing v1 `profiles` data survives upgrade to v2 and `macros` loads/saves; invalid rows are skipped; IndexedDB failure is handled.
   - Unit tests for health math with synthetic sample sets for each phase, boundary thresholds, invalid/missing checks, partial weights, and grades. No `NaN` or `Infinity` in displayed output.
   - E2E: macros route flow (create/edit/save/reload with mock gamepad, trainer run, compile preview), health scorecard flow (15-second run with Playwright clock or deterministic test seam, report and download), and universal fallback connection/badge with a generic gamepad. Update route/shell smoke tests for `#/macros`.
6. Checks before handoff: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (strict CSP check passes), and `npm run test:e2e` all pass. Stop for owner browser review before commit or release. Update README and roadmap status after implementation.

## 3. Files to modify

- `docs/specs/00-roadmap.md` — v1.2.0 and v2.0.0 roadmap entries (this planning pass).
- `src/device/hid/permissions.ts` — registry-driven WebHID filters and capability matching; keep error classes and helpers.
- `src/device/hid/permissions.test.ts`, `src/device/gamepad/poller.test.ts` — update for registry filters and add metadata helper tests if added.
- `src/device/gamepad/poller.ts` — add a read-only Gamepad metadata helper if the driver engine needs it; keep `InputSnapshot` behavior stable.
- `src/stores/connectionStore.ts`, `src/stores/connectionStore.test.ts` — resolve driver/tier, run probes only for drivers that support them, expose display fields.
- `src/lib/storage.ts`, `src/lib/storage.test.ts` — DB version 2 migration with `macros` store; keep v1 profile functions working.
- `src/components/ui/HardwareStage.tsx` — optional device name and tier props for the badge; keep `8BitDo Ultimate 2C` default.
- `src/app/routes.tsx`, `src/app/routes.test.ts`, `src/app/App.tsx`, `src/app/App.test.tsx` — add `macros` route, icon, and Macros page.
- `src/features/diagnostics/DiagnosticsPage.tsx` — add Health scorecard tab.
- `src/features/connection/ConnectionPage.tsx` — show driver, tier, and read-only note for universal devices. Keep existing labels and selectors where possible.
- `src/features/connection/SupportPage.tsx`, `src/features/landing/LandingPage.tsx` — minimal universal support and app-only copy; no full rebrand.
- `tests/e2e/helpers.ts` and relevant existing E2E specs — extend mocks for generic gamepad and connection flow; keep existing tests passing.
- `README.md` — document v1.2 features, routes, driver tiers, and read-only limit after implementation.

## 4. Files to create

- `docs/specs/06-v1-2-universal-capabilities.md` — this spec (created by the planning pass).
- `src/device/drivers/types.ts` — driver, identity, evidence, capability tier, and detection result types.
- `src/device/drivers/registry.ts` — driver registration, `resolveDriver`, `detectControllerCapabilities`, `getWebHidRequestFilters`.
- `src/device/drivers/8bitdo-u2c.ts` — U2C match rules and read-only probe capability.
- `src/device/drivers/universal-gamepad.ts` — generic Gamepad API fallback driver.
- `src/device/drivers/registry.test.ts` — detection, filters, fallback, and no-throw tests.
- `src/domain/macros.ts`, `src/domain/macros.test.ts` — macro schemas, frame/ms helpers, validation, loop expansion, payload compile.
- `src/domain/macroTrainer.ts`, `src/domain/macroTrainer.test.ts` — input-to-step matching and timing score math.
- `src/domain/health.ts`, `src/domain/health.test.ts` — 15-second phase model, metrics, scores, weights, grade, report builder.
- `src/stores/macroStore.ts`, `src/stores/macroStore.test.ts` — macro profiles, active macro, save/delete, validation warnings, storage errors.
- `src/features/macros/MacrosPage.tsx` — profile list, editor, preview, trainer, and payload preview.
- `src/features/macros/MacroTimeline.tsx` — frame/ms ruler, tracks, blocks, and inspector.
- `src/features/macros/MacroTrainer.tsx` — trainer state, live scoring display, per-step results.
- `src/features/diagnostics/HealthScorecard.tsx` — guided 15-second UI, phase prompts, report, and download action.
- `tests/e2e/macros.spec.ts`, `tests/e2e/health-scorecard.spec.ts`, `tests/e2e/universal-drivers.spec.ts` — end-to-end coverage for the three workstreams.

## 5. Step-by-step tasks

1. **Drivers first.** Add types, `8bitdo-u2c`, `universal-gamepad`, registry, detection tests, and WebHID filters. Keep all detection pure and test it before UI wiring.
2. **Wire connection.** Extend `DeviceInfo`, update `connectionStore` and `permissions.ts` so U2C keeps its probes and generic controllers connect without probes. Update `HardwareStage` badge and Connection/Support/Landing copy. Run existing connection tests and E2E smoke checks.
3. **Macro domain.** Add `domain/macros.ts` with schema, frame conversion, loop expansion, and compile payload; add `domain/macroTrainer.ts` with active-state detection and scoring. Unit-test boundaries and loop/ping-pong cases first.
4. **Macro storage and store.** Bump IndexedDB to version 2 with a `macros` store and migration test that keeps v1 profiles. Add `macroStore` with load/create/save/delete and warnings.
5. **Macro UI and route.** Add `#/macros`, sidebar icon, timeline editor, preview player, trainer, and payload preview. Add E2E flow and reload persistence test.
6. **Health math.** Add `domain/health.ts` with phase splits, four metrics, validation rules, weighted partial score, grade, and report builder. Unit-test formulas and empty/invalid inputs.
7. **Health UI.** Add Health scorecard tab, guided timer, prompts, live sample collection from `inputStore`, report display, and local JSON download. Add E2E flow with a deterministic clock.
8. **Regression and hygiene.** Run all five checks. Search `src/` for send calls, network calls, storage keys, and `dangerouslySetInnerHTML` to confirm guardrails. Fix causes; do not weaken tests.
9. **Owner review.** Capture the new pages at desktop and narrow widths, summarize changes and check results, then stop for owner browser review and commit/tag instructions.

## 6. Security and edge-case notes

- No new HID send, probe command, or report ID. Generic HID devices must never be opened or sent to in v1.2.0. Macro compile and trainer code has no device transport.
- Treat device names, Gamepad ids, IndexedDB rows, and imported/downloaded JSON as untrusted input. Render with React escaping; never use `dangerouslySetInnerHTML`. Strict Zod objects reject unknown keys; cap names, steps, frames, loop counts, and report sizes.
- Bound memory: macro steps max 128; health sample arrays use the 15-second run only and can keep at most one sample per animation frame. Stop timers, rAF loops, and store subscriptions on unmount.
- Handle: no controller, controller disconnect mid-run, multiple controllers, non-standard gamepad mapping, WebHID permission denied, missing descriptors, `NaN`/`Infinity` axes/triggers, hidden tab, early Stop, rapid Start/Reset/Delete clicks, IndexedDB upgrade/blocked/full errors, invalid stored macro rows, and unsupported browser APIs.
- Keep strict CSP intact: no external fonts, images, scripts, styles, or network calls. No new storage keys beyond the IndexedDB `macros` store. Existing `open2c-theme` stays the only `localStorage` key.
- Accessibility: labelled controls, keyboard operation, focus management, text plus color for grades/phases, SVG charts with `role="img"` and text summaries, live phase status that does not spam every frame.
- Support honesty: Gamepad API covers any controller with standard mapping; non-standard controllers use best-effort indices. Vendor telemetry is shown only for registered drivers with matching WebHID descriptors.

## 7. Out of scope

- Any onboard macro write, config write, firmware write, bootloader path, or real remap to the controller. Those stay in v2.0.0.
- Universal rebrand, controller catalog marketing site, or per-controller visual diagrams. Those are v2.0.0.
- New driver packs beyond `8bitdo-u2c` and `universal-gamepad`. The registry is ready for them, but no extra vendor protocols are added in v1.2.0.
- Macro JSON import/export or merging macros into the existing v1 profile export format. Macro profiles stay in local IndexedDB; only the compiled v2 preview can be downloaded.
- Per-trigger macro curves, analog stick magnitude beyond 8-way directions, extra paddle/button remapping beyond the existing `ButtonId` set, and cloud sync.
- PWA/service worker, accounts, telemetry, paid services, and new runtime dependencies.

## 8. Approval gate

No v1.2.0 source or test file is created or edited until the owner approves this spec. On approval, work happens one small task at a time on `feat/v1-2-universal-capabilities`, with checks and browser review before any commit, merge, tag, or deploy.
