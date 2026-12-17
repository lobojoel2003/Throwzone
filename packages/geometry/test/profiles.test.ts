import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CATEGORY_INFO,
  DEFAULT_PROFILE,
  FEATURE_CATEGORIES,
  featureSeverity,
  getProfile,
  PROFILES,
  validateProfile,
} from '../src/profiles.js';
import { VERSION } from '../src/index.js';

describe('profiles', () => {
  it('ships three valid presets with the park profile as default', () => {
    expect(PROFILES.map((p) => p.id)).toEqual(['park', 'standard', 'tournament']);
    expect(DEFAULT_PROFILE.id).toBe('park');
    for (const profile of PROFILES) expect(validateProfile(profile)).toEqual([]);
  });

  it('gets profiles by id with a fallback', () => {
    expect(getProfile('tournament').id).toBe('tournament');
    expect(getProfile('nope')).toBe(DEFAULT_PROFILE);
    expect(getProfile(undefined)).toBe(DEFAULT_PROFILE);
  });

  it('narrows from park to tournament', () => {
    const angles = PROFILES.map((p) => p.spreadAngleDeg);
    expect([...angles].sort((a, b) => b - a)).toEqual(angles);
  });

  it('reports invalid values', () => {
    const problems = validateProfile({
      ...DEFAULT_PROFILE,
      spreadAngleDeg: 90,
      maxThrowMeters: 0,
      clearanceMeters: -1,
    });
    expect(problems).toEqual([
      'maxThrowMeters must be a positive number',
      'clearanceMeters must be zero or more',
      'spreadAngleDeg must be between 1 and 60 degrees',
    ]);
  });
});

describe('severity matrix', () => {
  it('treats children and traffic as critical anywhere in the envelope', () => {
    for (const category of ['playground', 'road'] as const) {
      expect(featureSeverity(category, 'landing')).toBe('critical');
      expect(featureSeverity(category, 'spread')).toBe('critical');
      expect(featureSeverity(category, 'clearance')).toBe('warning');
    }
  });

  it('grades paths by zone', () => {
    expect(featureSeverity('path', 'landing')).toBe('critical');
    expect(featureSeverity('path', 'spread')).toBe('warning');
    expect(featureSeverity('path', 'clearance')).toBe('notice');
  });

  it('keeps benches low', () => {
    expect(featureSeverity('amenity', 'landing')).toBe('warning');
    expect(featureSeverity('amenity', 'spread')).toBe('notice');
  });

  it('describes every category', () => {
    expect(FEATURE_CATEGORIES).toHaveLength(8);
    for (const category of FEATURE_CATEGORIES) {
      expect(CATEGORY_INFO[category].mitigation.length).toBeGreaterThan(20);
    }
  });
});

describe('VERSION', () => {
  it('matches package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(VERSION).toBe(pkg.version);
  });
});
