// `npm run lint:reviewbot`: installs this folder's tools when they are missing or out of date,
// then lints the repository from its root as the Obsidian community plugin scanner does.
// Arguments go to ESLint, e.g. `npm run lint:reviewbot -- --fix`.

import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const here = import.meta.dirname;
const root = resolve(here, '../..');
const lock = join(here, 'package-lock.json');
const installed = join(here, 'node_modules', '.package-lock.json');

if (!existsSync(installed) || statSync(installed).mtimeMs < statSync(lock).mtimeMs) {
  const npm = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], {
    cwd: here,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (npm.status !== 0) process.exit(npm.status ?? 1);
}

const eslint = spawnSync(
  process.execPath,
  [
    join(here, 'node_modules', 'eslint', 'bin', 'eslint.js'),
    '--config',
    join(here, 'eslint.config.mjs'),
    ...process.argv.slice(2),
    '.',
  ],
  { cwd: root, stdio: 'inherit' },
);
process.exit(eslint.status ?? 1);
