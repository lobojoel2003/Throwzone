import { createProjection } from '../src/projection.js';
import type { Hole, LngLat, SiteFeature, FeatureCategory, Geometry } from '../src/types.js';

/** A fixed origin for tests: a park-sized patch of central Texas. */
export const ORIGIN: LngLat = [-96.35, 30.65];
const frame = createProjection(ORIGIN);

/** Longitude/latitude of a point `east` and `north` metres from the test origin. */
export const at = (east: number, north: number): LngLat => frame.inverse([east, north]);

export function hole(
  number: number,
  tee: [number, number],
  basket: [number, number],
  extra: Partial<Hole> = {},
): Hole {
  return { id: `h${number}`, number, tee: at(...tee), basket: at(...basket), ...extra };
}

export function line(
  id: string,
  category: FeatureCategory,
  points: [number, number][],
  name?: string,
): SiteFeature {
  return {
    id,
    category,
    ...(name ? { name } : {}),
    geometry: { type: 'LineString', coordinates: points.map(([e, n]) => at(e, n)) },
  };
}

export function box(
  id: string,
  category: FeatureCategory,
  [x0, y0]: [number, number],
  [x1, y1]: [number, number],
): SiteFeature {
  const ring = [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1), at(x0, y0)];
  return { id, category, geometry: { type: 'Polygon', coordinates: [ring] } };
}

export function point(id: string, category: FeatureCategory, p: [number, number]): SiteFeature {
  const geometry: Geometry = { type: 'Point', coordinates: at(...p) };
  return { id, category, geometry };
}
