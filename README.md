# Open2C

Open2C is a local-first, read-only browser diagnostics studio for the 8BitDo Ultimate 2C and other controllers. It reads controller identity, probe replies, and live input in the browser, and it offers app-only tools for trigger curves, profiles, button remap preview, guided calibration, visual macros, and a controller health scorecard. Stock v1.09 firmware has no host settings channel for stick or trigger changes. Open2C v1.x sends no config writes to the controller. The opt-in firmware tweak workflow is planned for a future v2 milestone.

## v1 features

- **Connection**: WebHID session, device info, and the two approved read-only probes (`identify` and `c1`) with firmware label.
- **Input tester**: live buttons, D-pad, stick positions, and trigger bars from the Gamepad API.
- **Diagnostics**: stick circularity analyzer and Gamepad API polling rate analyzer.
- **Trigger curves**: app-only trigger response curves with a live chart, presets, and custom points.
- **Profiles**: local profile CRUD in IndexedDB, apply to curves and remap, and local JSON export/import.
- **Button remap**: app-only one-to-one remap preview saved in profiles.
- **Calibration**: guided app-only stick and trigger checks.
- **Report log**: opt-in, in-memory log of probe traffic and input changes (capped at 5000 entries, off after reload), with clear and local export.
- **Support**: live browser checks and firmware limit notes.
- **Light and dark theme**: warm alabaster light theme and neutral obsidian dark theme, saved in `localStorage`.

## v1.2 features

- **Driver registry and capability detection**: `src/device/drivers/` classifies any WebHID or Gamepad API controller into `Onboard Read/Write`, `Vendor Read-Only Telemetry`, or `Universal Gamepad Fallback`. The `8bitdo-u2c` driver uses read-only probes. The `universal-gamepad` fallback maps standard gamepad input and never opens or sends to generic HID devices. The `Onboard Read/Write` tier is reserved for v2.0.0.
- **Macros (`#/macros`)**: 60 fps / ms visual macro timeline with button, stick, and trigger steps; 3 loop modes; Zod-validated local IndexedDB `macros` store; live Combo Timing Trainer; and a read-only v2 payload preview. Macros are app-only and are not written to the controller.
- **Health scorecard (`#/diagnostics`)**: a guided 15-second check for resting stick drift, axial deadzone asymmetry, outer-ring circularity, and trigger noise floor. Shows weighted A–D grades and a local JSON report for any Gamepad API controller. Reports stay in memory except for the local download.
- **Connection and Hardware Stage**: show the resolved driver and capability tier for the active controller.

## Browser and hardware support

| Area | Support |
| --- | --- |
| WebHID device inspection | Desktop Chromium browsers: Chrome, Edge, Brave, Opera. Needs HTTPS or `localhost`. No Firefox, Safari, or mobile WebHID support. |
| Gamepad API input | Other modern browsers where the Gamepad API is available. Covers the input tester, diagnostics, macros, health scorecard, and trigger curves for any controller. WebHID is still required for probes. |
| 8BitDo Ultimate 2C | 8BitDo Ultimate 2C, VID:PID `2DC8:310A`, usage page `0xFF7A`. Vendor Read-Only Telemetry. |
| Generic controller | Any Gamepad API controller works through the Universal Gamepad Fallback. WebHID vendor probes stay limited to registered drivers. |
| Firmware | Stock v1.09 (`0x6d`). |

Connection modes:

| Mode | Status in v1 |
| --- | --- |
| Wired USB (`2dc8:310a`, firmware v1.09) | Tested on 2026-12-29. Identify and c1 probes answer. No host settings channel was found. |
| 2.4 GHz dongle | Untested. Spec notes say some `0x81` commands stop at the receiver. |
| Bluetooth | Untested. Read-only v1 does not test Bluetooth writes. |

**Planned v2 milestone:** an opt-in firmware tweak workflow for controller settings. It needs flash backups, SHA-256 verification, and bootloader recovery. It is not part of v1.0.0.

## Local development

```bash
npm install
npx playwright install chromium   # once, for E2E tests
npm run dev                       # local dev server
```

Checks:

```bash
npm run lint
npm run typecheck
npm test             # unit tests (no hardware needed)
npm run build        # production build + CSP check
npm run test:e2e     # Playwright Chromium suite
npm run preview      # serve dist/ with the strict CSP headers
```

`npm run build` also runs `scripts/check-csp.mjs`. It fails if built files need `'unsafe-inline'` or `'unsafe-eval'`.

## Static hosting

Open2C uses hash routes, so deep links work on any static host without rewrites. See [Deployment](docs/deployment.md) for details.

- **GitHub Pages**: push to `main` runs `.github/workflows/deploy.yml`, which checks, builds with the project base path, and deploys `dist/`. Set `VITE_BASE` for custom paths (`base: process.env.VITE_BASE ?? '/'` in `vite.config.ts`).
- **Vercel**: import the repository. `vercel.json` sets the build command, `dist` output, and CSP headers.
- **Cloudflare Pages**: build command `npm run build`, output directory `dist`. `public/_headers` supplies the CSP and security headers.

No deployment is run by this repository on its own.

## Limits, privacy, and app-only labels

- v1.2 is read-only: no controller config writes, no onboard macro writes, no firmware updates, and no cloud sync.
- The stock v1.09 limit notice stays visible on every page.
- Open2C makes no network requests and uses no accounts, analytics, external fonts, or external images.
- Profiles and macro timelines stay in the browser's IndexedDB (`open2c` version 2 adds the `macros` store) and are never sent to the controller.
- The light/dark theme choice is the only `localStorage` value (`open2c-theme`). Calibration, macros, the health scorecard, and the report log never touch `localStorage`, `sessionStorage`, or cookies. Health reports stay in memory except for the local JSON download.
- Profile export and import use local JSON files only. Import checks the whole file first, accepts at most 256 KB and 100 profiles, rejects unknown keys at every nested level, and never overwrites existing profiles.
- Trigger curves, button remap preview, and guided calibration are app-only. They do not change the controller.
- The report log is opt-in, stays in memory only, is capped at 5000 entries, and is off after every reload. Export writes a local file only.
- Production builds serve a strict Content Security Policy as an HTTP header. See [Security review](docs/security-review.md).

## Docs

- [Roadmap](docs/specs/00-roadmap.md)
- [Phase 0 protocol spike and decision](docs/specs/01-protocol.md)
- [Phase 2 connection and input tester](docs/specs/02-phase2-connection-and-input.md)
- [Phase 3 diagnostics and curves](docs/specs/03-phase3-diagnostics-and-curves.md)
- [Phase 4 driver tools](docs/specs/04-phase4-driver-tools.md)
- [Phase 5 hardening and release](docs/specs/05-phase5-hardening-and-release.md)
- [System overview](docs/architecture/system-overview.html)
- [Security review](docs/security-review.md)
- [Deployment](docs/deployment.md)
- [UI critique](docs/ui-critique.md)
