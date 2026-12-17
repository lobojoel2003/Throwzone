import type { FeatureCategory, SafetyStatus, Severity } from '@throwzone/geometry';

export const SEVERITY_COLOR: Record<Severity, string> = {
  critical: '#ff4d4f',
  warning: '#ffb020',
  notice: '#4da3ff',
};

export const STATUS_COLOR: Record<SafetyStatus, string> = {
  unsafe: '#ff4d4f',
  review: '#ffb020',
  clear: '#34d399',
};

export const CATEGORY_COLOR: Record<FeatureCategory, string> = {
  playground: '#f472b6',
  road: '#e5e7eb',
  path: '#fde047',
  parking: '#a78bfa',
  building: '#cbd5e1',
  boundary: '#22d3ee',
  sport: '#4ade80',
  amenity: '#2dd4bf',
};

/** Darker variants for printing on white paper. */
export const CATEGORY_PRINT_COLOR: Record<FeatureCategory, string> = {
  playground: '#db2777',
  road: '#6b7280',
  path: '#b45309',
  parking: '#7c3aed',
  building: '#64748b',
  boundary: '#0891b2',
  sport: '#16a34a',
  amenity: '#0d9488',
};
