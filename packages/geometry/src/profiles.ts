import type { FeatureCategory, SafetyProfile, Severity, Zone } from './types.js';

/**
 * Conservative defaults for public parks, where beginners, families and passers-by
 * share the space. Wide cones and generous overshoot.
 */
export const PARK_PROFILE: SafetyProfile = Object.freeze({
  id: 'park',
  name: 'Public park',
  description:
    'Conservative envelope for shared public land with beginners, families and walkers nearby.',
  spreadAngleDeg: 18,
  teeHalfWidthMeters: 3,
  overshootFraction: 0.25,
  overshootMinMeters: 20,
  maxThrowMeters: 120,
  landingAlongFraction: 0.2,
  landingAcrossFraction: 0.12,
  landingMinMeters: 8,
  basketBufferMeters: 10,
  teeAreaMeters: 6,
  clearanceMeters: 15,
  elevationFactor: 1,
});

/** Mixed-skill courses with regular local players. */
export const STANDARD_PROFILE: SafetyProfile = Object.freeze({
  id: 'standard',
  name: 'Mixed skill',
  description: 'Balanced envelope for courses played mostly by regular, mixed-skill players.',
  spreadAngleDeg: 15,
  teeHalfWidthMeters: 3,
  overshootFraction: 0.2,
  overshootMinMeters: 15,
  maxThrowMeters: 140,
  landingAlongFraction: 0.18,
  landingAcrossFraction: 0.1,
  landingMinMeters: 7,
  basketBufferMeters: 8,
  teeAreaMeters: 5,
  clearanceMeters: 10,
  elevationFactor: 1,
});

/** Private land or tournament layouts played by experienced players. */
export const TOURNAMENT_PROFILE: SafetyProfile = Object.freeze({
  id: 'tournament',
  name: 'Tournament',
  description: 'Tighter envelope for private land or event layouts played by experienced players.',
  spreadAngleDeg: 12,
  teeHalfWidthMeters: 2.5,
  overshootFraction: 0.15,
  overshootMinMeters: 12,
  maxThrowMeters: 160,
  landingAlongFraction: 0.15,
  landingAcrossFraction: 0.08,
  landingMinMeters: 6,
  basketBufferMeters: 6,
  teeAreaMeters: 5,
  clearanceMeters: 8,
  elevationFactor: 1,
});

export const PROFILES: readonly SafetyProfile[] = Object.freeze([
  PARK_PROFILE,
  STANDARD_PROFILE,
  TOURNAMENT_PROFILE,
]);

export const DEFAULT_PROFILE = PARK_PROFILE;

export function getProfile(id: string | undefined): SafetyProfile {
  return PROFILES.find((profile) => profile.id === id) ?? DEFAULT_PROFILE;
}

/** Check a profile for impossible values. Returns a list of problems; empty when valid. */
export function validateProfile(profile: SafetyProfile): string[] {
  const problems: string[] = [];
  const positive: (keyof SafetyProfile)[] = [
    'maxThrowMeters',
    'landingMinMeters',
    'basketBufferMeters',
    'teeAreaMeters',
  ];
  const nonNegative: (keyof SafetyProfile)[] = [
    'teeHalfWidthMeters',
    'overshootFraction',
    'overshootMinMeters',
    'landingAlongFraction',
    'landingAcrossFraction',
    'clearanceMeters',
    'elevationFactor',
  ];
  for (const key of positive) {
    const value = profile[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      problems.push(`${key} must be a positive number`);
    }
  }
  for (const key of nonNegative) {
    const value = profile[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      problems.push(`${key} must be zero or more`);
    }
  }
  if (
    !Number.isFinite(profile.spreadAngleDeg) ||
    profile.spreadAngleDeg < 1 ||
    profile.spreadAngleDeg > 60
  ) {
    problems.push('spreadAngleDeg must be between 1 and 60 degrees');
  }
  return problems;
}

export interface CategoryInfo {
  /** Plural label for legends and filters. */
  label: string;
  /** Singular noun used in conflict messages. */
  singular: string;
  /** How much harm a disc can do here, from 1 (low) to 3 (high). */
  weight: number;
  /** Suggested fix shown in reports. */
  mitigation: string;
}

export const CATEGORY_INFO: Readonly<Record<FeatureCategory, CategoryInfo>> = Object.freeze({
  playground: {
    label: 'Playgrounds & schools',
    singular: 'Playground',
    weight: 3,
    mitigation:
      'Move the tee or basket so the cone clears the play area. Children should never be inside a landing zone or cone.',
  },
  road: {
    label: 'Roads',
    singular: 'Road',
    weight: 3,
    mitigation:
      'Rotate or shorten the fairway away from the road, or add a dense planted or netted barrier. Discs in traffic cause collisions.',
  },
  path: {
    label: 'Paths & trails',
    singular: 'Path',
    weight: 2,
    mitigation:
      'Shift the fairway so the cone clears the path, or reroute the path. If a crossing must stay, keep clear sight lines and add crossing signs.',
  },
  parking: {
    label: 'Parking',
    singular: 'Parking lot',
    weight: 2,
    mitigation:
      'Keep landing zones and cones away from parked cars and the people walking to them.',
  },
  building: {
    label: 'Buildings & homes',
    singular: 'Building',
    weight: 2,
    mitigation:
      'Keep homes and buildings outside the cone. Broken windows and dented siding are the fastest route to resident complaints.',
  },
  boundary: {
    label: 'Property lines',
    singular: 'Property line',
    weight: 2,
    mitigation: 'Pull the fairway inside the property line so errant discs land on park land.',
  },
  sport: {
    label: 'Sports fields & courts',
    singular: 'Sports area',
    weight: 1.5,
    mitigation:
      'Separate the fairway from fields and courts, or agree a schedule so they are not in use together.',
  },
  amenity: {
    label: 'Benches, picnic & shelters',
    singular: 'Seating area',
    weight: 1,
    mitigation: 'Move benches, tables and shelters out of the cone, or move the fairway.',
  },
});

export const FEATURE_CATEGORIES = Object.freeze(Object.keys(CATEGORY_INFO) as FeatureCategory[]);

export const ZONE_WEIGHT: Readonly<Record<Zone, number>> = Object.freeze({
  landing: 3,
  spread: 2,
  clearance: 1,
});

export const ZONE_LABEL: Readonly<Record<Zone, string>> = Object.freeze({
  landing: 'landing zone',
  spread: 'errant-throw cone',
  clearance: 'safety buffer',
});

export const SEVERITY_RANK: Readonly<Record<Severity, number>> = Object.freeze({
  critical: 3,
  warning: 2,
  notice: 1,
});

/**
 * Severity of a feature conflict: the category weight times the zone weight.
 * A score of 6 or more is critical, 3 or more a warning, anything less a notice.
 */
export function featureSeverity(category: FeatureCategory, zone: Zone): Severity {
  const score = CATEGORY_INFO[category].weight * ZONE_WEIGHT[zone];
  if (score >= 6) return 'critical';
  if (score >= 3) return 'warning';
  return 'notice';
}
