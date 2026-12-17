// Writes the third-party notices shipped with each app, and fails on a license outside ALLOWED.
//
//   node scripts/third-party-notices.mjs          write apps/*/THIRD_PARTY_NOTICES.md
//   node scripts/third-party-notices.mjs --check  fail if a file is out of date (for CI)
//
// Shipped means: the runtime dependencies of the app's package (from package-lock.json) and, for
// the desktop app, the normal Rust dependencies on Windows (from `cargo metadata`, which needs no
// build). Dev and build dependencies are not shipped. License texts are the packages' own files;
// for a package without one, the standard text from scripts/licenses.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');

/** Licenses a shipped package may use, as SPDX ids. One alternative of an `OR` is enough. */
const ALLOWED = new Set([
  '0BSD',
  'Apache-2.0',
  'Apache-2.0 WITH LLVM-exception',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BSL-1.0',
  'CC0-1.0',
  'ISC',
  'MIT',
  'MIT-0',
  'MPL-2.0',
  'Unicode-3.0',
  'Unlicense',
  'Zlib',
]);

/** Standard texts for packages that ship no license file, in order of preference. */
const FALLBACK = ['MIT', 'BSD-3-Clause', 'MPL-2.0'];

const LICENSE_FILE = /^(licen[cs]e|copying|notice)/i;

// --- SPDX expressions --------------------------------------------------------------------------

function allowed(expression) {
  const tokens = expression
    .replace(/\//g, ' OR ')
    .replace(/([()])/g, ' $1 ')
    .trim()
    .split(/\s+/);
  let at = 0;
  const term = () => {
    if (tokens[at] === '(') {
      at++;
      const value = or();
      at++; // ')'
      return value;
    }
    let id = tokens[at++];
    if (tokens[at] === 'WITH') {
      id += ` WITH ${tokens[at + 1]}`;
      at += 2;
    }
    return ALLOWED.has(id);
  };
  const and = () => {
    let value = term();
    while (tokens[at] === 'AND') {
      at++;
      value = term() && value;
    }
    return value;
  };
  const or = () => {
    let value = and();
    while (tokens[at] === 'OR') {
      at++;
      value = and() || value;
    }
    return value;
  };
  const value = or();
  return value && at === tokens.length;
}

// --- Packages ----------------------------------------------------------------------------------

/** A package's license files, as `{ name, text }`. */
function licenseFiles(dir) {
  return readdirSync(dir)
    .filter((name) => LICENSE_FILE.test(name) && !/\.(rs|js|ts|json)$/.test(name))
    .sort()
    .map((name) => ({ name, text: normalize(readFileSync(join(dir, name), 'utf8')) }));
}

const normalize = (text) =>
  text
    .replace(/^﻿/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .trim();

function fallbackText(pkg) {
  const ids = pkg.license.replace(/[()/]/g, ' ').split(/\s+/);
  const id = FALLBACK.find((candidate) => ids.includes(candidate));
  if (!id) throw new Error(`${pkg.name} ${pkg.version}: no license file, and no standard text`);
  const holders = pkg.authors.length ? pkg.authors.join(', ') : `the ${pkg.name} authors`;
  const text = readFileSync(join(root, 'scripts/licenses', `${id}.txt`), 'utf8').replace(
    '{copyright}',
    `Copyright (c) ${holders.replace(/\s*<[^>]*>/g, '')}`,
  );
  return [
    { name: `${id} (standard text; the package has no license file)`, text: normalize(text) },
  ];
}

/** The runtime dependencies of a workspace package, from package-lock.json. */
function npmPackages(workspace) {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages;
  const find = (name, from) => {
    for (let dir = from; ; dir = dirname(dir)) {
      const key = `${dir === '.' ? '' : `${dir}/`}node_modules/${name}`;
      if (lock[key]) return key;
      if (dir === '.' || dir === '') return undefined;
    }
  };
  const found = new Map();
  const visit = (key) => {
    const entry = lock[key];
    const at = entry.link ? entry.resolved : key;
    const target = lock[at];
    for (const name of Object.keys({ ...target.dependencies, ...target.optionalDependencies })) {
      const dep = find(name, at);
      if (!dep) continue; // an optional dependency for another platform
      if (lock[dep].link) visit(dep);
      else if (!found.has(dep)) {
        found.set(dep, lock[dep]);
        visit(dep);
      }
    }
  };
  visit(workspace);
  return [...found].map(([key, entry]) => {
    const dir = join(root, key);
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const pkg = {
      name: manifest.name,
      version: manifest.version,
      license: entry.license ?? manifest.license ?? '',
      authors: [manifest.author?.name ?? manifest.author].filter(Boolean),
    };
    const files = licenseFiles(dir);
    return { ...pkg, files: files.length ? files : fallbackText(pkg) };
  });
}

/** The normal Rust dependencies of the desktop app on Windows. */
function rustPackages() {
  const metadata = JSON.parse(
    execFileSync(
      'cargo',
      [
        'metadata',
        '--format-version',
        '1',
        '--locked',
        '--filter-platform',
        'x86_64-pc-windows-msvc',
        '--manifest-path',
        join(root, 'apps/desktop/src-tauri/Cargo.toml'),
      ],
      { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
    ),
  );
  const packages = new Map(metadata.packages.map((pkg) => [pkg.id, pkg]));
  const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
  const seen = new Set();
  const stack = [metadata.resolve.root];
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const dep of nodes.get(id).deps)
      if (dep.dep_kinds.some((kind) => kind.kind === null)) stack.push(dep.pkg);
  }
  return [...seen]
    .map((id) => packages.get(id))
    .filter((pkg) => pkg.source) // the app itself
    .map((pkg) => {
      const info = {
        name: pkg.name,
        version: pkg.version,
        license: pkg.license ?? '',
        authors: pkg.authors,
      };
      const files = licenseFiles(dirname(pkg.manifest_path));
      return { ...info, files: files.length ? files : fallbackText(info) };
    });
}

// --- The notices -------------------------------------------------------------------------------

function notices(title, packages) {
  packages.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  const texts = new Map(); // hash -> { number, text }
  const rows = packages.map((pkg) => {
    const refs = pkg.files.map(({ text }) => {
      const hash = createHash('sha256').update(text).digest('hex');
      if (!texts.has(hash)) texts.set(hash, { number: texts.size + 1, text });
      return `[${texts.get(hash).number}](#text-${texts.get(hash).number})`;
    });
    return `| ${pkg.name} | ${pkg.version} | ${pkg.license.replace(/\|/g, '\\|')} | ${refs.join(' ')} |`;
  });
  const fence = (text) =>
    '~'.repeat(Math.max(3, ...(text.match(/~+/g) ?? []).map((run) => run.length + 1)));
  const sections = [...texts.values()].map(({ number, text }) => {
    const f = fence(text);
    return `### <a id="text-${number}"></a>${number}\n\n${f}\n${text}\n${f}`;
  });
  return [
    `# Third-party notices: ${title}`,
    '',
    `${title} includes the software below. Each is used under its own license, whose text follows.`,
    'This file is generated by `node scripts/third-party-notices.mjs`; do not edit it by hand.',
    '',
    '## Packages',
    '',
    '| Package | Version | License | Text |',
    '|---|---|---|---|',
    ...rows,
    '',
    '## License texts',
    '',
    sections.join('\n\n'),
    '',
  ].join('\n');
}

const outputs = [
  {
    file: 'apps/desktop/THIRD_PARTY_NOTICES.md',
    title: 'ZZMind desktop',
    packages: () => [...npmPackages('apps/desktop'), ...rustPackages()],
  },
  {
    file: 'apps/obsidian/THIRD_PARTY_NOTICES.md',
    title: 'ZZMind for Obsidian',
    packages: () => npmPackages('apps/obsidian'),
  },
];

let failed = false;
for (const { file, title, packages } of outputs) {
  const list = packages();
  const refused = list.filter((pkg) => !allowed(pkg.license));
  for (const pkg of refused)
    console.error(`${file}: ${pkg.name} ${pkg.version}: license "${pkg.license}" is not allowed`);
  if (refused.length) {
    failed = true;
    continue;
  }
  const text = notices(title, list);
  const path = join(root, file);
  const current = existsSync(path) ? readFileSync(path, 'utf8') : '';
  if (check) {
    if (current !== text) {
      console.error(`${file} is out of date: run node scripts/third-party-notices.mjs`);
      failed = true;
    }
  } else if (current !== text) writeFileSync(path, text);
  console.log(`${file}: ${list.length} packages`);
}
process.exit(failed ? 1 : 0);
