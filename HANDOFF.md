# Handoff — Mosaic v1.0.2

Last updated: 2026-12-18

## What is done

- Full application source in `src/` (React 18 + strict TypeScript + Vite 6).
- Deterministic grouping engine in `src/engine/` with independent validator in `validate.ts`.
- Bilingual `en-GB` / `zh-Hans` dictionary in `src/i18n.ts`.
- Versioned storage (IndexedDB with localStorage fallback), migration and backup validation.
- PWA assets, icons, service worker, security headers and `scripts/generate-artwork.mjs`.
- Unit tests: 6 files, 59 tests. `npm run verify` (typecheck, lint, unit tests, production build) passes locally.
- `npm audit --omit=dev --audit-level=high` reported 0 vulnerabilities at verification time.
- Artwork generation succeeded; `marketing/social-preview.png` was visually inspected.
- E2E acceptance suite in `e2e/mosaic.spec.ts`, config in `playwright.config.ts`.
- CI workflow (`.github/workflows/ci.yml`) and Pages workflow (`.github/workflows/pages.yml`).

## Verified in the hosted preview

- Welcome screen loads with no console or page errors.
- “Try a sample class” loads Year 7 — Cedar (24 students).
- Building groups completes and reports “All 2 mandatory checks pass” with 6 groups of 4.
- Presentation mode opens, reveals names only, hides private notes/levels/tags, and exits with Escape.

## Browser acceptance progress

- Playwright was run against the production preview in the Linux job (Chromium installed there).
- `mobile viewport stays usable without horizontal overflow` passes.
- First runs of the first two tests exposed ambiguous selectors and two real issues, all now fixed:
  - **Persistence race:** state was saved after a 300 ms delay, so an immediate reload could lose the newest change (for example a language switch). Saves are now immediate and ordered (`src/App.tsx`). Verified in the hosted preview: switch to Chinese → reload → still Chinese.
  - **CSV download filename:** Chromium discarded a filename containing an em dash and offered `download` instead. Export filenames are now ASCII-safe, e.g. `Year 7 Cedar - groups.csv` (`safeFileStem` in `src/App.tsx`).
  - Selectors scoped to the Roster/Arrangement cards in `e2e/mosaic.spec.ts`; the no-mandatory-rules banner is now asserted as “Roster and group shape check out”.
- Genuine screenshots 01–07 were captured into `marketing/screenshots/` during these runs (fictional sample data only).
- **Not yet confirmed:** a complete passing run of all three tests after the final edits. The Linux job service failed twice before that run could finish. Push to GitHub and check the CI browser job for the authoritative result.

## Verification result (v1.0.2, Linux job)

- `npm run verify`: typecheck, lint, 59/59 unit tests and the production build pass.
- `npx playwright test`: **3/3 passing** against the production build (first launch/grouping/history/localisation/presentation/persistence; class creation/import/absence/keyboard shortcut/dialog; mobile viewport with no horizontal overflow).
- Dark and light themes checked with real computed styles: hero **New class** button, “Build again” panel and toast all measure 16.21:1 text contrast in dark mode (background `rgb(11, 29, 36)`, text `rgb(247, 248, 245)`) and 13.51:1 in light. Screenshot `marketing/screenshots/08-dark-mode.png` captured.
- The preview check tool stopped accepting further actions on the page after two failed attempts (its selectors cannot target native `<select>` options reliably), so the theme toggle in the UI was exercised via system dark colour scheme in Playwright rather than via the preview tool.

## v1.0.2 changes

- **Dark-mode contrast fix:** primary buttons (including **New class**), the “Build again” panel, toasts and the home mosaic frame now use `--solid` / `--on-solid` tokens (`src/styles.css`, one inline style in `src/App.tsx`). Before, dark mode turned `--ink` light while these surfaces kept fixed light text.
- **Version bump to 1.0.2:** `package.json`, `package-lock.json`, `APP_VERSION` in `src/domain/factory.ts`, the service-worker cache name (`mosaic-v1.0.2`), tests, README, CHANGELOG, release notes (`docs/RELEASE-NOTES-v1.0.2.md`) and marketing drafts.
- Backups from 1.0.0 still restore because the backup parser accepts any 1.x version.

## Not yet verified

- GitHub tag `v1.0.2` and Release have not been created (no push credentials in this workspace).
- The live GitHub Pages build of v1.0.2 has not been checked from here; confirm the Pages workflow completed after pushing.

## Repository state

- The repository owner created `https://github.com/purysho/Mosaic` (public, default branch `main`), pushed the source and reports the app working. Check GitHub for the current CI and Pages state.
- This workspace has no GitHub credentials (no token, `gh` CLI or askpass), so it cannot push or enable Pages. An authenticated push probe was refused.

## Next steps for the repository owner

1. Push this project to `main` from a machine signed in to GitHub:

   ```bash
   git init -b main
   git add .
   git commit -m "feat: Mosaic v1.0.2 — local-first classroom grouping studio"
   git remote add origin https://github.com/purysho/Mosaic.git
   git push -u origin main
   ```

2. In repository Settings → Pages, set Source to **GitHub Actions**. The `pages.yml` workflow then deploys `dist/` on pushes to `main`.
3. Confirm the CI workflow passes. The browser job installs Chromium and runs `npm run test:e2e`; locally, `npx playwright install chromium && npm run screenshots` generates the real screenshots into `marketing/screenshots/`.
4. Only after all gates pass: `git tag -a v1.0.2 -m "Mosaic v1.0.2"`, `git push origin v1.0.2`, and publish a GitHub Release using `docs/RELEASE-NOTES-v1.0.2.md`.
5. Verify `https://purysho.github.io/Mosaic/` is live, then add it to the README, product description and repository website field.

Never force-push and never claim checks or deployments that did not run. Keep the publishing drafts in `marketing/` manual; nothing is scheduled.
