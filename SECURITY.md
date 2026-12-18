# Security policy

## Supported versions

| Version | Supported |
| --- | --- |
| 1.x | Yes |

## Reporting a vulnerability

Please report suspected security issues privately through GitHub’s security advisory feature on <https://github.com/purysho/Mosaic/security/advisories/new>. Do not open a public issue for an exploitable problem, and do not include real pupil data.

Please include the affected version, the browser used and clear reproduction steps. You can expect an initial response within a reasonable period; this is a volunteer project.

## Scope

Mosaic is a static, client-side application with no backend. Relevant areas include:

- Content-Security-Policy or service-worker issues
- Spreadsheet formula injection in CSV export or import handling
- Backup import handling of untrusted files
- Exposure of private notes, support levels or tags in presentation, print or export output

Out of scope: access to browser storage by another person who can already use the same device or browser profile, and vulnerabilities in GitHub Pages itself.

## What we do not do

Class data is never sent to a Mosaic server because none exists. Do not send real student information in reports; use fictional names.
