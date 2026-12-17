import { emptyProject } from './project';
import { PROJECT_SCHEMA, type Basemap, type LayerToggles, type Project } from './types';
import type { Units } from '@throwzone/geometry';

const PROJECT_KEY = 'throwzone:project';
const PREFS_KEY = 'throwzone:prefs';

export interface Prefs {
  units?: Units;
  basemap?: Basemap;
  layers?: Partial<LayerToggles>;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Check that a parsed value looks like a Throwzone project, filling in missing fields. */
export function coerceProject(value: unknown): Project | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<Project>;
  if (candidate.schema !== PROJECT_SCHEMA || !Array.isArray(candidate.holes)) return null;
  const base = emptyProject(typeof candidate.name === 'string' ? candidate.name : undefined);
  return {
    ...base,
    ...candidate,
    name: base.name,
    hazards: Array.isArray(candidate.hazards) ? candidate.hazards : [],
    osm: candidate.osm && Array.isArray(candidate.osm.features) ? candidate.osm : base.osm,
    ignoredFeatureIds: Array.isArray(candidate.ignoredFeatureIds)
      ? candidate.ignoredFeatureIds
      : [],
  } as Project;
}

export function loadProject(): Project | null {
  const raw = storage()?.getItem(PROJECT_KEY);
  if (!raw) return null;
  try {
    return coerceProject(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Save the project. Returns false when the browser refuses (for example, storage is full). */
export function saveProject(project: Project): boolean {
  try {
    storage()?.setItem(PROJECT_KEY, JSON.stringify(project));
    return true;
  } catch {
    return false;
  }
}

export function loadPrefs(): Prefs {
  try {
    return JSON.parse(storage()?.getItem(PREFS_KEY) ?? '{}') as Prefs;
  } catch {
    return {};
  }
}

export function savePrefs(prefs: Prefs): void {
  try {
    storage()?.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Preferences are a convenience; ignore storage failures.
  }
}
