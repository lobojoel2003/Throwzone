export interface BuildInfo {
  version: string;
  buildNumber: string;
  commit: string;
  fullCommit: string;
  date: string;
  channel: string;
}

const fallback: BuildInfo = {
  version: '0.0.0',
  buildNumber: '0',
  commit: 'unknown',
  fullCommit: 'unknown',
  date: new Date(0).toISOString(),
  channel: 'local',
};

/** Version, build number and commit, baked in at build time by Vite. */
export const BUILD: BuildInfo =
  typeof __BUILD_INFO__ === 'undefined' ? fallback : { ...fallback, ...__BUILD_INFO__ };

/** `1.0.0+build.42` style label (SemVer build metadata). */
export function versionLabel(build: BuildInfo = BUILD): string {
  return `${build.version}+build.${build.buildNumber}`;
}

/** Human readable: `v1.0.0 · build 42 · 3f2a9c1`. */
export function buildLabel(build: BuildInfo = BUILD): string {
  return `v${build.version} · build ${build.buildNumber} · ${build.commit}`;
}
