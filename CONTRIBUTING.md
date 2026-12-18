# Contributing to Mosaic

Thanks for considering a contribution. Bug reports, translation fixes, accessibility improvements and focused features are welcome.

## Getting set up

```bash
npm ci
npm run dev
npm run verify
```

`verify` runs typecheck, lint, unit tests and the production build. Browser acceptance tests need Chromium:

```bash
npx playwright install chromium
npm run test:e2e
```

## Guidelines

- Keep the app local-first: no backend, accounts, tracking, external fonts or runtime assets.
- Keep strict TypeScript types and the existing pure-module structure. Do not weaken the independent validator.
- Add or update Vitest tests for logic changes and Playwright tests for user-visible flows.
- Update both `en-GB` and `zh-Hans` entries in `src/i18n.ts` together. The parity tests will catch missing keys.
- Use British English for user-facing copy in `en-GB`.
- Do not include real pupil data in fixtures, tests, screenshots or issues.
- Keep pull requests focused and describe what changed and how it was checked.

## Commit messages

Short imperative messages are preferred, for example `fix: keep mandatory checks after swap`.

## Licence

By contributing, you agree that your contributions are licensed under the MIT Licence.
