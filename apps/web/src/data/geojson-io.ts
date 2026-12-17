import {
  analysisToGeoJSON,
  FEATURE_CATEGORIES,
  type CourseAnalysis,
  type FeatureCategory,
  type Geometry,
  type Hole,
  type LngLat,
  type SafetyProfile,
  type SiteFeature,
} from '@throwzone/geometry';
import { emptyProject, holePath, makeId, renumber } from '../state/project';
import { PROJECT_SCHEMA, type ProfileId, type Project } from '../state/types';

interface Feature {
  type: 'Feature';
  id?: string | number;
  geometry: Geometry | null;
  properties: Record<string, unknown> | null;
}

export interface ProjectFeatureCollection {
  type: 'FeatureCollection';
  /** Foreign member with everything needed to reopen the file in Throwzone. */
  throwzone: {
    schema: typeof PROJECT_SCHEMA;
    app: string;
    name: string;
    profileId: ProfileId;
    customProfile: SafetyProfile | null;
    ignoredFeatureIds: string[];
    osmFetchedAt: string | null;
    exportedAt: string;
  };
  features: Feature[];
}

const round = (value: number) => Math.round(value * 1e7) / 1e7;
const roundPosition = ([lng, lat]: LngLat): LngLat => [round(lng), round(lat)];

/**
 * Export a project as GeoJSON. Each hole is a LineString from tee to basket with tee and
 * basket points beside it; hazards keep their geometry. With an analysis, the hole zones
 * and conflicts are included too, for GIS review.
 */
export function exportProject(
  project: Project,
  analysis: CourseAnalysis | null,
  options: { appVersion: string; now?: Date },
): ProjectFeatureCollection {
  const features: Feature[] = [];
  const byHole = new Map(analysis?.holes.map((h) => [h.hole.id, h]) ?? []);
  for (const hole of project.holes) {
    const result = byHole.get(hole.id);
    features.push({
      type: 'Feature',
      id: hole.id,
      geometry: { type: 'LineString', coordinates: holePath(hole).map(roundPosition) },
      properties: {
        tz: 'hole',
        id: hole.id,
        number: hole.number,
        name: hole.name ?? null,
        par: hole.par ?? null,
        waypoints: hole.waypoints?.length ?? 0,
        lengthMeters: result ? Math.round(result.lengthMeters * 10) / 10 : null,
        elevationDelta:
          result?.elevationDelta === null || result?.elevationDelta === undefined
            ? null
            : Math.round(result.elevationDelta * 10) / 10,
        status: result?.status ?? null,
        critical: result?.counts.critical ?? null,
        warning: result?.counts.warning ?? null,
        notice: result?.counts.notice ?? null,
      },
    });
    features.push({
      type: 'Feature',
      id: `${hole.id}:tee`,
      geometry: { type: 'Point', coordinates: roundPosition(hole.tee) },
      properties: { tz: 'tee', holeId: hole.id, number: hole.number },
    });
    features.push({
      type: 'Feature',
      id: `${hole.id}:basket`,
      geometry: { type: 'Point', coordinates: roundPosition(hole.basket) },
      properties: { tz: 'basket', holeId: hole.id, number: hole.number },
    });
  }
  for (const hazard of project.hazards) {
    features.push({
      type: 'Feature',
      id: hazard.id,
      geometry: hazard.geometry,
      properties: {
        tz: 'hazard',
        id: hazard.id,
        category: hazard.category,
        name: hazard.name ?? null,
        source: hazard.source ?? 'user',
      },
    });
  }
  if (analysis) {
    for (const feature of analysisToGeoJSON(analysis).features) {
      const layer = feature.properties.layer;
      if (layer === 'clearance' || layer === 'spread' || layer === 'landing') {
        features.push({
          ...feature,
          properties: { tz: 'zone', zone: layer, ...feature.properties },
        });
      } else if (layer === 'conflict') {
        features.push({ ...feature, properties: { tz: 'conflict', ...feature.properties } });
      }
    }
  }
  return {
    type: 'FeatureCollection',
    throwzone: {
      schema: PROJECT_SCHEMA,
      app: `Throwzone ${options.appVersion}`,
      name: project.name,
      profileId: project.profileId,
      customProfile: project.customProfile,
      ignoredFeatureIds: project.ignoredFeatureIds,
      osmFetchedAt: project.osm.fetchedAt,
      exportedAt: (options.now ?? new Date()).toISOString(),
    },
    features,
  };
}

export class ImportError extends Error {
  override name = 'ImportError';
}

function asFeatures(value: unknown): Feature[] {
  if (!value || typeof value !== 'object') throw new ImportError('The file is not GeoJSON.');
  const object = value as { type?: string; features?: unknown; geometry?: unknown };
  if (object.type === 'FeatureCollection' && Array.isArray(object.features)) {
    return object.features as Feature[];
  }
  if (object.type === 'Feature') return [object as Feature];
  throw new ImportError('Expected a GeoJSON Feature or FeatureCollection.');
}

function isLngLat(value: unknown): value is LngLat {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number' &&
    Math.abs(value[0]) <= 180 &&
    Math.abs(value[1]) <= 90
  );
}

/** True when a parsed file is a Throwzone project export, not just a set of hazards. */
export function isProjectFile(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const object = value as { throwzone?: { schema?: string }; features?: Feature[] };
  if (object.throwzone?.schema === PROJECT_SCHEMA) return true;
  return (
    Array.isArray(object.features) && object.features.some((f) => f?.properties?.tz === 'hole')
  );
}

/** Read a Throwzone GeoJSON export back into a project. */
export function importProject(value: unknown): Project {
  const features = asFeatures(value);
  const meta = (value as Partial<ProjectFeatureCollection>).throwzone;
  const project = emptyProject(typeof meta?.name === 'string' ? meta.name : 'Imported course');
  const holes: Hole[] = [];
  const hazards: SiteFeature[] = [];
  for (const feature of features) {
    const props = feature.properties ?? {};
    if (props.tz === 'hole' && feature.geometry?.type === 'LineString') {
      const path = feature.geometry.coordinates.filter(isLngLat).map((p) => [p[0], p[1]] as LngLat);
      if (path.length < 2) continue;
      holes.push({
        id: typeof props.id === 'string' ? props.id : makeId('hole'),
        number: typeof props.number === 'number' ? props.number : holes.length + 1,
        ...(typeof props.name === 'string' && props.name ? { name: props.name } : {}),
        par: typeof props.par === 'number' ? props.par : 3,
        tee: path[0]!,
        basket: path[path.length - 1]!,
        waypoints: path.slice(1, -1),
      });
    } else if (props.tz === 'hazard' && feature.geometry) {
      const category = FEATURE_CATEGORIES.includes(props.category as FeatureCategory)
        ? (props.category as FeatureCategory)
        : 'path';
      hazards.push({
        id: typeof props.id === 'string' ? props.id : makeId('hazard'),
        category,
        ...(typeof props.name === 'string' && props.name ? { name: props.name } : {}),
        geometry: feature.geometry,
        source: typeof props.source === 'string' ? props.source : 'import',
      });
    }
  }
  if (holes.length === 0 && hazards.length === 0) {
    throw new ImportError('No Throwzone holes or hazards were found in the file.');
  }
  holes.sort((a, b) => a.number - b.number);
  const profileIds: ProfileId[] = ['park', 'standard', 'tournament', 'custom'];
  return {
    ...project,
    holes: renumber(holes),
    hazards,
    profileId: profileIds.includes(meta?.profileId as ProfileId)
      ? (meta!.profileId as ProfileId)
      : 'park',
    customProfile: meta?.customProfile ?? null,
    ignoredFeatureIds: Array.isArray(meta?.ignoredFeatureIds) ? meta.ignoredFeatureIds : [],
  };
}

const SUPPORTED = new Set([
  'Point',
  'MultiPoint',
  'LineString',
  'MultiLineString',
  'Polygon',
  'MultiPolygon',
]);

/**
 * Read arbitrary GeoJSON (for example, parcel lines from a county GIS portal) as hazards.
 * Features with a recognised `category` property keep it; the rest get `fallback`.
 */
export function importHazards(value: unknown, fallback: FeatureCategory): SiteFeature[] {
  const hazards: SiteFeature[] = [];
  for (const feature of asFeatures(value)) {
    if (!feature.geometry || !SUPPORTED.has(feature.geometry.type)) continue;
    const props = feature.properties ?? {};
    const category = FEATURE_CATEGORIES.includes(props.category as FeatureCategory)
      ? (props.category as FeatureCategory)
      : fallback;
    const name = typeof props.name === 'string' ? props.name : undefined;
    hazards.push({
      id: makeId('hazard'),
      category,
      ...(name ? { name } : {}),
      geometry: feature.geometry,
      source: 'import',
    });
  }
  if (hazards.length === 0)
    throw new ImportError('The file has no point, line or polygon features.');
  return hazards;
}

/** A safe file name from a course name. */
export function fileSlug(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'course';
}
