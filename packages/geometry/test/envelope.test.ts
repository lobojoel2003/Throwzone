import { describe, expect, it } from 'vitest';
import { pointInMultiPolygon } from '../src/clip.js';
import { buildHoleEnvelope } from '../src/envelope.js';
import { PARK_PROFILE, TOURNAMENT_PROFILE } from '../src/profiles.js';
import { createProjection } from '../src/projection.js';
import { multiPolygonArea } from '../src/shapes.js';
import { at, hole, ORIGIN } from './helpers.js';

const projection = createProjection(ORIGIN);
const DEG = Math.PI / 180;

describe('buildHoleEnvelope', () => {
  const straight = buildHoleEnvelope(hole(1, [0, 0], [100, 0]), projection, PARK_PROFILE);

  it('measures the fairway', () => {
    expect(straight.lengthMeters).toBeCloseTo(100, 3);
    expect(straight.playsLikeMeters).toBeCloseTo(100, 3);
    expect(straight.elevationDelta).toBeNull();
    expect(straight.throws).toHaveLength(1);
  });

  it('reaches past the basket by the overshoot distance', () => {
    const reach = 100 + Math.max(PARK_PROFILE.overshootMinMeters, 0.25 * 100);
    expect(straight.throws[0]!.reach).toBeCloseTo(reach, 6);
    expect(pointInMultiPolygon([reach - 1, 0], straight.envelope)).toBe(true);
    expect(pointInMultiPolygon([reach + 1, 0], straight.envelope)).toBe(false);
  });

  it('widens at the spread angle', () => {
    const halfWidth =
      PARK_PROFILE.teeHalfWidthMeters + 50 * Math.tan(PARK_PROFILE.spreadAngleDeg * DEG);
    expect(pointInMultiPolygon([50, halfWidth - 1], straight.spread)).toBe(true);
    expect(pointInMultiPolygon([50, halfWidth + 1], straight.spread)).toBe(false);
  });

  it('puts a landing zone and putting buffer around the basket', () => {
    expect(pointInMultiPolygon([100, 9], straight.landing)).toBe(true);
    expect(pointInMultiPolygon([50, 0], straight.landing)).toBe(false);
  });

  it('wraps the envelope in a clearance buffer', () => {
    const area = multiPolygonArea(straight.clearance);
    expect(area).toBeGreaterThan(multiPolygonArea(straight.envelope));
    expect(pointInMultiPolygon([125 + 14, 0], straight.clearance)).toBe(true);
    expect(pointInMultiPolygon([125 + 16, 0], straight.clearance)).toBe(false);
  });

  it('splits long fairways into throws no longer than the maximum', () => {
    const long = buildHoleEnvelope(hole(2, [0, 0], [300, 0]), projection, PARK_PROFILE);
    expect(long.throws.map((t) => Math.round(t.length))).toEqual([120, 120, 60]);
    expect(long.throws[1]!.startHalfWidth).toBeCloseTo(0.12 * 120, 6);
    expect(long.landing.length).toBeGreaterThanOrEqual(2);
  });

  it('follows doglegs with a throw per leg', () => {
    const dogleg = buildHoleEnvelope(
      hole(3, [0, 0], [80, 60], { waypoints: [at(80, 0)] }),
      projection,
      PARK_PROFILE,
    );
    expect(dogleg.lengthMeters).toBeCloseTo(140, 3);
    expect(dogleg.throws).toHaveLength(2);
    expect(dogleg.throws[1]!.angle).toBeCloseTo(Math.PI / 2, 6);
    // An errant drive that does not turn carries on past the corner.
    expect(pointInMultiPolygon([95, 0], dogleg.spread)).toBe(true);
  });

  it('adds reach for downhill holes and reports elevation', () => {
    const downhill = buildHoleEnvelope(
      hole(4, [0, 0], [100, 0], { teeElevation: 120, basketElevation: 105 }),
      projection,
      PARK_PROFILE,
    );
    expect(downhill.elevationDelta).toBe(-15);
    expect(downhill.playsLikeMeters).toBeCloseTo(85, 3);
    expect(downhill.throws[0]!.reach).toBeCloseTo(straight.throws[0]!.reach + 15, 3);

    const uphill = buildHoleEnvelope(
      hole(5, [0, 0], [100, 0], { teeElevation: 100, basketElevation: 110 }),
      projection,
      PARK_PROFILE,
    );
    expect(uphill.playsLikeMeters).toBeCloseTo(110, 3);
    expect(uphill.throws[0]!.reach).toBeCloseTo(straight.throws[0]!.reach, 6);
  });

  it('ignores missing or invalid elevations', () => {
    const env = buildHoleEnvelope(
      hole(6, [0, 0], [100, 0], { teeElevation: Number.NaN, basketElevation: 100 }),
      projection,
    );
    expect(env.elevationDelta).toBeNull();
  });

  it('is narrower under a tournament profile', () => {
    const tight = buildHoleEnvelope(hole(7, [0, 0], [100, 0]), projection, TOURNAMENT_PROFILE);
    expect(multiPolygonArea(tight.envelope)).toBeLessThan(multiPolygonArea(straight.envelope));
  });

  it('degrades to the basket zone when the tee and basket coincide', () => {
    const zero = buildHoleEnvelope(hole(8, [0, 0], [0, 0]), projection);
    expect(zero.lengthMeters).toBe(0);
    expect(zero.throws).toHaveLength(0);
    expect(zero.centerline).toHaveLength(1);
    expect(pointInMultiPolygon([0, 5], zero.envelope)).toBe(true);
    expect(zero.spread).toEqual([]);
  });
});
