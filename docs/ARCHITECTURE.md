# Architecture

Mosaic is a static, client-side single-page app. There is no backend, database server, account system or runtime network call. The production build in `dist/` is plain HTML, CSS, JavaScript, a worker chunk and static assets, so it can be served from GitHub Pages or any static host.

## Stack

- React 18.3 with strict TypeScript 5.7, bundled by Vite 6.
- Plain CSS (`src/styles.css`) with a small design-token layer; no CSS framework.
- Vitest 2 for unit tests (Node environment), Playwright 1.49 for browser acceptance tests.
- `sharp` is a development-only dependency used by `scripts/generate-artwork.mjs` to generate PNG icons and the social preview image.

## Source map

| Area | Files | Responsibility |
| --- | --- | --- |
| Domain | `src/domain/types.ts`, `factory.ts`, `id.ts`, `arrangementOps.ts` | Versioned data model, factory defaults, pure move/swap/undo operations |
| Engine | `src/engine/rng.ts`, `engine.ts`, `validate.ts`, `planIssues.ts`, `worker.ts`, `runGeneration.ts` | Deterministic grouping, independent validation, plan diagnostics, worker wrapper |
| Services | `src/services/storage.ts`, `migrate.ts`, `csv.ts` | IndexedDB/localStorage persistence, migration and backup validation, CSV import/export |
| UI | `src/App.tsx`, `src/components/`, `src/i18n.ts`, `src/styles.css` | Workspace, dialogs, presentation mode, bilingual dictionary, styling |
| PWA | `public/manifest.webmanifest`, `public/sw.js`, `public/icons/` | Installability, offline app shell, icons |

## Grouping engine

1. **Input normalisation** — only present students are eligible. Fixed placements, mandatory Together/Apart rules and locked groups are turned into an atomic-block constraint problem.
2. **Feasibility** — mandatory rules are checked before search. A contradiction is reported as a plan issue; proven impossibility is kept distinct from “no arrangement found within the search budget”.
3. **Seeded search** — `rng.ts` uses FNV-1a hashing, Mulberry32 and Fisher–Yates shuffling so the same seed and settings reproduce the same result. The engine uses constraint-aware construction, bounded backtracking and deterministic local search.
4. **Scoring** — soft preferences (pairings, tag balance, level mix and group-shape goals) influence the score but never override mandatory rules.
5. **Independent validation** — `validateArrangement` re-checks completeness, group count and shape, mandatory rules and fixed placements without sharing search state. The workspace, exports and history restore all rely on this validator.

Generation runs in a module worker when available. `runGeneration.ts` falls back to the same synchronous engine after a short timeout, on worker error, or when workers are unavailable, so the UI stays usable in restricted browsers.

## Persistence and backups

State is written to IndexedDB (`mosaic-local` / `app` / `state`) with a `localStorage` fallback. The stored schema is version 2; older version 1 data is migrated on load. Backups are wrapped in an envelope:

```json
{ "app": "Mosaic", "kind": "backup", "version": "1.0.2", "data": { } }
```

Restoring checks the envelope, rejects unsupported future major versions, clamps or strips untrusted fields and then runs the imported data through the same migration used for stored state.

CSV parsing rejects malformed, oversized or unsafe input. On export, cells beginning with spreadsheet formula characters are prefixed with `'`, apart from plain signed numbers.

## Presentation, print and exports

Presentation mode, print sheets and CSV/clipboard exports are built from names and group structure only. Private notes, support levels, tags and rule details are never passed to those views.

## Security and PWA

- `vite.config.ts` injects a restrictive Content-Security-Policy meta tag into the production HTML only; `public/_headers` supplies equivalent response headers for hosts that honour them.
- No external fonts, scripts, images or analytics are loaded at runtime.
- `public/sw.js` precaches the app shell only and is registered in production builds. Application data stays in the browser’s own storage.
- `vite.config.ts` sets `base: './'`, so the same build works at a domain root or under `/Mosaic/`.

## Tests and delivery

- `npm run verify` runs typecheck, lint, unit tests and the production build.
- `.github/workflows/ci.yml` runs verification, a production dependency audit and a Playwright job.
- `.github/workflows/pages.yml` verifies the build and deploys `dist/` to GitHub Pages when `main` or a version tag is pushed.
