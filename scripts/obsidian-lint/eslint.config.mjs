// The lint the Obsidian community plugin scanner runs on a submitted plugin, for `npm run
// lint:reviewbot`. The scanner lints the whole repository, so the editor and the desktop app are
// checked as well as apps/obsidian.
//
// Taken from eslint-plugin-obsidianmd's "Full scanner-equivalent configuration"
// (docs/configuration.md, 0.6.0), with the stricter layer for plugins submitted now (its "Rule
// severity adjustments"). Recheck both when eslint-plugin-obsidianmd is updated.

import { resolve } from 'node:path';
import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

const root = resolve(import.meta.dirname, '../..');

export default defineConfig([
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: root,
      },
    },
  },

  ...obsidianmd.configs.recommended,

  {
    files: ['**/*.{ts,cts,mts,tsx,js,cjs,mjs,jsx}'],
    rules: {
      // Security: errors in every layer.
      'no-eval': 'error',
      'no-unsanitized/method': 'error',
      'no-unsanitized/property': 'error',
      'obsidianmd/regex-lookbehind': 'error',
      'obsidianmd/no-forbidden-elements': 'error',

      // Off in the scanner.
      'no-undef': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      '@typescript-eslint/no-base-to-string': 'off',
      'import/no-unresolved': 'off',

      // The newest layer: back at warn.
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn',
      '@typescript-eslint/no-unsafe-call': 'warn',
      '@typescript-eslint/no-unsafe-return': 'warn',
      'obsidianmd/commands/no-command-in-command-id': 'warn',
      'obsidianmd/commands/no-plugin-id-in-command-id': 'warn',

      // The newest layer: errors.
      'obsidianmd/settings-tab/no-manual-html-headings': 'error',
      'obsidianmd/settings-tab/no-problematic-settings-headings': 'error',
      'obsidianmd/sample-names': 'error',
      'obsidianmd/no-sample-code': 'error',
      'obsidianmd/platform': 'error',
      'obsidianmd/no-plugin-as-component': 'error',
      'obsidianmd/detach-leaves': 'error',
      'obsidianmd/no-static-styles-assignment': 'error',
      'obsidianmd/no-view-references-in-plugin': 'error',
      'obsidianmd/no-unsupported-api': 'error',
    },
  },

  {
    // Implied eval, once per call: the core rule in JavaScript, typescript-eslint's in TypeScript.
    files: ['**/*.{js,cjs,mjs,jsx}'],
    rules: { 'no-implied-eval': 'error' },
  },
  {
    files: ['**/*.{ts,cts,mts,tsx}'],
    rules: { '@typescript-eslint/no-implied-eval': 'error' },
  },

  // The scanner checks these files apart from ESLint.
  { files: ['manifest.json'], rules: { 'obsidianmd/validate-manifest': 'off' } },
  { files: ['LICENSE', 'LICENSE.md', 'LICENSE.txt'], rules: { 'obsidianmd/validate-license': 'off' } },

  {
    // The scanner honours disable comments but does not report unused ones.
    linterOptions: {
      reportUnusedDisableDirectives: 'off',
      reportUnusedInlineConfigs: 'off',
    },
  },

  globalIgnores([
    // Bundled output, which the scanner recognises by name and content.
    'main.js',
    '**/*.min.js',
    '**/{dist,build,out,release}/**/*.{js,cjs,mjs,jsx}',
    // The desktop app's Rust build.
    '**/target/**',
    // The scanner's list.
    'node_modules',
    'dist',
    'build',
    'pkg',
    'test-vault',
    '.obsidian',
    '**/.obsidian/**',
    'esbuild.config.mjs',
    'version-bump.mjs',
    '**/*.test.*',
    '**/*.tests.*',
    '**/*.spec.*',
    '**/*.specs.*',
    '**/test/**',
    '**/tests/**',
    '**/__tests__/**',
    '**/mocks/**',
    '**/__mocks__/**',
    '**/*.cjs',
    '**/*.mjs',
    '**/*.cts',
    '**/*.mts',
    '**/vite*',
    '**/scripts/**',
    '**/docs/**',
    '**/i18n/**',
    '**/i18next/**',
    '**/locale/**',
    '**/locales/**',
    '**/translations/**',
    '**/l10n/**',
    '.pnpm-store',
    '**/testUtils**',
    'automation/**',
    '**/e2e/**',
    '**/e2e-tests/**',
    '**/*.e2e.*',
    '**/wdio.conf.*',
    '**/wdio.*.conf.*',
    '**/playwright.config.*',
    '**/{astro,babel,commitlint,docusaurus,esbuild,eslint,jest,oxlint,postcss,prettier,rolldown,rollup,stylelint,svelte,tailwind,tsdown,tsup,uno,webpack}.config.*',
    '**/{eslint,jest}.*.config.*',
    '**/jest.setup.*',
    '**/.{babelrc,eslintrc,mocharc,prettierrc}.*',
  ]),
]);
