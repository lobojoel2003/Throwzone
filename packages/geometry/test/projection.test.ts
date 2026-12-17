import { describe, expect, it } from 'vitest';
import {
  compassBearing,
  createProjection,
  destination,
  haversineDistance,
  projectionFor,
} from '../src/projection.js';
import { distance } from '../src/vec.js';
import { ORIGIN } from './helpers.js';

describe('createProjection', () => {
  const projection = createProjection(ORIGIN);

  it('maps the origin to zero', () => {
    const [x, y] = projection.forward(ORIGIN);
    expect(x).toBeCloseTo(0, 9);
    expect(y).toBeCloseTo(0, 9);
  });

  it('round-trips positions', () => {
    const original: [number, number] = [-96.3471, 30.6523];
    const [lng, lat] = projection.inverse(projection.forward(original));
    expect(lng).toBeCloseTo(original[0], 10);
    expect(lat).toBeCloseTo(original[1], 10);
  });

  it('agrees with great-circle distance to within 0.1 % over two kilometres', () => {
    for (const bearing of [0, 37, 90, 145, 233, 301]) {
      const target = destination(ORIGIN, bearing, 2000);
      const planar = distance(projection.forward(ORIGIN), projection.forward(target));
      expect(Math.abs(planar - 2000) / 2000).toBeLessThan(0.001);
    }
  });

  it('handles the antimeridian', () => {
    const p = createProjection([179.999, 0]);
    const [x] = p.forward([-179.999, 0]);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(300);
    const [lng] = p.inverse([400, 0]);
    expect(lng).toBeLessThan(-179);
  });

  it('rejects a non-finite origin', () => {
    expect(() => createProjection([Number.NaN, 0])).toThrow(RangeError);
  });
});

describe('projectionFor', () => {
  it('centres on the bounding box', () => {
    const p = projectionFor([
      [10, 20],
      [12, 24],
    ]);
    expect(p.origin).toEqual([11, 22]);
  });

  it('falls back to 0,0 for no positions', () => {
    expect(projectionFor([]).origin).toEqual([0, 0]);
  });
});

describe('geodesy helpers', () => {
  it('measures one degree of latitude as about 111 km', () => {
    expect(haversineDistance([0, 0], [0, 1])).toBeCloseTo(111195, -1);
  });

  it('gives compass bearings clockwise from north', () => {
    expect(compassBearing([0, 0], [0, 1])).toBeCloseTo(0, 6);
    expect(compassBearing([0, 0], [1, 0])).toBeCloseTo(90, 6);
    expect(compassBearing([0, 0], [0, -1])).toBeCloseTo(180, 6);
    expect(compassBearing([0, 0], [-1, 0])).toBeCloseTo(270, 6);
  });

  it('inverts destination with haversine and bearing', () => {
    const target = destination(ORIGIN, 72, 345);
    expect(haversineDistance(ORIGIN, target)).toBeCloseTo(345, 6);
    expect(compassBearing(ORIGIN, target)).toBeCloseTo(72, 3);
  });
});
