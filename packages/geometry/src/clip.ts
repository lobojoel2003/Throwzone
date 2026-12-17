import polygonClipping from 'polygon-clipping';
import type { MultiPolygonRings, PolygonRings, Ring } from './shapes.js';
import { cross, distance, dot, lerp, sub, type Vec2 } from './vec.js';

const EPSILON = 1e-9;

/** Even-odd ray cast. Works for open or closed rings. */
export function pointInRing(point: Vec2, ring: readonly Vec2[]): boolean {
  let inside = false;
  const [x, y] = point;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInPolygon(point: Vec2, polygon: PolygonRings): boolean {
  const [outer, ...holes] = polygon;
  if (!outer || !pointInRing(point, outer)) return false;
  return !holes.some((hole) => pointInRing(point, hole));
}

export function pointInMultiPolygon(point: Vec2, multiPolygon: MultiPolygonRings): boolean {
  return multiPolygon.some((polygon) => pointInPolygon(point, polygon));
}

export interface SegmentHit {
  point: Vec2;
  /** Position along the first segment, 0-1. */
  t: number;
  /** Position along the second segment, 0-1. */
  u: number;
}

/** Where segment `a-b` meets segment `c-d`, or `null`. Parallel segments never meet. */
export function segmentIntersection(a: Vec2, b: Vec2, c: Vec2, d: Vec2): SegmentHit | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const denominator = cross(r, s);
  if (Math.abs(denominator) < EPSILON) return null;
  const ac = sub(c, a);
  const t = cross(ac, s) / denominator;
  const u = cross(ac, r) / denominator;
  if (t < -EPSILON || t > 1 + EPSILON || u < -EPSILON || u > 1 + EPSILON) return null;
  const clamped = Math.min(1, Math.max(0, t));
  return { point: lerp(a, b, clamped), t: clamped, u: Math.min(1, Math.max(0, u)) };
}

export interface SegmentProjection {
  distance: number;
  /** Position of the closest point along the segment, 0-1. */
  t: number;
  point: Vec2;
}

export function pointToSegment(point: Vec2, a: Vec2, b: Vec2): SegmentProjection {
  const ab = sub(b, a);
  const lengthSquared = dot(ab, ab);
  const t =
    lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, dot(sub(point, a), ab) / lengthSquared));
  const closest = lerp(a, b, t);
  return { distance: distance(point, closest), t, point: closest };
}

/** Every edge of every ring of a multipolygon, as `[start, end]` pairs. */
export function edgesOf(multiPolygon: MultiPolygonRings): [Vec2, Vec2][] {
  const edges: [Vec2, Vec2][] = [];
  for (const polygon of multiPolygon) {
    for (const ring of polygon) {
      for (let i = 0; i + 1 < ring.length; i++) edges.push([ring[i]!, ring[i + 1]!]);
    }
  }
  return edges;
}

function segmentsOfLines(lines: readonly (readonly Vec2[])[]): [Vec2, Vec2][] {
  const segments: [Vec2, Vec2][] = [];
  for (const line of lines) {
    for (let i = 0; i + 1 < line.length; i++) segments.push([line[i]!, line[i + 1]!]);
  }
  return segments;
}

/**
 * The parts of a polyline that lie inside a multipolygon. Pieces that touch are
 * joined, so a path running straight through a cone comes back as one line.
 */
export function clipLine(line: readonly Vec2[], multiPolygon: MultiPolygonRings): Vec2[][] {
  const edges = edgesOf(multiPolygon);
  const pieces: Vec2[][] = [];
  let current: Vec2[] | null = null;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    const cuts = [0, 1];
    for (const [c, d] of edges) {
      const hit = segmentIntersection(a, b, c, d);
      if (hit) cuts.push(hit.t);
    }
    cuts.sort((x, y) => x - y);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const t0 = cuts[k]!;
      const t1 = cuts[k + 1]!;
      if (t1 - t0 < EPSILON) continue;
      const inside = pointInMultiPolygon(lerp(a, b, (t0 + t1) / 2), multiPolygon);
      if (!inside) {
        current = null;
        continue;
      }
      const start = lerp(a, b, t0);
      const end = lerp(a, b, t1);
      const last: Vec2 | undefined = current?.[current.length - 1];
      if (current && last && distance(last, start) < 1e-6) {
        current.push(end);
      } else {
        current = [start, end];
        pieces.push(current);
      }
    }
  }
  return pieces;
}

/** True when any segment of `lines` touches or enters the multipolygon. */
export function linesIntersectMultiPolygon(
  lines: readonly (readonly Vec2[])[],
  multiPolygon: MultiPolygonRings,
): boolean {
  for (const line of lines) {
    if (line.some((point) => pointInMultiPolygon(point, multiPolygon))) return true;
  }
  const edges = edgesOf(multiPolygon);
  for (const [a, b] of segmentsOfLines(lines)) {
    for (const [c, d] of edges) if (segmentIntersection(a, b, c, d)) return true;
  }
  return false;
}

/** True when two multipolygons share any area or boundary. */
export function multiPolygonsIntersect(a: MultiPolygonRings, b: MultiPolygonRings): boolean {
  for (const polygon of a) {
    for (const point of polygon[0] ?? []) if (pointInMultiPolygon(point, b)) return true;
  }
  for (const polygon of b) {
    for (const point of polygon[0] ?? []) if (pointInMultiPolygon(point, a)) return true;
  }
  const edgesB = edgesOf(b);
  for (const [p, q] of edgesOf(a)) {
    for (const [r, s] of edgesB) if (segmentIntersection(p, q, r, s)) return true;
  }
  return false;
}

/** Shortest distance between two sets of segments; 0 if they touch. */
export function segmentSetDistance(a: [Vec2, Vec2][], b: [Vec2, Vec2][]): number {
  let best = Infinity;
  for (const [p, q] of a) {
    for (const [r, s] of b) {
      if (segmentIntersection(p, q, r, s)) return 0;
      best = Math.min(
        best,
        pointToSegment(p, r, s).distance,
        pointToSegment(q, r, s).distance,
        pointToSegment(r, p, q).distance,
        pointToSegment(s, p, q).distance,
      );
    }
  }
  return best;
}

/** Shortest distance from polylines to a multipolygon; 0 when they touch or overlap. */
export function linesToMultiPolygonDistance(
  lines: readonly (readonly Vec2[])[],
  multiPolygon: MultiPolygonRings,
): number {
  if (linesIntersectMultiPolygon(lines, multiPolygon)) return 0;
  const segments = segmentsOfLines(lines);
  // A lone point is a zero-length segment.
  for (const line of lines) if (line.length === 1) segments.push([line[0]!, line[0]!]);
  return segmentSetDistance(segments, edgesOf(multiPolygon));
}

function normalizeGeom(multiPolygon: MultiPolygonRings): MultiPolygonRings {
  return multiPolygon.filter((polygon) => (polygon[0]?.length ?? 0) >= 4);
}

/** Union of planar polygons. Falls back to the unmerged parts if the clipper fails. */
export function unionAll(parts: readonly (PolygonRings | Ring)[]): MultiPolygonRings {
  const polygons: PolygonRings[] = parts
    .map((part) => (isRing(part) ? [part] : part))
    .filter((polygon) => (polygon[0]?.length ?? 0) >= 4);
  if (polygons.length === 0) return [];
  try {
    const [first, ...rest] = polygons;
    return normalizeGeom(polygonClipping.union(first!, ...rest) as MultiPolygonRings);
  } catch {
    return polygons;
  }
}

/** Intersection of two planar multipolygons; empty if they do not overlap. */
export function intersectMultiPolygons(
  a: MultiPolygonRings,
  b: MultiPolygonRings,
): MultiPolygonRings {
  const left = normalizeGeom(a);
  const right = normalizeGeom(b);
  if (left.length === 0 || right.length === 0) return [];
  try {
    return normalizeGeom(polygonClipping.intersection(left, right) as MultiPolygonRings);
  } catch {
    return [];
  }
}

function isRing(part: PolygonRings | Ring): part is Ring {
  const first = part[0];
  return Array.isArray(first) && typeof first[0] === 'number';
}
