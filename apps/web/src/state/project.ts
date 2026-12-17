import {
  createProjection,
  FEATURE_CATEGORIES,
  getProfile,
  pointToSegment,
  type FeatureCategory,
  type Hole,
  type LngLat,
  type SafetyProfile,
  type SiteFeature,
} from '@throwzone/geometry';
import { PROJECT_SCHEMA, type Project, type UiState } from './types';

let counter = 0;

/** Short random identifier, unique enough for holes and hazards in one project. */
export function makeId(prefix: string): string {
  counter = (counter + 1) % 1_000_000;
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}${counter.toString(36)}${random}`;
}

export function emptyProject(name = 'Untitled course'): Project {
  return {
    schema: PROJECT_SCHEMA,
    name,
    holes: [],
    hazards: [],
    osm: { features: [], fetchedAt: null, bbox: null },
    ignoredFeatureIds: [],
    profileId: 'park',
    customProfile: null,
    view: null,
  };
}

export function defaultUi(): UiState {
  const imperial =
    typeof navigator !== 'undefined' && /^en-(US|LR|MM)$/i.test(navigator.language ?? '');
  return {
    mode: 'select',
    selectedHoleId: null,
    focusedConflictId: null,
    hazardCategory: 'path',
    basemap: 'satellite',
    units: imperial ? 'imperial' : 'metric',
    layers: {
      categories: Object.fromEntries(FEATURE_CATEGORIES.map((c) => [c, true])) as Record<
        FeatureCategory,
        boolean
      >,
      envelopes: true,
      clearance: true,
      terrain3d: false,
    },
    osmStatus: 'idle',
    osmMessage: null,
    elevations: {},
  };
}

export function activeProfile(project: Project): SafetyProfile {
  if (project.profileId === 'custom' && project.customProfile) return project.customProfile;
  return getProfile(project.profileId);
}

/** Holes renumbered 1..n in their current order. */
export function renumber(holes: readonly Hole[]): Hole[] {
  return holes.map((hole, index) =>
    hole.number === index + 1 ? hole : { ...hole, number: index + 1 },
  );
}

export function addHole(
  project: Project,
  tee: LngLat,
  basket: LngLat,
): { project: Project; hole: Hole } {
  const hole: Hole = {
    id: makeId('hole'),
    number: project.holes.length + 1,
    par: 3,
    tee,
    basket,
    waypoints: [],
  };
  return { project: { ...project, holes: [...project.holes, hole] }, hole };
}

export function updateHole(project: Project, id: string, patch: Partial<Hole>): Project {
  return {
    ...project,
    holes: project.holes.map((hole) => (hole.id === id ? { ...hole, ...patch, id } : hole)),
  };
}

export function removeHole(project: Project, id: string): Project {
  return { ...project, holes: renumber(project.holes.filter((hole) => hole.id !== id)) };
}

/** Move a hole one place earlier (`-1`) or later (`1`) in the playing order. */
export function moveHole(project: Project, id: string, delta: -1 | 1): Project {
  const index = project.holes.findIndex((hole) => hole.id === id);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= project.holes.length) return project;
  const holes = [...project.holes];
  [holes[index], holes[target]] = [holes[target]!, holes[index]!];
  return { ...project, holes: renumber(holes) };
}

/** Swap tee and basket, reversing any doglegs. */
export function reverseHole(project: Project, id: string): Project {
  return {
    ...project,
    holes: project.holes.map((hole) =>
      hole.id === id
        ? {
            ...hole,
            tee: hole.basket,
            basket: hole.tee,
            waypoints: [...(hole.waypoints ?? [])].reverse(),
          }
        : hole,
    ),
  };
}

/** The fairway as a list of positions: tee, waypoints, basket. */
export function holePath(hole: Hole): LngLat[] {
  return [hole.tee, ...(hole.waypoints ?? []), hole.basket];
}

/** Insert a dogleg waypoint into the fairway segment closest to `position`. */
export function insertWaypoint(project: Project, id: string, position: LngLat): Project {
  const hole = project.holes.find((h) => h.id === id);
  if (!hole) return project;
  const path = holePath(hole);
  const frame = createProjection(position);
  const local = path.map((p) => frame.forward(p));
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i + 1 < local.length; i++) {
    const d = pointToSegment([0, 0], local[i]!, local[i + 1]!).distance;
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  }
  const waypoints = [...(hole.waypoints ?? [])];
  waypoints.splice(best, 0, position);
  return updateHole(project, id, { waypoints });
}

export function moveWaypoint(
  project: Project,
  id: string,
  index: number,
  position: LngLat,
): Project {
  const hole = project.holes.find((h) => h.id === id);
  if (!hole?.waypoints?.[index]) return project;
  const waypoints = hole.waypoints.map((w, i) => (i === index ? position : w));
  return updateHole(project, id, { waypoints });
}

export function removeWaypoint(project: Project, id: string, index: number): Project {
  const hole = project.holes.find((h) => h.id === id);
  if (!hole?.waypoints) return project;
  return updateHole(project, id, { waypoints: hole.waypoints.filter((_, i) => i !== index) });
}

export function addHazard(project: Project, hazard: SiteFeature): Project {
  return { ...project, hazards: [...project.hazards, hazard] };
}

export function removeHazard(project: Project, id: string): Project {
  return { ...project, hazards: project.hazards.filter((h) => h.id !== id) };
}

export function ignoreFeature(project: Project, id: string): Project {
  if (project.ignoredFeatureIds.includes(id)) return project;
  return { ...project, ignoredFeatureIds: [...project.ignoredFeatureIds, id] };
}

export function restoreFeature(project: Project, id: string): Project {
  return { ...project, ignoredFeatureIds: project.ignoredFeatureIds.filter((x) => x !== id) };
}

/** Rounded key for the elevation cache: about 10 cm. */
export function elevationKey([lng, lat]: LngLat): string {
  return `${lng.toFixed(6)},${lat.toFixed(6)}`;
}

/** Holes with tee and basket elevations filled in from the cache. */
export function withElevations(holes: readonly Hole[], elevations: Record<string, number>): Hole[] {
  return holes.map((hole) => ({
    ...hole,
    teeElevation: elevations[elevationKey(hole.tee)] ?? hole.teeElevation ?? null,
    basketElevation: elevations[elevationKey(hole.basket)] ?? hole.basketElevation ?? null,
  }));
}

/** Every site feature the analysis should consider: OSM plus hazards, minus ignored ones. */
export function activeFeatures(
  project: Project,
  categories?: Record<FeatureCategory, boolean>,
): SiteFeature[] {
  const ignored = new Set(project.ignoredFeatureIds);
  return [...project.osm.features, ...project.hazards].filter(
    (feature) => !ignored.has(feature.id) && (categories?.[feature.category] ?? true),
  );
}

export function allPositions(project: Project): LngLat[] {
  return project.holes.flatMap(holePath);
}
