// Fails unless the files that carry the version agree, and with a tag given, match it too.
//
//   node scripts/check-version.mjs          the files agree
//   node scripts/check-version.mjs 0.1.0    and the release tag is their version (no `v`)
//
// The files: package.json, apps/desktop/src-tauri/tauri.conf.json and Cargo.toml, the root
// manifest.json (the Obsidian plugin's) and versions.json, which must list the version.

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const json = (path) => JSON.parse(read(path));

const cargo = read('apps/desktop/src-tauri/Cargo.toml').match(
  /^\[package\][^[]*?^version\s*=\s*"([^"]+)"/ms,
);
const versions = {
  'package.json': json('package.json').version,
  'apps/desktop/src-tauri/tauri.conf.json': json('apps/desktop/src-tauri/tauri.conf.json').version,
  'apps/desktop/src-tauri/Cargo.toml': cargo?.[1],
  'manifest.json': json('manifest.json').version,
};
const version = versions['package.json'];
const problems = Object.entries(versions)
  .filter(([, found]) => found !== version)
  .map(([path, found]) => `${path} has ${found ?? 'no version'}, package.json ${version}`);

const listed = json('versions.json');
if (!(version in listed)) problems.push(`versions.json does not list ${version}`);
else if (listed[version] !== json('manifest.json').minAppVersion)
  problems.push(
    `versions.json gives ${version} minAppVersion ${listed[version]}, manifest.json ${json('manifest.json').minAppVersion}`,
  );

const tag = process.argv[2];
if (tag !== undefined && tag !== version)
  problems.push(`the tag ${tag} is not the version ${version}`);

if (problems.length) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
console.log(`version ${version}${tag ? `, tag ${tag}` : ''}: all agree`);
