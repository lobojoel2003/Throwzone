# Changelog

All notable changes to Throwzone are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). Every build also carries a build
number and commit, shown as `1.0.0+build.42` in the app, the safety report and `build.json`.

## [Unreleased]

### Changed

- `@throwzone/geometry` 1.0.0 is on npm: `npm install @throwzone/geometry`.
- The release workflow publishes `@throwzone/geometry` to npm with an access token or with npm
  trusted publishing. It skips versions that are already on npm, and a manual run can publish
  to npm only or to GitHub only.
- Manual CI runs on `main` now deploy to GitHub Pages too.

## [1.0.0] - 2026-12-17

The first release: draw a disc golf course on a map and check every hole for conflicts before
any tee pad is poured.

### Added

- **`@throwzone/geometry` (MIT)**: a dependency-light TypeScript library that builds a safety
  envelope for each hole (errant-throw cones, landing zones, a putting buffer and a safety
  buffer), splits long fairways and doglegs into throws, extends reach on downhill holes, and
  checks a course against site features and against itself. It reports fairways that cross,
  tees and baskets in another hole's line of fire, shared fairway space, and paths,
  playgrounds, roads, parking, buildings, property lines, sports fields and seating inside each
  envelope, graded critical, warning or notice. Results come back as GeoJSON.
- Three safety profiles (public park, mixed skill, tournament) plus custom assumptions, all
  printed on the report.
- **Web app (AGPL-3.0)** built on MapLibre GL JS:
  - satellite, street and terrain basemaps, optional 3D terrain, place search and locate-me;
  - draw holes tee-to-basket, drag tees, baskets and dogleg points, reorder, reverse and
    rename holes, with undo and redo;
  - load paths, roads, playgrounds, parking, buildings and park boundaries from
    OpenStreetMap, draw your own hazards, import parcel lines as GeoJSON, and ignore
    features that do not apply;
  - ground elevation for every tee and basket from public terrain tiles, with "plays like"
    distances;
  - envelopes coloured by status, conflicts that light up on the map, and a conflict list
    with suggested fixes;
  - a one-page printable safety report for park boards, with an appendix when needed;
  - printable 12 × 18 inch tee signs with a hole map turned to the line of play and
    plain-language cautions drawn from each hole's conflicts;
  - GeoJSON export and re-import of the whole layout; autosave in the browser.
- Demo course, unit tests for both packages, Playwright end-to-end tests, CI on Node 22 and
  24, CodeQL, GitHub Pages deployment, and a tag-driven release workflow with build numbers
  and checksums.

[Unreleased]: https://github.com/lobojoel2003/Throwzone/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/lobojoel2003/Throwzone/releases/tag/v1.0.0
