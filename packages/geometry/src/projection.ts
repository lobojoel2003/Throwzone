import type { LngLat } from './types.js';
import type { Vec2 } from './vec.js';

/** Mean Earth radius (IUGG), in metres. */
export const EARTH_RADIUS_METERS = 6_371_008.8;
const DEG = Math.PI / 180;

/**
 * A local planar frame centred on a course. `forward` turns longitude/latitude into
 * metres east and north of the origin; `inverse` turns them back.
 *
 * Throwzone uses an equirectangular projection scaled at the origin's latitude. Over
 * the couple of kilometres a course spans, its distance error is well under 0.1 %.
 */
export interface LocalProjection {
  readonly origin: LngLat;
  forward(position: LngLat | readonly number[]): Vec2;
  inverse(point: Vec2): LngLat;
}

function wrapDegrees(delta: number): number {
  if (delta > 180) return delta - 360;
  if (delta < -180) return delta + 360;
  return delta;
}

export function createProjection(origin: LngLat): LocalProjection {
  const [lng0, lat0] = origin;
  if (!Number.isFinite(lng0) || !Number.isFinite(lat0)) {
    throw new RangeError('Projection origin must be a finite [lng, lat] pair');
  }
  const metersPerDegreeLat = EARTH_RADIUS_METERS * DEG;
  const metersPerDegreeLng = metersPerDegreeLat * Math.cos(lat0 * DEG);
  return {
    origin: [lng0, lat0],
    forward(position) {
      const lng = position[0] ?? 0;
      const lat = position[1] ?? 0;
      return [wrapDegrees(lng - lng0) * metersPerDegreeLng, (lat - lat0) * metersPerDegreeLat];
    },
    inverse([x, y]) {
      return [wrapDegrees(lng0 + x / metersPerDegreeLng), lat0 + y / metersPerDegreeLat];
    },
  };
}

/** A projection centred on the middle of the bounding box of the given positions. */
export function projectionFor(positions: readonly LngLat[]): LocalProjection {
  if (positions.length === 0) return createProjection([0, 0]);
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of positions) {
    minLng = Math.min(minLng, lng);
    maxLng = Math.max(maxLng, lng);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
  return createProjection([(minLng + maxLng) / 2, (minLat + maxLat) / 2]);
}

/** Great-circle distance between two positions, in metres. */
export function haversineDistance(a: LngLat, b: LngLat): number {
  const dLat = (b[1] - a[1]) * DEG;
  const dLng = (b[0] - a[0]) * DEG;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * DEG) * Math.cos(b[1] * DEG) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial compass bearing from `a` to `b`, in degrees clockwise from north (0-360). */
export function compassBearing(a: LngLat, b: LngLat): number {
  const phi1 = a[1] * DEG;
  const phi2 = b[1] * DEG;
  const dLng = (b[0] - a[0]) * DEG;
  const y = Math.sin(dLng) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLng);
  return (Math.atan2(y, x) / DEG + 360) % 360;
}

/** The position `distanceMeters` from `origin` along compass `bearingDeg`. */
export function destination(origin: LngLat, bearingDeg: number, distanceMeters: number): LngLat {
  const delta = distanceMeters / EARTH_RADIUS_METERS;
  const theta = bearingDeg * DEG;
  const phi1 = origin[1] * DEG;
  const lambda1 = origin[0] * DEG;
  const phi2 = Math.asin(
    Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta),
  );
  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(delta) * Math.cos(phi1),
      Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2),
    );
  return [wrapDegrees(lambda2 / DEG), phi2 / DEG];
}
