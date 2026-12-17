import type { LngLat } from '@throwzone/geometry';

/** Mapzen/Tilezen Terrain Tiles, hosted on AWS Open Data. Free, no key, CORS-enabled. */
export const DEFAULT_TERRAIN_TILES =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export const TERRAIN_ATTRIBUTION =
  'Elevation: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles</a> (Mapzen, AWS Open Data)';

export interface TilePixel {
  /** Tile column and row. */
  x: number;
  y: number;
  /** Pixel position inside the tile, fractional. */
  px: number;
  py: number;
}

/** Web Mercator tile and in-tile pixel for a position at a zoom level. */
export function tilePixel([lng, lat]: LngLat, zoom: number, tileSize = 256): TilePixel {
  const scale = 2 ** zoom;
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sin = Math.sin((clampedLat * Math.PI) / 180);
  const worldX = ((lng + 180) / 360) * scale;
  const worldY = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale;
  const x = Math.min(scale - 1, Math.max(0, Math.floor(worldX)));
  const y = Math.min(scale - 1, Math.max(0, Math.floor(worldY)));
  return { x, y, px: (worldX - x) * tileSize, py: (worldY - y) * tileSize };
}

/** Decode a Terrarium-encoded pixel to metres above sea level. */
export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/** Bilinear sample of a decoded elevation grid at a fractional pixel. */
export function sampleGrid(grid: Float32Array, size: number, px: number, py: number): number {
  const x = Math.max(0, Math.min(size - 1, px - 0.5));
  const y = Math.max(0, Math.min(size - 1, py - 0.5));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(size - 1, x0 + 1);
  const y1 = Math.min(size - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const at = (cx: number, cy: number) => grid[cy * size + cx]!;
  const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx;
  const bottom = at(x0, y1) * (1 - fx) + at(x1, y1) * fx;
  return top * (1 - fy) + bottom * fy;
}

export function decodeImageData(data: Uint8ClampedArray, size: number): Float32Array {
  const grid = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    grid[i] = decodeTerrarium(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
  }
  return grid;
}

type TileLoader = (url: string) => Promise<{ grid: Float32Array; size: number }>;

async function loadTileInBrowser(url: string): Promise<{ grid: Float32Array; size: number }> {
  const response = await fetch(url, { mode: 'cors' });
  if (!response.ok) throw new Error(`Terrain tile request failed (HTTP ${response.status})`);
  const bitmap = await createImageBitmap(await response.blob());
  const size = bitmap.width;
  const canvas =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(size, size)
      : Object.assign(document.createElement('canvas'), { width: size, height: size });
  const context = canvas.getContext('2d', { willReadFrequently: true }) as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) throw new Error('Canvas 2D is not available');
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(0, 0, size, size);
  bitmap.close();
  return { grid: decodeImageData(data, size), size };
}

/** Reads ground elevation from Terrarium PNG tiles, caching tiles in memory. */
export class ElevationSampler {
  private readonly tiles = new Map<string, Promise<{ grid: Float32Array; size: number }>>();

  constructor(
    private readonly template: string = DEFAULT_TERRAIN_TILES,
    private readonly zoom = 15,
    private readonly loadTile: TileLoader = loadTileInBrowser,
  ) {}

  tileUrl(x: number, y: number): string {
    return this.template
      .replace('{z}', String(this.zoom))
      .replace('{x}', String(x))
      .replace('{y}', String(y));
  }

  /** Elevation in metres, or `null` if the tile cannot be read. */
  async sample(position: LngLat): Promise<number | null> {
    const { x, y, px, py } = tilePixel(position, this.zoom);
    const url = this.tileUrl(x, y);
    let tile = this.tiles.get(url);
    if (!tile) {
      tile = this.loadTile(url);
      this.tiles.set(url, tile);
      tile.catch(() => this.tiles.delete(url));
    }
    try {
      const { grid, size } = await tile;
      const scale = size / 256;
      const value = sampleGrid(grid, size, px * scale, py * scale);
      return Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
    } catch {
      return null;
    }
  }
}
