import { describe, expect, it } from 'vitest';
import type { Conflict } from '../src/conflicts.js';
import {
  describeConflict,
  feetToMeters,
  formatArea,
  formatDistance,
  formatElevation,
  metersToFeet,
  statusLabel,
} from '../src/format.js';

const base: Conflict = {
  id: 'x',
  kind: 'feature',
  severity: 'warning',
  zone: 'spread',
  holeIds: ['h1'],
  holeNumbers: [1],
  distanceMeters: 12.4,
  alongMeters: 61,
  title: 'Path crosses the errant-throw cone of hole 1',
  mitigation: '',
  geometry: { type: 'Point', coordinates: [0, 0] },
};

describe('units', () => {
  it('converts between feet and metres', () => {
    expect(metersToFeet(0.3048)).toBeCloseTo(1, 10);
    expect(feetToMeters(10)).toBeCloseTo(3.048, 10);
  });

  it('formats distances', () => {
    expect(formatDistance(35.4)).toBe('35 m');
    expect(formatDistance(100, 'imperial')).toBe('328 ft');
    expect(formatDistance(1234.5)).toBe('1,235 m');
    expect(formatDistance(Number.NaN)).toBe('—');
  });

  it('formats areas', () => {
    expect(formatArea(120)).toBe('120 m²');
    expect(formatArea(120, 'imperial')).toBe('1,292 ft²');
    expect(formatArea(Number.POSITIVE_INFINITY)).toBe('—');
  });

  it('formats elevation changes with a sign', () => {
    expect(formatElevation(4.2)).toBe('+4 m');
    expect(formatElevation(-4, 'imperial')).toBe('−13 ft');
    expect(formatElevation(0.2)).toBe('±0 m');
    expect(formatElevation(null)).toBe('—');
  });
});

describe('describeConflict', () => {
  it('describes feature conflicts with distances', () => {
    expect(describeConflict(base)).toBe(
      'Path crosses the errant-throw cone of hole 1: 12 m from the fairway line, 61 m from the tee.',
    );
    expect(describeConflict({ ...base, distanceMeters: 0 }, 'imperial')).toBe(
      'Path crosses the errant-throw cone of hole 1, 200 ft from the tee.',
    );
  });

  it('describes exposures', () => {
    expect(
      describeConflict({
        ...base,
        kind: 'tee-exposure',
        title: 'Tee of hole 2 is in the errant-throw cone of hole 1',
      }),
    ).toBe('Tee of hole 2 is in the errant-throw cone of hole 1, 12 m from its fairway line.');
    expect(describeConflict({ ...base, kind: 'basket-exposure', title: 'B' })).toBe(
      'B, 12 m from its fairway line.',
    );
  });

  it('describes overlaps with and without an area', () => {
    expect(
      describeConflict({ ...base, kind: 'fairway-overlap', title: 'Overlap', areaMeters2: 80 }),
    ).toBe('Overlap: 80 m² of overlapping envelope.');
    expect(describeConflict({ ...base, kind: 'fairway-overlap', title: 'Overlap' })).toBe(
      'Overlap: 0 m² of overlapping envelope.',
    );
  });
});

describe('statusLabel', () => {
  it('names each status', () => {
    expect(statusLabel('clear')).toBe('No conflicts found');
    expect(statusLabel('review')).toBe('Review recommended');
    expect(statusLabel('unsafe')).toBe('Changes required');
  });
});
