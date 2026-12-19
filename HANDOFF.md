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

## Desktop installers (in the workspace; not yet pushed)

- `electron/main.cjs` — Electron 45 shell serving `dist/` from the private `mosaic://app/` protocol (context isolation, sandbox, no Node integration, single instance, all permission requests denied, external links open in the system browser). `--smoke` mode waits for `.layout`, prints `MOSAIC_DESKTOP_SMOKE {json}` and exits non-zero if the layout never renders.
- `electron-builder.yml` + `scripts/after-pack.cjs` — targets: Windows NSIS one-click x64 (`Mosaic-Windows-Setup.exe`), macOS universal DMG (`Mosaic-macOS.dmg`, ad-hoc signed when no Apple certificate is set), Linux x64 AppImage (`Mosaic-Linux.AppImage`). A `.deb` target was dropped because electron-builder requires a maintainer email for `.deb` packages, which this project does not have.
- `.github/workflows/release.yml` — tag `v*` (checked against `package.json` version) builds all three on GitHub runners and publishes a GitHub Release with the installers; `workflow_dispatch` builds artifacts only.
- Welcome page download box (`download.*` keys in `src/i18n.ts`, `DESKTOP_DOWNLOADS` in `src/App.tsx`) links to `https://github.com/purysho/Mosaic/releases/latest/download/<file>`; hidden when `location.protocol === 'mosaic:'`. Service worker registration is skipped in the desktop app.
- Config fixes after CI runs: the first tag push failed in all three installer jobs because `linux.target` was a nested array (now a plain list). The re-run built the Windows installer and the Linux AppImage, but the Linux `.deb` step failed for lack of a maintainer email, so the `deb` target was removed and Linux ships as AppImage only. The macOS job in that run never started (GitHub could not acquire a macOS runner: “Internal server error … not acquired by Runner of type hosted”), which is an infrastructure issue, not a build failure — re-run the failed macOS job once the fix is pushed and the runner is available.
- macOS fix: the universal build failed inside `@electron/universal` (“Expected all non-binary files to have identical SHAs … `_CodeSignature/CodeResources` did not”) because `scripts/after-pack.cjs` ad-hoc signed the x64 and arm64 slices before they were merged. The hook now signs only the merged app (`context.arch === Arch.universal`); electron-builder calls `afterPack` again for the merged universal app before moving on to the DMG.
- Runner capacity fix: run 50319111975 (manual, on `main`) built Windows and Linux, but the macOS job requested `macos-latest` (= macOS 26 Arm64), sat in the queue for 15 minutes and was cancelled (“not acquired by Runner of type hosted”). The macOS matrix entry now uses `macos-15-intel`; a universal DMG builds identically on an Intel host. Action versions were also bumped to current majors (checkout@v7, setup-node@v7, upload-artifact@v7, download-artifact@v8, action-gh-release@v3) to clear the Node 20 deprecation warnings.
- Welcome-page download buttons restyled (2026-12-19) as platform-coloured badges with logos: `IconWindows`/`IconApple`/`IconLinux` in `src/components/Icons.tsx` (Apple and Linux paths from Simple Icons; Linux path embedded in full), `.dl-btn` / `.dl-windows` / `.dl-macos` / `.dl-linux` in `src/styles.css`, `download.*Sub` keys in `src/i18n.ts`. Verified in preview at desktop and phone widths (one row / stacked, no overflow, no errors).
- README now opens with a **Download** section of shields.io `for-the-badge` buttons (Windows x64, macOS Universal, Linux AppImage) linking to `releases/latest/download/...`, matching the style used in purysho/Redact. The images load from shields.io (README only; the app itself still has no external runtime assets).
- 2026-12-19: run on `main` (`workflow_dispatch`, 08:54 UTC) built all three installers successfully, but `refs/tags/` is still empty on GitHub, so the release job was skipped and `/releases/latest` returns 404 — the live welcome page already shows the download box (its JS contains the three asset names), but the buttons resolve to “Not Found” until a Release exists. The release job now also runs on a manual `workflow_dispatch` from `main`, publishing `v<package.json version>` from the downloaded artifacts; the README top also links the three installers.
- The manual **Build desktop installers** runs so far were dispatched on `main` (no tag exists on the remote), so the `release` job is skipped by `if: startsWith(github.ref, 'refs/tags/v')`. To publish, push tag `v1.0.2` after pushing the fix (`git tag v1.0.2 && git push origin v1.0.2`); pushing the tag both builds all three installers and publishes the GitHub Release.
- Still to confirm once the tag workflow completes: all three installers publish to the GitHub Release, and the three `releases/latest/download/...` URLs return the files.
- Verified: `npm run verify` passes (59/59 tests), Playwright 3/3 passes with download-link assertions, the hosted preview shows the box with no overflow and no errors. The Electron shell was seen loading the app over `mosaic:` in headless Linux (first smoke run sampled the page before first paint); the wait-for-layout smoke check has not yet been re-run. No installer has been built yet — Windows/macOS builds need the GitHub Actions matrix, and the Linux `electron-builder` package build was not completed locally.
- Download buttons 404 until the first tagged Release exists. After pushing the workspace: `git tag v1.0.2 && git push origin v1.0.2`, then check `https://api.github.com/repos/purysho/Mosaic/releases/latest` and the three `releases/latest/download/...` URLs.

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
- GitHub repository metadata: `description` and `homepage` are still empty. Setting **About → Website** to `https://purysho.github.io/Mosaic/` adds a direct one-click link on the repo home page (GitHub's own **Deployments → github-pages** entry always links to the environment page `github.com/purysho/Mosaic/deployments/github-pages` and cannot be redirected by the workflow; its **View deployment** button already uses the deployment's `environment_url`, which GitHub records as `https://purysho.github.io/Mosaic/`).
- The `index.html` delayed-reload fallback (see below) is in the workspace; confirm it is pushed to `main` and live.

## Repository state

- The repository owner created `https://github.com/purysho/Mosaic` (public, default branch `main`), pushed the source and reports the app working. Check GitHub for the current CI and Pages state.
- This workspace has no GitHub credentials (no token, `gh` CLI or askpass), so it cannot push or enable Pages. An authenticated push probe was refused.

## Pages deployment: resolved (2026-12-18)

What happened, in order:

1. Pages was briefly still on **Deploy from a branch**, so the URL served the raw source `index.html` (pointing at `/src/main.tsx`, which 404s) — a blank page, and the `github-pages` environment showed inactive because no workflow had deployed.
2. After switching to **GitHub Actions**, the first deploy at 06:50:18 UTC was overwritten by a leftover legacy branch build at 06:50:25 UTC (`pages build and deployment`, event `dynamic`).
3. Re-running **Deploy GitHub Pages** (`workflow_dispatch`) at 07:02:49 UTC finished green at 07:03:36 UTC. The live URL now serves the built app: `assets/index-*.js`, CSS, `manifest.webmanifest`, `sw.js` and icons all return 200.

Verified against the live site in headless Chromium (2026-12-18):

- App renders, footer shows `Mosaic v1.0.2`, sample class groups build (6 groups).
- Service worker registers and activates with scope `https://purysho.github.io/Mosaic/`; a reload with the worker active still renders correctly.
- No console or page errors (apart from the harmless `frame-ancestors` meta notice).

If the page looks blank on a device that visited the earlier broken deployment, its browser is still holding the old HTML (`cache-control: max-age=600`). A hard refresh (Ctrl/Cmd+Shift+R) fixes it; the new fallback message below also tells visitors to reload instead of showing a blank page.

## Resilience fix after the blank-page report

- `index.html` now contains a delayed fallback inside `#root` (hidden for 2.5 s, then fades in, instantly for reduced-motion users). If the app script fails to load — for example a stale cached page pointing at an old asset — visitors see “Mosaic is taking longer than expected to load” with a **Reload Mosaic** link instead of a blank screen. React replaces it on normal loads.
- Checked: normal load removes the fallback (0 in DOM); with `assets/*.js` forced to 404 the fallback becomes visible with the reload link. `npm run verify` and Playwright 3/3 still pass.
- This change is in the workspace and needs one more push to reach the live site; the live site already works without it.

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
