import {
  clipLine,
  intersectMultiPolygons,
  linesIntersectMultiPolygon,
  multiPolygonsIntersect,
  pointInMultiPolygon,
  pointToSegment,
  segmentIntersection,
} from './clip.js';
import { buildHoleEnvelope, type HoleEnvelope } from './envelope.js';
import {
  fromLocalMultiPolygon,
  fromLocalPoint,
  fromLocalLine,
  toLocalShape,
  type LocalShape,
} from './geojson.js';
import {
  CATEGORY_INFO,
  DEFAULT_PROFILE,
  featureSeverity,
  SEVERITY_RANK,
  ZONE_LABEL,
} from './profiles.js';
import { compassBearing, projectionFor, type LocalProjection } from './projection.js';
import { bboxesIntersect, multiPolygonArea, type MultiPolygonRings } from './shapes.js';
import type {
  FeatureCategory,
  Geometry,
  Hole,
  LngLat,
  MultiPolygonGeometry,
  SafetyProfile,
  Severity,
  SiteFeature,
  Zone,
} from './types.js';
import { distance, type Vec2 } from './vec.js';

export type ConflictKind =
  'feature' | 'crossing' | 'tee-exposure' | 'basket-exposure' | 'fairway-overlap';

/** A place where a hole's envelope meets something it should not. */
export interface Conflict {
  /** Deterministic identifier, stable across runs for the same inputs. */
  id: string;
  kind: ConflictKind;
  severity: Severity;
  /** The most exposed zone of the hole that creates the risk. */
  zone: Zone;
  /** The hole whose throws create the risk first, then any other hole involved. */
  holeIds: string[];
  holeNumbers: number[];
  featureId?: string;
  featureName?: string;
  category?: FeatureCategory;
  /** Closest distance between the conflict and the fairway line, in metres. */
  distanceMeters: number;
  /** Distance from the tee, along the fairway line, to the closest point, in metres. */
  alongMeters: number;
  /** Overlapping area in square metres, for fairway overlaps. */
  areaMeters2?: number;
  /** One-line summary without measurements. Use `describeConflict` for the full text. */
  title: string;
  mitigation: string;
  /** The part of the feature or fairway that lights up, in longitude/latitude. */
  geometry: Geometry;
}

export type SafetyStatus = 'clear' | 'review' | 'unsafe';

export type SeverityCounts = Record<Severity, number>;

export interface HoleEnvelopeGeometry {
  centerline: { type: 'LineString'; coordinates: [number, number][] };
  landing: MultiPolygonGeometry;
  spread: MultiPolygonGeometry;
  envelope: MultiPolygonGeometry;
  clearance: MultiPolygonGeometry;
}

export interface HoleAnalysis {
  hole: Hole;
  /** Planar envelope in the course frame, in metres. */
  envelope: HoleEnvelope;
  /** The same envelope in longitude/latitude, ready for a map. */
  geometry: HoleEnvelopeGeometry;
  lengthMeters: number;
  playsLikeMeters: number;
  elevationDelta: number | null;
  /** Compass bearing of the first throw, in degrees. */
  bearingDeg: number;
  conflictIds: string[];
  counts: SeverityCounts;
  status: SafetyStatus;
}

export interface CourseAnalysis {
  profile: SafetyProfile;
  /** Origin of the local frame used for every planar measurement. */
  origin: LngLat;
  holes: HoleAnalysis[];
  conflicts: Conflict[];
  counts: SeverityCounts;
  status: SafetyStatus;
  totalLengthMeters: number;
}

export interface AnalyzeOptions {
  profile?: SafetyProfile;
  /** Frame origin. Defaults to the centre of the holes' bounding box. */
  origin?: LngLat;
  /** Smallest shared area, in square metres, reported as a fairway overlap. */
  minOverlapMeters2?: number;
}

export interface CourseInput {
  holes: readonly Hole[];
  features?: readonly SiteFeature[];
}

const KIND_ORDER: Record<ConflictKind, number> = {
  crossing: 0,
  'tee-exposure': 1,
  'basket-exposure': 2,
  feature: 3,
  'fairway-overlap': 4,
};

export function emptyCounts(): SeverityCounts {
  return { critical: 0, warning: 0, notice: 0 };
}

export function statusFromCounts(counts: SeverityCounts): SafetyStatus {
  if (counts.critical > 0) return 'unsafe';
  if (counts.warning > 0) return 'review';
  return 'clear';
}

interface Approach {
  distance: number;
  along: number;
}

/** Closest approach between a hole's fairway line and a shape, with distance from the tee. */
function closestApproach(centerline: Vec2[], shape: LocalShape): Approach {
  const line = centerline.length === 1 ? [centerline[0]!, centerline[0]!] : centerline;
  let best: Approach = { distance: Infinity, along: 0 };
  const consider = (d: number, along: number) => {
    if (d < best.distance - 1e-9 || (Math.abs(d - best.distance) <= 1e-9 && along < best.along)) {
      best = { distance: d, along };
    }
  };
  let prefix = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const p = line[i]!;
    const q = line[i + 1]!;
    const segmentLength = distance(p, q);
    if (shape.kind === 'polygon' && pointInMultiPolygon(p, shape.polygons)) consider(0, prefix);
    for (const point of shape.points) {
      const hit = pointToSegment(point, p, q);
      consider(hit.distance, prefix + hit.t * segmentLength);
    }
    for (const part of shape.lines) {
      for (let k = 0; k + 1 < part.length; k++) {
        const r = part[k]!;
        const s = part[k + 1]!;
        const crossing = segmentIntersection(p, q, r, s);
        if (crossing) {
          consider(0, prefix + crossing.t * segmentLength);
          continue;
        }
        const fromR = pointToSegment(r, p, q);
        const fromS = pointToSegment(s, p, q);
        consider(fromR.distance, prefix + fromR.t * segmentLength);
        consider(fromS.distance, prefix + fromS.t * segmentLength);
        consider(pointToSegment(p, r, s).distance, prefix);
        consider(pointToSegment(q, r, s).distance, prefix + segmentLength);
      }
    }
    prefix += segmentLength;
  }
  const last = line[line.length - 1]!;
  if (shape.kind === 'polygon' && pointInMultiPolygon(last, shape.polygons)) consider(0, prefix);
  return Number.isFinite(best.distance) ? best : { distance: 0, along: 0 };
}

function shapeTouches(shape: LocalShape, zone: MultiPolygonRings): boolean {
  if (zone.length === 0) return false;
  switch (shape.kind) {
    case 'point':
      return shape.points.some((point) => pointInMultiPolygon(point, zone));
    case 'line':
      return linesIntersectMultiPolygon(shape.lines, zone);
    case 'polygon':
      return multiPolygonsIntersect(shape.polygons, zone);
  }
}

function litGeometry(
  shape: LocalShape,
  zone: MultiPolygonRings,
  projection: LocalProjection,
): Geometry {
  switch (shape.kind) {
    case 'point': {
      const inside = shape.points.filter((point) => pointInMultiPolygon(point, zone));
      const points = (inside.length > 0 ? inside : shape.points).map((p) =>
        fromLocalPoint(p, projection),
      );
      return points.length === 1
        ? { type: 'Point', coordinates: points[0]! }
        : { type: 'MultiPoint', coordinates: points };
    }
    case 'line': {
      const pieces = shape.lines.flatMap((line) => clipLine(line, zone));
      const lines = (pieces.length > 0 ? pieces : shape.lines).map((line) =>
        fromLocalLine(line, projection),
      );
      return { type: 'MultiLineString', coordinates: lines };
    }
    case 'polygon': {
      const overlap = intersectMultiPolygons(shape.polygons, zone);
      return fromLocalMultiPolygon(overlap.length > 0 ? overlap : shape.polygons, projection);
    }
  }
}

function featureTitle(
  feature: SiteFeature,
  shape: LocalShape,
  zone: Zone,
  holeNumber: number,
): string {
  const info = CATEGORY_INFO[feature.category];
  const subject = feature.name ? `${info.singular} “${feature.name}”` : info.singular;
  if (zone === 'clearance') return `${subject} is within the safety buffer of hole ${holeNumber}`;
  const verb = shape.kind === 'line' ? 'crosses' : shape.kind === 'polygon' ? 'overlaps' : 'is in';
  return `${subject} ${verb} the ${ZONE_LABEL[zone]} of hole ${holeNumber}`;
}

function checkFeature(
  analysis: { hole: Hole; envelope: HoleEnvelope },
  feature: SiteFeature,
  shape: LocalShape,
  projection: LocalProjection,
  clearanceMeters: number,
): Conflict | null {
  const { hole, envelope } = analysis;
  if (!bboxesIntersect(shape.bbox, envelope.bbox, 1)) return null;
  let zone: Zone | null = null;
  if (shapeTouches(shape, envelope.landing)) zone = 'landing';
  else if (shapeTouches(shape, envelope.spread)) zone = 'spread';
  else if (shapeTouches(shape, envelope.clearance)) zone = 'clearance';
  if (!zone) return null;
  const approach = closestApproach(envelope.centerline, shape);
  const lightZone = zone === 'clearance' ? envelope.clearance : envelope.envelope;
  return {
    id: `feature:${hole.id}:${feature.id}`,
    kind: 'feature',
    severity: featureSeverity(feature.category, zone),
    zone,
    holeIds: [hole.id],
    holeNumbers: [hole.number],
    featureId: feature.id,
    ...(feature.name ? { featureName: feature.name } : {}),
    category: feature.category,
    distanceMeters: approach.distance,
    alongMeters: approach.along,
    title: featureTitle(feature, shape, zone, hole.number),
    mitigation:
      zone === 'clearance'
        ? `Keep at least ${Math.round(clearanceMeters)} m of clear ground beyond the cone. ${CATEGORY_INFO[feature.category].mitigation}`
        : CATEGORY_INFO[feature.category].mitigation,
    geometry: litGeometry(shape, lightZone, projection),
  };
}

function alongAt(centerline: Vec2[], segmentIndex: number, t: number): number {
  let prefix = 0;
  for (let i = 0; i < segmentIndex; i++) prefix += distance(centerline[i]!, centerline[i + 1]!);
  return prefix + t * distance(centerline[segmentIndex]!, centerline[segmentIndex + 1]!);
}

function findCrossing(a: HoleEnvelope, b: HoleEnvelope): { point: Vec2; along: number } | null {
  const isEnd = (v: number) => v < 1e-6 || v > 1 - 1e-6;
  for (let i = 0; i + 1 < a.centerline.length; i++) {
    for (let j = 0; j + 1 < b.centerline.length; j++) {
      const hit = segmentIntersection(
        a.centerline[i]!,
        a.centerline[i + 1]!,
        b.centerline[j]!,
        b.centerline[j + 1]!,
      );
      if (hit && !(isEnd(hit.t) && isEnd(hit.u))) {
        return { point: hit.point, along: alongAt(a.centerline, i, hit.t) };
      }
    }
  }
  return null;
}

function pointApproach(centerline: Vec2[], point: Vec2): Approach {
  return closestApproach(centerline, {
    kind: 'point',
    points: [point],
    lines: [],
    polygons: [],
    bbox: [point[0], point[1], point[0], point[1]],
  });
}

function ringCentroid(ring: readonly Vec2[]): Vec2 {
  const points = ring.slice(0, -1);
  if (points.length === 0) return [0, 0];
  const sum = points.reduce<Vec2>((acc, p) => [acc[0] + p[0], acc[1] + p[1]], [0, 0]);
  return [sum[0] / points.length, sum[1] / points.length];
}

interface HoleState {
  hole: Hole;
  envelope: HoleEnvelope;
}

function checkPair(
  a: HoleState,
  b: HoleState,
  projection: LocalProjection,
  minOverlap: number,
): Conflict[] {
  if (!bboxesIntersect(a.envelope.bbox, b.envelope.bbox)) return [];
  const conflicts: Conflict[] = [];
  const [first, second] = a.hole.number <= b.hole.number ? [a, b] : [b, a];
  const pairKey = `${first.hole.id}:${second.hole.id}`;

  const crossing = findCrossing(first.envelope, second.envelope);
  if (crossing) {
    conflicts.push({
      id: `crossing:${pairKey}`,
      kind: 'crossing',
      severity: 'critical',
      zone: 'spread',
      holeIds: [first.hole.id, second.hole.id],
      holeNumbers: [first.hole.number, second.hole.number],
      distanceMeters: 0,
      alongMeters: crossing.along,
      title: `Fairways of holes ${first.hole.number} and ${second.hole.number} cross`,
      mitigation:
        'Rotate one of the holes or change the playing order so the fairways no longer cross.',
      geometry: { type: 'Point', coordinates: fromLocalPoint(crossing.point, projection) },
    });
  }

  // Tee and basket exposure, in both directions: `shooter` throws, `target` stands.
  for (const [shooter, target] of [
    [first, second],
    [second, first],
  ] as const) {
    const env = shooter.envelope;
    const tee = target.envelope.centerline[0]!;
    const teeInLanding = pointInMultiPolygon(tee, env.landing);
    const teeInSpread = !teeInLanding && pointInMultiPolygon(tee, env.spread);
    let teeSeverity: Severity | null = null;
    let teeZone: Zone = 'spread';
    let teeTitle = '';
    if (teeInLanding || teeInSpread) {
      teeSeverity = 'critical';
      teeZone = teeInLanding ? 'landing' : 'spread';
      teeTitle = `Tee of hole ${target.hole.number} is in the ${ZONE_LABEL[teeZone]} of hole ${shooter.hole.number}`;
    } else if (multiPolygonsIntersect([[target.envelope.teeArea]], env.envelope)) {
      teeSeverity = 'warning';
      teeZone = multiPolygonsIntersect([[target.envelope.teeArea]], env.landing)
        ? 'landing'
        : 'spread';
      teeTitle = `Players waiting at the tee of hole ${target.hole.number} stand at the edge of the ${ZONE_LABEL[teeZone]} of hole ${shooter.hole.number}`;
    } else if (pointInMultiPolygon(tee, env.clearance)) {
      teeSeverity = 'notice';
      teeZone = 'clearance';
      teeTitle = `Tee of hole ${target.hole.number} is within the safety buffer of hole ${shooter.hole.number}`;
    }
    if (teeSeverity) {
      const approach = pointApproach(env.centerline, tee);
      conflicts.push({
        id: `tee-exposure:${shooter.hole.id}:${target.hole.id}`,
        kind: 'tee-exposure',
        severity: teeSeverity,
        zone: teeZone,
        holeIds: [shooter.hole.id, target.hole.id],
        holeNumbers: [shooter.hole.number, target.hole.number],
        distanceMeters: approach.distance,
        alongMeters: approach.along,
        title: teeTitle,
        mitigation:
          'Move the tee out of the other hole’s line of fire, or screen it with dense planting.',
        geometry: { type: 'Point', coordinates: fromLocalPoint(tee, projection) },
      });
    }

    const basket = target.envelope.centerline[target.envelope.centerline.length - 1]!;
    let basketSeverity: Severity | null = null;
    let basketZone: Zone = 'spread';
    if (pointInMultiPolygon(basket, env.landing)) {
      basketSeverity = 'critical';
      basketZone = 'landing';
    } else if (pointInMultiPolygon(basket, env.spread)) {
      basketSeverity = 'warning';
    } else if (multiPolygonsIntersect([[target.envelope.basketZone]], env.envelope)) {
      basketSeverity = 'notice';
    }
    if (basketSeverity) {
      const approach = pointApproach(env.centerline, basket);
      conflicts.push({
        id: `basket-exposure:${shooter.hole.id}:${target.hole.id}`,
        kind: 'basket-exposure',
        severity: basketSeverity,
        zone: basketZone,
        holeIds: [shooter.hole.id, target.hole.id],
        holeNumbers: [shooter.hole.number, target.hole.number],
        distanceMeters: approach.distance,
        alongMeters: approach.along,
        title:
          basketSeverity === 'notice'
            ? `Putting area of hole ${target.hole.number} touches the ${ZONE_LABEL[basketZone]} of hole ${shooter.hole.number}`
            : `Basket of hole ${target.hole.number} is in the ${ZONE_LABEL[basketZone]} of hole ${shooter.hole.number}`,
        mitigation:
          'Move the basket so players putting stand outside the other hole’s landing zone and cone.',
        geometry: { type: 'Point', coordinates: fromLocalPoint(basket, projection) },
      });
    }
  }

  // Shared fairway space is only worth its own entry when it is worse than what the
  // crossing and exposure checks already said about this pair.
  const worstSoFar = Math.max(0, ...conflicts.map((c) => SEVERITY_RANK[c.severity]));
  if (worstSoFar >= SEVERITY_RANK.critical) return conflicts;

  const overlap = intersectMultiPolygons(first.envelope.envelope, second.envelope.envelope);
  const area = multiPolygonArea(overlap);
  if (area < minOverlap) return conflicts;
  const landingOverlap = multiPolygonArea(
    intersectMultiPolygons(first.envelope.landing, second.envelope.landing),
  );
  const mixedOverlap =
    multiPolygonsIntersect(first.envelope.landing, second.envelope.spread) ||
    multiPolygonsIntersect(second.envelope.landing, first.envelope.spread);
  const severity: Severity =
    landingOverlap >= minOverlap / 2 ? 'critical' : mixedOverlap ? 'warning' : 'notice';
  if (SEVERITY_RANK[severity] <= worstSoFar) return conflicts;
  const zone: Zone = landingOverlap >= minOverlap / 2 || mixedOverlap ? 'landing' : 'spread';
  const approach = pointApproach(first.envelope.centerline, ringCentroid(overlap[0]?.[0] ?? []));
  conflicts.push({
    id: `fairway-overlap:${pairKey}`,
    kind: 'fairway-overlap',
    severity,
    zone,
    holeIds: [first.hole.id, second.hole.id],
    holeNumbers: [first.hole.number, second.hole.number],
    distanceMeters: approach.distance,
    alongMeters: approach.along,
    areaMeters2: area,
    title: `Holes ${first.hole.number} and ${second.hole.number} share fairway space`,
    mitigation:
      'Increase the separation between the holes, rotate one fairway, or plant a screen between them.',
    geometry: fromLocalMultiPolygon(overlap, projection),
  });
  return conflicts;
}

function compareConflicts(a: Conflict, b: Conflict): number {
  return (
    SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
    (a.holeNumbers[0] ?? 0) - (b.holeNumbers[0] ?? 0) ||
    KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
    a.distanceMeters - b.distanceMeters ||
    a.id.localeCompare(b.id)
  );
}

function envelopeGeometry(
  envelope: HoleEnvelope,
  projection: LocalProjection,
): HoleEnvelopeGeometry {
  return {
    centerline: { type: 'LineString', coordinates: fromLocalLine(envelope.centerline, projection) },
    landing: fromLocalMultiPolygon(envelope.landing, projection),
    spread: fromLocalMultiPolygon(envelope.spread, projection),
    envelope: fromLocalMultiPolygon(envelope.envelope, projection),
    clearance: fromLocalMultiPolygon(envelope.clearance, projection),
  };
}

/**
 * Check a whole course: every hole against every site feature, and every hole against
 * every other hole. Returns envelopes, conflicts sorted from most to least severe, and a
 * status for each hole and for the course.
 */
export function analyzeCourse(input: CourseInput, options: AnalyzeOptions = {}): CourseAnalysis {
  const profile = options.profile ?? DEFAULT_PROFILE;
  const minOverlap = options.minOverlapMeters2 ?? 25;
  const holes = [...input.holes].sort((a, b) => a.number - b.number);
  const projection = options.origin
    ? projectionFor([options.origin])
    : projectionFor(holes.flatMap((h) => [h.tee, h.basket, ...(h.waypoints ?? [])]));

  const states: HoleState[] = holes.map((hole) => ({
    hole,
    envelope: buildHoleEnvelope(hole, projection, profile),
  }));

  const shapes = (input.features ?? []).flatMap((feature) => {
    const shape = toLocalShape(feature.geometry, projection);
    return shape ? [{ feature, shape }] : [];
  });

  const conflicts: Conflict[] = [];
  for (const state of states) {
    for (const { feature, shape } of shapes) {
      const conflict = checkFeature(state, feature, shape, projection, profile.clearanceMeters);
      if (conflict) conflicts.push(conflict);
    }
  }
  for (let i = 0; i < states.length; i++) {
    for (let j = i + 1; j < states.length; j++) {
      conflicts.push(...checkPair(states[i]!, states[j]!, projection, minOverlap));
    }
  }
  conflicts.sort(compareConflicts);

  const counts = emptyCounts();
  for (const conflict of conflicts) counts[conflict.severity]++;

  const holeAnalyses: HoleAnalysis[] = states.map(({ hole, envelope }) => {
    const own = conflicts.filter((c) => c.holeIds.includes(hole.id));
    const holeCounts = emptyCounts();
    for (const conflict of own) holeCounts[conflict.severity]++;
    const firstTarget = envelope.centerline[1] ?? envelope.centerline[0]!;
    return {
      hole,
      envelope,
      geometry: envelopeGeometry(envelope, projection),
      lengthMeters: envelope.lengthMeters,
      playsLikeMeters: envelope.playsLikeMeters,
      elevationDelta: envelope.elevationDelta,
      bearingDeg: compassBearing(
        projection.inverse(envelope.centerline[0]!),
        projection.inverse(firstTarget),
      ),
      conflictIds: own.map((c) => c.id),
      counts: holeCounts,
      status: statusFromCounts(holeCounts),
    };
  });

  return {
    profile,
    origin: projection.origin,
    holes: holeAnalyses,
    conflicts,
    counts,
    status: statusFromCounts(counts),
    totalLengthMeters: holeAnalyses.reduce((sum, h) => sum + h.lengthMeters, 0),
  };
}
