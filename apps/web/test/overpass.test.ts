import { describe, expect, it, vi } from 'vitest';
import {
  assembleRings,
  bboxAreaKm2,
  buildOverpassQuery,
  classifyTags,
  fetchSiteFeatures,
  OverpassError,
  parseOverpass,
  type OverpassElement,
} from '../src/data/overpass';

const g = (pairs: [number, number][]) => pairs.map(([lon, lat]) => ({ lon, lat }));

describe('classifyTags', () => {
  it.each([
    [{ leisure: 'playground' }, 'playground'],
    [{ amenity: 'school' }, 'playground'],
    [{ highway: 'residential' }, 'road'],
    [{ highway: 'primary_link' }, 'road'],
    [{ highway: 'footway' }, 'path'],
    [{ highway: 'cycleway' }, 'path'],
    [{ amenity: 'parking' }, 'parking'],
    [{ building: 'house' }, 'building'],
    [{ leisure: 'pitch' }, 'sport'],
    [{ amenity: 'bench' }, 'amenity'],
    [{ leisure: 'picnic_table' }, 'amenity'],
    [{ leisure: 'park' }, 'boundary'],
    [{ landuse: 'recreation_ground' }, 'boundary'],
  ])('classifies %o as %s', (tags, category) => {
    expect(classifyTags(tags)).toBe(category);
  });

  it('ignores unrelated or negative tags', () => {
    expect(classifyTags({ natural: 'tree' })).toBeNull();
    expect(classifyTags({ building: 'no' })).toBeNull();
    expect(classifyTags({})).toBeNull();
  });
});

describe('buildOverpassQuery', () => {
  it('asks for every category inside the box, south-west first', () => {
    const query = buildOverpassQuery([-92.11, 46.8, -92.09, 46.82]);
    expect(query).toContain('[out:json][timeout:25];');
    expect(query).toContain('way["highway"](46.800000,-92.110000,46.820000,-92.090000);');
    expect(query).toContain('leisure');
    expect(query.trim().endsWith('out geom qt;')).toBe(true);
  });
});

describe('assembleRings', () => {
  it('joins fragments, reversing where needed, and drops open chains', () => {
    const rings = assembleRings([
      [
        [0, 0],
        [1, 0],
      ],
      [
        [1, 1],
        [1, 0],
      ],
      [
        [1, 1],
        [0, 1],
        [0, 0],
      ],
      [
        [5, 5],
        [6, 6],
      ],
    ]);
    expect(rings).toHaveLength(1);
    expect(rings[0]).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ]);
  });
});

describe('parseOverpass', () => {
  const elements: OverpassElement[] = [
    { type: 'node', id: 1, lat: 46.81, lon: -92.1, tags: { amenity: 'bench' } },
    {
      type: 'way',
      id: 2,
      tags: { highway: 'footway', name: 'Lakewalk' },
      geometry: g([
        [-92.1, 46.81],
        [-92.09, 46.81],
      ]),
    },
    {
      type: 'way',
      id: 3,
      tags: { leisure: 'playground' },
      geometry: g([
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
      ]),
    },
    {
      type: 'way',
      id: 4,
      tags: { leisure: 'park', name: 'Hilltop Park' },
      geometry: g([
        [0, 0],
        [2, 0],
        [2, 2],
        [0, 0],
      ]),
    },
    {
      type: 'relation',
      id: 5,
      tags: { type: 'multipolygon', amenity: 'parking' },
      members: [
        {
          type: 'way',
          role: 'outer',
          geometry: g([
            [0, 0],
            [3, 0],
            [3, 3],
          ]),
        },
        {
          type: 'way',
          role: 'outer',
          geometry: g([
            [3, 3],
            [0, 3],
            [0, 0],
          ]),
        },
        {
          type: 'way',
          role: 'inner',
          geometry: g([
            [1, 1],
            [2, 1],
            [2, 2],
            [1, 1],
          ]),
        },
      ],
    },
    {
      type: 'relation',
      id: 6,
      tags: { leisure: 'park' },
      members: [
        {
          type: 'way',
          role: 'outer',
          geometry: g([
            [0, 0],
            [5, 0],
            [5, 5],
            [0, 0],
          ]),
        },
      ],
    },
    {
      type: 'way',
      id: 7,
      tags: { highway: 'construction' },
      geometry: g([
        [0, 0],
        [1, 1],
      ]),
    },
    {
      type: 'way',
      id: 8,
      tags: { natural: 'wood' },
      geometry: g([
        [0, 0],
        [1, 1],
      ]),
    },
    { type: 'way', id: 9, tags: { highway: 'path' }, geometry: [{ lon: 0, lat: 0 }, null] },
    { type: 'node', id: 10, tags: { amenity: 'bench' } },
  ];
  const features = parseOverpass({ elements });

  it('keeps only classified, well-formed elements', () => {
    expect(features.map((f) => f.id)).toEqual([
      'osm/node/1',
      'osm/way/2',
      'osm/way/3',
      'osm/way/4',
      'osm/relation/5',
      'osm/relation/6',
    ]);
  });

  it('builds the right geometry for each kind', () => {
    const byId = Object.fromEntries(features.map((f) => [f.id, f]));
    expect(byId['osm/node/1']!.geometry.type).toBe('Point');
    expect(byId['osm/way/2']).toMatchObject({ category: 'path', name: 'Lakewalk', source: 'osm' });
    expect(byId['osm/way/2']!.geometry.type).toBe('LineString');
    expect(byId['osm/way/3']!.geometry.type).toBe('Polygon');
    // Park outlines become property lines.
    expect(byId['osm/way/4']!.geometry.type).toBe('LineString');
    expect(byId['osm/relation/6']!.geometry.type).toBe('LineString');
    const parking = byId['osm/relation/5']!.geometry;
    expect(parking.type).toBe('MultiPolygon');
    expect((parking as { coordinates: unknown[][][] }).coordinates[0]).toHaveLength(2);
  });

  it('copes with an empty response', () => {
    expect(parseOverpass({})).toEqual([]);
  });
});

describe('fetchSiteFeatures', () => {
  const bbox: [number, number, number, number] = [-92.11, 46.8, -92.09, 46.82];

  it('posts the query and parses the result', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        elements: [{ type: 'node', id: 1, lat: 1, lon: 2, tags: { amenity: 'bench' } }],
      }),
    );
    const features = await fetchSiteFeatures(bbox, {
      fetchImpl,
      endpoint: 'https://example.test/api',
    });
    expect(features).toHaveLength(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://example.test/api');
    expect(init.method).toBe('POST');
    expect(String(init.body)).toMatch(/^data=/);
  });

  it('explains busy servers and other failures', async () => {
    const busy = vi.fn(async () => new Response('', { status: 429 }));
    await expect(fetchSiteFeatures(bbox, { fetchImpl: busy })).rejects.toThrow(/busy/);
    const broken = vi.fn(async () => new Response('', { status: 500 }));
    await expect(fetchSiteFeatures(bbox, { fetchImpl: broken })).rejects.toBeInstanceOf(
      OverpassError,
    );
  });

  it('refuses areas that are too large', async () => {
    expect(bboxAreaKm2([-93, 46, -92, 47])).toBeGreaterThan(5000);
    await expect(fetchSiteFeatures([-93, 46, -92, 47])).rejects.toThrow(/larger than/);
  });
});
