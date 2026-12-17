import type { CourseAnalysis } from './conflicts.js';
import type { LocalProjection } from './projection.js';
import { bboxOfPoints, closeRing, type BBox, type MultiPolygonRings } from './shapes.js';
import type { Geometry, MultiPolygonGeometry, Position } from './types.js';
import type { Vec2 } from './vec.js';

/** Coordinates are rounded to 7 decimals: about a centimetre. */
const PRECISION = 1e7;
const round = (value: number) => Math.round(value * PRECISION) / PRECISION;

export function fromLocalPoint(point: Vec2, projection: LocalProjection): [number, number] {
  const [lng, lat] = projection.inverse(point);
  return [round(lng), round(lat)];
}

export function fromLocalLine(line: readonly Vec2[], projection: LocalProjection) {
  return line.map((point) => fromLocalPoint(point, projection));
}

export function fromLocalMultiPolygon(
  multiPolygon: MultiPolygonRings,
  projection: LocalProjection,
): MultiPolygonGeometry {
  return {
    type: 'MultiPolygon',
    coordinates: multiPolygon.map((polygon) =>
      polygon.map((ring) => fromLocalLine(ring, projection)),
    ),
  };
}

/** A feature geometry in the course's planar frame, ready for intersection tests. */
export interface LocalShape {
  kind: 'point' | 'line' | 'polygon';
  /** Points, for point features. */
  points: Vec2[];
  /** Polylines, for line features; every ring, for polygon features. */
  lines: Vec2[][];
  /** Polygons, for polygon features. */
  polygons: MultiPolygonRings;
  bbox: BBox;
}

function isPosition(value: unknown): value is Position {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1])
  );
}

/** Convert a GeoJSON geometry to the planar frame. Returns `null` for empty or invalid input. */
export function toLocalShape(geometry: Geometry, projection: LocalProjection): LocalShape | null {
  const toLine = (coordinates: readonly Position[]) =>
    coordinates.filter(isPosition).map((p) => projection.forward(p));
  const toPolygon = (rings: readonly Position[][]) =>
    rings.map((ring) => closeRing(toLine(ring))).filter((ring) => ring.length >= 4);

  let shape: Omit<LocalShape, 'bbox'>;
  switch (geometry?.type) {
    case 'Point':
      shape = { kind: 'point', points: toLine([geometry.coordinates]), lines: [], polygons: [] };
      break;
    case 'MultiPoint':
      shape = { kind: 'point', points: toLine(geometry.coordinates), lines: [], polygons: [] };
      break;
    case 'LineString':
      shape = { kind: 'line', points: [], lines: [toLine(geometry.coordinates)], polygons: [] };
      break;
    case 'MultiLineString':
      shape = { kind: 'line', points: [], lines: geometry.coordinates.map(toLine), polygons: [] };
      break;
    case 'Polygon': {
      const polygon = toPolygon(geometry.coordinates);
      shape = { kind: 'polygon', points: [], lines: polygon, polygons: [polygon] };
      break;
    }
    case 'MultiPolygon': {
      const polygons = geometry.coordinates.map(toPolygon).filter((p) => p.length > 0);
      shape = { kind: 'polygon', points: [], lines: polygons.flat(), polygons };
      break;
    }
    default:
      return null;
  }
  shape.lines = shape.lines.filter((line) => line.length >= 2);
  shape.polygons = shape.polygons.filter((polygon) => polygon.length > 0);
  const all = [...shape.points, ...shape.lines.flat()];
  if (all.length === 0) return null;
  if (shape.kind === 'polygon' && shape.polygons.length === 0) return null;
  return { ...shape, bbox: bboxOfPoints(all) };
}

export interface GeoJSONFeature<G = Geometry, P = Record<string, unknown>> {
  type: 'Feature';
  id?: string;
  geometry: G;
  properties: P;
}

export interface GeoJSONFeatureCollection<G = Geometry, P = Record<string, unknown>> {
  type: 'FeatureCollection';
  features: GeoJSONFeature<G, P>[];
}

/**
 * Flatten an analysis into one GeoJSON FeatureCollection: for each hole its tee, basket,
 * fairway line and zones; then every conflict. Each feature carries a `layer` property
 * (`tee`, `basket`, `centerline`, `clearance`, `spread`, `landing` or `conflict`).
 */
export function analysisToGeoJSON(analysis: CourseAnalysis): GeoJSONFeatureCollection {
  const features: GeoJSONFeature[] = [];
  for (const hole of analysis.holes) {
    const base = {
      holeId: hole.hole.id,
      number: hole.hole.number,
      status: hole.status,
    };
    for (const zone of ['clearance', 'spread', 'landing'] as const) {
      features.push({
        type: 'Feature',
        id: `${hole.hole.id}:${zone}`,
        geometry: hole.geometry[zone],
        properties: { layer: zone, ...base },
      });
    }
    features.push({
      type: 'Feature',
      id: `${hole.hole.id}:centerline`,
      geometry: hole.geometry.centerline,
      properties: {
        layer: 'centerline',
        ...base,
        lengthMeters: Math.round(hole.lengthMeters * 10) / 10,
        playsLikeMeters: Math.round(hole.playsLikeMeters * 10) / 10,
        elevationDelta:
          hole.elevationDelta === null ? null : Math.round(hole.elevationDelta * 10) / 10,
        par: hole.hole.par ?? null,
        critical: hole.counts.critical,
        warning: hole.counts.warning,
        notice: hole.counts.notice,
      },
    });
    features.push({
      type: 'Feature',
      id: `${hole.hole.id}:tee`,
      geometry: { type: 'Point', coordinates: hole.geometry.centerline.coordinates[0]! },
      properties: { layer: 'tee', ...base },
    });
    const coords = hole.geometry.centerline.coordinates;
    features.push({
      type: 'Feature',
      id: `${hole.hole.id}:basket`,
      geometry: { type: 'Point', coordinates: coords[coords.length - 1]! },
      properties: { layer: 'basket', ...base },
    });
  }
  for (const conflict of analysis.conflicts) {
    const { geometry, ...rest } = conflict;
    features.push({
      type: 'Feature',
      id: conflict.id,
      geometry,
      properties: { layer: 'conflict', ...rest },
    });
  }
  return { type: 'FeatureCollection', features };
}
