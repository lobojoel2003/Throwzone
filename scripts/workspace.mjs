import { readFileSync, writeFileSync } from 'node:fs';

export const root = new URL('../', import.meta.url);
export const PACKAGES = ['package.json', 'packages/geometry/package.json', 'apps/web/package.json'];
export const VERSION_FILE = 'packages/geometry/src/version.ts';
export const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/;

export const read = (path) => readFileSync(new URL(path, root), 'utf8');
export const write = (path, text) => writeFileSync(new URL(path, root), text);
export const readJson = (path) => JSON.parse(read(path));
export const writeJson = (path, value) => write(path, `${JSON.stringify(value, null, 2)}\n`);

/** The changelog section for a version, without its heading; `null` if missing. */
export function changelogSection(version) {
  const lines = read('CHANGELOG.md').split('\n');
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith('## ['));
  return (end === -1 ? rest : rest.slice(0, end))
    .join('\n')
    .replace(/\n\[[^\]]+\]: .*$/gm, '')
    .trim();
}
