# Open2C — Phase 5: Hardening and Release

- Status: Draft — awaiting owner approval
- Date: 2026-12-30
- Owner: Ken
- Branch: `feat/phase-5-hardening-and-release`
- Related: [Roadmap](00-roadmap.md), [Phase 2](02-phase2-connection-and-input.md), [Phase 3](03-phase3-diagnostics-and-curves.md), [Phase 4](04-phase4-driver-tools.md)

## 1. Goal

Prepare v1 for public release without adding new device features. Phase 5 does four things:

1. Polish the UI and visual hierarchy across all pages.
2. Audit security and privacy guarantees.
3. Finalize README, architecture diagram, and support copy.
4. Verify the full regression suite and add static hosting configuration.

v1 stays read-only. No new HID probe, command, or write is added. The only device traffic is still the two Phase 2 probes (`identify` and `c1`). The stock v1.09 limit notice stays visible on every page.

## 2. Acceptance criteria

### 2.1 UI and visual polish pass

1. Run the app at a desktop width (1280 px) and a narrow width (390 px) and capture screenshots of every route: `#/connect` (or connection), `#/input`, `#/diagnostics`, `#/curves`, `#/profiles`, `#/remap`, `#/calibration`, `#/report-log`, `#/support`.
2. Write a short critique (`docs/ui-critique.md`) that lists what works and what to fix for each route: hierarchy, spacing, contrast, alignment, empty states, and mobile layout.
3. Apply the fixes from the critique:
   - Add tactile hardware cards for connected device info, stick readouts, and trigger readouts (subtle borders, layered surfaces, clear label/value pairs). Keep them flat and readable, not glossy.
   - Add crisp inline SVG visuals for the controller face layout on the Button remap page and the trigger curve chart on the Trigger curves page. No copyrighted artwork or external image assets. SVGs have `role="img"` and a text alternative.
   - Refine visual hierarchy on every page: one clear page title, a short description, primary action first, consistent panel and button styles, and consistent section spacing.
4. Keep all existing accessible names, labels, `role="status"` / `role="alert"` regions, and keyboard order. Contrast meets WCAG AA for body text (4.5:1) and UI shapes (3:1).
5. No route, store, schema, or domain behavior changes. Existing tests keep passing; update only selectors if a visual change moves an element.

### 2.2 Security and privacy audit

1. Add a strict Content Security Policy for production builds:
   `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'`.
   Serve it as a real HTTP header on the hosting targets (for example `vercel.json` headers and `public/_headers` for Cloudflare Pages). Add a build check that fails if `dist/` needs `'unsafe-inline'` or `'unsafe-eval'` in `script-src` or `style-src`.
2. Write `docs/security-review.md` that confirms and records:
   - **Local-only data:** no `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, or analytics in `src/`. The only browser storage is IndexedDB for profiles. Calibration and the report log never touch `localStorage`, `sessionStorage`, cookies, or IndexedDB.
   - **Strict import sanitization:** import stays on `parseProfileImport` (256 KB cap, 100-profile cap, strict Zod objects, no unknown keys, UUID format, ISO timestamps, curve point bounds, one-to-one remap). Add unit tests for prototype-pollution keys (`__proto__`, `constructor`, `prototype`), nested unknown keys, and non-string types.
   - **Zero write-report guarantee:** a code search lists every HID send call in `src/`, and the review confirms that only `ProbeTransport` sends reports, only for `identify` and `c1`, and only with report ID `0x81`. No feature, store, or log path calls a send API.
   - **Rendered text is escaped by React.** No `dangerouslySetInnerHTML` in `src/`.
3. Any confirmed security or privacy defect found during the audit is fixed before release, with a regression test.

### 2.3 Documentation and support copy

1. Finalize `README.md`:
   - One-paragraph product summary and feature list for v1.
   - Exact browser and hardware support: desktop Chromium browsers (Chrome, Edge, Brave, Opera) on HTTPS or `localhost` for WebHID; Gamepad API input tester in other modern browsers where supported; no Firefox, Safari, or mobile WebHID support.
   - Controller support copy: 8BitDo Ultimate 2C stock v1.09; list which connection modes (USB, 2.4 GHz dongle, Bluetooth) were tested and which are untested.
   - How to run locally, run all five checks, and deploy.
   - Limits, privacy, and app-only labels. Links to all specs and the architecture overview.
2. Verify `docs/architecture/system-overview.html` matches the shipped app: all routes, stores (`connectionStore`, `inputStore`, `profileStore`, `logStore`), storage (IndexedDB), export/import, and the two read-only probes. Update the diagram if anything is stale or missing.
3. Update the browser/hardware support copy on the Support page to match the README exactly. Keep the stock v1.09 limit notice on every page.

### 2.4 Regression suite and hosting

1. All five checks pass before release: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e`.
2. E2E regression suite covers every route with mock HID and mock gamepad: connection, input tester, diagnostics, curves, profiles (CRUD, export, import, errors), remap, calibration, report log, support, route fallback, and the stock limit notice on every page. Add any missing route smoke test; do not delete or weaken existing tests.
3. Add static hosting configuration. The app uses hash routes, so deep links work without server rewrites.
   - **GitHub Pages:** add a workflow (`.github/workflows/deploy.yml`) that runs the checks, builds, and uploads `dist/` with `actions/deploy-pages`. Support a project base path with `base: process.env.VITE_BASE ?? '/'` in `vite.config.ts`, and make the favicon link relative.
   - **Vercel:** add `vercel.json` with the build command, output directory `dist`, and the CSP security headers.
   - **Cloudflare Pages:** add `public/_headers` with the CSP and related security headers; build command `npm run build`, output directory `dist`.
4. Add `docs/deployment.md` with short steps for all three targets and the required env values. No deployment or publish is run in this phase.
5. No new runtime dependency is added unless the owner approves it.

## 3. Files to modify

- `src/features/**` — visual polish, tactile cards, refined hierarchy, inline SVG controller layout and trigger chart where needed.
- `src/components/ui/**` — shared panel, header, and card styles if needed.
- `src/features/connection/SupportPage.tsx` — browser and hardware support copy.
- `index.html` — relative favicon path and any CSP meta tag needed for local previews; production CSP stays an HTTP header.
- `vite.config.ts` — optional `base` from `VITE_BASE` for GitHub Pages.
- `README.md` — final v1 docs.
- `docs/architecture/system-overview.html` — verify and fix diagram content.
- `src/domain/schemas.test.ts` — prototype-pollution and nested unknown-key import tests.
- `tests/e2e/**` — route smoke coverage if missing; selector updates only where the UI moved.
- `playwright.config.ts` — only if a hosting or base-path change requires it.

## 4. Files to create

- `docs/specs/05-phase5-hardening-and-release.md` — this spec (already drafted).
- `docs/ui-critique.md` — screenshot review and fixes applied.
- `docs/security-review.md` — CSP, local-only, sanitization, and zero write-report audit.
- `docs/deployment.md` — GitHub Pages, Vercel, and Cloudflare Pages steps.
- `.github/workflows/deploy.yml` — GitHub Pages build and deploy workflow.
- `vercel.json` — Vercel build and headers.
- `public/_headers` — Cloudflare Pages headers.
- `src/components/ui/` visual components only if the polish pass needs a shared tactile card or SVG panel.

## 5. Step-by-step tasks

1. **Screenshot critique.** Run the app with mock devices, capture all routes at 1280 px and 390 px, and write `docs/ui-critique.md`.
2. **Visual polish.** Apply hierarchy, spacing, contrast, tactile hardware cards, and SVG controller/trigger visuals. Keep labels, roles, and keyboard order. Re-capture screenshots after the pass.
3. **Security audit.** Add CSP headers and configs, add import sanitization tests, run code searches for network, storage, and HID send paths, and write `docs/security-review.md`. Fix any defect found.
4. **Docs and copy.** Finalize README, Support page copy, and verify the architecture diagram against the app.
5. **Hosting config.** Add GitHub Pages workflow, `vercel.json`, `public/_headers`, base-path support, and `docs/deployment.md`.
6. **Regression verification.** Add missing route smoke tests, then run all five checks until green. Fix causes; do not weaken tests.
7. **Owner review.** Capture final screenshots, list changes and checks, and stop for owner review before any commit of source changes or deployment.

## 6. Security and edge-case notes

- CSP must not break local development (`npm run dev` needs Vite's inline scripts and HMR). Apply the strict CSP only to built output and preview, not the dev server.
- WebHID and the Gamepad API stay read-only. No new HID send path, probe command, or report ID is added.
- Keep local-only guarantees: no network calls, no analytics, no external fonts or images at runtime; SVG visuals are inline or self-hosted.
- Hash routing avoids server rewrites; verify deep links on all three hosts.
- GitHub Pages serves from `https://<user>.github.io/<repo>/`; test the `VITE_BASE` build with a preview server.
- Never commit secrets, tokens, or `.env` files. Hosting configs use no secrets.
- Keep layer rules and do not delete or weaken existing tests.

## 7. Out of scope

- Any controller config write, firmware action, bootloader path, or real remapping on the device.
- New product features beyond polish and hardening.
- v2 firmware tweak workflow.
- Running an actual deploy or publish.
- PWA offline shell or service worker unless the owner asks separately.
- Paid services, analytics, or accounts.
