import {
  add,
  almostEqual,
  angleOf,
  cross,
  fromAngle,
  normalize,
  perpLeft,
  scale,
  sub,
  type Vec2,
} from './vec.js';

/** A closed ring of planar points: the last point repeats the first. */
export type Ring = Vec2[];
/** A planar polygon: an outer ring followed by any holes. */
export type PolygonRings = Ring[];
/** A planar multipolygon. */
export type MultiPolygonRings = PolygonRings[];

const TAU = Math.PI * 2;

/** Drop consecutive duplicate points and close the ring. */
export function closeRing(points: readonly Vec2[]): Ring {
  const ring: Ring = [];
  for (const point of points) {
    const last = ring[ring.length - 1];
    if (!last || !almostEqual(last, point, 1e-9)) ring.push([point[0], point[1]]);
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first && last && ring.length > 1 && almostEqual(first, last, 1e-9)) ring.pop();
  if (first) ring.push([first[0], first[1]]);
  return ring;
}

/** Signed area of a ring (shoelace formula); positive for counter-clockwise rings. */
export function signedArea(ring: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

export function ensureCounterClockwise(ring: Ring): Ring {
  return signedArea(ring) < 0 ? [...ring].reverse() : ring;
}

/** Area of a planar multipolygon in square metres, with holes subtracted. */
export function multiPolygonArea(multiPolygon: MultiPolygonRings): number {
  let total = 0;
  for (const polygon of multiPolygon) {
    polygon.forEach((ring, index) => {
      const area = Math.abs(signedArea(ring));
      total += index === 0 ? area : -area;
    });
  }
  return total;
}

/** A circle approximated by a regular polygon. */
export function circle(center: Vec2, radius: number, segments = 48): Ring {
  return ellipse(center, radius, radius, 0, segments);
}

/**
 * An ellipse centred on `center` with semi-axis `semiAlong` pointing at `angle`
 * (radians, counter-clockwise from east) and `semiAcross` perpendicular to it.
 */
export function ellipse(
  center: Vec2,
  semiAlong: number,
  semiAcross: number,
  angle: number,
  segments = 48,
): Ring {
  const points: Vec2[] = [];
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  for (let i = 0; i < segments; i++) {
    const t = (i / segments) * TAU;
    const x = semiAlong * Math.cos(t);
    const y = semiAcross * Math.sin(t);
    points.push([center[0] + x * cos - y * sin, center[1] + x * sin + y * cos]);
  }
  return closeRing(points);
}

/**
 * An errant-throw cone. It starts `startHalfWidth` either side of `origin`, opens at
 * `halfAngle` radians either side of `angle`, and ends in an arc `reach` metres down
 * the line of play.
 */
export function cone(
  origin: Vec2,
  angle: number,
  halfAngle: number,
  startHalfWidth: number,
  reach: number,
  arcSegments = 24,
): Ring {
  const half = Math.min(Math.max(halfAngle, (0.5 * Math.PI) / 180), (80 * Math.PI) / 180);
  const width = Math.max(0, startHalfWidth);
  const direction = fromAngle(angle);
  const normal = perpLeft(direction);
  // Move the apex back so the cone edges pass `width` either side of the origin.
  const back = width / Math.tan(half);
  const apex = sub(origin, scale(direction, back));
  const radius = Math.max(reach, 0) + back;
  const points: Vec2[] = [sub(origin, scale(normal, width))];
  for (let i = 0; i <= arcSegments; i++) {
    const a = angle - half + (2 * half * i) / arcSegments;
    points.push(add(apex, scale(fromAngle(a), radius)));
  }
  points.push(add(origin, scale(normal, width)));
  return ensureCounterClockwise(closeRing(points));
}

/**
 * Grow a convex ring outwards by `distance` (its Minkowski sum with a disc), so every
 * point within `distance` of the shape is inside the result.
 */
export function offsetConvex(
  ring: readonly Vec2[],
  distance: number,
  segmentsPerQuarter = 6,
): Ring {
  const closed = ensureCounterClockwise(closeRing(ring));
  const vertices = closed.slice(0, -1);
  if (vertices.length === 0) return [];
  if (vertices.length === 1) return circle(vertices[0]!, distance, segmentsPerQuarter * 4);
  const step = Math.PI / 2 / segmentsPerQuarter;
  const points: Vec2[] = [];
  const n = vertices.length;
  for (let i = 0; i < n; i++) {
    const previous = vertices[(i - 1 + n) % n]!;
    const current = vertices[i]!;
    const next = vertices[(i + 1) % n]!;
    const incoming = normalize(sub(current, previous));
    const outgoing = normalize(sub(next, current));
    // Outward normals of a counter-clockwise ring point to the right of travel.
    const start = angleOf([incoming[1], -incoming[0]]);
    let sweep = angleOf([outgoing[1], -outgoing[0]]) - start;
    while (sweep < 0) sweep += TAU;
    while (sweep >= TAU) sweep -= TAU;
    // A reflex turn would mean a non-convex input; treat it as straight.
    if (cross(incoming, outgoing) < 0) sweep = 0;
    const steps = Math.max(1, Math.ceil(sweep / step));
    for (let k = 0; k <= steps; k++) {
      const a = start + (sweep * k) / steps;
      points.push(add(current, scale(fromAngle(a), distance)));
      if (sweep === 0) break;
    }
  }
  return ensureCounterClockwise(closeRing(points));
}

/** Axis-aligned bounding box `[minX, minY, maxX, maxY]`. */
export type BBox = [number, number, number, number];

export function bboxOfPoints(points: Iterable<readonly number[]>): BBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    const x = p[0]!;
    const y = p[1]!;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}

export function bboxOfMultiPolygon(multiPolygon: MultiPolygonRings): BBox {
  return bboxOfPoints(multiPolygon.flatMap((polygon) => polygon[0] ?? []));
}

export function bboxesIntersect(a: BBox, b: BBox, margin = 0): boolean {
  return (
    a[0] - margin <= b[2] && b[0] - margin <= a[2] && a[1] - margin <= b[3] && b[1] - margin <= a[3]
  );
}
