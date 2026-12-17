import type { StyleSpecification } from 'maplibre-gl';
import { DEFAULT_TERRAIN_TILES, TERRAIN_ATTRIBUTION } from '../data/elevation';
import type { Basemap } from '../state/types';

const env = import.meta.env;

export const SATELLITE_TILES =
  env.VITE_SATELLITE_TILES ??
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const SATELLITE_ATTRIBUTION =
  env.VITE_SATELLITE_ATTRIBUTION ??
  'Imagery © <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a>, Maxar, Earthstar Geographics, and the GIS User Community';
export const STREET_TILES =
  env.VITE_STREET_TILES ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
export const TERRAIN_TILES = env.VITE_TERRAIN_TILES ?? DEFAULT_TERRAIN_TILES;

export const BASEMAP_LAYERS: Record<Basemap, string[]> = {
  satellite: ['basemap-satellite'],
  streets: ['basemap-streets'],
  plan: ['basemap-hillshade'],
};

export function createStyle(basemap: Basemap): StyleSpecification {
  const visible = (kind: Basemap) =>
    ({ visibility: basemap === kind ? 'visible' : 'none' }) as const;
  return {
    version: 8,
    sources: {
      satellite: {
        type: 'raster',
        tiles: [SATELLITE_TILES],
        tileSize: 256,
        maxzoom: 19,
        attribution: SATELLITE_ATTRIBUTION,
      },
      streets: {
        type: 'raster',
        tiles: [STREET_TILES],
        tileSize: 256,
        maxzoom: 19,
        attribution: OSM_ATTRIBUTION,
      },
      dem: {
        type: 'raster-dem',
        tiles: [TERRAIN_TILES],
        tileSize: 256,
        maxzoom: 15,
        encoding: 'terrarium',
        attribution: TERRAIN_ATTRIBUTION,
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#e9eee1' } },
      {
        id: 'basemap-satellite',
        type: 'raster',
        source: 'satellite',
        layout: visible('satellite'),
        paint: { 'raster-saturation': -0.15, 'raster-contrast': 0.05 },
      },
      {
        id: 'basemap-streets',
        type: 'raster',
        source: 'streets',
        layout: visible('streets'),
        paint: { 'raster-saturation': -0.35 },
      },
      {
        id: 'basemap-hillshade',
        type: 'hillshade',
        source: 'dem',
        layout: visible('plan'),
        paint: {
          'hillshade-exaggeration': 0.45,
          'hillshade-shadow-color': '#56634a',
          'hillshade-highlight-color': '#ffffff',
          'hillshade-accent-color': '#7d8c66',
        },
      },
    ],
  };
}
