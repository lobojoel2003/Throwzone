/// <reference types="vite/client" />

interface BuildInfo {
  version: string;
  buildNumber: string;
  commit: string;
  fullCommit: string;
  date: string;
  channel: string;
}

declare const __BUILD_INFO__: BuildInfo;

interface ImportMetaEnv {
  readonly VITE_SATELLITE_TILES?: string;
  readonly VITE_SATELLITE_ATTRIBUTION?: string;
  readonly VITE_STREET_TILES?: string;
  readonly VITE_TERRAIN_TILES?: string;
  readonly VITE_OVERPASS_URL?: string;
}
