import { describe, expect, it, vi } from 'vitest';
import {
  decodeImageData,
  decodeTerrarium,
  ElevationSampler,
  sampleGrid,
  tilePixel,
} from '../src/data/elevation';

describe('tilePixel', () => {
  it('finds the tile and pixel of a position', () => {
    expect(tilePixel([0, 0], 1)).toEqual({ x: 1, y: 1, px: 0, py: 0 });
    const { x, y, px, py } = tilePixel([-92.1, 46.81], 15);
    // Standard slippy-map formula, written out independently.
    const lat = (46.81 * Math.PI) / 180;
    const expectedY = ((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * 2 ** 15;
    expect([x, y]).toEqual([Math.floor(((-92.1 + 180) / 360) * 2 ** 15), Math.floor(expectedY)]);
    expect(px).toBeGreaterThanOrEqual(0);
    expect(px).toBeLessThan(256);
    expect(py).toBeGreaterThanOrEqual(0);
    expect(py).toBeLessThan(256);
  });

  it('clamps the poles and the antimeridian', () => {
    expect(tilePixel([180, 89.9], 2).x).toBe(3);
    expect(tilePixel([0, -89.9], 2).y).toBe(3);
  });
});

describe('terrarium decoding', () => {
  it('decodes RGB to metres', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    expect(decodeTerrarium(129, 44, 128)).toBe(300.5);
  });

  it('decodes image data and samples it bilinearly', () => {
    const data = new Uint8ClampedArray([
      128, 0, 0, 255, 128, 10, 0, 255, 128, 20, 0, 255, 128, 30, 0, 255,
    ]);
    const grid = decodeImageData(data, 2);
    expect(Array.from(grid)).toEqual([0, 10, 20, 30]);
    expect(sampleGrid(grid, 2, 1, 1)).toBe(15);
    expect(sampleGrid(grid, 2, 0, 0)).toBe(0);
  });
});

describe('ElevationSampler', () => {
  it('builds tile URLs, caches tiles and returns rounded values', async () => {
    const loadTile = vi.fn(async () => ({
      grid: new Float32Array(256 * 256).fill(312.345),
      size: 256,
    }));
    const sampler = new ElevationSampler('https://tiles.test/{z}/{x}/{y}.png', 15, loadTile);
    expect(sampler.tileUrl(1, 2)).toBe('https://tiles.test/15/1/2.png');
    expect(await sampler.sample([-92.1, 46.81])).toBe(312.3);
    expect(await sampler.sample([-92.1, 46.8101])).toBe(312.3);
    expect(loadTile).toHaveBeenCalledTimes(1);
  });

  it('returns null when a tile cannot be loaded, and retries later', async () => {
    const loadTile = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ grid: new Float32Array(4).fill(5), size: 2 });
    const sampler = new ElevationSampler(undefined, 15, loadTile);
    expect(await sampler.sample([0, 0])).toBeNull();
    expect(await sampler.sample([0, 0])).toBe(5);
  });
});
