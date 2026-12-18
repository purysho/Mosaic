# Privacy

Mosaic is designed so that pupil information does not need to leave the teacher’s device.

## What is stored, and where

- Classes, students, absences, private notes, support levels, tags, rules, saved arrangements and settings are stored in the browser’s IndexedDB under `mosaic-local`, with a `localStorage` fallback (`mosaic:state`).
- Mosaic has no accounts, analytics, advertising, telemetry, cloud database or error reporting. The app makes no runtime requests to Purysho or third parties.
- Backups you download are JSON files saved wherever your browser puts downloads. They are not uploaded anywhere by Mosaic.

## Limits to keep in mind

- Browser storage is not necessarily encrypted. Anyone who can use the same device or browser profile may be able to read Mosaic data.
- Clearing site data, using private browsing, or resetting the browser removes stored classes. Download backups regularly from the sidebar.
- On a shared or school-managed device, follow your school’s data-protection policy for pupil information.

## Presentation, printing and export

Presentation mode, print sheets and CSV, clipboard and text exports contain student names and group structure only. Private notes, support levels, tags and rule details are excluded by construction.

## Hosting

When Mosaic is served from GitHub Pages, GitHub processes standard web requests and may keep access logs under its own privacy statement. That happens before the app loads; Mosaic itself sends nothing after loading.

## Deleting data

Each class can be deleted from the workspace. Remove all browser data for the site to clear everything, including the service-worker cache, which holds only app files.

## Contact

Questions or concerns can be raised through the repository’s issue tracker at <https://github.com/purysho/Mosaic/issues>. Do not include real pupil data in reports.
