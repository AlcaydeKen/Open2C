# Open2C v1.0.0 — Security and Privacy Review

- Date: 2026-12-30
- Branch: `feat/phase-5-hardening-and-release`
- Scope: shipped `src/` code, import pipeline, browser storage, HID traffic, and static hosting headers.

## 1. Summary

No open security or privacy defect remains after the audit. One defect was found and fixed: nested objects in profile imports were parsed with loose Zod objects. They now use strict objects, and regression tests cover prototype-pollution keys, nested unknown keys, and non-string types.

v1 stays read-only. The app has no network calls, no analytics, no accounts, and no controller write path.

## 2. Content Security Policy

The production CSP is served as a real HTTP header:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'
```

- `vercel.json` sets the CSP, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin` on all routes.
- `public/_headers` sets the same headers for Cloudflare Pages and is copied to `dist/_headers`.
- `vite.config.ts` sets the same headers for `vite preview`, so the built app can be tested with the strict CSP.
- The CSP is not added to `npm run dev`. Vite development needs inline scripts and the HMR WebSocket, which the strict policy blocks.
- `scripts/check-csp.mjs` runs at the end of `npm run build`. It fails the build if `dist/index.html` has an inline script, inline style block, or inline style attribute, if a built JavaScript file uses `eval()` or `new Function()`, or if `public/_headers` or `vercel.json` contains `unsafe-inline` or `unsafe-eval` or misses a required directive.
- Build result at review time: `CSP check passed: built files need no unsafe-inline or unsafe-eval.`

## 3. Local-only data

Searches in `src/` for `fetch(`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `EventSource`, and analytics markers return no matches. The app loads no external fonts, images, or scripts.

Browser storage in the shipped app:

- **IndexedDB (`open2c-profile-db`)**: profiles only, through `src/lib/storage.ts`.
- **`localStorage` key `open2c-theme`**: the light/dark theme choice only, through `src/lib/theme.ts`. This is the one addition after the Phase 5 spec draft, requested for the theme toggle. The stored value is only `'light'` or `'dark'`.
- **Calibration**: keeps results in memory only. No `localStorage`, `sessionStorage`, cookies, or IndexedDB use.
- **Report log**: keeps entries in memory only, is off by default, and resets on reload. `src/stores/logStore.test.ts` checks that it never writes `localStorage` or `sessionStorage`.

Profile export downloads a local JSON file. Profile import reads a local JSON file with `FileReader`/text input. No data leaves the device.

## 4. Strict import sanitization

Import goes through `parseProfileImport` in `src/domain/profileTransfer.ts`:

- Rejects files over 256 KB before parsing.
- Rejects non-object JSON, wrong format, wrong version, non-list profiles, and more than 100 profiles.
- Validates with `ProfileExportFileSchema.safeParse`. Every object level is strict: export file, profile, remap entry, curve object, and curve point.
- Checks UUID ids, trimmed profile names (1–60 chars), ISO timestamps, curve point bounds and ordering, and one-to-one remap rules.

Audit finding and fix:

- **Defect:** `CurvePointSchema` and the curve variant objects used `z.object`, so unknown keys inside `curve` or a curve point were stripped silently.
- **Fix:** changed them to `z.strictObject` in `src/domain/schemas.ts`.
- **Regression tests:** added to `src/domain/schemas.test.ts` under `profile import sanitization`:
  - `__proto__`, `constructor`, and `prototype` keys at root, profile, remap, and curve point levels are rejected.
  - Unknown keys nested in curve objects and curve points are rejected.
  - Non-string types for format, name, id, and remap button fields are rejected.

## 5. Zero write-report guarantee

Code searches for `.sendReport(`, `sendFeatureReport`, and output report calls in `src/` find one send call:

- `src/device/hid/transport.ts`: `this.device.sendReport(VENDOR_OUT_REPORT_ID, payload)` inside `ProbeTransport.sendProbe`.

Only `ProbeTransport.sendProbe` can send. Its callers:

- `src/device/hid/probes.ts`: `runProbes` sends only `IDENTIFY_COMMAND` (`81 05 00 21 01`) and `C1_COMMAND` (`81 05 c1 00`), both with report ID `0x81` (`VENDOR_OUT_REPORT_ID` in `src/device/protocol/reports.ts`).

No feature, store, curve, remap, calibration, log, or profile path calls a send API. The remap editor and calibration pages read input state only. The report log observes probe traffic and input changes; it never sends.

## 6. Rendered text

No `dangerouslySetInnerHTML`, `innerHTML`, `eval()`, or `new Function()` exists in `src/`. React escapes all rendered text and attributes. SVG visuals are inline React elements with fixed attributes and no user HTML.

## 7. Hosting and secrets

- Hosting configs contain no secrets or tokens.
- `.gitignore` covers `.env`, `.env.*` (except `.env.example`), `node_modules/`, build output, test artifacts, and `local/`.
- Static hosting uses hash routes, so no server rewrites or API routes are needed.
