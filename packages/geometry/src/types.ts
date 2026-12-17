/** A geographic position as `[longitude, latitude]` in WGS84 degrees (GeoJSON order). */
export type LngLat = [lng: number, lat: number];

/** A GeoJSON position. Throwzone only reads the first two values. */
export type Position = [number, number] | [number, number, number];

export interface PointGeometry {
  type: 'Point';
  coordinates: Position;
}

export interface MultiPointGeometry {
  type: 'MultiPoint';
  coordinates: Position[];
}

export interface LineStringGeometry {
  type: 'LineString';
  coordinates: Position[];
}

export interface MultiLineStringGeometry {
  type: 'MultiLineString';
  coordinates: Position[][];
}

export interface PolygonGeometry {
  type: 'Polygon';
  coordinates: Position[][];
}

export interface MultiPolygonGeometry {
  type: 'MultiPolygon';
  coordinates: Position[][][];
}

/** The GeoJSON geometry types Throwzone understands. */
export type Geometry =
  | PointGeometry
  | MultiPointGeometry
  | LineStringGeometry
  | MultiLineStringGeometry
  | PolygonGeometry
  | MultiPolygonGeometry;

/** One hole of a course: a tee, a basket and optional dogleg waypoints between them. */
export interface Hole {
  /** Stable identifier, unique within the course. */
  id: string;
  /** Hole number as played (1, 2, 3 ...). */
  number: number;
  name?: string;
  par?: number;
  tee: LngLat;
  basket: LngLat;
  /** Intermediate fairway points for doglegs, in throwing order. */
  waypoints?: LngLat[];
  /** Ground elevation at the tee in metres above sea level, if known. */
  teeElevation?: number | null;
  /** Ground elevation at the basket in metres above sea level, if known. */
  basketElevation?: number | null;
}

/** Kinds of nearby site features that Throwzone checks fairways against. */
export type FeatureCategory =
  'playground' | 'road' | 'path' | 'parking' | 'building' | 'boundary' | 'sport' | 'amenity';

/** A mapped feature near the course, such as a footpath, playground or property line. */
export interface SiteFeature {
  id: string;
  category: FeatureCategory;
  name?: string;
  geometry: Geometry;
  /** Where the feature came from, for example `osm` or `user`. */
  source?: string;
}

/** The parts of a hole's envelope, from most to least likely to receive a disc. */
export type Zone = 'landing' | 'spread' | 'clearance';

export type Severity = 'critical' | 'warning' | 'notice';

export type Units = 'metric' | 'imperial';

/**
 * The assumptions behind every envelope. The PDGA gives no distances, so these are
 * explicit, adjustable design heuristics rather than a standard.
 */
export interface SafetyProfile {
  id: string;
  name: string;
  description: string;
  /** Half-angle of the errant-throw cone, measured from the line of play. */
  spreadAngleDeg: number;
  /** Half-width of the cone where it starts at the tee pad. */
  teeHalfWidthMeters: number;
  /** Distance a disc can travel past its target, as a fraction of the throw length. */
  overshootFraction: number;
  /** Lower bound on the overshoot distance. */
  overshootMinMeters: number;
  /** Longest throw expected. Longer fairway legs are split into several throws. */
  maxThrowMeters: number;
  /** Landing-zone semi-axis along the line of play, as a fraction of the throw length. */
  landingAlongFraction: number;
  /** Landing-zone semi-axis across the line of play, as a fraction of the throw length. */
  landingAcrossFraction: number;
  /** Smallest landing-zone semi-axis. */
  landingMinMeters: number;
  /** Radius around the basket for missed putts, roll-aways and players putting. */
  basketBufferMeters: number;
  /** Radius around the tee where players stand and wait. */
  teeAreaMeters: number;
  /** Extra buffer outside the envelope that is reported as a near miss. */
  clearanceMeters: number;
  /** Extra reach, in metres, for each metre the basket sits below the tee. */
  elevationFactor: number;
}
