import { FEATURE_CATEGORIES, type FeatureCategory } from '@throwzone/geometry';
import type { ExpressionSpecification, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import { CATEGORY_COLOR, SEVERITY_COLOR, STATUS_COLOR } from './colors';

export const SOURCES = ['tz-site', 'tz-zones', 'tz-lines', 'tz-conflicts', 'tz-draft'] as const;
export type SourceId = (typeof SOURCES)[number];

const categoryColor: ExpressionSpecification = [
  'match',
  ['get', 'category'],
  ...FEATURE_CATEGORIES.flatMap((c) => [c, CATEGORY_COLOR[c]]),
  '#ffffff',
] as unknown as ExpressionSpecification;

const statusColor: ExpressionSpecification = [
  'match',
  ['get', 'status'],
  'unsafe',
  STATUS_COLOR.unsafe,
  'review',
  STATUS_COLOR.review,
  STATUS_COLOR.clear,
];

const severityColor: ExpressionSpecification = [
  'match',
  ['get', 'severity'],
  'critical',
  SEVERITY_COLOR.critical,
  'warning',
  SEVERITY_COLOR.warning,
  SEVERITY_COLOR.notice,
];

const isPolygon: ExpressionSpecification = [
  'in',
  ['geometry-type'],
  ['literal', ['Polygon', 'MultiPolygon']],
];
const isLine: ExpressionSpecification = [
  'in',
  ['geometry-type'],
  ['literal', ['LineString', 'MultiLineString']],
];
const isPoint: ExpressionSpecification = [
  'in',
  ['geometry-type'],
  ['literal', ['Point', 'MultiPoint']],
];
const selected = ['boolean', ['get', 'selected'], false] as ExpressionSpecification;
const focused = ['boolean', ['get', 'focused'], false] as ExpressionSpecification;
const byZoom = (z14: number, z19: number): ExpressionSpecification => [
  'interpolate',
  ['exponential', 1.6],
  ['zoom'],
  14,
  z14,
  19,
  z19,
];

export const SITE_LAYERS = [
  'site-fill',
  'site-outline',
  'site-road-casing',
  'site-line',
  'site-line-dashed',
  'site-point',
];
export const ZONE_LAYERS = ['zone-clearance', 'zone-spread', 'zone-landing', 'zone-outline'];
export const HOLE_HIT_LAYERS = ['zone-landing', 'zone-spread', 'hole-line'];
export const CONFLICT_LAYERS = ['conflict-fill', 'conflict-line', 'conflict-point'];

function categoryIs(categories: FeatureCategory[]): ExpressionSpecification {
  return ['in', ['get', 'category'], ['literal', categories]];
}

export const OVERLAY_LAYERS: LayerSpecification[] = [
  {
    id: 'site-fill',
    type: 'fill',
    source: 'tz-site',
    filter: isPolygon,
    paint: { 'fill-color': categoryColor, 'fill-opacity': 0.22 },
  },
  {
    id: 'site-outline',
    type: 'line',
    source: 'tz-site',
    filter: isPolygon,
    paint: { 'line-color': categoryColor, 'line-width': 1.2, 'line-opacity': 0.85 },
  },
  {
    id: 'site-road-casing',
    type: 'line',
    source: 'tz-site',
    filter: ['all', isLine, categoryIs(['road'])],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#0f172a', 'line-opacity': 0.55, 'line-width': byZoom(4, 22) },
  },
  {
    id: 'site-line',
    type: 'line',
    source: 'tz-site',
    filter: ['all', isLine, ['!', categoryIs(['path', 'boundary'])]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': categoryColor,
      'line-opacity': 0.85,
      'line-width': [
        'interpolate',
        ['exponential', 1.6],
        ['zoom'],
        14,
        ['case', ['==', ['get', 'category'], 'road'], 2.2, 1.2],
        19,
        ['case', ['==', ['get', 'category'], 'road'], 16, 5],
      ],
    },
  },
  {
    id: 'site-line-dashed',
    type: 'line',
    source: 'tz-site',
    filter: ['all', isLine, categoryIs(['path', 'boundary'])],
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': categoryColor,
      'line-opacity': 0.9,
      'line-width': byZoom(1.4, 5),
      'line-dasharray': [2, 1.5],
    },
  },
  {
    id: 'site-point',
    type: 'circle',
    source: 'tz-site',
    filter: isPoint,
    paint: {
      'circle-color': categoryColor,
      'circle-radius': byZoom(2.5, 7),
      'circle-stroke-color': '#0f172a',
      'circle-stroke-width': 1,
    },
  },
  {
    id: 'zone-clearance',
    type: 'line',
    source: 'tz-zones',
    filter: ['==', ['get', 'zone'], 'clearance'],
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': statusColor,
      'line-width': ['case', selected, 1.8, 1.1],
      'line-opacity': ['case', selected, 0.95, 0.6],
      'line-dasharray': [3, 2],
    },
  },
  {
    id: 'zone-spread',
    type: 'fill',
    source: 'tz-zones',
    filter: ['==', ['get', 'zone'], 'spread'],
    paint: { 'fill-color': statusColor, 'fill-opacity': ['case', selected, 0.3, 0.16] },
  },
  {
    id: 'zone-landing',
    type: 'fill',
    source: 'tz-zones',
    filter: ['==', ['get', 'zone'], 'landing'],
    paint: { 'fill-color': statusColor, 'fill-opacity': ['case', selected, 0.5, 0.32] },
  },
  {
    id: 'zone-outline',
    type: 'line',
    source: 'tz-zones',
    filter: ['in', ['get', 'zone'], ['literal', ['spread', 'landing']]],
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': statusColor,
      'line-width': ['case', selected, 2.4, 1.1],
      'line-opacity': ['case', selected, 1, 0.75],
    },
  },
  {
    id: 'conflict-fill',
    type: 'fill',
    source: 'tz-conflicts',
    filter: isPolygon,
    paint: { 'fill-color': severityColor, 'fill-opacity': ['case', focused, 0.85, 0.55] },
  },
  {
    id: 'conflict-glow',
    type: 'line',
    source: 'tz-conflicts',
    filter: ['any', isLine, isPolygon],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': severityColor,
      'line-width': ['case', focused, 18, 11],
      'line-blur': 7,
      'line-opacity': 0.75,
    },
  },
  {
    id: 'conflict-line',
    type: 'line',
    source: 'tz-conflicts',
    filter: ['any', isLine, isPolygon],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': severityColor, 'line-width': ['case', focused, 5, 3.2] },
  },
  {
    id: 'hole-line-casing',
    type: 'line',
    source: 'tz-lines',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#0b1220',
      'line-width': ['case', selected, 6, 4.5],
      'line-opacity': 0.7,
    },
  },
  {
    id: 'hole-line',
    type: 'line',
    source: 'tz-lines',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': ['case', selected, 3, 2] },
  },
  {
    id: 'hole-arrows',
    type: 'symbol',
    source: 'tz-lines',
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 70,
      'icon-image': 'tz-arrow',
      'icon-size': 0.55,
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'icon-rotation-alignment': 'map',
    },
  },
  {
    id: 'conflict-point',
    type: 'circle',
    source: 'tz-conflicts',
    filter: isPoint,
    paint: {
      'circle-color': severityColor,
      'circle-radius': ['case', focused, 11, 7],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
      'circle-blur': 0.05,
    },
  },
  {
    id: 'draft-fill',
    type: 'fill',
    source: 'tz-draft',
    filter: isPolygon,
    paint: { 'fill-color': '#c6f432', 'fill-opacity': 0.2 },
  },
  {
    id: 'draft-line',
    type: 'line',
    source: 'tz-draft',
    filter: ['any', isLine, isPolygon],
    paint: { 'line-color': '#c6f432', 'line-width': 2.5, 'line-dasharray': [2, 1.5] },
  },
  {
    id: 'draft-point',
    type: 'circle',
    source: 'tz-draft',
    filter: isPoint,
    paint: {
      'circle-color': '#c6f432',
      'circle-radius': 5,
      'circle-stroke-color': '#0b1220',
      'circle-stroke-width': 2,
    },
  },
];

const EMPTY = { type: 'FeatureCollection', features: [] } as const;

/** Draw a small chevron used to show the direction of play along fairway lines. */
function arrowImage(): ImageData | null {
  if (typeof document === 'undefined') return null;
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.strokeStyle = '#ffffff';
  context.lineWidth = 5;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.shadowColor = 'rgba(11,18,32,0.9)';
  context.shadowBlur = 4;
  context.beginPath();
  context.moveTo(10, 7);
  context.lineTo(22, 16);
  context.lineTo(10, 25);
  context.stroke();
  return context.getImageData(0, 0, size, size);
}

export function installOverlay(map: MapLibreMap): void {
  for (const id of SOURCES) {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY });
  }
  if (!map.hasImage('tz-arrow')) {
    const image = arrowImage();
    if (image) map.addImage('tz-arrow', image, { pixelRatio: 2 });
  }
  for (const layer of OVERLAY_LAYERS) if (!map.getLayer(layer.id)) map.addLayer(layer);
}
