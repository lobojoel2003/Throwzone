import type { FeatureCategory, Geometry, Position, SiteFeature } from '@throwzone/geometry';

export const DEFAULT_OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

/** `[west, south, east, north]` in degrees. */
export type BBox = [number, number, number, number];

const ROADS = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'service',
  'road',
  'busway',
  'motorway_link',
  'trunk_link',
  'primary_link',
  'secondary_link',
  'tertiary_link',
]);
const PATHS = new Set(['footway', 'path', 'cycleway', 'bridleway', 'pedestrian', 'steps', 'track']);
const SPORT = new Set([
  'pitch',
  'sports_centre',
  'track',
  'stadium',
  'dog_park',
  'swimming_pool',
  'ice_rink',
  'skatepark',
]);
const SEATING_LEISURE = new Set([
  'picnic_table',
  'picnic_site',
  'firepit',
  'bandstand',
  'outdoor_seating',
]);
const SEATING_AMENITY = new Set([
  'bench',
  'shelter',
  'bbq',
  'toilets',
  'drinking_water',
  'fountain',
]);
const CHILDREN = new Set(['kindergarten', 'school', 'childcare']);
const PROPERTY = new Set(['park', 'nature_reserve', 'recreation_ground']);

export type Tags = Record<string, string | undefined>;

/** Decide which category, if any, an OSM object belongs to. */
export function classifyTags(tags: Tags): FeatureCategory | null {
  const { highway, leisure, amenity, building, landuse } = tags;
  if (leisure === 'playground' || (amenity && CHILDREN.has(amenity))) return 'playground';
  if (highway && ROADS.has(highway)) return 'road';
  if (highway && PATHS.has(highway)) return 'path';
  if (amenity === 'parking' || tags.parking === 'surface') return 'parking';
  if (building && building !== 'no') return 'building';
  if (leisure && SPORT.has(leisure)) return 'sport';
  if ((leisure && SEATING_LEISURE.has(leisure)) || (amenity && SEATING_AMENITY.has(amenity))) {
    return 'amenity';
  }
  if ((leisure && PROPERTY.has(leisure)) || landuse === 'recreation_ground') return 'boundary';
  return null;
}

/** Overpass QL for every feature Throwzone checks, inside a bounding box. */
export function buildOverpassQuery([west, south, east, north]: BBox, timeoutSeconds = 25): string {
  const box = `${south.toFixed(6)},${west.toFixed(6)},${north.toFixed(6)},${east.toFixed(6)}`;
  return [
    `[out:json][timeout:${timeoutSeconds}];`,
    '(',
    `  way["highway"](${box});`,
    `  way["building"](${box});`,
    `  way["amenity"~"^(parking|school|kindergarten|childcare|shelter|toilets)$"](${box});`,
    `  way["leisure"~"^(playground|pitch|sports_centre|track|stadium|dog_park|swimming_pool|skatepark|picnic_site|park|nature_reserve)$"](${box});`,
    `  way["landuse"="recreation_ground"](${box});`,
    `  relation["leisure"~"^(park|playground|pitch|nature_reserve)$"](${box});`,
    `  relation["amenity"~"^(parking|school)$"](${box});`,
    `  relation["building"](${box});`,
    `  node["leisure"~"^(playground|picnic_table|firepit|bandstand)$"](${box});`,
    `  node["amenity"~"^(bench|shelter|bbq|toilets|drinking_water|parking)$"](${box});`,
    ');',
    'out geom qt;',
  ].join('\n');
}

interface OverpassPoint {
  lat: number;
  lon: number;
}

interface OverpassMember {
  type: string;
  role?: string;
  geometry?: (OverpassPoint | null)[];
}

export interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Tags;
  geometry?: (OverpassPoint | null)[];
  members?: OverpassMember[];
}

const POLYGONAL: ReadonlySet<FeatureCategory> = new Set([
  'playground',
  'parking',
  'building',
  'sport',
  'amenity',
]);

function toPositions(points: (OverpassPoint | null)[] | undefined): Position[] {
  return (points ?? [])
    .filter((p): p is OverpassPoint => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lon))
    .map((p) => [p.lon, p.lat]);
}

function isClosed(line: Position[]): boolean {
  if (line.length < 4) return false;
  const first = line[0]!;
  const last = line[line.length - 1]!;
  return first[0] === last[0] && first[1] === last[1];
}

const key = (p: Position) => `${p[0]},${p[1]}`;

/** Join way fragments end to end into closed rings. Fragments that never close are dropped. */
export function assembleRings(fragments: Position[][]): Position[][] {
  const pending = fragments.filter((f) => f.length >= 2).map((f) => [...f]);
  const rings: Position[][] = [];
  while (pending.length > 0) {
    let ring = pending.shift()!;
    let extended = true;
    while (!isClosed(ring) && extended) {
      extended = false;
      const end = key(ring[ring.length - 1]!);
      for (let i = 0; i < pending.length; i++) {
        const candidate = pending[i]!;
        if (key(candidate[0]!) === end) {
          ring = [...ring, ...candidate.slice(1)];
        } else if (key(candidate[candidate.length - 1]!) === end) {
          ring = [...ring, ...[...candidate].reverse().slice(1)];
        } else {
          continue;
        }
        pending.splice(i, 1);
        extended = true;
        break;
      }
    }
    if (isClosed(ring)) rings.push(ring);
  }
  return rings;
}

function elementGeometry(element: OverpassElement, category: FeatureCategory): Geometry | null {
  if (element.type === 'node') {
    if (!Number.isFinite(element.lat) || !Number.isFinite(element.lon)) return null;
    return { type: 'Point', coordinates: [element.lon!, element.lat!] };
  }
  if (element.type === 'way') {
    const line = toPositions(element.geometry);
    if (line.length < 2) return null;
    if (POLYGONAL.has(category) && isClosed(line)) return { type: 'Polygon', coordinates: [line] };
    return { type: 'LineString', coordinates: line };
  }
  const members = element.members ?? [];
  const outer = assembleRings(
    members
      .filter((m) => m.type === 'way' && m.role !== 'inner')
      .map((m) => toPositions(m.geometry)),
  );
  if (outer.length === 0) return null;
  if (category === 'boundary') {
    return outer.length === 1
      ? { type: 'LineString', coordinates: outer[0]! }
      : { type: 'MultiLineString', coordinates: outer };
  }
  const inner = assembleRings(
    members
      .filter((m) => m.type === 'way' && m.role === 'inner')
      .map((m) => toPositions(m.geometry)),
  );
  // Each inner ring is attached to the first outer ring; good enough for hit tests.
  return {
    type: 'MultiPolygon',
    coordinates: outer.map((ring, index) => (index === 0 ? [ring, ...inner] : [ring])),
  };
}

/** Turn an Overpass `out geom` response into Throwzone site features. */
export function parseOverpass(response: { elements?: OverpassElement[] }): SiteFeature[] {
  const features: SiteFeature[] = [];
  for (const element of response.elements ?? []) {
    const tags = element.tags ?? {};
    if (['proposed', 'construction', 'abandoned', 'razed'].includes(tags.highway ?? '')) continue;
    const category = classifyTags(tags);
    if (!category) continue;
    // Park outlines matter as property lines, so draw them as lines.
    let geometry = elementGeometry(element, category);
    if (geometry?.type === 'Polygon' && category === 'boundary') {
      geometry = { type: 'LineString', coordinates: geometry.coordinates[0]! };
    }
    if (!geometry) continue;
    const name = tags.name ?? tags.ref;
    features.push({
      id: `osm/${element.type}/${element.id}`,
      category,
      ...(name ? { name } : {}),
      geometry,
      source: 'osm',
    });
  }
  return features;
}

export class OverpassError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'OverpassError';
  }
}

/** Approximate area of a bounding box in square kilometres. */
export function bboxAreaKm2([west, south, east, north]: BBox): number {
  const midLat = ((south + north) / 2) * (Math.PI / 180);
  const width = (east - west) * 111.32 * Math.cos(midLat);
  const height = (north - south) * 110.57;
  return Math.abs(width * height);
}

export const MAX_FETCH_AREA_KM2 = 12;

/** Fetch site features for a bounding box from an Overpass API endpoint. */
export async function fetchSiteFeatures(
  bbox: BBox,
  options: { endpoint?: string; signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<SiteFeature[]> {
  if (bboxAreaKm2(bbox) > MAX_FETCH_AREA_KM2) {
    throw new OverpassError(
      `That area is larger than ${MAX_FETCH_AREA_KM2} km². Zoom in on the course and try again.`,
    );
  }
  const fetcher = options.fetchImpl ?? fetch;
  const response = await fetcher(options.endpoint ?? DEFAULT_OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(buildOverpassQuery(bbox))}`,
    ...(options.signal ? { signal: options.signal } : {}),
  });
  if (!response.ok) {
    const busy = response.status === 429 || response.status === 504;
    throw new OverpassError(
      busy
        ? 'The OpenStreetMap server is busy. Wait a minute and try again.'
        : `OpenStreetMap request failed (HTTP ${response.status}).`,
      response.status,
    );
  }
  return parseOverpass((await response.json()) as { elements?: OverpassElement[] });
}
