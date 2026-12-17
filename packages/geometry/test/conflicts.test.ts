import { describe, expect, it } from 'vitest';
import { analyzeCourse, statusFromCounts, type Conflict } from '../src/conflicts.js';
import { describeConflict } from '../src/format.js';
import { PARK_PROFILE, TOURNAMENT_PROFILE } from '../src/profiles.js';
import { at, box, hole, line, ORIGIN, point } from './helpers.js';

const byKind = (conflicts: Conflict[], kind: Conflict['kind']) =>
  conflicts.filter((c) => c.kind === kind);

describe('feature conflicts', () => {
  const h1 = hole(1, [0, 0], [100, 0]);

  it('flags a path through the landing zone as critical', () => {
    const analysis = analyzeCourse({
      holes: [h1],
      features: [
        line(
          'p1',
          'path',
          [
            [100, -50],
            [100, 50],
          ],
          'Lakeside Trail',
        ),
      ],
    });
    const [conflict] = analysis.conflicts;
    expect(conflict).toMatchObject({
      kind: 'feature',
      severity: 'critical',
      zone: 'landing',
      category: 'path',
      featureId: 'p1',
      featureName: 'Lakeside Trail',
      holeNumbers: [1],
    });
    expect(conflict!.distanceMeters).toBeCloseTo(0, 6);
    expect(conflict!.alongMeters).toBeCloseTo(100, 1);
    expect(conflict!.title).toBe('Path “Lakeside Trail” crosses the landing zone of hole 1');
    expect(conflict!.geometry.type).toBe('MultiLineString');
    expect(analysis.status).toBe('unsafe');
    expect(analysis.holes[0]!.status).toBe('unsafe');
  });

  it('rates a path crossing only the cone as a warning', () => {
    const analysis = analyzeCourse({
      holes: [h1],
      features: [
        line('p2', 'path', [
          [50, -60],
          [50, 60],
        ]),
      ],
    });
    expect(analysis.conflicts[0]).toMatchObject({ severity: 'warning', zone: 'spread' });
    expect(analysis.conflicts[0]!.alongMeters).toBeCloseTo(50, 1);
    expect(analysis.status).toBe('review');
  });

  it('rates a road in the cone as critical', () => {
    const analysis = analyzeCourse({
      holes: [h1],
      features: [
        line('r1', 'road', [
          [50, -60],
          [50, 60],
        ]),
      ],
    });
    expect(analysis.conflicts[0]!.severity).toBe('critical');
  });

  it('reports a near miss in the clearance buffer', () => {
    // Cone half-width at 60 m is about 22.5 m; the buffer adds 15 m more.
    const analysis = analyzeCourse({
      holes: [h1],
      features: [
        line('p3', 'path', [
          [20, 30],
          [80, 30],
        ]),
      ],
    });
    const [conflict] = analysis.conflicts;
    expect(conflict).toMatchObject({ zone: 'clearance', severity: 'notice' });
    expect(conflict!.distanceMeters).toBeCloseTo(30, 1);
    expect(conflict!.title).toBe('Path is within the safety buffer of hole 1');
    expect(conflict!.mitigation).toMatch(/^Near miss: keep the safety buffer/);
  });

  it('ignores features well clear of the hole', () => {
    const analysis = analyzeCourse({
      holes: [h1],
      features: [
        line('far', 'road', [
          [0, 300],
          [100, 300],
        ]),
      ],
    });
    expect(analysis.conflicts).toEqual([]);
    expect(analysis.status).toBe('clear');
  });

  it('lights up only the part of a playground inside the envelope', () => {
    const analysis = analyzeCourse({
      holes: [h1],
      features: [box('pg', 'playground', [60, 15], [90, 60])],
    });
    const [conflict] = analysis.conflicts;
    expect(conflict).toMatchObject({ category: 'playground', severity: 'critical' });
    expect(conflict!.geometry.type).toBe('MultiPolygon');
    const ring = (conflict!.geometry as { coordinates: number[][][][] }).coordinates[0]![0]!;
    const maxLat = Math.max(...ring.map((p) => p[1]!));
    expect(maxLat).toBeLessThan(at(0, 60)[1]);
  });

  it('flags a playground that swallows the whole fairway', () => {
    const analysis = analyzeCourse({
      holes: [hole(1, [10, 10], [40, 10])],
      features: [box('big', 'playground', [-200, -200], [200, 200])],
    });
    expect(analysis.conflicts[0]).toMatchObject({ severity: 'critical', distanceMeters: 0 });
    expect(analysis.conflicts[0]!.alongMeters).toBe(0);
  });

  it('checks point features such as benches', () => {
    const analysis = analyzeCourse({
      holes: [h1],
      features: [point('bench', 'amenity', [102, 3])],
    });
    expect(analysis.conflicts[0]).toMatchObject({ zone: 'landing', severity: 'warning' });
    expect(analysis.conflicts[0]!.title).toBe('Seating area is in the landing zone of hole 1');
    expect(analysis.conflicts[0]!.geometry.type).toBe('Point');
  });

  it('checks multi-geometries and skips empty ones', () => {
    const analysis = analyzeCourse({
      holes: [h1],
      features: [
        {
          id: 'mp',
          category: 'amenity',
          geometry: { type: 'MultiPoint', coordinates: [at(100, 0), at(100, 400)] },
        },
        {
          id: 'mls',
          category: 'path',
          geometry: {
            type: 'MultiLineString',
            coordinates: [
              [at(100, -50), at(100, 50)],
              [at(400, 0), at(500, 0)],
            ],
          },
        },
        {
          id: 'mpoly',
          category: 'parking',
          geometry: {
            type: 'MultiPolygon',
            coordinates: [[[at(95, -5), at(105, -5), at(105, 5), at(95, 5), at(95, -5)]]],
          },
        },
        { id: 'empty', category: 'path', geometry: { type: 'LineString', coordinates: [] } },
      ],
    });
    expect(analysis.conflicts.map((c) => c.featureId).sort()).toEqual(['mls', 'mp', 'mpoly']);
  });

  it('flags a property line the cone runs across', () => {
    const analysis = analyzeCourse({
      holes: [h1],
      features: [
        line('park', 'boundary', [
          [123, -100],
          [123, 100],
        ]),
      ],
    });
    expect(analysis.conflicts[0]).toMatchObject({
      category: 'boundary',
      zone: 'spread',
      severity: 'warning',
    });
  });
});

describe('hole-to-hole conflicts', () => {
  it('flags fairways that cross', () => {
    const analysis = analyzeCourse({
      holes: [hole(1, [0, 0], [100, 0]), hole(2, [50, -50], [50, 50])],
    });
    const [crossing] = byKind(analysis.conflicts, 'crossing');
    expect(crossing).toMatchObject({ severity: 'critical', holeNumbers: [1, 2] });
    expect(crossing!.alongMeters).toBeCloseTo(50, 1);
    expect(crossing!.geometry.type).toBe('Point');
    expect(describeConflict(crossing!)).toBe(
      'Fairways of holes 1 and 2 cross, 50 m from the tee of hole 1.',
    );
  });

  it('flags a tee placed in another hole’s line of fire', () => {
    const analysis = analyzeCourse({
      holes: [hole(1, [0, 0], [100, 0]), hole(2, [60, 5], [60, 120])],
    });
    const exposure = byKind(analysis.conflicts, 'tee-exposure').find((c) => c.holeNumbers[0] === 1);
    expect(exposure).toMatchObject({ severity: 'critical', zone: 'spread', holeNumbers: [1, 2] });
  });

  it('flags the next tee placed behind the previous basket', () => {
    const analysis = analyzeCourse({
      holes: [hole(1, [0, 0], [100, 0]), hole(2, [112, 0], [112, 100])],
    });
    const exposure = byKind(analysis.conflicts, 'tee-exposure')[0];
    expect(exposure).toMatchObject({ severity: 'critical', holeNumbers: [1, 2] });
  });

  it('downgrades a tee whose waiting area only touches the envelope', () => {
    // Cone half-width at 50 m is about 19 m; the tee sits 22 m out with a 6 m tee area.
    const analysis = analyzeCourse({
      holes: [hole(1, [0, 0], [100, 0]), hole(2, [50, 22], [50, 140])],
    });
    const exposure = byKind(analysis.conflicts, 'tee-exposure').find((c) => c.holeNumbers[0] === 1);
    expect(exposure).toMatchObject({ severity: 'warning' });
    expect(exposure!.title).toMatch(/stand at the edge/);
  });

  it('notes a tee inside the safety buffer', () => {
    const analysis = analyzeCourse({
      holes: [hole(1, [0, 0], [100, 0]), hole(2, [50, 33], [50, 160])],
    });
    const exposure = byKind(analysis.conflicts, 'tee-exposure').find((c) => c.holeNumbers[0] === 1);
    expect(exposure).toMatchObject({ severity: 'notice', zone: 'clearance' });
  });

  it('flags a basket inside another hole’s landing zone', () => {
    const analysis = analyzeCourse({
      holes: [hole(1, [0, 0], [100, 0]), hole(2, [100, 120], [104, 4])],
    });
    const exposure = byKind(analysis.conflicts, 'basket-exposure').find(
      (c) => c.holeNumbers[0] === 1,
    );
    expect(exposure).toMatchObject({ severity: 'critical', zone: 'landing' });
  });

  it('warns about a basket in another hole’s cone and notes a touching putting area', () => {
    const inCone = analyzeCourse({
      holes: [hole(1, [0, 0], [100, 0]), hole(2, [50, 130], [50, 10])],
    });
    expect(
      byKind(inCone.conflicts, 'basket-exposure').find((c) => c.holeNumbers[0] === 1),
    ).toMatchObject({ severity: 'warning' });

    const touching = analyzeCourse({
      holes: [hole(1, [0, 0], [100, 0]), hole(2, [50, 140], [50, 27])],
    });
    const notice = byKind(touching.conflicts, 'basket-exposure').find(
      (c) => c.holeNumbers[0] === 1,
    );
    expect(notice).toMatchObject({ severity: 'notice' });
    expect(notice!.title).toMatch(/Putting area of hole 2 touches/);
  });

  it('reports parallel fairways that share space', () => {
    const analysis = analyzeCourse({
      holes: [hole(1, [0, 0], [100, 0]), hole(2, [0, 45], [100, 45])],
    });
    const overlaps = byKind(analysis.conflicts, 'fairway-overlap');
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]!.areaMeters2).toBeGreaterThan(25);
    expect(overlaps[0]!.geometry.type).toBe('MultiPolygon');
    expect(describeConflict(overlaps[0]!)).toMatch(/Holes 1 and 2 share fairway space: [\d,]+ m²/);
  });

  it('rates overlapping landing zones as critical', () => {
    const analysis = analyzeCourse({
      holes: [hole(1, [0, 0], [100, 0]), hole(2, [0, 40], [100, 20])],
    });
    const overlap = byKind(analysis.conflicts, 'fairway-overlap')[0];
    expect(overlap).toMatchObject({ severity: 'critical', zone: 'landing' });
    // The weaker basket exposures are still listed alongside it.
    expect(byKind(analysis.conflicts, 'basket-exposure').length).toBeGreaterThan(0);
  });

  it('leaves well separated holes alone', () => {
    const analysis = analyzeCourse({
      holes: [hole(1, [0, 0], [100, 0]), hole(2, [0, 200], [100, 200])],
    });
    expect(analysis.conflicts).toEqual([]);
    expect(analysis.totalLengthMeters).toBeCloseTo(200, 1);
  });
});

describe('analyzeCourse', () => {
  const course = {
    holes: [hole(2, [0, 100], [80, 100]), hole(1, [0, 0], [100, 0])],
    features: [
      line('p', 'path', [
        [50, -60],
        [50, 60],
      ]),
      box('pg', 'playground', [95, -5], [110, 5]),
    ],
  };

  it('sorts holes by number and conflicts by severity', () => {
    const analysis = analyzeCourse(course);
    expect(analysis.holes.map((h) => h.hole.number)).toEqual([1, 2]);
    const ranks = analysis.conflicts.map((c) => c.severity);
    expect(ranks.indexOf('critical')).toBeLessThan(ranks.lastIndexOf('warning'));
    expect(analysis.counts.critical).toBeGreaterThan(0);
  });

  it('is deterministic', () => {
    const a = analyzeCourse(course);
    const b = analyzeCourse(course);
    expect(a.conflicts.map((c) => c.id)).toEqual(b.conflicts.map((c) => c.id));
  });

  it('reports per-hole measurements and geometry', () => {
    const analysis = analyzeCourse(course);
    const h1 = analysis.holes[0]!;
    expect(h1.lengthMeters).toBeCloseTo(100, 3);
    expect(h1.bearingDeg).toBeCloseTo(90, 1);
    expect(h1.geometry.centerline.coordinates).toHaveLength(2);
    expect(h1.geometry.envelope.coordinates.length).toBeGreaterThan(0);
    expect(h1.conflictIds.length).toBe(h1.counts.critical + h1.counts.warning + h1.counts.notice);
  });

  it('accepts a profile and an origin', () => {
    const tight = analyzeCourse(course, { profile: TOURNAMENT_PROFILE, origin: ORIGIN });
    expect(tight.profile.id).toBe('tournament');
    expect(tight.origin).toEqual(ORIGIN);
    const wide = analyzeCourse(course, { profile: PARK_PROFILE });
    expect(wide.conflicts.length).toBeGreaterThanOrEqual(tight.conflicts.length);
  });

  it('handles an empty course', () => {
    const analysis = analyzeCourse({ holes: [] });
    expect(analysis.holes).toEqual([]);
    expect(analysis.status).toBe('clear');
  });

  it('derives status from counts', () => {
    expect(statusFromCounts({ critical: 1, warning: 0, notice: 0 })).toBe('unsafe');
    expect(statusFromCounts({ critical: 0, warning: 2, notice: 0 })).toBe('review');
    expect(statusFromCounts({ critical: 0, warning: 0, notice: 5 })).toBe('clear');
  });
});
