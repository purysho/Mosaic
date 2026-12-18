# Mosaic v1.0.0

**Every student. A place to belong.**

Mosaic is a free, local-first classroom grouping studio. It builds classroom groups from your roster, your “Must” rules and your “Prefer” preferences, in seconds, entirely in the browser.

## Highlights

- **Private by design** — no accounts, no cloud database, no analytics, no external runtime assets. Class data stays on the device in IndexedDB.
- **“Must” rules are never broken** — mandatory Together/Apart rules and fixed placements are enforced, with plan checks that flag contradictions before you build. “Prefer” rules are optimised where possible.
- **Deterministic grouping** — the same seed and settings reproduce the same arrangement. Proven impossibility is reported separately from search-budget exhaustion, and every result is independently validated.
- **You stay in charge** — move or swap students, undo/redo, lock groups, save arrangements and reduce repeated pairings.
- **Names-only presentation** — show groups fullscreen for the class; private notes, levels and tags are never shown.
- **Two languages** — complete English (en-GB) and Simplified Chinese (zh-Hans) interfaces.
- **Installable PWA** — install from the browser and keep working offline. The service worker caches only the app shell.
- **Portable** — import CSV or pasted lists, export CSV, print sheets, clipboard text and versioned JSON backups.

## Getting it

Once GitHub Pages is live, open <https://purysho.github.io/Mosaic/> and use your browser’s install option. To run locally:

```bash
npm ci
npm run build
npm run preview
```

## Verification status

- Typecheck, lint, 59 unit tests and the production build pass locally.
- The hosted working preview confirmed sample-class loading, group generation with all mandatory checks passing, names-only presentation, and language persistence across a reload.
- Playwright: the mobile test passes and genuine screenshots 01–07 were captured. Fixes made in response to the first browser runs include immediate ordered saving, ASCII-safe CSV filenames, and scoped test selectors. A complete passing run after those fixes is still to be confirmed in CI; see `HANDOFF.md`.
- No formal WCAG conformance audit has been carried out. Accessibility was designed for WCAG 2.2 AA targets (keyboard alternatives, focus management, non-colour indicators, reduced motion) but is not certified.

## Licence

MIT © Oliver Mclennan (Purysho)
