# Changelog

All notable changes to Mosaic are recorded here. This project follows [Semantic Versioning](https://semver.org/).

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

### Fixed (before public release)

- State is now saved immediately and in order, so a quick reload no longer loses the latest edit or language switch.
- CSV export filenames are ASCII-safe (for example `Year 7 Cedar - groups.csv`), avoiding browsers that discard names containing non-ASCII characters.
- Browser test selectors scoped to avoid ambiguous matches; mobile acceptance test passing and genuine screenshots captured.

### Known limitations

- A complete passing Playwright run after the final fixes is still to be confirmed in CI.
- GitHub tag and release are pending an authenticated push.
