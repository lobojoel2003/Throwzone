import { describe, expect, it } from 'vitest';
import {
  exportProject,
  fileSlug,
  importHazards,
  importProject,
  ImportError,
  isProjectFile,
} from '../src/data/geojson-io';
import { demoAnalysis, demoProject } from './fixtures';

describe('exportProject', () => {
  const project = demoProject();
  const analysis = demoAnalysis(project);
  const collection = exportProject(project, analysis, {
    appVersion: '1.0.0+build.7',
    now: new Date('2026-12-17T00:00:00Z'),
  });

  it('writes project metadata as a foreign member', () => {
    expect(collection.type).toBe('FeatureCollection');
    expect(collection.throwzone).toMatchObject({
      schema: 'throwzone/project@1',
      app: 'Throwzone 1.0.0+build.7',
      name: 'Riverbend Park (demo)',
      profileId: 'park',
      exportedAt: '2026-12-17T00:00:00.000Z',
    });
  });

  it('writes holes, tees, baskets, zones and conflicts', () => {
    const kinds = collection.features.map((f) => f.properties?.tz);
    expect(kinds.filter((k) => k === 'hole')).toHaveLength(9);
    expect(kinds.filter((k) => k === 'tee')).toHaveLength(9);
    expect(kinds.filter((k) => k === 'basket')).toHaveLength(9);
    expect(kinds.filter((k) => k === 'zone')).toHaveLength(27);
    expect(kinds.filter((k) => k === 'conflict')).toHaveLength(analysis.conflicts.length);
    const hole = collection.features.find((f) => f.properties?.tz === 'hole')!;
    expect(hole.properties).toMatchObject({ number: 1, par: 3, name: 'Picnic Grove' });
    expect(hole.properties!.status).toBe(analysis.holes[0]!.status);
  });

  it('exports without an analysis', () => {
    const plain = exportProject(project, null, { appVersion: '1' });
    expect(plain.features.some((f) => f.properties?.tz === 'zone')).toBe(false);
    expect(plain.features.find((f) => f.properties?.tz === 'hole')!.properties!.status).toBeNull();
  });

  it('round-trips through importProject', () => {
    const withHazard = {
      ...project,
      hazards: [
        {
          id: 'hz-1',
          category: 'boundary' as const,
          name: 'Parcel line',
          geometry: {
            type: 'LineString' as const,
            coordinates: [
              [-92.1, 46.81],
              [-92.09, 46.81],
            ] as [number, number][],
          },
          source: 'import',
        },
      ],
      ignoredFeatureIds: ['demo/path/9'],
    };
    const json = JSON.parse(JSON.stringify(exportProject(withHazard, null, { appVersion: '1' })));
    expect(isProjectFile(json)).toBe(true);
    const back = importProject(json);
    expect(back.name).toBe(project.name);
    expect(back.holes.map((h) => [h.id, h.number, h.name, h.par])).toEqual(
      project.holes.map((h) => [h.id, h.number, h.name, h.par]),
    );
    expect(back.holes[4]!.waypoints).toHaveLength(1);
    expect(back.holes[0]!.tee[0]).toBeCloseTo(project.holes[0]!.tee[0], 6);
    expect(back.hazards).toHaveLength(1);
    expect(back.hazards[0]).toMatchObject({ category: 'boundary', name: 'Parcel line' });
    expect(back.ignoredFeatureIds).toEqual(['demo/path/9']);
  });
});

describe('importProject', () => {
  it('renumbers holes and fills in defaults', () => {
    const project = importProject({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [
              [0, 0],
              [0.001, 0],
            ],
          },
          properties: { tz: 'hole', number: 4 },
        },
        {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [
              [0, 1],
              [0.001, 1],
            ],
          },
          properties: { tz: 'hole', number: 2, name: 'Second' },
        },
        {
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: [[0, 1]] },
          properties: { tz: 'hole', number: 9 },
        },
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [0, 0] },
          properties: { tz: 'hazard', category: 'nonsense' },
        },
      ],
    });
    expect(project.name).toBe('Imported course');
    expect(project.holes.map((h) => [h.number, h.name ?? null])).toEqual([
      [1, 'Second'],
      [2, null],
    ]);
    expect(project.hazards[0]!.category).toBe('path');
    expect(project.profileId).toBe('park');
  });

  it('rejects files without holes or hazards', () => {
    expect(() => importProject({ type: 'FeatureCollection', features: [] })).toThrow(ImportError);
    expect(() => importProject('nope')).toThrow(/not GeoJSON/);
    expect(() => importProject({ type: 'Topology' })).toThrow(/Expected a GeoJSON/);
  });
});

describe('importHazards', () => {
  it('reads any GeoJSON features as hazards', () => {
    const hazards = importHazards(
      {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: {
              type: 'LineString',
              coordinates: [
                [0, 0],
                [1, 1],
              ],
            },
            properties: { name: 'Lot 12' },
          },
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [0, 0] },
            properties: { category: 'amenity' },
          },
          { type: 'Feature', geometry: null, properties: {} },
          {
            type: 'Feature',
            geometry: { type: 'GeometryCollection', geometries: [] },
            properties: {},
          },
        ],
      },
      'boundary',
    );
    expect(hazards.map((h) => [h.category, h.name ?? null, h.source])).toEqual([
      ['boundary', 'Lot 12', 'import'],
      ['amenity', null, 'import'],
    ]);
  });

  it('accepts a single Feature and rejects empty input', () => {
    expect(
      importHazards(
        { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: null },
        'path',
      ),
    ).toHaveLength(1);
    expect(() => importHazards({ type: 'FeatureCollection', features: [] }, 'path')).toThrow(
      ImportError,
    );
  });

  it('is not mistaken for a project file', () => {
    expect(isProjectFile({ type: 'FeatureCollection', features: [] })).toBe(false);
    expect(isProjectFile(null)).toBe(false);
  });
});

describe('fileSlug', () => {
  it('makes safe file names', () => {
    expect(fileSlug('Riverbend Park (demo)')).toBe('riverbend-park-demo');
    expect(fileSlug('Café Hill — Back 9')).toBe('cafe-hill-back-9');
    expect(fileSlug('***')).toBe('course');
  });
});
