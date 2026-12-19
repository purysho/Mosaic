# Changelog

All notable changes to Mosaic are recorded here. This project follows [Semantic Versioning](https://semver.org/).

## [1.0.2] — 2026-12-18

### Added

- **Desktop downloads** — the welcome page now offers one-click installers for Windows, macOS and Linux (plus an “All downloads” link), with English and Simplified Chinese labels. They are hidden inside the desktop app itself.
- Download buttons on the welcome page are platform-coloured badges with the Windows, Apple and Linux marks (blue, charcoal and yellow, matching the README badges), showing the file type under each name; they sit in one row on desktop and stack on phones. All colour pairs measure at least 5.6:1 contrast.
- The README opens with a **Download** section of shields.io badge buttons (Windows x64, macOS Universal, Linux AppImage).
- **Electron desktop shell** (`electron/main.cjs`) — serves the built app from a private `mosaic://app/` protocol, with context isolation, sandbox, no Node access for the page, denied device permissions and external links opened in the system browser.
- **Release workflow** (`.github/workflows/release.yml`) — pushes of tags `v*` (or a manual run) build `Mosaic-Windows-Setup.exe`, `Mosaic-macOS.dmg` and `Mosaic-Linux.AppImage` on GitHub’s runners; tags publish them to a GitHub Release. Manual runs build artifacts only.

### Fixed

- Primary buttons (including **New class**), the “Build again” panel, status toasts and the home mosaic frame now stay dark with light text in dark mode. Before, dark mode turned their backgrounds light while the text stayed light, making them unreadable. New `--solid` / `--on-solid` tokens in `src/styles.css`.
- State saves immediately and in order, so a quick reload no longer loses the newest change or language switch.
- CSV export filenames are ASCII-safe (for example `Year 7 Cedar - groups.csv`), avoiding browsers that discard names containing non-ASCII characters.
- Playwright selectors scoped to the Roster and Arrangement cards; the no-mandatory-rules banner is asserted correctly.
- Service-worker cache name bumped to `mosaic-v1.0.2`.
- `index.html` shows a delayed “Mosaic is taking longer than expected to load” message with a **Reload Mosaic** link if the app script fails to load (for example a stale cached page after an update), instead of a blank screen.

### Compatibility

- Backups created in 1.0.0 restore in 1.0.2. Existing browser storage needs no migration.

## [1.0.0] — 2026-12-18

### Added

- Local-first classroom grouping PWA with English (en-GB) and Simplified Chinese (zh-Hans) interfaces.
- Class, student, absence, private note, support level and tag management.
- CSV and pasted-list import with formula-injection neutralisation.
- Mandatory Together/Apart rules, fixed placements, preferred rules and locked groups.
- Deterministic seeded grouping engine with worker execution and synchronous fallback.
- Independent arrangement validator, plan contradiction checks and diagnostics.
- Manual moves and swaps, undo/redo, saved history with repeat reduction and comparison.
- Names-only fullscreen presentation mode with sequential reveal and text-size controls.
- CSV, JSON backup, print-sheet and clipboard exports; versioned backup restore.
- Installable PWA manifest, icons, offline app-shell service worker and security headers.
- Vitest unit suites, Playwright acceptance suite, CI and GitHub Pages workflows.
- Documentation, marketing drafts and generated social preview artwork.

### Known limitations

- GitHub tag and release are pending an authenticated push.
