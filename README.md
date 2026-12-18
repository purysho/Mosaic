# Mosaic

**Every student. A place to belong.**  
A free, local-first classroom grouping studio by [Oliver Mclennan / Purysho](https://github.com/purysho).

Mosaic builds thoughtful classroom groups from plain rosters, mandatory rules, preferences and teacher judgement. It runs entirely in the browser: no account, no cloud database, no analytics and no external runtime assets.

![Mosaic social preview](marketing/social-preview.png)

## Screenshots

Genuine captures from the Playwright suite, using the fictional sample class.

| Generated groups | Names-only presentation | 中文 interface |
| --- | --- | --- |
| ![Generated groups](marketing/screenshots/03-generated-groups.png) | ![Presentation mode](marketing/screenshots/05-presentation.png) | ![Simplified Chinese interface](marketing/screenshots/06-simplified-chinese.png) |

More: [first launch](marketing/screenshots/01-first-launch.png) · [sample class](marketing/screenshots/02-sample-class.png) · [arrangement and history](marketing/screenshots/04-arrangement-and-history.png) · [mobile](marketing/screenshots/07-mobile.png) · [dark mode](marketing/screenshots/08-dark-mode.png)

## Status

- Version: **1.0.2** (see [release notes](docs/RELEASE-NOTES-v1.0.2.md))
- Repository: <https://github.com/purysho/Mosaic>
- Public demo: **not deployed yet**. GitHub Pages is configured by `.github/workflows/pages.yml` and will publish to `https://purysho.github.io/Mosaic/` once the source is pushed to `main` and Pages is set to GitHub Actions.
- `npm run verify` passes: typecheck, lint, 59 unit tests and the production build.
- Playwright browser suite passes (3/3) against the production build; genuine screenshots 01–08 are in `marketing/screenshots/`.
- Light and dark themes both checked for the primary buttons (16.2:1 text contrast in dark mode, 13.5:1 in light).
- GitHub publication and the `v1.0.2` tag/release are pending an authenticated push (see [HANDOFF.md](HANDOFF.md)).

## What Mosaic does

- Manage classes, students, absences, private notes, support levels and tags.
- Import rosters from CSV or a pasted list; export groups as CSV, JSON, print sheet or clipboard text.
- Apply mandatory **Together** / **Apart** rules and fixed group placements that are never silently broken.
- Add soft preferences (pairings, tags, levels, group sizes) that are balanced where possible.
- Build groups with a deterministic, seeded engine that distinguishes proven impossibility from search-budget exhaustion, then independently validates the result.
- Adjust groups by hand with moves and swaps, undo/redo, locked groups and saved history with repeat reduction.
- Present names-only groups fullscreen for the class, with private data always hidden.
- Download a versioned backup and restore it later.

## Quick start

```bash
npm ci
npm run dev       # local development server
npm run verify    # typecheck + lint + unit tests + production build
npm run preview   # serve the production build
npm run test:e2e  # Playwright acceptance tests (requires Chromium)
npm run icons     # regenerate PWA icons and social preview
```

Requirements: Node.js 20+ (CI uses Node 22) and npm.

## Install as an app

Mosaic is an installable Progressive Web App. After it is served (locally with `npm run preview`, or from GitHub Pages once deployed), use your browser’s **Install app** / **Add to Home Screen** option. The service worker caches only the app shell; data remains in your browser.

## Data and privacy

Class data is stored in IndexedDB (with a `localStorage` fallback) on the device and browser profile you use. Nothing is sent to Purysho or any third party. Browser storage is not necessarily encrypted and may be accessible to others who use the same device. Download backups regularly. See [docs/PRIVACY.md](docs/PRIVACY.md).

Presentation, printing and exports never include private notes, support levels, tags or rule details.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Privacy](docs/PRIVACY.md)
- [Educational rationale](docs/EDUCATIONAL-RATIONALE.md)
- [Release notes v1.0.2](docs/RELEASE-NOTES-v1.0.2.md)
- [Security policy](SECURITY.md)
- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)
- [Handoff and publication state](HANDOFF.md)

## Marketing assets

Drafts and artwork live in `marketing/`. Nothing is published or scheduled automatically.

## Licence

[MIT](LICENSE) © Oliver Mclennan (Purysho)
