import { describe, expect, it } from 'vitest';
import { analyzeCourse } from '../src/conflicts.js';
import { analysisToGeoJSON, toLocalShape } from '../src/geojson.js';
import { createProjection } from '../src/projection.js';
import type { Geometry } from '../src/types.js';
import { at, hole, line, ORIGIN } from './helpers.js';

const projection = createProjection(ORIGIN);

describe('toLocalShape', () => {
  it('converts every supported geometry', () => {
    const geometries: Geometry[] = [
      { type: 'Point', coordinates: at(1, 2) },
      { type: 'MultiPoint', coordinates: [at(1, 2), at(3, 4)] },
      { type: 'LineString', coordinates: [at(0, 0), at(10, 0)] },
      { type: 'MultiLineString', coordinates: [[at(0, 0), at(10, 0)]] },
      { type: 'Polygon', coordinates: [[at(0, 0), at(5, 0), at(5, 5), at(0, 0)]] },
      { type: 'MultiPolygon', coordinates: [[[at(0, 0), at(5, 0), at(5, 5), at(0, 0)]]] },
    ];
    const kinds = geometries.map((g) => toLocalShape(g, projection)?.kind);
    expect(kinds).toEqual(['point', 'point', 'line', 'line', 'polygon', 'polygon']);
    const shape = toLocalShape(geometries[0]!, projection)!;
    expect(shape.points[0]![0]).toBeCloseTo(1, 6);
    expect(shape.bbox[1]).toBeCloseTo(2, 6);
  });

  it('rejects empty, degenerate and unknown geometry', () => {
    expect(toLocalShape({ type: 'LineString', coordinates: [] }, projection)).toBeNull();
    expect(toLocalShape({ type: 'LineString', coordinates: [at(0, 0)] }, projection)).toBeNull();
    expect(
      toLocalShape({ type: 'Polygon', coordinates: [[at(0, 0), at(1, 1)]] }, projection),
    ).toBeNull();
    expect(
      toLocalShape({ type: 'GeometryCollection' } as unknown as Geometry, projection),
    ).toBeNull();
    expect(
      toLocalShape(
        { type: 'Point', coordinates: [Number.NaN, 1] as unknown as [number, number] },
        projection,
      ),
    ).toBeNull();
  });
});

describe('analysisToGeoJSON', () => {
  it('flattens holes and conflicts into one collection', () => {
    const analysis = analyzeCourse({
      holes: [hole(1, [0, 0], [100, 0], { par: 3 })],
      features: [
        line('p', 'path', [
          [100, -40],
          [100, 40],
        ]),
      ],
    });
    const collection = analysisToGeoJSON(analysis);
    const layers = collection.features.map((f) => f.properties.layer);
    expect(layers).toEqual([
      'clearance',
      'spread',
      'landing',
      'centerline',
      'tee',
      'basket',
      'conflict',
    ]);
    const centerline = collection.features[3]!;
    expect(centerline.properties).toMatchObject({ number: 1, par: 3, critical: 1 });
    const conflict = collection.features[6]!;
    expect(conflict.properties).toMatchObject({ kind: 'feature', severity: 'critical' });
    expect(conflict.properties).not.toHaveProperty('geometry');
    // Coordinates are rounded to 7 decimals.
    const [lng] = (collection.features[4]!.geometry as { coordinates: number[] }).coordinates;
    expect(String(lng).split('.')[1]!.length).toBeLessThanOrEqual(7);
  });
});
