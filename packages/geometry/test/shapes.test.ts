import { describe, expect, it } from 'vitest';
import { pointInRing } from '../src/clip.js';
import {
  bboxesIntersect,
  bboxOfPoints,
  circle,
  closeRing,
  cone,
  ellipse,
  ensureCounterClockwise,
  multiPolygonArea,
  offsetConvex,
  signedArea,
} from '../src/shapes.js';
import { distance, type Vec2 } from '../src/vec.js';

const DEG = Math.PI / 180;

describe('rings', () => {
  it('closes rings and drops duplicate points', () => {
    const ring = closeRing([
      [0, 0],
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
    ]);
    expect(ring).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
    ]);
  });

  it('computes signed area and orientation', () => {
    const ccw: Vec2[] = [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
      [0, 0],
    ];
    expect(signedArea(ccw)).toBe(4);
    const cw = [...ccw].reverse();
    expect(signedArea(cw)).toBe(-4);
    expect(signedArea(ensureCounterClockwise(cw))).toBe(4);
  });

  it('subtracts holes from multipolygon area', () => {
    const outer = closeRing([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]);
    const hole = closeRing([
      [2, 2],
      [4, 2],
      [4, 4],
      [2, 4],
    ]);
    expect(multiPolygonArea([[outer, hole]])).toBe(96);
  });
});

describe('circle and ellipse', () => {
  it('approximates the area of a circle', () => {
    expect(Math.abs(signedArea(circle([5, 5], 10, 96)))).toBeCloseTo(Math.PI * 100, -1);
  });

  it('orients an ellipse along its angle', () => {
    const ring = ellipse([0, 0], 20, 5, 90 * DEG);
    expect(pointInRing([0, 18], ring)).toBe(true);
    expect(pointInRing([18, 0], ring)).toBe(false);
  });
});

describe('cone', () => {
  const ring = cone([0, 0], 0, 15 * DEG, 3, 100);

  it('is counter-clockwise and closed', () => {
    expect(signedArea(ring)).toBeGreaterThan(0);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
  });

  it('starts at the given half-width', () => {
    expect(pointInRing([0.5, 2.9], ring)).toBe(true);
    expect(pointInRing([0.5, 3.5], ring)).toBe(false);
  });

  it('opens at the spread angle and reaches the given distance', () => {
    const halfWidthAt80 = 3 + 80 * Math.tan(15 * DEG);
    expect(pointInRing([80, halfWidthAt80 - 0.5], ring)).toBe(true);
    expect(pointInRing([80, halfWidthAt80 + 0.5], ring)).toBe(false);
    expect(pointInRing([99.5, 0], ring)).toBe(true);
    expect(pointInRing([100.5, 0], ring)).toBe(false);
  });

  it('does not extend behind the tee', () => {
    expect(pointInRing([-1, 0], ring)).toBe(false);
  });

  it('copes with a zero start width', () => {
    const sharp = cone([0, 0], 0, 10 * DEG, 0, 50);
    expect(pointInRing([25, 0], sharp)).toBe(true);
    expect(signedArea(sharp)).toBeGreaterThan(0);
  });
});

describe('offsetConvex', () => {
  it('grows a square by the distance on every side', () => {
    const square = closeRing([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]);
    const grown = offsetConvex(square, 2);
    expect(pointInRing([-1.9, 5], grown)).toBe(true);
    expect(pointInRing([-2.1, 5], grown)).toBe(false);
    expect(pointInRing([5, 11.9], grown)).toBe(true);
    // Corners are rounded, not mitred.
    expect(pointInRing([-1.8, -1.8], grown)).toBe(false);
    const area = Math.abs(signedArea(grown));
    expect(area).toBeGreaterThan(100 + 4 * 20 + Math.PI * 4 * 0.97);
    expect(area).toBeLessThan(100 + 4 * 20 + Math.PI * 4 * 1.01);
  });

  it('accepts clockwise input', () => {
    const square = closeRing([
      [0, 0],
      [0, 10],
      [10, 10],
      [10, 0],
    ]);
    expect(pointInRing([11.5, 5], offsetConvex(square, 2))).toBe(true);
  });

  it('turns a single point into a circle and nothing into nothing', () => {
    const disc = offsetConvex([[3, 3]], 5);
    expect(pointInRing([7.5, 3], disc)).toBe(true);
    expect(offsetConvex([], 5)).toEqual([]);
  });

  it('keeps every vertex of the result at least the distance away from the source', () => {
    const source = circle([0, 0], 10, 32);
    const grown = offsetConvex(source, 4);
    for (const p of grown) expect(distance(p, [0, 0])).toBeGreaterThan(13.9);
  });
});

describe('bounding boxes', () => {
  it('computes and compares boxes', () => {
    const a = bboxOfPoints([
      [0, 0],
      [5, 5],
    ]);
    const b = bboxOfPoints([
      [6, 6],
      [8, 8],
    ]);
    expect(a).toEqual([0, 0, 5, 5]);
    expect(bboxesIntersect(a, b)).toBe(false);
    expect(bboxesIntersect(a, b, 1.5)).toBe(true);
  });
});
