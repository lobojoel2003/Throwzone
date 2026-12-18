<p align="center">
  <img src="docs/images/banner.svg" alt="Throwzone: safety checks for disc golf course layouts" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/lobojoel2003/Throwzone/actions/workflows/ci.yml"><img src="https://github.com/lobojoel2003/Throwzone/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/lobojoel2003/Throwzone/actions/workflows/codeql.yml"><img src="https://github.com/lobojoel2003/Throwzone/actions/workflows/codeql.yml/badge.svg?branch=main" alt="CodeQL" /></a>
  <a href="https://github.com/lobojoel2003/Throwzone/releases/latest"><img src="https://img.shields.io/github/v/release/lobojoel2003/Throwzone?sort=semver&label=release" alt="Latest release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/web%20app-AGPL--3.0-blue" alt="Web app licence: AGPL-3.0" /></a>
  <a href="packages/geometry/LICENSE"><img src="https://img.shields.io/badge/geometry%20library-MIT-green" alt="Geometry library licence: MIT" /></a>
  <a href="https://www.npmjs.com/package/@throwzone/geometry"><img src="https://img.shields.io/npm/v/@throwzone/geometry?label=%40throwzone%2Fgeometry" alt="@throwzone/geometry on npm" /></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A522-339933" alt="Node 22 or newer" />
</p>

<p align="center">
  <b><a href="https://lobojoel2003.github.io/Throwzone/">Open the app</a></b> ·
  <a href="https://lobojoel2003.github.io/Throwzone/?demo">Try the demo course</a> ·
  <a href="https://github.com/lobojoel2003/Throwzone/releases/latest">Download a release</a> ·
  <a href="docs/safety-model.md">How the checks work</a> ·
  <a href="packages/geometry/README.md">Geometry library</a>
</p>

Throwzone lets a disc golf course designer draw a course on a map and see each hole's landing
zone and errant-throw spread against everything nearby: footpaths, playgrounds, roads, parking
lots, homes, property lines and the other fairways. It does this before any tee pad is poured.
Conflicts light up on the map. A park board gets a one-page safety report, and the finished
layout exports to GeoJSON and printable tee signs.

![Throwzone showing a nine-hole demo course: envelopes coloured by status, conflicts lit up and the hole list with counts](docs/images/app.png)

## Why

Disc golf courses are cheap to put into parks, so volunteers often lay them out next to paths,
playgrounds and homes. The PDGA's design guidance says fairways should not cross, or sit too
close to, streets, paths, playgrounds or other fairways, but it gives no distances
([PDGA](https://www.pdga.com/node/269561)).

- There are 17,287 courses worldwide. About three new ones opened each day in 2025, and players
  logged 21.2 million rounds
  ([UDisc](https://udisc.com/images/growth-report-fact-sheet-2026.pdf)).
- A woman blinded in one eye by a disc in a Manhattan Beach, California, park settled for
  $3 million, and the city closed the course
  ([Insurance Journal](https://amp.insurancejournal.com/magazines/mag-features/2015/11/02/386436.htm)).
- In February 2024 Bryan, Texas, removed 12 newly added holes after resident complaints and an
  injury claim, admitting it had not reviewed the property first
  ([City of Bryan](https://www.bryantx.gov/news/posts/statement-about-the-park-hudson-disc-golf-course/)).

UDisc maps courses once they exist, and designers sketch new ones in general map tools. Nothing
we found checks a _planned_ layout for conflicts. Throwzone fills that gap, and it states its
distance assumptions openly so a park board can see what was checked.

## What it does

- **Draws each hole's envelope.** Place a tee and a basket, and add dogleg points if needed.
  Throwzone draws the errant-throw cone, the landing zone, the putting buffer and a safety
  buffer, sized to the hole. Long fairways are split into throws, and downhill holes reach
  further.
- **Checks the site.** It loads paths, roads, playgrounds, schools, parking, buildings, sports
  fields, benches and park boundaries from OpenStreetMap. You can draw what the map is missing
  or import parcel lines as GeoJSON. Anything inside an envelope lights up and is graded
  **critical**, **warning** or **notice**.
- **Checks holes against each other.** It flags fairways that cross, tees and baskets inside
  another hole's line of fire, and holes that share landing space.
- **Shows the terrain.** Ground elevation for every tee and basket comes from public terrain
  tiles, with "plays like" distances, a hillshaded terrain basemap and an optional 3D view.
- **Suggests fixes.** Every conflict comes with a plain-language fix. Features that do not apply,
  such as a path closed last year, can be ignored with one click and restored later.
- **Produces documents.** It prints a one-page safety report for park boards, 12 × 18 inch tee
  signs with cautions drawn from each hole's conflicts, and a GeoJSON export that reopens in
  Throwzone or any GIS.
- **Keeps the work safe.** It saves automatically in the browser, with undo and redo, keyboard
  shortcuts, place search, metric or imperial units, and three safety profiles plus custom
  assumptions.

![Hole 3 selected: its conflicts listed with fixes, and the crossing fairway lit up on the terrain basemap](docs/images/hole-detail.png)

## How the checks work

<img src="docs/images/envelope-model.svg" alt="Diagram of one hole's envelope: an 18-degree errant-throw cone from the tee, a landing zone and putting buffer around the basket, 25 percent overshoot past the basket, and a 15 metre safety buffer. A trail through the landing zone is lit up as critical; a bench in the buffer is a notice." width="100%" />

Each hole's envelope has three nested zones. A conflict's severity depends on what was hit and
which zone it is in:

| Feature                    | Landing zone | Errant-throw cone | Safety buffer |
| -------------------------- | ------------ | ----------------- | ------------- |
| Playgrounds & schools      | critical     | critical          | warning       |
| Roads                      | critical     | critical          | warning       |
| Paths & trails             | critical     | warning           | notice        |
| Parking                    | critical     | warning           | notice        |
| Buildings & homes          | critical     | warning           | notice        |
| Property lines             | critical     | warning           | notice        |
| Sports fields & courts     | warning      | warning           | notice        |
| Benches, picnic & shelters | warning      | notice            | notice        |

The hole-to-hole checks work the same way. Crossing fairways are always critical. A tee inside
another hole's cone is critical, and one at the edge of the cone is a warning. A basket inside
another hole's landing zone is critical.

The PDGA gives no distances, so every assumption is a **profile** you can see and change. The
values are printed on every report:

| Profile               | Spread | Overshoot           | Longest throw | Putting buffer | Safety buffer |
| --------------------- | ------ | ------------------- | ------------- | -------------- | ------------- |
| Public park (default) | ±18°   | 25 %, at least 20 m | 120 m         | 10 m           | 15 m          |
| Mixed skill           | ±15°   | 20 %, at least 15 m | 140 m         | 8 m            | 10 m          |
| Tournament            | ±12°   | 15 %, at least 12 m | 160 m         | 6 m            | 8 m           |

[docs/safety-model.md](docs/safety-model.md) explains the geometry, every rule and the model's
limits.

## Reports and tee signs

<table>
  <tr>
    <td width="42%"><img src="docs/images/report.png" alt="One-page safety report: course plan, hole table, the worst conflicts with fixes, assumptions and a sign-off block" /></td>
    <td><img src="docs/images/tee-signs.png" alt="Three tee signs with hole number, par, distance in feet and metres, elevation, a hole map turned to the line of play, and cautions" /></td>
  </tr>
  <tr>
    <td><b>Safety report.</b> One Letter page for the park board: status, course plan, hole table, the worst conflicts with fixes, the assumptions and a sign-off block. Any further conflicts go on an appendix page.</td>
    <td><b>Tee signs.</b> 12 × 18 inch, one per hole, as print or SVG. The hole map is turned so the throw goes up the sign, and the cautions are written for players: “Walkers and cyclists: the path crosses the fairway 93 ft out.”</td>
  </tr>
</table>

## Quick start

### Use it online

Open **https://lobojoel2003.github.io/Throwzone/**. Search for your park and press **Add hole**
(or <kbd>H</kbd>). Click the tee, then the basket. Open the **Site** tab and load the
OpenStreetMap features for the area. Your work stays in your browser; use **Export layout** to
keep a copy or share it.

To explore first, open the [demo course](https://lobojoel2003.github.io/Throwzone/?demo). It is
a hypothetical layout in a fictional park, with features generated by
[`scripts/generate-demo.mjs`](scripts/generate-demo.mjs). The demo's features do not match the
satellite imagery, so it opens best on the **Terrain** basemap.

### Run it locally

Requires Node.js 22 or newer.

```bash
git clone https://github.com/lobojoel2003/Throwzone.git
```

```bash
cd Throwzone && npm ci
```

```bash
npm run dev
```

Then open http://localhost:5173.

### Host a release yourself

Each [release](https://github.com/lobojoel2003/Throwzone/releases) includes
`throwzone-web-<version>.zip`, a static build with relative paths. Unzip it onto any web server
or path, such as `https://example.org/parks/throwzone/`. No server code is needed. Check the
download against `SHA256SUMS.txt`.

The map services are set at build time with these environment variables:

| Variable                     | Default                                   | Purpose                                     |
| ---------------------------- | ----------------------------------------- | ------------------------------------------- |
| `VITE_SATELLITE_TILES`       | Esri World Imagery                        | Satellite raster tiles (`{z}/{x}/{y}` URL)  |
| `VITE_SATELLITE_ATTRIBUTION` | Esri credit                               | Attribution for your imagery                |
| `VITE_STREET_TILES`          | OpenStreetMap standard tiles              | Street raster tiles                         |
| `VITE_TERRAIN_TILES`         | Mapzen Terrain Tiles on AWS Open Data     | Terrarium-encoded elevation tiles           |
| `VITE_OVERPASS_URL`          | `https://overpass-api.de/api/interpreter` | Overpass API endpoint for site features     |
| `BASE_PATH`                  | `./`                                      | Public base path, if relative URLs won't do |

Heavy use of the public OpenStreetMap tile and Overpass servers is against their usage
policies. A busy deployment should point these at its own or a commercial provider.

## Use the geometry library

The checks live in [`@throwzone/geometry`](packages/geometry/README.md), an MIT-licensed
TypeScript library with one small dependency. It works in browsers, Node.js and workers. It
is published to npm with provenance, so you can check that each version was built from this
repository by GitHub Actions.

```bash
npm install @throwzone/geometry
```

```ts
import { analyzeCourse, describeConflict, STANDARD_PROFILE } from '@throwzone/geometry';

const analysis = analyzeCourse(
  {
    holes: [{ id: 'h1', number: 1, tee: [-92.1012, 46.8095], basket: [-92.0999, 46.8101] }],
    features: [
      {
        id: 'trail',
        category: 'path',
        name: 'Lakeside Trail',
        geometry: {
          type: 'LineString',
          coordinates: [
            [-92.1003, 46.809],
            [-92.0996, 46.811],
          ],
        },
      },
    ],
  },
  { profile: STANDARD_PROFILE },
);

console.log(analysis.status); // 'unsafe'
for (const conflict of analysis.conflicts) console.log(describeConflict(conflict, 'imperial'));
// Path “Lakeside Trail” crosses the landing zone of hole 1, 386 ft from the tee.
```

## Project layout

```
.
├── packages/geometry   @throwzone/geometry (MIT): envelopes, clipping, conflict analysis
├── apps/web            Throwzone web app (AGPL-3.0): MapLibre UI, reports, tee signs
│   ├── src/data        OpenStreetMap, terrain tiles, place search, GeoJSON import/export
│   ├── src/map         basemaps, overlay layers, drawing and dragging
│   ├── src/report      course plan SVG, safety report, tee signs, build info
│   ├── src/state       project model, undo/redo store, persistence
│   └── e2e             Playwright end-to-end tests
├── scripts             versioning, release notes, demo and README image generators
└── docs                safety model and images
```

## Development

| Command                        | What it does                                                           |
| ------------------------------ | ---------------------------------------------------------------------- |
| `npm run dev`                  | Start the app with hot reload                                          |
| `npm run build`                | Build the library (`packages/geometry/dist`) and app (`apps/web/dist`) |
| `npm run check`                | Formatting, lint, typecheck and unit tests: everything CI checks first |
| `npm run test:coverage`        | Unit tests with coverage reports                                       |
| `npm run test:e2e`             | Playwright end-to-end tests against the production build               |
| `npm run docs:images`          | Regenerate the README images from the current build                    |
| `npm run version:set -- 1.1.0` | Set one version across every package, the lockfile and the library     |

See [CONTRIBUTING.md](CONTRIBUTING.md) for conventions and how to propose a change to the safety
model.

## Versions, builds and releases

Throwzone follows [Semantic Versioning](https://semver.org/). All packages share one version,
recorded in [CHANGELOG.md](CHANGELOG.md). Every build also gets a **build number**, the GitHub
Actions run number, and the commit it was built from. Together they read `1.0.0+build.42`
(SemVer build metadata). You can see them in the sidebar footer, in **About**, on every safety
report, and in `build.json` next to the deployed app.

```mermaid
flowchart LR
  PR[Pull request] --> CI
  Push[Push to main] --> CI
  subgraph CI [CI workflow]
    V[Verify on Node 22 and 24<br/>format · lint · types · unit tests] --> B[Build + pack]
    V --> E[Playwright e2e]
  end
  CI -- main only --> P[Deploy to GitHub Pages]
  Tag[Push tag vX.Y.Z] --> R[Release workflow<br/>verify · test · build · e2e]
  R --> GH[GitHub release<br/>web zip · library tgz · SHA256SUMS]
  R -. once npm is set up .-> NPM[npm publish @throwzone/geometry<br/>with provenance]
```

To cut a release:

```bash
npm run version:set -- 1.1.0
```

Move the **Unreleased** notes in `CHANGELOG.md` under `## [1.1.0]`, then commit, tag and push:

```bash
git commit -am "Release v1.1.0" && git tag -a v1.1.0 -m "Throwzone v1.1.0"
```

```bash
git push origin main --follow-tags
```

The release workflow refuses to publish if the tag, the package versions, the library's
`VERSION` constant and the changelog disagree. Once npm publishing is set up (see
[CONTRIBUTING.md](CONTRIBUTING.md#publishing-to-npm)), the same run publishes
`@throwzone/geometry` to npm with provenance.

## Data and attribution

- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, under the
  ODbL, fetched from the [Overpass API](https://overpass-api.de/).
- Elevation: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) by Mapzen, on AWS
  Open Data.
- Satellite imagery © Esri, Maxar, Earthstar Geographics and the GIS User Community.
- Place search: [Nominatim](https://nominatim.org/), run on demand only, as its usage policy
  requires.

## Limits

Throwzone is a screening aid, not an engineering certification. It does not model trees,
shrubs, wind or the shape of a disc's flight. It can only see what is mapped. OpenStreetMap
rarely has property lines, so import them from your county's parcel data. Elevation comes from
tiles with a resolution of a few metres, and the distance assumptions are heuristics you should
tune to your site and players. Walk every hole and confirm the sight lines before you build.

## Contributing and security

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Please report
security problems privately, as described in [SECURITY.md](SECURITY.md).

## Licence

- The web app (`apps/web`) and the repository as a whole: [GNU AGPL-3.0](LICENSE).
- The geometry library (`packages/geometry`): [MIT](packages/geometry/LICENSE), so it can be
  used anywhere, including in closed-source tools.
