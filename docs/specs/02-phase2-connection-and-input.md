# Open2C — Phase 2: Connection and Read-Only Input

- Status: Approved (2026-12-29) — implemented, verified with automated tests and owner browser test
- Date: 2026-12-29
- Owner: Ken
- Branch: `feat/phase-2-connection-and-input`
- Related: [Roadmap](00-roadmap.md), [Phase 0 protocol](01-protocol.md)

## 1. Goal

Connect to the 8BitDo Ultimate 2C safely over WebHID, show live device identity, and prove the Gamepad API input path.

v1 stays read-only. No report in this phase changes controller settings. The app sends only the two approved read-only probes from Phase 0:
- identify: `81 05 00 21 01` → reply starts `22 6d 00 00 00 1b 30 01` on stock v1.09
- `c1`: `81 05 c1 00` → reply echo with data bytes (no stick or trigger setting)

## 2. Acceptance criteria

1. On a desktop Chromium browser, a user can click **Connect**, pick `0x2DC8:0x310A` (`usagePage: 0xFF7A`), and see the connection become **Connected**.
2. The Connection page shows device info: product name, VID, PID, usage pages from `collections`, serial-free info, and probe results.
3. After connect, the page sends the identify and `c1` probes. The identify reply displays firmware **v1.09** decoded from byte `0x6d` (`0x6d` = 109 → `1.09`). A failed or timed-out reply shows a clear error, not a crash.
4. Known devices appear on load from `getDevices()` without a new permission prompt. A device with no open session shows **Waiting to connect**, with a **Connect** button that calls `open()`.
5. State model: `unsupported` → `idle` → `requesting` → `connecting` → `connected` → `disconnected` / `error`. `disconnected` can reconnect to the same device without a new permission prompt when the browser keeps permission.
6. A `disconnect` event from `navigator.hid` moves the app to `disconnected` and clears live info. The device is closed on disconnect and on page unmount.
7. A denied permission (`NotAllowedError` from `requestDevice()`) shows a clear, non-blocking error state. The app stays usable.
8. The Input Tester page shows live Gamepad API data: buttons (A, B, X, Y, LB, RB, View, Start, L3, R3, Guide), D-pad (up, down, left, right), left and right stick positions as a dot in a square with numeric X/Y, and L2/R2 trigger bars (0–100%).
9. When no gamepad is present, the Input Tester shows an empty state and keeps polling.
10. No config write exists anywhere in the phase 2 code. `MockHidDevice.sentReports` shows only report `0x81` with the two probe payloads.
11. `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e` all pass.

## 3. Files to create or modify

### Modify
- `src/device/hid/permissions.ts` — add the `{ vendorId: 0x2dc8, usagePage: 0xff7a }` filter, add clear error types for denied and missing WebHID.
- `src/device/protocol/codecs.ts` — add `formatFirmware(byte)` (`0x6d` → `v1.09`) and a reply-shape check for the `c1` probe.
- `src/device/protocol/reports.ts` — add `SUPPORTED_USAGE_PAGE` filter constant if not already exported.
- `src/device/gamepad/poller.ts` — add the polling loop (`requestAnimationFrame`), gamepad pick, and normalized input mapping.
- `src/features/connection/ConnectionPage.tsx` — replace the placeholder with the live page.
- `src/features/input-tester/InputTesterPage.tsx` — replace the placeholder with the live tester.
- `src/test/mockHid.ts` — support `requestDevice()` rejection (`NotAllowedError`), `connect`/`disconnect` event emit, and per-device `collections`.
- `src/test/fixtures/v109.ts` — add mock device info and probe reply fixtures.
- `src/app/providers.tsx` — start the connection and gamepad monitors at app level if needed; release on unmount.

### Create
- `src/stores/connectionStore.ts` — Zustand store for connection state, device info, and probe results.
- `src/stores/inputStore.ts` — Zustand store for the latest normalized input snapshot.
- `src/domain/input.ts` — shared normalized input types (`InputSnapshot`, `StickPosition`, `TriggerValue`, button ids).
- `src/device/hid/probes.ts` — read-only probe runner: open device, run identify + `c1` with 500 ms timeout, close.
- Unit tests: `src/device/hid/probes.test.ts`, `src/device/gamepad/poller.test.ts`, `src/stores/connectionStore.test.ts`.
- E2E: `tests/e2e/connection.spec.ts`, `tests/e2e/input-tester.spec.ts`.

## 4. Step-by-step tasks

1. **Permission filter and errors.** Update `permissions.ts` to use `{ vendorId: 0x2dc8, usagePage: 0xff7a }`. Classify `requestDevice()` errors: denial (`NotAllowedError` / `SecurityError`) vs other errors. Update `permissions.test.ts`.
2. **Probe runner.** Add `probes.ts` that wraps `ProbeTransport`: run identify first, then `c1`, each with a 500 ms timeout. Return raw hex replies plus parsed firmware. Unit-test with `MockHidDevice` fixtures (success, timeout, short reply).
3. **Connection store.** Add `src/stores/connectionStore.ts` with the state model in criterion 5. Actions: `init()` (check support + `getDevices()`), `requestAndConnect()`, `connectKnown(device)`, `disconnect()`, `handleDisconnectEvent()`. Keep the store free of DOM access outside actions so it tests cleanly.
4. **Event wiring.** In the app shell, listen to `navigator.hid.connect` and `navigator.hid.disconnect`, and release the device on unmount. Ignore events for other devices.
5. **Connection page.** Replace the placeholder: Connect button, state badge, device info panel, probe results panel (hex replies and firmware v1.09), error alert, and the stock limit notice stays visible. Use Radix-free simple controls that match the current dark slate/teal style; keep keyboard labels and accessible names.
6. **Gamepad monitor.** Implement `poller.ts`: start/stop, one `requestAnimationFrame` loop, pick the first standard-mapping gamepad, map buttons/axes/triggers to `InputSnapshot`, write to `inputStore`. Reset to empty when no pad is connected.
7. **Input Tester page.** Replace the placeholder: button grid with active states, D-pad indicator, two stick pads with a dot and numeric X/Y, L2/R2 bars with percent. Add empty state. Works without WebHID.
8. **E2E with mock HID.** Use `page.addInitScript` to install a fake `navigator.hid` and fake `navigator.getGamepads` before load. Cover: connect (shows v1.09), disconnect (via event), permission denied (`requestDevice` rejects), and live input on the tester.
9. **Checks.** Run all five checks until green. Confirm by code search that no write path exists except the two probes.

## 5. Security and edge-case notes

- Only two read-only commands exist in `reports.ts`. No generic "send command" API and no UI field for raw hex writes.
- Never store or display serial numbers or RF addresses. Device info shows VID, PID, product name, and collection usage pages only.
- `requestDevice()` runs only from a click. `getDevices()` can run on load.
- Handle: user closes the picker (empty list), device open fails (`openError`), probe timeout, permission revoked between sessions, device unplugged mid-session.
- All probe replies are bounded and converted with the existing hex helpers; no `eval` or dynamic HTML.
- `c1` reply middle bytes were not captured, so tests check prefix and suffix only.

## 6. Out of scope

- Stick circularity, polling-rate statistics, trigger-curve math (Phase 3).
- Profiles, IndexedDB storage, export/import (Phase 3–4).
- Any controller setting write, firmware action, or bootloader path (v2 or never).
- 2.4 GHz dongle and Bluetooth support lanes beyond showing what the browser reports.

## 7. Approval gate

No Phase 2 source file is created or edited until the owner approves this spec.
