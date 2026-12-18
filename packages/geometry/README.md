# @throwzone/geometry

Fairway envelopes, errant-throw cones and conflict checks for disc golf course layouts. This is
the engine behind [Throwzone](https://github.com/lobojoel2003/Throwzone), released under the
MIT licence so any tool can use it.

- Builds a safety envelope for each hole: errant-throw cones, landing zones, a putting buffer
  and a safety buffer. Long fairways and doglegs are split into throws, and downhill holes reach
  further.
- Checks a course against site features (paths, roads, playgrounds, parking, buildings,
  property lines, sports areas, seating) and against itself (crossing fairways, exposed tees
  and baskets, shared landing space).
- Returns conflicts graded `critical`, `warning` or `notice`, with the lit-up geometry as
  GeoJSON, distances along the fairway, and a suggested fix.
- Takes GeoJSON in and gives GeoJSON out, in `[longitude, latitude]`. It works in browsers,
  Node.js 20+ and workers. Its one dependency is
  [`polygon-clipping`](https://github.com/mfogel/polygon-clipping).

## Install

```bash
npm install @throwzone/geometry
```

The package is ESM-only and ships TypeScript types. Each version is published from GitHub
Actions with [npm provenance](https://docs.npmjs.com/generating-provenance-statements). Every
[GitHub release](https://github.com/lobojoel2003/Throwzone/releases) also attaches the same
package as a tarball:

```bash
npm install https://github.com/lobojoel2003/Throwzone/releases/download/v1.0.0/throwzone-geometry-1.0.0.tgz
```

## Example

```ts
import {
  analyzeCourse,
  analysisToGeoJSON,
  describeConflict,
  PARK_PROFILE,
  type Hole,
  type SiteFeature,
} from '@throwzone/geometry';

const holes: Hole[] = [
  { id: 'h1', number: 1, par: 3, tee: [-92.1012, 46.8095], basket: [-92.0999, 46.8101] },
  {
    id: 'h2',
    number: 2,
    tee: [-92.0995, 46.8104],
    basket: [-92.1001, 46.8118],
    waypoints: [[-92.0989, 46.8111]], // a dogleg
    teeElevation: 342, // metres, optional
    basketElevation: 331,
  },
];

const features: SiteFeature[] = [
  {
    id: 'osm/way/1',
    category: 'playground',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [-92.0993, 46.8098],
          [-92.0989, 46.8098],
          [-92.0989, 46.8101],
          [-92.0993, 46.8098],
        ],
      ],
    },
  },
];

const analysis = analyzeCourse({ holes, features }, { profile: PARK_PROFILE });

analysis.status; // 'unsafe' | 'review' | 'clear'
analysis.counts; // { critical, warning, notice }
for (const c of analysis.conflicts) console.log(c.severity, describeConflict(c, 'imperial'));

// One FeatureCollection with every zone, fairway line, tee, basket and conflict.
const geojson = analysisToGeoJSON(analysis);
```

## API

### Analysis

| Export                                            | Description                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `analyzeCourse({ holes, features }, options?)`    | Builds every hole's envelope and checks the course. Returns `CourseAnalysis`: `holes` (envelope, GeoJSON geometry, length, "plays like" length, elevation change, bearing, counts, status), `conflicts` sorted worst first, `counts`, `status` and `totalLengthMeters`. Options: `profile`, `origin` and `minOverlapMeters2` (default 25). |
| `buildHoleEnvelope(hole, projection, profile?)`   | The planar envelope of one hole: `throws`, `landing`, `spread`, `envelope`, `clearance`, `teeArea`, `basketZone` and `centerline`, in metres.                                                                                                                                                                                              |
| `analysisToGeoJSON(analysis)`                     | Flattens an analysis into a FeatureCollection; each feature has a `layer` property.                                                                                                                                                                                                                                                        |
| `describeConflict(conflict, units?)`              | One sentence with distances in `'metric'` or `'imperial'`.                                                                                                                                                                                                                                                                                 |
| `statusFromCounts(counts)`, `statusLabel(status)` | `unsafe` if any conflict is critical, `review` if any is a warning, otherwise `clear`.                                                                                                                                                                                                                                                     |

### Profiles and grading

| Export                                                                                           | Description                                                                                                                      |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `PARK_PROFILE` (default), `STANDARD_PROFILE`, `TOURNAMENT_PROFILE`, `PROFILES`, `getProfile(id)` | Preset assumptions. See the [safety model](../../docs/safety-model.md).                                                          |
| `validateProfile(profile)`                                                                       | Lists the problems with a custom profile.                                                                                        |
| `CATEGORY_INFO`, `FEATURE_CATEGORIES`                                                            | Label, singular noun, risk weight (1–3) and suggested fix for each feature category.                                             |
| `featureSeverity(category, zone)`                                                                | Category weight × zone weight (landing 3, cone 2, buffer 1): 6 or more is critical, 3 or more a warning, anything less a notice. |

### Geometry helpers

| Export                                                                                            | Description                                                                          |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `createProjection(origin)`, `projectionFor(positions)`                                            | Local equirectangular frame in metres. Error is under 0.1 % across a course.         |
| `haversineDistance`, `compassBearing`, `destination`                                              | Great-circle helpers on `[lng, lat]`.                                                |
| `cone`, `ellipse`, `circle`, `offsetConvex`                                                       | Planar shape builders. `offsetConvex` is an exact Minkowski buffer of a convex ring. |
| `clipLine`, `unionAll`, `intersectMultiPolygons`, `pointInMultiPolygon`, `segmentIntersection`, … | Clipping and predicates used by the checks.                                          |
| `toLocalShape`, `fromLocalMultiPolygon`, …                                                        | Convert between GeoJSON and the planar frame.                                        |
| `formatDistance`, `formatArea`, `formatElevation`, `metersToFeet`, `feetToMeters`                 | Unit formatting.                                                                     |
| `VERSION`                                                                                         | The library version.                                                                 |

## Coordinates and accuracy

Inputs and outputs use GeoJSON order, `[longitude, latitude]` in WGS84. Internally a course is
projected to a local plane centred on its holes. Output coordinates are rounded to 7 decimal
places, about a centimetre.

## Licence

MIT © The Throwzone authors. See [LICENSE](LICENSE).
