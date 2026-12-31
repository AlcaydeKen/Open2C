# Open2C — v2.1.0: Seamless Multi-Device Readiness Engine for the Onboard Writer

- Status: Approved — shipped as v2.1.0 on 2027-01-01
- Date: 2027-01-01
- Owner: Ken
- Branch: `feat/v2-1-multi-device-readiness`
- Related: [Roadmap](00-roadmap.md), [v2.0.0 spec](07-v2-0-multi-controller-and-writes.md), [Phase 0 protocol](01-protocol.md)

## 1. Goal

Open2C v2.1.0 makes the onboard writer easy to use across many controllers without weakening its safety gates:

1. **Declarative device manifests:** move controller VID/PID filters, HID usage pages, read-probe commands, capability flags, and onboard memory slot schemas into validated JSON manifests. Built-in manifests ship with the app. Users can import custom manifests into IndexedDB.
2. **Multi-device readiness checklist and switcher on `#/onboard`:** switch across connected controllers and show a clear 4-step readiness pipeline: **Manifest Matched** -> **Channel Verified** -> **Backup & SHA-256 Verified** -> **Ready to Write**.
3. **Guided "Probe & Ready New Device" wizard:** a safe, read-only discovery flow that inspects any connected WebHID device's collections and reports, runs non-destructive probes on user request, and exports a ready-to-use `device-manifest.json` draft.

All persistent writes stay gated on hardware-verified built-in manifests, matching firmware and descriptors, a saved and re-verified backup, an explicit opt-in, and a confirmed read-back. Custom manifests never enable persistent writes.

## 2. Invariants and non-goals

- No new dependencies. No new routes. Keep all existing routes, storage keys (`open2c-theme`), tests, labels, and data attributes.
- Keep layer rules: `device/` and `domain/` stay pure TypeScript with no React or DOM APIs. HID send calls stay in transport modules only.
- Keep v2.0.0 safety gates (G1/G2). Built-in `writeVerified` flags stay `false` until hardware evidence passes. Mocks and tests never count as hardware verification.
- Never write on page load, connect, manifest import, probe, or wizard export. Only the guarded **Write to controller** flow sends write or commit commands.
- No network calls. Manifests, probes, and exports stay local. Do not read serials, RF addresses, or Bluetooth MAC addresses.
- Out of scope: new controller protocol codecs, arbitrary hex editing, firmware flashing, cloud manifest sharing, and enabling writes for custom manifests.

## 3. Workstream 1 — Declarative Device Manifests

### 3.1 Manifest schema (`open2c-device-manifest` v1)

- Put the strict Zod schema in `src/domain/manifests.ts`. Put pure manifest loading, validation, matching, and readiness logic in `src/device/manifests/`.
- Strict object, unknown keys rejected, size cap 64 KiB, at most 32 custom manifests stored.
- Fields:
  - `format: 'open2c-device-manifest'`, `version: 1`, `id` (slug, 1–48 chars), `name` (1–80), `evidence`: `'hardware-verified' | 'protocol-reference' | 'generated-draft' | 'fallback'`, `origin`: `'builtin' | 'custom'`.
  - `match`: `vendorId` (0–0xFFFF), optional `productIds[]` (1–8 valid values), optional `usagePages[]` (1–8 values), optional `requireGamepadCollection` boolean, optional `fallback` boolean (only `universal-gamepad`).
  - `capabilities`: `readVerified`, `writeVerified`, `readOnlyProbes`, `telemetry` booleans. The schema rejects `writeVerified: true` when `origin: 'custom'`.
  - `writeReason`: optional string (1–200 chars).
  - `probes[]`: optional, 0–4 entries. Each entry: `id` (`'identify' | 'c1' | 'read-config' | 'read-only'`), `outputReportId` (1–255), `commandHex` (even-length hex, max 64 bytes), `inputReportId` (1–255), `parser` (allowlisted: `'u2c-identify' | 'u2c-c1' | 'hex-reply' | 'none'`), `readOnly: true`. No write command IDs are allowed for custom manifests.
  - `onboard`: optional object with `recordLength` (1–65535), `slotCount` (1–8), `slots[]` (`nameOffset`, `nameLength` 1–64, `nameEncoding: 'utf16be' | 'ascii'`, `fields[]` with `kind: 'trigger-range' | 'byte'`, `offset`, `length` 1–8), and optional `maxChunkBytes` (1–45). All offsets and ranges must fit inside `recordLength`. Overlapping allowlist fields are rejected.
  - `display`: optional `protocolSummary`, `telemetry[]`, `preview[]`, `onboardWrites[]`, `limitations[]`, `safety[]` (each item 1–200 chars, cap 8 items).
- Shared limits and labels stay in one module. Manifests never contain code, URLs, or HTML.

### 3.2 Built-in manifests

- Add JSON files under `src/device/manifests/builtin/`: `8bitdo-u2c.json`, `sony-dualsense.json`, `8bitdo-u2-wireless.json`, `universal-gamepad.json`.
- They mirror the current v2.0.0 driver facts exactly: same ids, labels, VID/PIDs, usage pages, probe commands (`identify` 81 05 00 21 01, `c1` 81 05 c1 00), capability flags, write reasons, reports, and catalog copy.
- Keep registry order: `8bitdo-u2c`, `sony-dualsense`, `8bitdo-u2-wireless`, `universal-gamepad`.
- Refactor `src/device/drivers/` so `registry.ts` builds driver definitions from validated manifests. Keep the exported driver ids, `detectControllerCapabilities` result shape, `getWebHidRequestFilters()`, and existing unit tests passing. Keep driver-specific rule checks (DualSense report 0x01/0x20 support, Ultimate 2 config page per product id) as small pure helpers referenced by manifest ids.
- `getWebHidRequestFilters()` builds filters from built-in and custom manifest match rules (deduplicated, capped), plus the existing generic gamepad filters. Permission errors fall back as before.

### 3.3 Custom manifest storage and UI

- Extend IndexedDB `open2c` from version 2 to version 3 with a new `manifests` object store, key path `id`. Existing `profiles` and `macros` data must survive the upgrade unchanged.
- Add load/save/delete helpers in `src/lib/storage.ts` (or a small `manifests` storage module reusing the same DB open helper). Validate every row with the strict schema; invalid rows are skipped and counted.
- Add a **Device manifests** panel on `#/controllers` (existing route, new tab or section): list built-in and custom manifests, show origin and evidence badges, upload a `device-manifest.json` file (256 KiB file cap; strict schema; reject invalid or duplicate built-in ids), and delete custom manifests. Keep built-in manifests read-only.
- Custom manifests appear in the catalog and Device Switcher with a **Custom (unverified)** badge. They never change capability tiers to `Onboard Read/Write`, never enable writes, and never run probes on connect. Their declared read-only probes run only from the wizard's explicit action.
- Exported manifest files use the same schema and are re-validated on import.

## 4. Workstream 2 — Multi-Device Readiness Checklist and Switcher

### 4.1 Multiple connected controllers

- Extend `connectionStore` to track a list of connected WebHID devices alongside the active device. Keep `device`, `probes`, `getActiveHidDevice()`, and existing single-device flows working.
- Add `devices[]` entries with `key` (stable per session, e.g. `vendorId:productId:index`), `productName`, `vendorId`, `productId`, `usagePages`, `driverId`, `capabilityTier`, `driverLabel`, and connection state. Do not use serial numbers.
- Add `selectDevice(key)` and keep per-device probe and DualSense session state. Switching away from a DualSense device stops its preview and sends the neutral report. Handle `disconnect` events by removing only that device and selecting the next connected one, or returning to the empty state.
- Add **Connect another controller** on `#/onboard` that uses the same WebHID picker flow. If a device is already tracked, select it instead of duplicating it.

### 4.2 Readiness pipeline

- Add a pure `evaluateDeviceReadiness(input)` function in `src/device/manifests/readiness.ts`. It returns four steps with `id`, `label`, `status: 'done' | 'current' | 'blocked'`, and a short reason:
  1. **Manifest Matched:** a built-in or custom manifest matches VID/PID and usage pages. No match -> blocked (Gamepad API fallback or unknown device).
  2. **Channel Verified:** the manifest's config endpoint usage page is present, descriptor/report IDs match, and the built-in manifest is hardware-verified. Custom or unverified manifests stop here with a clear reason.
  3. **Backup & SHA-256 Verified:** a full backup was downloaded for this device in this session, re-selected, re-hashed, and matches the current record.
  4. **Ready to Write:** all prior steps pass, the built-in manifest has `writeVerified: true` (G2), and the active write gate is satisfied. Otherwise show the blocked reason.
- Keep readiness state per device in `onboardStore` (or a small readiness store) so switching devices shows the right pipeline without losing other devices' backup state. Clear per-device state on disconnect.
- `#/onboard` adds a top **Connected devices** switcher and the 4-step readiness checklist, with text plus icon for each status. Existing Onboard writer panels, mock write flow, and unblocked/blocked copy stay.

## 5. Workstream 3 — Guided "Probe & Ready New Device" Wizard

- Add a **Probe & Ready New Device** panel on `#/onboard` (collapsible or tabbed inside the page; no new route).
- Entry: **Inspect device**. Reads only WebHID metadata and descriptors: `vendorId`, `productId`, `productName`, usage pages, top-level collections, and report IDs/lengths parsed from `reportMap` when present. It never opens or sends during inspection.
- **Run read-only probes:** opt-in button. Runs only allowlisted read-only probe commands from the matching built-in manifest, or from the selected custom manifest after explicit confirmation. Sends only `outputReportId` and `commandHex` entries marked `readOnly: true`; uses the existing probe timeout and cleanup rules. Never sends write, commit, erase, or program commands. Invalid replies are ignored and reported as no reply.
- Summary shows: candidate match and evidence, usage pages, report IDs, telemetry/read-only compatibility, onboard record schema if known (record length, slot count, allowlisted fields) or "Unknown — needs hardware capture", and safety limits.
- **Export draft:** validates a manifest draft against the schema and downloads `device-manifest.json` through `downloadTextFile`. Draft fields: `origin: 'custom'`, `evidence: 'generated-draft'`, `writeVerified: false`, detected VID/PID/usage pages, only detected read-only probe facts, and notes that onboard offsets need hardware capture. Never invent offsets, macros, or write commands.
- The exported file can be re-imported through the manifests panel. Imported drafts stay unverified and cannot enable writes.

## 6. Security, privacy, and accessibility

- Treat manifest files, device names, and probe replies as untrusted. Strict Zod validation, size caps, React escaping, no `dangerouslySetInnerHTML`, no dynamic code.
- Backup and write safety rules from v2.0.0 stay unchanged: full backup, SHA-256 re-verification, protected-byte allowlist, typed confirmation, read-back before commit, restore path.
- Bound memory and timers: cap manifest count, probe list, report map bytes scanned, and stored operation records. Remove HID listeners on unmount, disconnect, and wizard close. Always resume input reports and send neutral preview reports on exit.
- Accessibility: keyboard-operable switcher and wizard, labelled controls, `role="status"` for readiness updates, text plus icon for step status, focus return on dialog close, no timer-only information.

## 7. Tests

- Unit: manifest schema accepts built-in files; rejects unknown keys, invalid hex, out-of-range offsets, overlapping fields, oversized files, and `writeVerified: true` on custom manifests; built-in manifest matching preserves v2.0.0 detection results; custom manifests never classify as Onboard Read/Write; readiness pipeline for all four steps and blocked reasons; multi-device selection/disconnect/neutral preview reset; wizard draft generation and re-import rejection of unsafe fields; IndexedDB v2 -> v3 upgrade preserves profiles and macros.
- E2E (mock HID): `#/onboard` switcher across two mock devices with different readiness steps; custom manifest import/delete and catalog badge; Probe & Ready wizard read-only inspection, explicit probe run, and `device-manifest.json` download; existing v2.0.0 onboard, unlock, DualSense, explorer, and branding tests stay passing.
- Checks before handoff: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (strict CSP check passes), `npm run test:e2e`, gstack review, and owner browser review. Update README, roadmap, protocol notes, and architecture diagram after implementation.

## 8. Files

**Create:** `src/domain/manifests.ts` and tests; `src/device/manifests/{schema,load,match,readiness,wizard}.ts` and tests; `src/device/manifests/builtin/{8bitdo-u2c,sony-dualsense,8bitdo-u2-wireless,universal-gamepad}.json`; `src/features/onboard/{DeviceSwitcher,ReadinessChecklist,ManifestPanel,ProbeWizard}.tsx`; `tests/e2e/multi-device-readiness.spec.ts`.

**Modify:** `src/device/drivers/{registry,types,8bitdo-u2c,sony-dualsense,8bitdo-u2-wireless}.ts` and tests; `src/device/drivers/catalog.ts`; `src/device/hid/permissions.ts`; `src/lib/storage.ts` and tests; `src/stores/connectionStore.ts` and tests; `src/stores/onboardStore.ts`; `src/features/onboard/OnboardWriterPage.tsx`; `src/features/controllers/ControllerExplorer.tsx`; `README.md`; `docs/specs/{00-roadmap,01-protocol}.md`; architecture diagram; affected E2E helpers/specs.

## 9. Step-by-step tasks

1. **Manifest schema and built-ins (pure).** Add Zod schema, manifest loader, and the four built-in JSON manifests. Add unit tests.
2. **Registry refactor.** Build drivers and WebHID filters from manifests. Keep all v2.0.0 detection and catalog results unchanged.
3. **Custom manifests.** Add IndexedDB v3 `manifests` store, import/export validation, and the Device manifests panel on `#/controllers`.
4. **Multi-device connection state.** Add connected device list, `selectDevice`, per-device probe/session handling, and disconnect cleanup.
5. **Readiness engine and `#/onboard` UI.** Add the 4-step pipeline, device switcher, and per-device state.
6. **Probe & Ready New Device wizard.** Add read-only inspection, opt-in allowlisted probes, and draft export.
7. **Docs and checks.** Update README, roadmap, protocol notes, and architecture diagram. Run all five checks until green and stop for owner review.

## 10. Approval gate

No v2.1.0 source or test file is created or edited until the owner approves this spec. Approval confirms that custom manifests never enable persistent writes and that the IndexedDB `open2c` database moves to version 3 with a new `manifests` store. Implementation starts with step 1 on `feat/v2-1-multi-device-readiness`.
