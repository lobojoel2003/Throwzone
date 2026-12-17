#!/usr/bin/env node
/**
 * Generate the bundled demo course: a fictional 9-hole layout in a fictional park,
 * written in metre offsets from an origin so it is easy to read and edit.
 *
 * Usage: npm run build -w @throwzone/geometry && node scripts/generate-demo.mjs [--check]
 * --check prints the analysis summary without writing the file.
 */
import { writeFileSync } from 'node:fs';
import { analyzeCourse, createProjection } from '../packages/geometry/dist/index.js';

const ORIGIN = [-92.1, 46.81];
const frame = createProjection(ORIGIN);
const at = ([x, y]) => frame.inverse([x, y]).map((v) => Math.round(v * 1e7) / 1e7);
const ring = (points) => [...points, points[0]].map(at);
const rect = (x0, y0, x1, y1) =>
  ring([
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]);

const features = [];
let next = 1;
const add = (category, name, geometry) =>
  features.push({
    id: `demo/${category}/${next++}`,
    category,
    ...(name ? { name } : {}),
    geometry,
    source: 'osm',
  });
const line = (points) => ({ type: 'LineString', coordinates: points.map(at) });
const polygon = (rings) => ({ type: 'Polygon', coordinates: rings });
const point = (p) => ({ type: 'Point', coordinates: at(p) });

// Park boundary (property line).
add(
  'boundary',
  'Riverbend Park',
  line([
    [-265, -205],
    [250, -212],
    [268, 30],
    [232, 214],
    [-110, 206],
    [-258, 176],
    [-265, -205],
  ]),
);

// Streets around the park.
add(
  'road',
  'Oak Hollow Drive',
  line([
    [-420, -238],
    [0, -241],
    [420, -246],
  ]),
);
add(
  'road',
  'Ridgeview Road',
  line([
    [296, -300],
    [292, 0],
    [276, 320],
  ]),
);
add(
  'road',
  'Maple Court',
  line([
    [-300, 292],
    [0, 300],
    [260, 296],
  ]),
);
add(
  'road',
  'Park entrance',
  line([
    [294, -128],
    [215, -128],
    [205, -118],
  ]),
);

// Sidewalk along Oak Hollow Drive.
add(
  'path',
  'Oak Hollow sidewalk',
  line([
    [-420, -226],
    [0, -229],
    [420, -234],
  ]),
);

// Parking, playground, restrooms and picnic area by the entrance.
add('parking', 'Riverbend Park lot', polygon([rect(120, -175, 212, -96)]));
add('playground', 'Riverbend playground', polygon([rect(52, -168, 100, -124)]));
add('building', 'Restrooms', polygon([rect(128, -84, 150, -68)]));
add('amenity', 'Picnic table', point([30, -108]));
add('amenity', 'Picnic table', point([18, -124]));
add('amenity', 'Picnic table', point([36, -136]));
add('amenity', 'Bench', point([-35, -32]));
add('amenity', 'Bench', point([-196, 70]));

// Sports field in the south-west corner.
add('sport', 'Soccer field', polygon([rect(-246, -186, -150, -122)]));

// Walking trails.
add(
  'path',
  'Riverbend Loop Trail',
  line([
    [205, -118],
    [150, -96],
    [96, -70],
    [10, -48],
    [-92, -28],
    [-168, 0],
    [-214, 62],
    [-206, 122],
    [-150, 158],
    [-60, 168],
  ]),
);
add(
  'path',
  'Creek Path',
  line([
    [-70, -226],
    [-58, -140],
    [-30, -82],
    [10, -48],
  ]),
);

// Homes along the north edge, outside the park.
for (let x = -230; x <= 210; x += 44) {
  add('building', null, polygon([rect(x, 236, x + 16, 252)]));
}
// Homes along the east side of Ridgeview Road.
for (let y = -200; y <= 200; y += 50) {
  add('building', null, polygon([rect(312, y, 328, y + 14)]));
}

// Nine holes. Tee and basket in metres east/north of the origin.
const holes = [
  { name: 'Picnic Grove', par: 3, tee: [-70, -100], basket: [20, -145] },
  { name: 'Soccer Sidelines', par: 3, tee: [-140, -62], basket: [-112, 28] },
  { name: 'Creekside', par: 3, tee: [-88, 50], basket: [10, 96] },
  { name: 'The Bowl', par: 3, tee: [62, 118], basket: [140, 44] },
  { name: 'Ridge Run', par: 4, tee: [176, -8], basket: [160, 120], waypoints: [[204, 66]] },
  { name: 'Backyards', par: 3, tee: [110, 160], basket: [10, 178] },
  { name: 'Crosswind', par: 3, tee: [-20, 60], basket: [-110, 120] },
  { name: 'Twin Oaks', par: 3, tee: [-178, 88], basket: [-208, -10] },
  { name: 'Home Stretch', par: 3, tee: [-58, -20], basket: [56, -30] },
].map((h, i) => ({
  id: `demo-hole-${i + 1}`,
  number: i + 1,
  name: h.name,
  par: h.par,
  tee: at(h.tee),
  basket: at(h.basket),
  waypoints: (h.waypoints ?? []).map(at),
}));

const project = {
  schema: 'throwzone/project@1',
  name: 'Riverbend Park (demo)',
  holes,
  hazards: [],
  osm: {
    features,
    fetchedAt: '2026-12-01T15:00:00.000Z',
    bbox: [...at([-430, -310]), ...at([430, 330])],
  },
  ignoredFeatureIds: [],
  profileId: 'park',
  customProfile: null,
  view: null,
};

const analysis = analyzeCourse({ holes, features });
for (const hole of analysis.holes) {
  const own = analysis.conflicts.filter((c) => hole.conflictIds.includes(c.id));
  console.log(
    `#${hole.hole.number} ${Math.round(hole.lengthMeters)}m ${hole.status.padEnd(6)} ` +
      own.map((c) => `${c.severity[0]}:${c.title}`).join(' | '),
  );
}
console.log(analysis.status, analysis.counts);

if (!process.argv.includes('--check')) {
  const out = new URL('../apps/web/src/data/demo-course.json', import.meta.url);
  writeFileSync(out, `${JSON.stringify(project)}\n`);
  console.log(`Wrote ${out.pathname}`);
}
