import { unionAll } from './clip.js';
import { DEFAULT_PROFILE } from './profiles.js';
import type { LocalProjection } from './projection.js';
import {
  bboxOfMultiPolygon,
  circle,
  cone,
  ellipse,
  offsetConvex,
  type BBox,
  type MultiPolygonRings,
  type Ring,
} from './shapes.js';
import type { Hole, SafetyProfile } from './types.js';
import { almostEqual, angleOf, distance, lerp, sub, type Vec2 } from './vec.js';

const DEG = Math.PI / 180;

/** One throw on a hole: from where the disc is thrown to the spot it is aimed at. */
export interface ThrowSegment {
  index: number;
  start: Vec2;
  end: Vec2;
  /** Planned throw length in metres. */
  length: number;
  /** Line of play, radians counter-clockwise from east. */
  angle: number;
  /** Half-width of the cone at the throwing position. */
  startHalfWidth: number;
  /** How far down the line of play the cone reaches, including overshoot. */
  reach: number;
  /** Errant-throw cone. */
  cone: Ring;
  /** Where most throws land: an ellipse around the target. */
  landing: Ring;
  landingAlong: number;
  landingAcross: number;
}

/** The planar safety envelope of one hole, in metres in the course's local frame. */
export interface HoleEnvelope {
  holeId: string;
  /** Tee, dogleg waypoints and basket, with duplicates removed. */
  centerline: Vec2[];
  /** Fairway length along the centerline, in metres. */
  lengthMeters: number;
  /** Basket elevation minus tee elevation, in metres; `null` when unknown. */
  elevationDelta: number | null;
  /** Length adjusted for elevation: downhill holes play shorter, uphill longer. */
  playsLikeMeters: number;
  throws: ThrowSegment[];
  teeArea: Ring;
  basketZone: Ring;
  /** Landing ellipses and the basket buffer. */
  landing: MultiPolygonRings;
  /** Errant-throw cones. */
  spread: MultiPolygonRings;
  /** Landing zones and cones together: everywhere a disc is expected to come down. */
  envelope: MultiPolygonRings;
  /** The envelope grown by the profile's clearance distance. */
  clearance: MultiPolygonRings;
  bbox: BBox;
}

function dedupe(points: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (!last || !almostEqual(last, point, 1e-6)) out.push(point);
  }
  return out;
}

export function polylineLength(points: readonly Vec2[]): number {
  let total = 0;
  for (let i = 0; i + 1 < points.length; i++) total += distance(points[i]!, points[i + 1]!);
  return total;
}

function elevationOf(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Build the safety envelope of a hole.
 *
 * Each fairway leg (tee to dogleg, dogleg to basket) is split into throws no longer
 * than `profile.maxThrowMeters`. Every throw gets a cone that opens at
 * `spreadAngleDeg` and reaches past its target by the overshoot distance, and a
 * landing ellipse around its target. The basket gets a putting buffer. When the
 * basket sits below the tee, the drop extends the reach of every throw.
 */
export function buildHoleEnvelope(
  hole: Hole,
  projection: LocalProjection,
  profile: SafetyProfile = DEFAULT_PROFILE,
): HoleEnvelope {
  const tee = projection.forward(hole.tee);
  const basket = projection.forward(hole.basket);
  const centerline = dedupe([tee, ...(hole.waypoints ?? []).map(projection.forward), basket]);
  const lengthMeters = polylineLength(centerline);

  const teeElevation = elevationOf(hole.teeElevation);
  const basketElevation = elevationOf(hole.basketElevation);
  const elevationDelta =
    teeElevation !== null && basketElevation !== null ? basketElevation - teeElevation : null;
  const drop = elevationDelta === null ? 0 : -elevationDelta;
  const playsLikeMeters = Math.max(0, lengthMeters - drop * profile.elevationFactor);
  const extraReach = Math.max(0, drop) * profile.elevationFactor;

  const halfAngle = profile.spreadAngleDeg * DEG;
  const throws: ThrowSegment[] = [];
  let previousAcross = profile.teeHalfWidthMeters;

  for (let leg = 0; leg + 1 < centerline.length; leg++) {
    const a = centerline[leg]!;
    const b = centerline[leg + 1]!;
    const legLength = distance(a, b);
    const angle = angleOf(sub(b, a));
    let covered = 0;
    while (legLength - covered > 1e-6) {
      const throwLength = Math.min(profile.maxThrowMeters, legLength - covered);
      const start = lerp(a, b, covered / legLength);
      const end = lerp(a, b, (covered + throwLength) / legLength);
      covered += throwLength;
      const overshoot =
        Math.max(profile.overshootMinMeters, profile.overshootFraction * throwLength) +
        (lengthMeters > 0 ? (extraReach * throwLength) / lengthMeters : 0);
      const reach = throwLength + overshoot;
      const startHalfWidth = throws.length === 0 ? profile.teeHalfWidthMeters : previousAcross;
      const landingAlong = Math.max(
        profile.landingMinMeters,
        profile.landingAlongFraction * throwLength,
      );
      const landingAcross = Math.max(
        profile.landingMinMeters,
        profile.landingAcrossFraction * throwLength,
      );
      throws.push({
        index: throws.length,
        start,
        end,
        length: throwLength,
        angle,
        startHalfWidth,
        reach,
        cone: cone(start, angle, halfAngle, startHalfWidth, reach),
        landing: ellipse(end, landingAlong, landingAcross, angle),
        landingAlong,
        landingAcross,
      });
      previousAcross = landingAcross;
    }
  }

  const teeArea = circle(tee, profile.teeAreaMeters, 32);
  const basketZone = circle(basket, profile.basketBufferMeters, 48);
  const landingParts = [...throws.map((t) => t.landing), basketZone];
  const coneParts = throws.map((t) => t.cone);
  const landing = unionAll(landingParts);
  const spread = unionAll(coneParts);
  const envelope = unionAll([...landingParts, ...coneParts]);
  const clearance = unionAll(
    [...landingParts, ...coneParts].map((part) => offsetConvex(part, profile.clearanceMeters)),
  );

  return {
    holeId: hole.id,
    centerline,
    lengthMeters,
    elevationDelta,
    playsLikeMeters,
    throws,
    teeArea,
    basketZone,
    landing,
    spread,
    envelope,
    clearance,
    bbox: bboxOfMultiPolygon(clearance.length > 0 ? clearance : [[basketZone]]),
  };
}
