# Mosaic v1.0.2

**Every student. A place to belong.**

Mosaic is a free, local-first classroom grouping studio. It builds classroom groups from your roster, your “Must” rules and your “Prefer” preferences, in seconds, entirely in the browser.

## Fixed in 1.0.2

- **Readable buttons in dark mode** — the primary button (including **New class**), the “Build again” panel and status toasts now keep a dark background with light text in both light and dark themes. Previously, dark mode turned the background light while the text stayed light, making them hard to read. The home-page mosaic illustration keeps its dark frame too.
- **Saves are immediate and ordered** — a quick reload no longer loses the newest change, such as a language switch.
- **ASCII-safe CSV filenames** — exports are named like `Year 7 Cedar - groups.csv`, so browsers no longer fall back to a generic `download` name.
- **Browser test reliability** — selectors are scoped to the Roster and Arrangement cards, and the no-mandatory-rules banner is asserted correctly.
- **No more blank page on a stale cache** — if the app script cannot load (for example an older cached page after an update), Mosaic now shows a short message with a **Reload Mosaic** link after 2.5 seconds instead of an empty screen.

## Highlights

- **Private by design** — no accounts, no cloud database, no analytics, no external runtime assets. Class data stays on the device in IndexedDB.
- **“Must” rules are never broken** — mandatory Together/Apart rules and fixed placements are enforced, with plan checks that flag contradictions before you build. “Prefer” rules are optimised where possible.
- **Deterministic grouping** — the same seed and settings reproduce the same arrangement. Proven impossibility is reported separately from search-budget exhaustion, and every result is independently validated.
- **You stay in charge** — move or swap students, undo/redo, lock groups, save arrangements and reduce repeated pairings.
- **Names-only presentation** — show groups fullscreen for the class; private notes, levels and tags are never shown.
- **Two languages** — complete English (en-GB) and Simplified Chinese (zh-Hans) interfaces.
- **Installable PWA** — install from the browser and keep working offline. The service worker caches only the app shell.
- **Portable** — import CSV or pasted lists, export CSV, print sheets, clipboard text and versioned JSON backups. Backups from 1.0.0 restore in 1.0.2.

## Getting it

Open <https://purysho.github.io/Mosaic/> and use your browser’s install option. To run locally:

```bash
npm ci
npm run build
npm run preview
```

## Upgrading

Nothing to do. Existing classes stay in browser storage. If an installed copy seems to show the old version, reload the page once so the service worker picks up `mosaic-v1.0.2`.

## Verification status

- `npm run verify` passes: typecheck, lint, 59 unit tests and the production build.
- Playwright acceptance suite passes 3/3 against the production build.
- Light and dark themes checked: the **New class** button, “Build again” panel and toast measure 16.2:1 text contrast in dark mode and 13.5:1 in light. Genuine screenshots 01–08 were captured.
- The hosted working preview confirmed sample-class loading, group generation with all mandatory checks passing, names-only presentation and language persistence across a reload.
- No formal WCAG conformance audit has been carried out. Accessibility was designed for WCAG 2.2 AA targets (keyboard alternatives, focus management, non-colour indicators, reduced motion) but is not certified.

## Licence

MIT © Oliver Mclennan (Purysho)
