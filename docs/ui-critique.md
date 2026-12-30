# Open2C v1.0.0 — UI Critique

- Date: 2026-12-30
- Scope: Phase 5 polish pass, studio shell redesign, and Light/Dark theme work.

This note records the visual review done during the Phase 5 polish work. Further visual tweaks are deferred to a separate polish branch after v1.0.0.

## What works

- **Shell and navigation**: the left studio rail groups Device, Studio, and System routes with a clear active indicator. The live hardware status card stays at the bottom on desktop and stacks on top on mobile.
- **Connection hero**: the split layout puts the Connect action first, keeps inline probe badges compact, and shows a large inline controller render plus the hardware spec strip. Empty and connected states are clear.
- **Input tester and remap**: the inline controller SVG uses `role="img"` labels for every button and stick, and pressed/active states stand out in both themes.
- **Trigger curves**: the chart labels, grid lines, curve, and trigger gauges use theme tokens and stay readable on light and dark surfaces.
- **Diagnostics**: the circularity trajectory SVG and stat tiles are readable without color-only meaning.
- **Profiles, calibration, report log, support**: panels share consistent spacing, headers, button styles, and notice treatments.
- **Empty states and notices**: the stock v1.09 limit notice is visible on every page. Empty states use plain text and clear next actions.

## Fixes applied in Phase 5

- Added semantic theme tokens (`--bg-canvas`, `--bg-surface`, `--bg-elevated`, `--border-subtle`, `--text-primary`, `--text-secondary`, `--accent-primary`, status colors) and a Light/Dark toggle in the sidebar footer.
- Replaced hardcoded slate/teal/status utility colors with semantic tokens so light and dark themes both have crisp contrast.
- Made `ControllerDiagram`, `CurveChart`, and the circularity trajectory SVG adapt to both themes.
- Added tactile hardware cards for device info, stick readouts, and trigger readouts, with flat styling and clear label/value pairs.
- Kept all accessible names, labels, `role="status"` / `role="alert"` regions, and keyboard order.

## Deferred to a polish branch

- Per-route 1280 px and 390 px screenshot audit of every remaining page state.
- Additional spacing and typography tuning on dense profile and remap forms.
- Any further theme palette refinement beyond v1.0.0.
