# 8BitDo Ultimate 2C — Unlock and Recovery Notes

- Status: Advanced, opt-in workflow. Blocked until hardware verification gates G1 and G2 pass.
- App surface: `#/onboard` and `#/support`
- Related: [v2.0.0 spec](../specs/07-v2-0-multi-controller-and-writes.md), [Phase 0 protocol](../specs/01-protocol.md)

## Scope

Open2C v2.0.0 does not bundle, download, or flash firmware images. The app only shows warnings, runs preflight checks, and guides external recovery. Never send unknown bootloader commands, erase, or program commands outside a verified restore path.

## Risks

- Custom firmware voids the warranty and can brick the controller.
- Custom firmware can trigger anti-cheat or online-game bans.
- A verified full stock backup is required. No verified backup means no unlock.

## Workflow

1. **Preflight:** wired `2dc8:310a` at usage page `0xFF7A`, stock v1.09 (`0x6d`), and a verified descriptor digest. Unknown firmware or an unverified descriptor stops the flow.
2. **Stock backup:** read the full flash in verified bootloader mode (`2dc8:3208`, usage page `0x008C`), hash it, and download the backup file. If the bootloader read path is not verified for the unit, the flow stops because a safe stock backup is unavailable.
3. **Unlock guide:** follow the in-app steps. Use only an external flashing tool that you choose. Record the SHA-256 of the selected firmware file in your backup notes.
4. **Post-unlock verification:** reconnect in normal mode, run identify, confirm the known custom-firmware marker and descriptor digest, and read the config region. Writes stay disabled until this passes.
5. **Guarded writes:** after unlock verification, writes still use the full engine: backup, diff, opt-in confirmation, write, read-back, commit, and verify.

## Bootloader recovery

- Detection: `2dc8:3208` with usage page `0x008C`. Normal writes are blocked in bootloader mode.
- Keep the saved backup file name and SHA-256. The app shows them on `#/onboard` and `#/support`.
- **Restore stock firmware** is offered only when the bootloader write path is verified. Until then, use documented external recovery steps.
- If the controller does not boot, reconnect it wired and check for `2dc8:3208`.

## Current v2.0.0 state

Both bootloader read and write paths are unverified. The app shows blocked states and does not send bootloader commands.
