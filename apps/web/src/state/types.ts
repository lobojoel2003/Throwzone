import type {
  FeatureCategory,
  Hole,
  LngLat,
  SafetyProfile,
  SiteFeature,
  Units,
} from '@throwzone/geometry';

export const PROJECT_SCHEMA = 'throwzone/project@1';

export type ProfileId = 'park' | 'standard' | 'tournament' | 'custom';

export interface OsmSnapshot {
  features: SiteFeature[];
  /** ISO timestamp of the Overpass request. */
  fetchedAt: string | null;
  /** `[west, south, east, north]` of the area that was fetched. */
  bbox: [number, number, number, number] | null;
}

export interface MapView {
  center: LngLat;
  zoom: number;
  bearing: number;
  pitch: number;
}

/** Everything that is saved, exported and undoable. */
export interface Project {
  schema: typeof PROJECT_SCHEMA;
  name: string;
  holes: Hole[];
  /** Features drawn by the designer or imported from a file. */
  hazards: SiteFeature[];
  osm: OsmSnapshot;
  /** OSM or hazard features the designer marked as not relevant. */
  ignoredFeatureIds: string[];
  profileId: ProfileId;
  customProfile: SafetyProfile | null;
  view: MapView | null;
}

export type Mode = 'select' | 'add-hole' | 'add-waypoint' | 'draw-hazard';
export type Basemap = 'satellite' | 'streets' | 'plan';

export interface LayerToggles {
  categories: Record<FeatureCategory, boolean>;
  envelopes: boolean;
  clearance: boolean;
  terrain3d: boolean;
}

/** Interface state: not undoable, partly remembered between visits. */
export interface UiState {
  mode: Mode;
  selectedHoleId: string | null;
  focusedConflictId: string | null;
  hazardCategory: FeatureCategory;
  basemap: Basemap;
  units: Units;
  layers: LayerToggles;
  osmStatus: 'idle' | 'loading' | 'error';
  osmMessage: string | null;
  /** Ground elevation by rounded `lng,lat` key, filled in from terrain tiles. */
  elevations: Record<string, number>;
}

export interface AppState {
  project: Project;
  ui: UiState;
}
