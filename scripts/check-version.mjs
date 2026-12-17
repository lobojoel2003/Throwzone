#!/usr/bin/env node
/**
 * Check that every package, the library's VERSION constant and the changelog agree.
 * With a tag (`v1.2.3`), also check that it matches. Used by CI and the release workflow.
 *
 *   node scripts/check-version.mjs [v1.2.3]
 */
import { changelogSection, PACKAGES, read, readJson, SEMVER, VERSION_FILE } from './workspace.mjs';

const problems = [];
const versions = PACKAGES.map((path) => [path, readJson(path).version]);
const [, version] = versions[0];

if (!SEMVER.test(version)) problems.push(`package.json version "${version}" is not SemVer`);
for (const [path, v] of versions) {
  if (v !== version) problems.push(`${path} is ${v}, expected ${version}`);
}
const web = readJson('apps/web/package.json');
if (web.dependencies['@throwzone/geometry'] !== version) {
  problems.push(
    `apps/web depends on @throwzone/geometry ${web.dependencies['@throwzone/geometry']}, expected ${version}`,
  );
}
const constant = read(VERSION_FILE).match(/VERSION = '([^']*)'/)?.[1];
if (constant !== version) problems.push(`${VERSION_FILE} says ${constant}, expected ${version}`);
if (changelogSection(version) === null)
  problems.push(`CHANGELOG.md has no "## [${version}]" section`);

const tag = process.argv[2];
if (tag && tag.replace(/^v/, '') !== version) {
  problems.push(`tag ${tag} does not match version ${version}`);
}

if (problems.length > 0) {
  console.error(`Version check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Version ${version} is consistent${tag ? ` with tag ${tag}` : ''}.`);
