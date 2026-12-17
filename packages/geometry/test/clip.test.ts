import { describe, expect, it } from 'vitest';
import {
  clipLine,
  intersectMultiPolygons,
  linesIntersectMultiPolygon,
  linesToMultiPolygonDistance,
  multiPolygonsIntersect,
  pointInMultiPolygon,
  pointInPolygon,
  pointToSegment,
  segmentIntersection,
  unionAll,
} from '../src/clip.js';
import { closeRing, multiPolygonArea, type MultiPolygonRings } from '../src/shapes.js';

const square = (x: number, y: number, size: number) =>
  closeRing([
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ]);

describe('point in polygon', () => {
  it('respects holes', () => {
    const polygon = [square(0, 0, 10), square(4, 4, 2)];
    expect(pointInPolygon([1, 1], polygon)).toBe(true);
    expect(pointInPolygon([5, 5], polygon)).toBe(false);
    expect(pointInPolygon([11, 5], polygon)).toBe(false);
    expect(pointInPolygon([1, 1], [])).toBe(false);
  });

  it('checks every polygon of a multipolygon', () => {
    const mp: MultiPolygonRings = [[square(0, 0, 1)], [square(5, 5, 1)]];
    expect(pointInMultiPolygon([5.5, 5.5], mp)).toBe(true);
    expect(pointInMultiPolygon([3, 3], mp)).toBe(false);
  });
});

describe('segments', () => {
  it('finds crossing points', () => {
    const hit = segmentIntersection([0, 0], [10, 0], [5, -5], [5, 5]);
    expect(hit?.point).toEqual([5, 0]);
    expect(hit?.t).toBeCloseTo(0.5);
    expect(hit?.u).toBeCloseTo(0.5);
  });

  it('ignores parallel and distant segments', () => {
    expect(segmentIntersection([0, 0], [10, 0], [0, 1], [10, 1])).toBeNull();
    expect(segmentIntersection([0, 0], [1, 0], [5, -5], [5, 5])).toBeNull();
  });

  it('projects points onto segments', () => {
    const projection = pointToSegment([5, 3], [0, 0], [10, 0]);
    expect(projection.distance).toBe(3);
    expect(projection.t).toBe(0.5);
    expect(pointToSegment([-4, 3], [0, 0], [10, 0]).distance).toBe(5);
    expect(pointToSegment([2, 2], [1, 1], [1, 1]).distance).toBeCloseTo(Math.SQRT2);
  });
});

describe('clipLine', () => {
  const zone: MultiPolygonRings = [[square(0, 0, 10)]];

  it('keeps the inside of a line that passes through', () => {
    const pieces = clipLine(
      [
        [-5, 5],
        [15, 5],
      ],
      zone,
    );
    expect(pieces).toHaveLength(1);
    expect(pieces[0]![0]![0]).toBeCloseTo(0);
    expect(pieces[0]![1]![0]).toBeCloseTo(10);
  });

  it('joins pieces across vertices inside the zone', () => {
    const pieces = clipLine(
      [
        [-5, 2],
        [5, 2],
        [5, 8],
        [15, 8],
      ],
      zone,
    );
    expect(pieces).toHaveLength(1);
    expect(pieces[0]).toHaveLength(4);
  });

  it('splits a line that leaves and re-enters', () => {
    const pieces = clipLine(
      [
        [-1, 2],
        [5, 2],
        [5, 15],
        [8, 15],
        [8, 5],
      ],
      zone,
    );
    expect(pieces).toHaveLength(2);
  });

  it('returns nothing for a line outside the zone', () => {
    expect(
      clipLine(
        [
          [20, 20],
          [30, 30],
        ],
        zone,
      ),
    ).toEqual([]);
  });
});

describe('predicates and distances', () => {
  const zone: MultiPolygonRings = [[square(0, 0, 10)]];

  it('detects lines touching polygons', () => {
    expect(
      linesIntersectMultiPolygon(
        [
          [
            [-5, 5],
            [15, 5],
          ],
        ],
        zone,
      ),
    ).toBe(true);
    expect(
      linesIntersectMultiPolygon(
        [
          [
            [-5, 15],
            [15, 15],
          ],
        ],
        zone,
      ),
    ).toBe(false);
  });

  it('detects overlapping and nested polygons', () => {
    expect(multiPolygonsIntersect(zone, [[square(5, 5, 10)]])).toBe(true);
    expect(multiPolygonsIntersect(zone, [[square(2, 2, 2)]])).toBe(true);
    expect(multiPolygonsIntersect([[square(2, 2, 2)]], zone)).toBe(true);
    expect(multiPolygonsIntersect(zone, [[square(20, 20, 2)]])).toBe(false);
    // Crossing without any vertex inside the other polygon.
    const bar = closeRing([
      [-5, 4],
      [15, 4],
      [15, 6],
      [-5, 6],
    ]);
    const post = closeRing([
      [4, -5],
      [6, -5],
      [6, 15],
      [4, 15],
    ]);
    expect(multiPolygonsIntersect([[bar]], [[post]])).toBe(true);
  });

  it('measures the gap between lines and polygons', () => {
    expect(
      linesToMultiPolygonDistance(
        [
          [
            [0, 13],
            [10, 13],
          ],
        ],
        zone,
      ),
    ).toBeCloseTo(3);
    expect(linesToMultiPolygonDistance([[[14, 10]]], zone)).toBeCloseTo(4);
    expect(linesToMultiPolygonDistance([[[5, 5]]], zone)).toBe(0);
  });
});

describe('polygon clipping', () => {
  it('unions overlapping squares', () => {
    const union = unionAll([square(0, 0, 10), [square(5, 0, 10)]]);
    expect(union).toHaveLength(1);
    expect(multiPolygonArea(union)).toBeCloseTo(150);
  });

  it('returns nothing for no input', () => {
    expect(unionAll([])).toEqual([]);
  });

  it('intersects multipolygons', () => {
    const overlap = intersectMultiPolygons([[square(0, 0, 10)]], [[square(5, 5, 10)]]);
    expect(multiPolygonArea(overlap)).toBeCloseTo(25);
    expect(intersectMultiPolygons([], [[square(0, 0, 1)]])).toEqual([]);
    expect(intersectMultiPolygons([[square(0, 0, 1)]], [[square(5, 5, 1)]])).toEqual([]);
  });
});
