import type { Conflict, SafetyStatus } from './conflicts.js';
import type { Units } from './types.js';

export const METERS_PER_FOOT = 0.3048;

export function metersToFeet(meters: number): number {
  return meters / METERS_PER_FOOT;
}

export function feetToMeters(feet: number): number {
  return feet * METERS_PER_FOOT;
}

const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** A distance as `35 m` or `115 ft`, rounded to whole units. */
export function formatDistance(meters: number, units: Units = 'metric'): string {
  if (!Number.isFinite(meters)) return '—';
  return units === 'imperial'
    ? `${integer.format(metersToFeet(meters))} ft`
    : `${integer.format(meters)} m`;
}

/** An area as `120 m²` or `1,292 ft²`. */
export function formatArea(squareMeters: number, units: Units = 'metric'): string {
  if (!Number.isFinite(squareMeters)) return '—';
  return units === 'imperial'
    ? `${integer.format(squareMeters / METERS_PER_FOOT ** 2)} ft²`
    : `${integer.format(squareMeters)} m²`;
}

/** An elevation change as `+4 m` or `-13 ft`. */
export function formatElevation(meters: number | null, units: Units = 'metric'): string {
  if (meters === null || !Number.isFinite(meters)) return '—';
  const value = units === 'imperial' ? metersToFeet(meters) : meters;
  const rounded = Math.round(value);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '±';
  return `${sign}${integer.format(Math.abs(rounded))} ${units === 'imperial' ? 'ft' : 'm'}`;
}

const STATUS_LABEL: Record<SafetyStatus, string> = {
  clear: 'No conflicts found',
  review: 'Review recommended',
  unsafe: 'Changes required',
};

export function statusLabel(status: SafetyStatus): string {
  return STATUS_LABEL[status];
}

/** One sentence describing a conflict, with measurements in the chosen units. */
export function describeConflict(conflict: Conflict, units: Units = 'metric'): string {
  const along = formatDistance(conflict.alongMeters, units);
  switch (conflict.kind) {
    case 'crossing':
      return `${conflict.title}, ${along} from the tee of hole ${conflict.holeNumbers[0]}.`;
    case 'fairway-overlap':
      return `${conflict.title}: ${formatArea(conflict.areaMeters2 ?? 0, units)} of overlapping envelope.`;
    case 'tee-exposure':
    case 'basket-exposure':
      return `${conflict.title}, ${formatDistance(conflict.distanceMeters, units)} from its fairway line.`;
    case 'feature':
      if (conflict.distanceMeters < 0.5) {
        return `${conflict.title}, ${along} from the tee.`;
      }
      return `${conflict.title}: ${formatDistance(conflict.distanceMeters, units)} from the fairway line, ${along} from the tee.`;
  }
}
