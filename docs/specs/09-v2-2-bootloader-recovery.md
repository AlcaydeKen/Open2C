# Open2C — v2.2.0: Bootloader Detection & Guided Recovery

- Status: Approved 2027-01-01 — released as `v2.2.0` (2027-01-02). Includes baseline backup snapshots, bootloader driver matching, and owner hardware confirmation of `2DC8:3208` detection on page `0x008C`.
- Date: 2027-01-01
- Owner: Ken
- Branch: `feat/v2-2-bootloader-recovery`
- Related: [Roadmap](00-roadmap.md), [v2.1.0 spec](08-v2-1-multi-device-readiness.md), [v2.0.0 spec](07-v2-0-multi-controller-and-writes.md), [Phase 0 protocol](01-protocol.md)

## 1. Goal

Open2C v2.2.0 makes bootloader detection and recovery seamless before Outer-Range Max-Reach Recalibration moves to v2.3.0:

1. **Declarative bootloader definitions:** add an optional `bootloader` block to the device manifest schema and built-in manifests so each controller model declares its bootloader identity, entry buttons, restore status, and safe read-only bootloader probes.
2. **Seamless recovery panel on `#/onboard` and `#/support`:** auto-detect a connected bootloader device, offer a pre-filtered **Connect Bootloader Device** button, and show an interactive model-specific button-combo entry wizard with a live status indicator.
3. **Backup validation and guided restore or export:** validate any user-selected stock backup file (`SHA-256` + manifest model match). Run an in-browser restore with read-back only when `restoreProtocolVerified` is true. Otherwise export a Recovery Checklist and Checksum Receipt.

The release strictly never sends unverified erase or flash packets.

## 2. Invariants and non-goals

- No new dependencies. No new routes. Keep existing routes, storage keys, tests, labels, and data attributes.
- Keep layer rules: `device/` and `domain/` stay pure TypeScript with no React or DOM APIs. HID send calls stay in transport modules only.
- Keep v2.0.0 and v2.1.0 safety gates: custom manifests never enable persistent writes, never set `restoreProtocolVerified`, and never send bootloader commands. Hardware gates G1/G2 stay pending; mocks and tests never count as hardware verification.
- Never write on page load, connect, hot-plug detection, manifest import, backup validation, or export. Only the explicit **Restore stock backup** flow sends restore or erase commands when the built-in manifest has `restoreProtocolVerified: true`, a validated backup, a typed confirmation, and a verified read-back.
- No network calls. No firmware images bundled, downloaded, or flashed. Do not read serials, RF addresses, or Bluetooth MAC addresses.
- Out of scope: unlocking stock v1.09 firmware, flashing custom firmware, adding new bootloader write protocols, enabling `restoreProtocolVerified` for any manifest without hardware evidence.

## 3. Workstream 1 — Declarative Bootloader Definitions

### 3.1 Manifest schema extension (`src/domain/manifests.ts`)

Add an optional strict `bootloader` block to `DeviceManifestSchema`. The manifest `version` stays `1`; the block is optional and rejected when fields are unknown.

- `bootloader` object fields:
  - `bootloaderPid`: number (0–0xFFFF). The manifest keeps its existing `match.vendorId` as the bootloader vendor (for 8BitDo both are `0x2DC8`).
  - `usagePage`: number (0–0xFFFF), the bootloader HID usage page (for Ultimate 2C: `0x008C`).
  - `entryComboSteps`: 1–8 entries, each `{ label: string (1–120), detail: string (1–200), holdMs?: number (0–30000), releaseAll?: boolean }`. Pure display copy for the entry wizard.
  - `restoreProtocolVerified`: boolean. Must be `false` for every custom manifest and for built-in manifests without hardware evidence (same rule as `writeVerified`).
  - `probes`: 0–4 optional entries using `ManifestProbeSchema` (`readOnly: true` only). Safe read-only bootloader probe and info commands (for example bootloader `identify` and chip/info read) only. The schema and a `superRefine` rule reject erase, program, and flash command IDs.
  - `display`: optional object with `protocolSummary`, `backupNotes[]`, `recoveryNotes[]`, and `safety[]` (existing `DisplayListSchema` caps).
- Add shared bootloader limits and labels in the same module. Manifests never contain code, URLs, or HTML.
- `buildManifestDraft` in Probe Wizard never emits a `bootloader` block.

### 3.2 Built-in manifest updates (`src/device/manifests/builtin/`)

- `8bitdo-u2c.json`: add `bootloader` with `bootloaderPid: 12808` (`0x3208`), `usagePage: 140` (`0x008C`), button-combination entry steps (wired USB, hold L+R while plugging in, release after enumeration — exact copy confirmed by the owner), `restoreProtocolVerified: false`, `probes: []` (no bootloader read path is proven yet).
- `8bitdo-u2-wireless.json`: add `bootloader` with the 8BitDo bootloader family identity (`0x3208` / `0x008C` as an unverified protocol-reference guess) and `restoreProtocolVerified: false`, or omit the block. Decide at approval.
- `sony-dualsense.json`: add `bootloader` only if the owner provides a verified model identity; otherwise omit the block and state the limit in `display.limitations`.
- `universal-gamepad.json`: no `bootloader` block.
- Keep the existing constants in `src/device/onboard/8bitdo-u2c-unlock.ts` and export them from manifest data so there is one source of truth. Keep `RecoveryGuide` and unlock gate behavior unchanged until step 4.

## 4. Workstream 2 — Seamless Bootloader Recovery Panel

### 4.1 Auto-detection and 1-click connect

- Add a pure `matchBootloaderManifest(device, manifests)` helper in `src/device/manifests/` that matches `vendorId`, `productId === bootloaderPid`, and `usagePage`.
- Add bootloader VID/PID filters to `getWebHidRequestFilters()` from built-in manifests only (custom manifests never add bootloader filters).
- On `#/onboard` and `#/support`, the recovery panel listens for WebHID `connect` events while mounted (listener removed on unmount). When a connected device matches a bootloader definition, it is recognized immediately, marked **Bootloader mode**, and normal writes stay blocked for that device.
- Add a pre-filtered **Connect Bootloader Device** button that calls `requestDevice()` with only the built-in bootloader filters. Permission errors fall back to the existing error state.
- Selecting a bootloader device in the Device Switcher shows the recovery panel by default.

### 4.2 Interactive model-specific entry wizard

- Add `src/features/onboard/BootloaderEntryWizard.tsx` and a pure `buildBootloaderEntryGuide(manifest, state)` helper in `src/device/manifests/bootloader.ts`.
- Steps come from the matched manifest's `entryComboSteps`. Each step shows a visual button-combo diagram (inline SVG or labelled chips, text plus icon), the step detail, and an optional hold timer. No timer-only information: the user can always advance or go back.
- A live status indicator has three states: **Waiting for bootloader**, **Bootloader detected: 2DC8:3208 (0x008C)**, and **Normal mode device connected**. It updates automatically when the bootloader VID/PID enumerates or disconnects, and uses `role="status"`.
- When no manifest declares a bootloader, show the generic recovery guidance and the documented external steps. Never invent button combos.

### 4.3 Backup validation and guided restore or export

- Add a **Validate backup file** control on the recovery panel. It accepts a user-selected backup JSON file, capped at 2 MiB.
- Pure `validateRecoveryBackup(file, manifest)` in `src/device/onboard/backupValidation.ts`:
  - Parses the file strictly (Zod). Computes `SHA-256` in the browser with `crypto.subtle`.
  - Checks the hash against the digest declared in the backup header and any digest stored in `onboardStore` for the same device in this session.
  - Checks the model match against the manifest: the backup header's manifest id, or VID/PID + record length when present. A mismatch blocks restore with a clear reason.
  - A backup with a missing or wrong digest, wrong model, or corrupt length is rejected, never sent.
- When the matched built-in manifest has `restoreProtocolVerified: true` and all checks pass: show the byte diff, require the existing typed confirmation, send the restore through the existing `onboard/engine.ts` transport, read back, and verify the read-back digest. Report success or failure with the exact step.
- When `restoreProtocolVerified` is `false`: disable the in-browser restore action and show the blocked reason. Offer **Export recovery receipt** instead.
- **Export recovery receipt** downloads a plain-text or JSON file through `downloadTextFile`: controller name, manifest id, bootloader `VID:PID` and usage page, entry steps, validated backup filename and `SHA-256`, checksum match result, model match result, the documented external recovery steps, and the timestamp. The receipt never contains firmware bytes.
- The same panel and helpers are used on `#/onboard` (replacing the static Bootloader recovery panel body) and on `#/support` (new Bootloader recovery section).

## 5. Security, privacy, and accessibility

- Treat backup files, device names, manifests, and bootloader probe replies as untrusted. Strict Zod validation, size caps, React escaping, no `dangerouslySetInnerHTML`, no dynamic code.
- Backup and write safety rules from v2.0.0 stay unchanged: full backup, `SHA-256` re-verification, protected-byte allowlist, typed confirmation, read-back before commit, restore path.
- Custom manifests can never set `restoreProtocolVerified: true` and never add bootloader filters. The schema rejects erase, program, and flash command IDs in `bootloader.probes`.
- Bound memory and timers: cap file size, receipt length, probe list, and combo steps. Remove WebHID `connect` listeners on unmount and disconnect. Always close HID sessions after probes and restore.
- Accessibility: keyboard-operable wizard, labelled controls, `role="status"` for detection updates, text plus icon for states, focus return after dialogs, no timer-only information.

## 6. Tests

- Unit: schema accepts built-in files with the `bootloader` block; rejects unknown keys, invalid `usagePage`, `restoreProtocolVerified: true` on custom manifests, and erase/flash command IDs in `bootloader.probes`; bootloader matching on `2DC8:3208` + `0x008C` and reject on normal-mode devices; entry guide states and step count; backup validation for good digest, wrong digest, wrong model, corrupt length, and oversized file; restore gate blocked when `restoreProtocolVerified: false`; receipt content has the checksum and no firmware bytes; Probe Wizard draft has no `bootloader` block.
- E2E (mock HID): hot-plug of a mock `2DC8:3208` bootloader device lights the status indicator and blocks normal writes; **Connect Bootloader Device** uses pre-filtered bootloader filters; entry wizard step navigation; backup file validation and receipt download; blocked in-browser restore copy; existing v2.0.0 and v2.1.0 tests stay passing.
- Checks before handoff: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (strict CSP check passes), `npm run test:e2e`, gstack review, and owner browser review. Update README, roadmap, protocol notes, and architecture diagram after implementation.

## 7. Files

**Create:** `src/device/manifests/bootloader.ts` and tests; `src/device/onboard/backupValidation.ts` and tests; `src/device/onboard/recoveryReceipt.ts` and tests; `src/features/onboard/BootloaderEntryWizard.tsx`; `src/features/onboard/BootloaderRecoveryPanel.tsx`; `tests/e2e/bootloader-recovery.spec.ts`.

**Modify:** `src/domain/manifests.ts` and tests; `src/device/manifests/builtin/{8bitdo-u2c,8bitdo-u2-wireless,sony-dualsense}.json`; `src/device/hid/permissions.ts`; `src/device/onboard/8bitdo-u2c-unlock.ts` (reuse manifest constants) and tests; `src/stores/connectionStore.ts` (bootloader flag or event) and tests; `src/features/onboard/{OnboardWriterPage,RecoveryGuide}.tsx`; `src/features/connection/SupportPage.tsx`; `README.md`; `docs/specs/{00-roadmap,01-protocol}.md`; architecture diagram; affected E2E helpers/specs.

## 8. Step-by-step tasks

1. **Schema and bootloader helpers (pure).** Extend `src/domain/manifests.ts` with the `bootloader` block and its safety rules. Add matching and entry-guide helpers and unit tests.
2. **Built-in manifests.** Add the `bootloader` block to the approved manifests and export manifest constants for the unlock code. Keep all v2.1.0 match and driver results unchanged.
3. **Detection and filters.** Add bootloader filters to `getWebHidRequestFilters()`, add live `connect`/disconnect detection, and add the pre-filtered **Connect Bootloader Device** button.
4. **Recovery panel and entry wizard.** Build the panel and wizard components, wire them into `#/onboard` and `#/support`, and keep normal writes blocked in bootloader mode.
5. **Backup validation and restore or receipt.** Add strict backup validation, the gated restore path with read-back, and the recovery receipt export.
6. **Docs and checks.** Update README, roadmap, protocol notes, and architecture diagram. Run all five checks until green and stop for owner review.

## 9. Approval gate

No v2.2.0 source or test file is created or edited until the owner approves this spec. Approval confirms:

- the `bootloader` block shape and the rule that `restoreProtocolVerified` stays `false` until hardware evidence passes;
- exact entry-combo copy per model, and whether `8bitdo-u2-wireless` and `sony-dualsense` get a `bootloader` block or stay without one;
- that `docs/specs/00-roadmap.md` moves Outer-Range & Max-Reach Recalibration to v2.3.0 and inserts v2.2.0 ahead of it.

Implementation starts with step 1 on `feat/v2-2-bootloader-recovery`.
