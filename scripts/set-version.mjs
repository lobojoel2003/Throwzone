#!/usr/bin/env node
/**
 * Set one version across the workspace: every package.json, the web app's dependency on
 * the geometry library, the library's VERSION constant and the lockfile.
 *
 *   npm run version:set -- 1.1.0
 */
import { execSync } from 'node:child_process';
import { PACKAGES, read, readJson, SEMVER, VERSION_FILE, write, writeJson } from './workspace.mjs';

const version = (process.argv[2] ?? '').replace(/^v/, '');
if (!SEMVER.test(version)) {
  console.error('Usage: npm run version:set -- <major.minor.patch[-prerelease]>');
  process.exit(1);
}

for (const path of PACKAGES) {
  const pkg = readJson(path);
  pkg.version = version;
  if (pkg.dependencies?.['@throwzone/geometry']) pkg.dependencies['@throwzone/geometry'] = version;
  writeJson(path, pkg);
}
write(VERSION_FILE, read(VERSION_FILE).replace(/VERSION = '[^']*'/, `VERSION = '${version}'`));
execSync('npm install --package-lock-only --ignore-scripts --no-audit --no-fund', {
  stdio: 'inherit',
});

console.log(`\nVersion set to ${version}. Next:`);
console.log(`  1. Move the Unreleased notes in CHANGELOG.md under "## [${version}]".`);
console.log(
  `  2. git commit -am "Release v${version}" && git tag -a v${version} -m "Throwzone v${version}"`,
);
console.log('  3. git push origin main --follow-tags');
