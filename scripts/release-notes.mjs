#!/usr/bin/env node
/**
 * Print release notes for a version: its CHANGELOG section plus build details.
 *
 *   node scripts/release-notes.mjs 1.0.0 [buildNumber] [commit]
 */
import { changelogSection, readJson } from './workspace.mjs';

const version = (process.argv[2] ?? readJson('package.json').version).replace(/^v/, '');
const build = process.argv[3] ?? process.env.BUILD_NUMBER;
const commit = (process.argv[4] ?? process.env.GITHUB_SHA ?? '').slice(0, 7);
const section = changelogSection(version);
if (section === null) {
  console.error(`CHANGELOG.md has no section for ${version}`);
  process.exit(1);
}

const repo = 'https://github.com/lobojoel2003/Throwzone';
const lines = [section, '', '---', ''];
lines.push(`**Try it:** https://lobojoel2003.github.io/Throwzone/`, '');
lines.push('| Asset | What it is |', '| --- | --- |');
lines.push(
  `| \`throwzone-web-${version}.zip\` | The web app, ready to serve from any static host or sub-path |`,
);
lines.push(
  `| \`throwzone-geometry-${version}.tgz\` | The \`@throwzone/geometry\` library (MIT), installable with \`npm install ./throwzone-geometry-${version}.tgz\` |`,
);
lines.push('| `SHA256SUMS.txt` | Checksums for the files above |', '');
if (build) {
  lines.push(
    `Build **${version}+build.${build}**${commit ? ` from [\`${commit}\`](${repo}/commit/${commit})` : ''}.`,
  );
}
console.log(lines.join('\n'));
