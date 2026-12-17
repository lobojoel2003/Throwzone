# Contributing to Throwzone

Thank you for helping make disc golf courses safer to build. Bug reports, data-source ideas,
safety-model improvements and code are all welcome.

## Getting set up

You need Node.js 22 or newer.

```bash
npm ci
```

```bash
npm run dev
```

The repository is an npm workspace with two packages:

- `packages/geometry` (MIT): all geometry and conflict rules. No DOM, no network access.
- `apps/web` (AGPL-3.0): the MapLibre app, data loaders, reports and tee signs.

In development the web app imports the library's TypeScript source directly, so changes show
up immediately.

## Before you open a pull request

```bash
npm run check
```

That runs formatting, linting, type checks and both unit test suites, the same steps CI runs
first. If you changed the web app, also build and run the end-to-end tests:

```bash
npm run build && npm run test:e2e
```

Then:

- Add tests for new behaviour. The geometry library keeps at least 90 % line coverage, and the
  web app's unit-tested modules at least 85 %.
- Add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md).
- If you change a safety rule or a profile value, update [docs/safety-model.md](docs/safety-model.md)
  and say in the pull request what evidence supports the change.
- If the UI changes visibly, regenerate the README images with `npm run docs:images`.

## Conventions

- TypeScript strict mode, ES modules, Prettier formatting and ESLint rules as configured.
- Distances are in metres internally. Convert only for display, with `formatDistance` and its
  related helpers.
- Coordinates are `[longitude, latitude]` everywhere.
- Keep conflict messages plain and specific: say what was hit, where, and what to do about it.

## Releasing (maintainers)

1. Run `npm run version:set -- X.Y.Z`. This sets every `package.json`, the web app's dependency
   on the library, the library's `VERSION` constant and the lockfile.
2. Move the **Unreleased** notes in `CHANGELOG.md` under `## [X.Y.Z] - YYYY-MM-DD` and update
   the comparison links at the bottom.
3. Commit, then create an annotated tag `vX.Y.Z` and push it with `--follow-tags`.
4. The **Release** workflow checks that the tag and versions agree, runs every test, builds,
   and attaches `throwzone-web-X.Y.Z.zip`, `throwzone-geometry-X.Y.Z.tgz` and `SHA256SUMS.txt`
   to a GitHub release. The release notes come from the changelog, plus the build number and
   commit. If an `NPM_TOKEN` secret is set, it also publishes `@throwzone/geometry` to npm with
   provenance.

To publish, or republish, a tag that already exists, run the **Release** workflow from the
Actions tab and enter the tag name. It uploads the assets again and refreshes the notes.

Pre-release tags such as `v1.1.0-beta.1` become GitHub pre-releases and use the npm `next`
dist-tag.
