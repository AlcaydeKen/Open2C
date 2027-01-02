# Open2C — v2.3.0: Guarded WebHID USB Bootloader Flasher & Stock Backup/Restore Engine

- Status: Approved, implemented, browser-reviewed by the owner, and released as `v2.3.0` on 2027-01-02 from `feat/v2-3-guarded-webhid-flasher`. All five checks pass (lint, typecheck, 403 unit tests, build with CSP check, 51 Playwright E2E tests). Hardware gate G3 remains pending; `firmwareFlasherVerified` stays `false` for `8bitdo-u2c` until G3 passes.
- Date: 2027-01-02
- Owner: Ken
- Branch: `feat/v2-3-guarded-webhid-flasher`
- Related: [Roadmap](00-roadmap.md), [v2.2.0 bootloader spec](09-v2-2-bootloader-recovery.md), [v2.1.0 readiness spec](08-v2-1-multi-device-readiness.md), [v2.0.0 write engine spec](07-v2-0-multi-controller-and-writes.md), [Phase 0 protocol](01-protocol.md)

## 1. Goal

Open2C v2.3.0 adds a guarded WebHID USB bootloader flasher and stock backup/restore engine for the 8BitDo Ultimate 2C controller. It turns the v2.2.0 bootloader detection and recovery panel into a complete four-stage workflow:

1. **Read stock application flash and make a mandatory backup** over `2DC8:3208` (`0x008C`), with a downloadable raw `.bin` and a SHA-256 receipt.
2. **Verify a user-selected firmware image and show a sector diff** against the current flash.
3. **Erase and program only allowlisted application sectors**, then read back every written sector and confirm a 100% SHA-256 match.
4. **Reset the bootloader and verify normal-mode `2DC8:310A` re-enumeration**.

The workflow never erases or writes the bootloader region or any non-application flash. No firmware binaries are bundled in Git. No write happens without a downloaded and re-verified stock backup, a validated image, an explicit confirmation, and a strict address firewall.

This spec also moves Outer-Range & Max-Reach Recalibration from v2.3.0 to v2.4.0 in [the roadmap](00-roadmap.md), and moves the two later milestones to v2.5.0 and v2.6.0.

## 2. Invariants and non-goals

- No new runtime dependencies. Keep the static client-only app. No network calls, no firmware downloads, and no remote allowlist updates.
- Keep layer rules: `device/` and `domain/` stay pure TypeScript with no React or DOM APIs. All `sendReport` calls live in transport modules only.
- Keep existing routes, storage keys, tests, labels, and data attributes. Add the flasher to `#/onboard` without breaking the v2.2.0 recovery panel.
- **Hard address firewall:** bootloader sectors `0x0000–0x5FFF` are read-only and never erased or written. Erase and program commands are allowed only for the validated application footprint `[0x6000, 0x19000)`. Addresses at or above `0x19000` are outside the application and are also refused.
- **No bundled proprietary binaries:** Git must not contain `.bin`, `.dat`, or other firmware images. The allowlist stores metadata only: sizes, target VID/PID, header rules, and SHA-256 digests. Tests use synthetic bytes generated in code.
- **No blind override:** there is no `--force`, "ignore hash", or "skip checks" mode. A user-pinned SHA-256 must still pass size, header, and bounds checks.
- **No write on connect, detection, page load, or image selection.** Only the explicit Stage 3 action sends erase or program commands.
- Keep v2.0.0/v2.1.0/v2.2.0 safety gates: custom manifests never enable writes or bootloader protocol flags; mocks and tests never count as hardware verification.
- No auto-retry or auto-reset after an erase, program, read-back, or verification failure. A failed operation stops with the bootloader available for recovery.
- Out of scope for v2.3.0: the 2.4 GHz dongle bootloader (`0x301C`), Bluetooth bootloader entry, unlocking stock v1.09 config channels, flashing vendor `.dat` files that are not allowlisted or user-pinned, full-chip backup, update metadata writes, staging-bank writes, Bluetooth address or pairing sector writes, and automatic firmware downloads.

## 3. Workstream 1 — Bootloader Protocol and Address Firewall (`src/device/firmware/`)

### 3.1 Researched USB HID bootloader protocol (`2DC8:3208`, usage page `0x008C`)

Public sources documented the protocol from 8BitDo's updater and verified it on Ultimate 2C hardware:

- `8bitdo-ultimate-2c-toolkit` / `u2c_customfw`: `docs/firmware-notes.md`, `u2c_customfw/protocol/boot.py`, `u2c_customfw/firmware/stock_hashes.py`
- `vomba/8bitdo-ultimate-2c-apple`: `docs/PROTOCOL.md`, `native/boot_firmware.m`, `data/firmware.json`
- `jgus-org/8bitdo-2c-re-flake`: bootloader address notes and `--target boot` recovery notes

Transport identity:

| Property | Normal application | Bootloader |
| --- | --- | --- |
| USB VID:PID | `2DC8:310A` | `2DC8:3208` |
| HID usage page / usage | `0xFF7A` / `1` | `0x008C` / `1` |
| Report length | 64 bytes | 64 bytes |
| Report ID | Out `0x81`, in `0x02` | `0x00` (unnumbered) |
| Host command offset | 2 | 1 |
| Host count offset | 6 | 5 |
| Host total offset | 10 | 9 |
| Host address offset | 14 | 13 |
| Host data offset | 18 | 17 |

Every bootloader packet is one 64-byte report with **no report ID** (`sendReport(0, bytes)` on WebHID). All multi-byte fields are little-endian.

**Host request layout (64 bytes):**

| Offset | Size | Field | Value and rule |
| --- | --- | --- | --- |
| `0` | 1 | Frame marker | Always `0x05` |
| `1..2` | 2 | Command | `u16` LE: `8` identity, `5` read, `4` erase, `3` program, `7` reset |
| `3..4` | 2 | Reserved | `0x0000` |
| `5..6` | 2 | Data length / count | `u16` LE, number of data bytes |
| `7..8` | 2 | Data CRC | CRC-16/MODBUS of the data bytes, `u16` LE; `0x0000` when there is no data |
| `9..12` | 4 | Parameter / total | `u32` LE; command-specific (see below) |
| `13..16` | 4 | Flash address | `u32` LE, absolute flash address |
| `17..62` | up to 46 | Data | Program payload only; max 46 bytes |
| `63` | 1 | Padding | `0x00` |

**Device reply layout (64 bytes, no report ID):**

| Offset | Size | Field | Value and rule |
| --- | --- | --- | --- |
| `0` | 1 | Status marker | `0x00` on success |
| `1` | 1 | Frame marker | `0x05` |
| `2..3` | 2 | Status | `u16` LE; `0x0000` is success |
| `4..5` | 2 | Command echo | Must equal the request command |
| `6..7` | 2 | Count echo | Echo of request count; erase returns `0`; identity returns `2` |
| `8..9` | 2 | Unused | Not used for validation |
| `10..13` | 4 | Total echo | Echo of request total; erase returns `0`; identity returns `2` |
| `14..17` | 4 | Address echo | Must equal the request address |
| `18..63` | up to 46 | Data | Read data or identity value; length follows the count field |

**Command table:**

| Command | Name | Request fields | Reply rules | Timeout / retry |
| --- | --- | --- | --- | --- |
| `8` (`0x0008`) | Identity | `count=4`, `total=4`, `address=0`, no data | `count=2`, `total=2`, data at `18..19` is `0x301B` for the controller bootloader (`0x301C` for dongle) | 1 s; read-only, may retry up to 2 times on timeout |
| `5` (`0x0005`) | Read flash | `count=N` (1–46), `total=N`, `address=addr`, no data | Status `0`, command/address/count/total echo, data at `18..18+N-1` | 3 s; read-only, may retry up to 2 times on timeout |
| `4` (`0x0004`) | Erase sector | `count=0`, `total=0x1000`, `address=addr` aligned to `0x1000`, no data | Status `0`, command `4`, address echo; observed erase ACK clears count and total to `0` | 10 s; **no automatic retry** |
| `3` (`0x0003`) | Program | `count=N` (1–46), `total=0x13000`, `address=addr`, `N` data bytes, data CRC | Status `0`, command `3`, count/total/address echo | 3 s; **no automatic retry** |
| `7` (`0x0007`) | Reset | `count=0`, `total=0`, `address=0`, no data | Status `0` ACK; some units may disconnect before an ACK is read | 3 s; **no automatic retry** |

Protocol details enforced by the codec and transport:

- **CRC-16/MODBUS:** initial value `0xFFFF`, reflected polynomial `0xA001`. Check value: `"123456789"` gives `0x4B37`. CRC covers only the data payload, not the 17-byte header.
- **Program chunk limits:** max 46 data bytes per packet, and a packet must not cross a 256-byte flash page boundary: `count <= 0x100 - (address & 0xFF)`. The protocol's data area is 47 bytes (`17..63`), but only 46 bytes are used; byte `63` stays `0`.
- **Erase ACK quirk:** erase requests carry `count=0`, `total=0x1000`, but the erase reply clears `count` and `total` to `0`. Treating erase ACKs like program/read ACKs causes a false failure. An erase ACK is never proof of blank flash; the engine reads the whole sector back and requires every byte to be `0xFF`.
- **Identity:** the controller bootloader answers `0x301B` from its own code, so a damaged application does not change it. The dongle bootloader answers `0x301C`. v2.3.0 accepts only `0x301B` for the controller workflow and refuses any other identity.
- **Reply matching:** one request is in flight at a time. The input listener is attached before `sendReport`. A reply is accepted only when marker bytes, status, command, address, and (for read/program/identity) count and total match the request. Late or mismatched replies are ignored so they cannot satisfy a different request.
- **Reset:** send only after full read-back verification. A status-0 ACK or a disconnect immediately after the reset command is treated as the reset path; Stage 4 still requires normal-mode re-enumeration before reporting success.
- **Example erase packet** for sector `0x6000`: first 17 bytes `05 04 00 00 00 00 00 00 00 00 10 00 00 00 60 00 00`, zero-padded to 64 bytes.

### 3.2 Flash layout and hard address firewall

The Ultimate 2C controller has 512 KiB of flash. Only the application footprint is writable:

| Flash range | Size | Contents | v2.3.0 rule |
| --- | --- | --- | --- |
| `0x00000–0x05FFF` | 24 KiB | Resident bootloader and low boot region | **Read-only. Never erase or write.** Firewall refuses any erase or program target below `0x6000` |
| `0x06000–0x183FF` | `0x12400` (74,752 bytes) | Application payload (bank A) | Allowed application area; erase/program only after all gates pass |
| `0x18400–0x18FFF` | `0xC00` (3,072 bytes) | Tail of the final 4 KiB sector | Part of the allowed application footprint; preserved from the stock backup when the image has no tail |
| `0x19000–0x7FFFF` | remainder | Blank area, update metadata (`0x3F000`), staging bank (`0x40000+`), configuration, Bluetooth address and pairing sectors | **Refused by the firewall.** Never erase or write |

The application footprint is 19 aligned 4 KiB sectors from `0x6000` to `0x18000`, ending at `0x19000` exclusive. It is `0x13000` bytes (77,824). The final sector `0x18000–0x18FFF` contains the last `0x400` bytes of the application payload and the `0xC00`-byte tail.

Pure firewall rules in `src/device/firmware/firewall.ts`:

- `APPLICATION_START = 0x6000`, `APPLICATION_END = 0x19000` (exclusive), `SECTOR_SIZE = 0x1000`, `APPLICATION_SIZE = 0x13000`, `PAGE_SIZE = 0x100`, `MAX_CHUNK_BYTES = 46`.
- `isWritableAddress(address)` is true only for `0x6000 <= address < 0x19000`.
- `validateErase(address, total)` requires `address % 0x1000 === 0`, `total === 0x1000`, and `[address, address + total)` wholly inside `[0x6000, 0x19000)`.
- `validateProgram(address, length)` requires `1 <= length <= 46`, `address` and `address + length` inside `[0x6000, 0x19000)`, and no crossing of a 256-byte page: `length <= 0x100 - (address & 0xFF)`.
- `validateRead(address, length)` for the flasher requires `1 <= length <= 46` and `[address, address + length)` inside `[0x6000, 0x19000)`.
- Every firewall failure throws before a packet is built or sent. The transport also calls the firewall as a second check, so UI state cannot bypass it.

### 3.3 Firmware image formats and validation

`src/device/firmware/image.ts` parses user-selected images. The input file is capped at 1 MiB and read only in the browser.

Accepted containers:

1. **Raw full-footprint `.bin`:** exactly `0x13000` bytes. File offset `0` maps to flash `0x6000`; length `0x13000`. Contains the application payload (`0x12400`) and the `0xC00` tail.
2. **Raw application payload `.bin`:** exactly `0x12400` bytes. File offset `0` maps to flash `0x6000`. The tail `0x18400–0x18FFF` is taken from the verified Stage 1 stock backup. Without a verified Stage 1 backup, this format cannot proceed to Stage 3.
3. **Vendor-wrapped `.dat`:** exactly `0x1241C` bytes: a 28-byte (`0x1C`) header plus a `0x12400`-byte application payload. Header fields are seven `u32` LE words:
   - `+0x00`: version (v1.09 is `109` / `0x6D`)
   - `+0x04`: flash address (`0x6000`)
   - `+0x08`: payload length (`0x12400`)
   - `+0x0C`: product id (`0x301B` for the Ultimate 2C controller)
   - `+0x10`: 4-byte chip text (metadata only; not a security check)
   - `+0x14`: revision (`0`)
   - `+0x18`: reserved (`0`)
   The tail comes from the verified Stage 1 stock backup.

Additional image checks for all containers:

- Exact expected byte size; reject truncated, oversized, or unknown containers.
- Target must be the built-in `8bitdo-u2c` controller (`2DC8:310A` normal, `2DC8:3208` / `0x008C` bootloader, identity `0x301B`). Dongle and other-model images are refused.
- Telink application header check: payload bytes `8..11` must be `KNLT`; allowlist entries may require more header fields, including image size `0x12274` at payload offset `24`. If an entry declares a header rule, a mismatch blocks the image even when the digest matches.
- Bounds check: the assembled flash image must be exactly `0x13000` bytes and every byte must map inside `[0x6000, 0x19000)`. The tail from Stage 1 is used only for the final `0xC00` bytes and cannot extend the target outside the footprint.
- SHA-256 is computed over the exact selected file bytes with `crypto.subtle`. The assembled flash image also gets its own SHA-256 for the diff and Stage 3 verification.

### 3.4 Verified Firmware Allowlist and user SHA-256 pin

`src/device/firmware/allowlist.ts` holds metadata only. It has no binary data, no URLs, and no network fetch path. Suggested schema:

```ts
interface FirmwareAllowlistEntry {
  id: string;                 // e.g. "u2c-stock-1.09-dat"
  label: string;              // display name
  kind: 'stock' | 'open-source';
  container: 'dat' | 'bin';
  fileSize: number;           // must match exactly
  sha256: string;             // lowercase 64-hex
  target: {
    normalVendorId: 0x2dc8;
    normalProductId: 0x310a;
    bootloaderVendorId: 0x2dc8;
    bootloaderProductId: 0x3208;
    bootloaderUsagePage: 0x008c;
    bootloaderIdentity: 0x301b;
  };
  headerChecks: {
    version?: number;
    flashAddress: 0x6000;
    payloadLength: 0x12400;
    productId: 0x301b;
    telinkMagic: 'KNLT';
    imageSize?: number;
  };
  notes: string;              // short provenance note, no HTML or URLs
}
```

Seed allowlist entry for v2.3.0:

| Id | Kind | Container | File size | SHA-256 | Header checks |
| --- | --- | --- | --- | --- | --- |
| `u2c-stock-1.09-dat` | `stock` | `dat` | `74,780` (`0x1241C`) | `87349e603bb92d6ae9ff6defb6f32b10de2f2d3252fe4e442fa7993f982f2a5a` | version `109`, flash address `0x6000`, payload length `0x12400`, product `0x301B`, `KNLT` at payload offset 8, image size `0x12274` |

Adding another open-source build requires a reviewed code change that adds its exact size, digest, and header checks. The app never downloads, discovers, or auto-trusts a build. The third-party `u2c_customfw` repository keeps its own generated blobs; Open2C does not redistribute them.

**Explicit user SHA-256 pin:**

- The Stage 2 UI has an optional "Pin SHA-256" text field for a newly released open-source `.bin` or `.dat`.
- The input must be exactly 64 lowercase hex characters. The computed file SHA-256 must equal the pin.
- A pin never bypasses container size, header, target, or firewall checks. A pinned file still shows "User-pinned image (not on the allowlist)" and requires a separate checkbox: "I verified this SHA-256 from the release notes."
- The pin is session-only. It is not saved to IndexedDB or localStorage, and it never changes the built-in allowlist.
- If the computed digest matches neither an allowlist entry nor the pin, Stage 2 fails and Stage 3 stays locked. There is no force action.

## 4. Workstream 2 — 4-Stage Guarded USB Flasher & Stock Restore Pipeline (`#/onboard`)

Add `src/features/onboard/FirmwareFlasherPanel.tsx` (or a small set of stage components) to `#/onboard`. The existing `BootloaderRecoveryPanel` stays in place for entry guidance, baseline snapshots, backup validation, and recovery receipts. The new panel is the only path that sends flash erase/program/reset commands.

The panel uses a new Zustand store, `src/stores/firmwareFlasherStore.ts`. Firmware bytes live in memory only during the session. The store keeps stage state, hashes, selected file metadata, diff rows, progress, and outcome. No firmware bytes are written to IndexedDB or localStorage.

### 4.0 Shared gates and enablement

Before Stage 1, Stage 3, or Stage 4 can send commands:

- The matched device must be the built-in `8bitdo-u2c` manifest in bootloader mode: `2DC8:3208`, usage page `0x008C`, and identity command `8` returns `0x301B`.
- Exactly one matching bootloader interface must be connected. If more than one matching interface is present, refuse and ask the user to disconnect extras.
- The device must be connected through the user gesture flow (WebHID permission already granted) and the HID session must be open.
- Add an optional `firmwareFlasherVerified` boolean to the manifest `bootloader` block (schema rule: custom manifests and non-hardware-verified evidence may not set it true). For `8bitdo-u2c`, it stays `false` until hardware gate G3 passes. Stage 1 backup/read-only work may still be available for hardware testing when the owner explicitly enables it in a dev build; Stage 3 is hard-blocked while the flag is false. **Owner decision at approval:** confirm whether the flag stays `false` in the merged v2.3.0 code until hardware verification, or is set `true` after the owner performs the hardware test.

### 4.1 Stage 1 — Full stock flash readback and mandatory backup

Goal: capture the current application footprint before any erase or program command exists.

Flow:

1. Show "Stage 1 — Stock flash readback" with a **Read stock flash & create backup** button. No HID command is sent on connect or page load.
2. Send identity (`8`) and require `0x301B`. Read `[0x6000, 0x19000)` in 46-byte chunks using command `5`, one request at a time, with progress: bytes read, total `77,824`, percent, current address.
3. Build the raw flash image in memory: length `0x13000`, file offset `0` = flash `0x6000`. Compute:
   - full image SHA-256;
   - application payload SHA-256 (`0x12400` bytes);
   - tail SHA-256 (`0xC00` bytes);
   - sector map for all 19 sectors.
4. Download two files through the existing download helper:
   - `u2c-stock-flash-<manifestId>-<timestamp>.bin` — the raw `0x13000` flash image.
   - `u2c-stock-flash-<manifestId>-<timestamp>.json` — a strict JSON receipt:
     ```json
     {
       "format": "open2c-flash-backup-receipt",
       "version": 1,
       "createdAt": "2027-01-02T00:00:00.000Z",
       "appVersion": "2.3.0",
       "manifestId": "8bitdo-u2c",
       "controller": { "vendorId": 11720, "productId": 12808, "productName": "..." },
       "bootloader": {
         "vendorId": 11720,
         "productId": 12808,
         "usagePage": 140,
         "identity": 12315,
         "normalVendorId": 11720,
         "normalProductId": 12554
       },
       "flash": {
         "start": 24576,
         "length": 77824,
         "sectorSize": 4096,
         "sectorCount": 19
       },
       "fileName": "u2c-stock-flash-8bitdo-u2c-<timestamp>.bin",
       "sha256": "<full image SHA-256>",
       "payloadSha256": "<0x12400 payload SHA-256>",
       "tailSha256": "<0xC00 tail SHA-256>",
       "note": "Application footprint only. The bootloader region 0x0000-0x5FFF and regions at or above 0x19000 are not included and were not written."
     }
     ```
5. **Mandatory backup re-verification:** after both downloads complete, Stage 1 shows a "Re-select downloaded backup `.bin`" file input. The user selects the `.bin` they just saved. Open2C computes its SHA-256 and requires:
   - the digest equals the Stage 1 in-memory image SHA-256;
   - the digest equals the receipt digest (when a receipt is selected or loaded);
   - the file length is `0x13000`.
   Stage 1 becomes `verified` only after the downloaded backup is downloaded and re-verified. Until then, Stage 3 stays hard-blocked even if Stage 2 is valid.
6. Stage 1 is read-only. It never sends erase or program commands.

### 4.2 Stage 2 — Firmware image verification and sector diff

Goal: prove the target image is valid and show exactly what will change.

Flow:

1. Show a file input accepting `.bin` and `.dat` (max 1 MiB) and an optional "Pin SHA-256" field. The field is disabled until a file is selected.
2. Parse the container, validate exact size, header, target and bounds from section 3.3, then compute `SHA-256` with `crypto.subtle`.
3. Match the digest against the built-in allowlist. If not found, require an exact user pin plus the separate pin-confirmation checkbox. Show a badge: "Verified allowlist: `<label>`", "User-pinned image (not on the allowlist)", or "Blocked".
4. Assemble the target `0x13000`-byte flash image:
   - full `.bin`: use the file bytes;
   - app-only `.bin` or `.dat`: use the verified Stage 1 tail for `0x18400–0x18FFF`.
   Compute the target image SHA-256.
5. Compare the target image with the verified Stage 1 baseline. Show:
   - source file name, container, byte size, SHA-256, allowlist/pin status;
   - target flash start `0x6000`, length `0x13000`, 19 sectors;
   - a sector table for `0x6000` through `0x18000` with sector address, changed byte count, state (`unchanged`, `erase + program`), and target bytes for that sector;
   - total changed bytes and first/last changed offset. Do not render full binary contents; show bounded hex previews for changed bytes only.
6. Stage 2 becomes `valid` only when all checks pass and there is at least one changed byte. If the target is identical to current flash, show "No changes to write" and keep Stage 3 disabled. If the current flash no longer matches Stage 1 baseline, require a new Stage 1 backup.

Built-in community patch catalog (`src/device/firmware/patchCatalog.ts`):

- Show the catalog only after Stage 1 has a backup payload. Unlock it only when the payload SHA-256 equals the stock v1.09 base digest `dfd443c7...a9da70`. Other digests keep the catalog locked and leave the local `.bin`/`.dat` loader available.
- Each recipe contains only literal upstream-verified edits from `u2c_customfw` in `8bitdo-ultimate-2c-toolkit` and `Pad8Lab`: `cable_360`, `dim_leds`, `stick_raw`, and `fast_scan`. Show title, description, merged address ranges, computed output image SHA-256, and direct GitHub links to both repositories and their recipe files.
- Validate every edit against `[0x6000, 0x19000)` before applying. Build the target image in memory from the verified Stage 1 backup, show the exact changed bytes (`current → target`) plus the 19-sector diff, and feed the result into the existing Stage 3 gate. No binaries are fetched or bundled.

### 4.3 Stage 3 — Sector erase/program and byte-for-byte readback verification

Goal: program only allowed sectors and prove the result byte-for-byte and by SHA-256.

Stage 3 is enabled only when:

- bootloader is connected, identity is `0x301B`, and exactly one matching interface is present;
- `firmwareFlasherVerified` is true for the built-in manifest (unless the owner approves a different gate);
- Stage 1 is `verified` (backup downloaded and re-verified);
- Stage 2 is `valid` with at least one changed sector;
- the user has typed the exact confirmation phrase `FLASH` and checked the warning box: "I understand that a failed flash can leave the controller in bootloader mode. Keep my Stage 1 backup."

Flow:

1. **Pre-flight:** re-read the current application footprint `[0x6000, 0x19000)` and require its SHA-256 to equal the Stage 1 baseline. If it differs, stop and require a new Stage 1 backup. Re-check the firewall and image hashes. No erase or program command is sent until all checks pass.
2. Show the sector list of differing sectors in ascending order. For each differing sector:
   - **Erase:** send command `4` with `address = sector`, `count = 0`, `total = 0x1000`; timeout 10 s; no retry. Validate the erase ACK with the erase quirk (count/total `0`, address echo). Then read the full `0x1000` sector back in 46-byte chunks and require every byte to be `0xFF`. If any byte is not `0xFF`, stop.
   - **Program:** send command `3` in chunks of at most 46 bytes and never crossing a 256-byte page boundary. Each packet carries `total = 0x13000`, the chunk address, and the CRC-16/MODBUS of the chunk data. Validate the echo reply; timeout 3 s; no retry. Progress shows chunk address, bytes written, sector index, and percent.
   - **Per-sector readback:** after programming the sector, read the full `0x1000` sector back and compare byte-for-byte with the target image. Any mismatch stops the operation.
3. **Full verification:** after all differing sectors finish, read the full `[0x6000, 0x19000)` footprint back over WebHID and compute its SHA-256. Require:
   - bytes equal the target image for all `0x13000` bytes;
   - readback SHA-256 equals the target image SHA-256;
   - readback SHA-256 equals the Stage 2 displayed target SHA-256;
   - untouched sectors also match the target image (the full image comparison covers this).
4. On success, mark Stage 3 `verified` with target SHA-256 and readback SHA-256, show 100%, and enable Stage 4.
5. **Failure handling:** on timeout, rejected ACK, erase blank check failure, read-back mismatch, disconnect, or verification hash mismatch, stop immediately. Do not send reset, do not auto-retry, and do not report success. Show the exact phase, sector, offset, and reason. Keep the device in bootloader mode and offer a "Restore Stage 1 stock backup" path using the verified `.bin` and receipt. Closing the HID session is allowed; the user can reconnect the bootloader and run a new Stage 1 backup or restore.
6. **Cancellation:** "Stop" is available while reading baseline/verifying. Once the first erase command is sent, no mid-sector cancel is offered; the operation runs to completion or stops on error. A page unload or disconnect during write stops the operation and leaves recovery to Stage 1 backup.

### 4.4 Stage 4 — Clean bootloader reset and post-flash verification

Goal: return the controller to normal mode and prove it re-enumerates as `2DC8:310A`.

Stage 4 is enabled only after Stage 3 is `verified`.

Flow:

1. Send reset command `7` (`count=0`, `total=0`, `address=0`, no data). Accept a status-0 ACK or an immediate disconnect after the send. Do not retry reset automatically.
2. Close the bootloader HID session if it is still open.
3. Listen for `2DC8:310A` with usage page `0xFF7A` through `navigator.hid.getDevices()` and the WebHID `connect` event for up to 15 seconds. Optionally send the read-only identify probe (`81 05 00 21 01`) after normal-mode enumeration to confirm the controller answers. The required success condition is normal-mode `2DC8:310A` re-enumeration.
4. On success, show "Normal mode re-enumerated: 2DC8:310A" with the target SHA-256, readback SHA-256, and timestamp. The operation record stores hashes and metadata only.
5. If normal mode does not appear within 15 seconds, show a clear warning: the controller may still be in bootloader mode; do not claim success; offer "Check again" (poll only, no reset resend) and instructions to re-enter bootloader mode and restore the Stage 1 backup. No automatic reset or retry.

### 4.5 UI, state, and accessibility

- Add the flasher panel to `#/onboard` with a clear heading: "Guarded USB firmware flasher (2DC8:3208)". Show a persistent safety banner: "Read-only bootloader firewall active. Only application flash 0x6000–0x18FFF can be written. No firmware binaries are bundled."
- Display all four stages as numbered cards with status badges: `Locked`, `Ready`, `In progress`, `Verified`, `Blocked`, or `Failed`. Show exact gate reasons when a stage is disabled.
- Use `role="status"` for detection and progress updates, `role="alert"` for errors, real `<progress>` or `role="progressbar"` with accessible labels for Stage 1 and Stage 3, and keyboard-operable file inputs and buttons.
- File inputs accept `.bin,.dat` and validate size before reading. Do not render file names or allowlist labels as HTML; rely on React escaping.
- Keep the visual language and button classes of the existing `#/onboard` panel. No new routes.
- The existing v2.2.0 recovery panel remains available. When a bootloader is detected, both panels are visible; the new flasher is the only control that sends erase/program/reset commands.

## 5. Security, privacy, and safety

- Treat firmware files, receipts, device names, and HID replies as untrusted. Strict size caps, pure parsers, explicit length checks, React escaping, no `dangerouslySetInnerHTML`, no `eval`, no dynamic imports from user data.
- No network calls at all in v2.3.0. No telemetry. No firmware upload or download service. No remote allowlist.
- No firmware binaries in Git. Test fixtures are synthetic arrays built in code. Add a repository check that fails if a tracked file under `src/`, `public/`, or `docs/` matches a firmware binary extension or known firmware magic if it is not an allowed source file. (No `.bin`/`.dat` files are expected in the repo.)
- The address firewall is enforced in pure TypeScript before packet construction and again in the transport. UI state cannot disable it.
- The transport sends one request at a time, matches replies strictly, and never retries erase, program, or reset automatically.
- The bootloader and non-application regions are never erased or written. The Stage 1 receipt explicitly says the backup is application-only, not a full-chip backup.
- User pins never bypass structural checks and are never persisted. There is no force mode.
- Memory bounds: cap uploaded file at 1 MiB, image footprint at `0x13000` bytes, progress record at fixed size, and hex preview rows to a small maximum.
- Remove WebHID listeners on unmount/disconnect. Close HID sessions after operations and on failure. Never write on connect, page load, file selection, or image validation.
- Accessibility: labelled buttons and inputs, keyboard navigation, status text plus icon, no timer-only information, focus stays in the panel after file selection and errors.

## 6. Tests and verification

### Unit tests (Vitest)

- `protocol.test.ts`: request layout for identity/read/erase/program/reset; CRC-16/MODBUS check value `0x4B37`; reply parser for success, bad status, wrong command/address, stale reply, truncated reply, erase count/total clearing, identity `0x301B` vs `0x301C`; program chunk page-boundary and 46-byte cap; example erase packet bytes.
- `firewall.test.ts`: accepts `0x6000`, `0x7000`, `0x18000`; rejects `0x5FFF`, `0x0`, unaligned erase, erase crossing `0x19000`, program crossing `0x19000`, program below `0x6000`, chunk over 46 bytes, chunk crossing a 256-byte page, read outside application.
- `image.test.ts`: accepts synthetic full `.bin` (`0x13000`), app-only `.bin` (`0x12400`) with Stage 1 tail, `.dat` (`0x1241C`) with valid 28-byte header; rejects wrong sizes, bad header, `KNLT` missing, wrong product, dongle identity, unknown container; assembles target images and computes sector diff.
- `patchCatalog.test.ts`: stock v1.09 base digest; exact upstream offsets and bytes for `cable_360`, `dim_leds`, `stick_raw`, and `fast_scan`; merged ranges; firewall rejects edits below `0x6000`, crossing `0x19000`, overlapping, or empty; catalog locks for missing or non-stock payload; patched image output hashes and exact changed bytes; rejects unknown, duplicate, empty, and wrong-size requests.
- `allowlist.test.ts`: seed stock v1.09 metadata shape; allowlist match by size/digest/header; unknown digest blocked; user pin match accepted only with valid size/header; pin mismatch blocked; no binary bytes in source.
- `backupImage.test.ts`: receipt schema, filenames, SHA-256 fields, backup re-verification match/mismatch, and application-only note.
- `pipeline.test.ts`: mock bootloader transport full happy path: identity -> Stage 1 read -> re-verify -> Stage 2 image -> diff -> erase/program/readback -> Stage 4 reset -> normal-mode enumeration. Failure cases: backup not re-verified blocks Stage 3; invalid image blocks; no diff blocks; wrong identity blocks; multiple bootloader devices block; erase ACK quirk; erase blank check fails; readback mismatch stops before reset; hash mismatch fails; reset timeout does not claim success; no auto-retry counters on erase/program/reset; no write on connect/select.
- Existing v2.0/v2.1/v2.2 tests stay passing.

### E2E tests (Playwright with mock HID)

- New `tests/e2e/guarded-flasher.spec.ts`: open `#/onboard` with mock `2DC8:3208`; Stage 1 readback, `.bin` and receipt download, re-select backup and verify; Stage 2 allowlist image and sector diff; Stage 2 built-in community patch catalog with upstream links, computed output SHA-256, exact byte diff, flash, and stock restore; Stage 3 typed confirmation `FLASH`, progress, readback success; Stage 4 reset and mock `2DC8:310A` re-enumeration; blocked states when backup is not re-verified, hash mismatches, or the backup is not stock v1.09 for the catalog; `#/onboard` remains free of writes on connect; existing v2.2 bootloader recovery tests stay passing.
- No real firmware binary is committed for tests. Mock HID uses synthetic `0x13000` data and synthetic image bytes.

### Checks before handoff

`npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (CSP check passes), `npm run test:e2e`, gstack review, owner browser review, and owner hardware test on a real Ultimate 2C for gate G3. Update `README.md`, `docs/specs/00-roadmap.md`, `docs/specs/10-v2-3-guarded-webhid-flasher.md`, and `docs/architecture/system-overview.html` after implementation.

## 7. Files

**Create:**

- `src/device/firmware/protocol.ts` and `protocol.test.ts`
- `src/device/firmware/firewall.ts` and `firewall.test.ts`
- `src/device/firmware/allowlist.ts` and `allowlist.test.ts`
- `src/device/firmware/image.ts` and `image.test.ts`
- `src/device/firmware/backupImage.ts` and `backupImage.test.ts`
- `src/device/firmware/transport.ts` and `transport.test.ts`
- `src/device/firmware/pipeline.ts` and `pipeline.test.ts`
- `src/stores/firmwareFlasherStore.ts` and tests
- `src/features/onboard/FirmwareFlasherPanel.tsx` and component tests
- `tests/e2e/guarded-flasher.spec.ts`

**Modify:**

- `src/domain/manifests.ts`: optional `firmwareFlasherVerified` in `bootloader` block with custom/evidence guards; tests.
- `src/device/manifests/builtin/8bitdo-u2c.json`: add `firmwareFlasherVerified` per owner decision.
- `src/features/onboard/OnboardWriterPage.tsx`: mount the flasher panel; keep recovery panel.
- `src/device/hid/transport.ts` or `src/device/firmware/transport.ts`: bootloader HID transport surface (all bootloader `sendReport` calls).
- `src/stores/connectionStore.ts` if needed for a stable bootloader HID device handle; tests.
- `README.md`, `docs/specs/00-roadmap.md`, `docs/architecture/system-overview.html`.
- Any shared test mock helper for bootloader replies.

## 8. Step-by-step tasks

1. **Pure protocol and firewall.** Add `src/device/firmware/{protocol,firewall}.ts` with exact packet framing, CRC, reply validation, and address firewall, plus unit tests. No UI or HID calls yet.
2. **Allowlist, image parsing, and backup receipt.** Add allowlist metadata, `.bin`/`.dat` validation, target assembly, sector diff, Stage 1 receipt, and unit tests using synthetic bytes.
3. **Bootloader HID transport and pipeline.** Add `transport.ts` with WebHID `sendReport(0, ...)` and strict reply matching, then `pipeline.ts` for Stages 1–4 with mock transport tests, failure cases, and no-auto-retry checks.
4. **Manifest gate and store.** Add `firmwareFlasherVerified` to the manifest schema and `8bitdo-u2c`, update tests, and add `firmwareFlasherStore.ts`.
5. **Flasher panel on `#/onboard`.** Build the four-stage UI, file inputs, allowlist/pin display, sector diff, progress, typed `FLASH` confirmation, Stage 4 normal-mode check, and accessibility status roles. Keep the existing recovery panel.
6. **E2E and docs.** Add `guarded-flasher.spec.ts`, run all five checks until green, run gstack review, update README/roadmap/architecture diagram, and stop for owner browser review and hardware test before release.

## 9. Approval gate

No v2.3.0 source or test file is created or edited until the owner approves this spec. Approval confirms:

- the exact bootloader framing, command numbers, CRC rules, erase-ACK quirk, identity `0x301B`, and reset handling in section 3.1;
- the hard firewall ranges: bootloader `0x0000–0x5FFF` read-only, writable application footprint `[0x6000, 0x19000)`, and refusal at or above `0x19000`;
- the accepted image formats (`.bin` `0x13000`, `.bin` `0x12400`, `.dat` `0x1241C`) and that app-only images reuse the Stage 1 tail;
- the allowlist seed entry and the session-only user SHA-256 pin with no force mode;
- the Stage 1 mandatory backup download and re-selection rule; Stage 2 allowlist/pin and sector diff; Stage 3 sector-only erase/program with full read-back SHA-256 match; Stage 4 reset plus `2DC8:310A` re-enumeration;
- the Stage 3 enablement decision: keep `firmwareFlasherVerified: false` for `8bitdo-u2c` until hardware gate G3 passes, or enable it after the owner's hardware test;
- the roadmap shift: v2.3.0 becomes this flasher, v2.4.0 becomes Outer-Range & Max-Reach Recalibration, v2.5.0 becomes Universal Macro Bytecode Compiler, and v2.6.0 becomes Live WebHID Reverse-Engineering & Packet Diff Workbench.

Implementation starts with task 1 on `feat/v2-3-guarded-webhid-flasher` only after approval.
