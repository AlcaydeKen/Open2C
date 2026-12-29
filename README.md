# Open2C

Open2C is a local-first, read-only browser diagnostics tool for the 8BitDo Ultimate 2C controller.

Phase 0 proved that stock v1.09 firmware has no host settings channel for stick or trigger changes. Open2C v1 sends no config writes to the controller. Custom curves apply only inside the app. The opt-in firmware tweak workflow is deferred to a future v2 milestone.

## Stack

Vite, React, TypeScript, Tailwind CSS, Radix UI, Zustand, Zod, IndexedDB via `idb`, Vitest, React Testing Library, and Playwright with a mock HID adapter.

## Scripts

```bash
npm install
npm run dev          # local dev server
npm run lint
npm run typecheck
npm test             # unit tests (no hardware needed)
npm run build
npm run test:e2e     # Playwright Chromium smoke test
```

On a clean machine, install the Playwright browser once:

```bash
npx playwright install chromium
```

## Docs

- [Roadmap](docs/specs/00-roadmap.md)
- [Phase 0 protocol spike and decision](docs/specs/01-protocol.md)
- [Phase 2 connection and input tester](docs/specs/02-phase2-connection-and-input.md)
- [Phase 3 diagnostics and curves](docs/specs/03-phase3-diagnostics-and-curves.md)
- [System overview](docs/architecture/system-overview.html)

## Limits

- WebHID works only in desktop Chromium browsers on HTTPS or localhost.
- v1 has no device writes, firmware updates, or cloud sync.
- Profiles stay in the browser's IndexedDB and are never sent to the controller.
- Trigger curves apply only inside the app. They do not change the controller.
