import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Builds the plugin's files into dist: main.js (CommonJS, `obsidian` left to the app), styles.css
// and manifest.json (from the repository root, where Obsidian's release rules want it). Set
// ZZMIND_VAULT to a vault folder to build straight into its plugin folder instead. React is kept
// single with `dedupe`.
const manifest = resolve(__dirname, '../../manifest.json');
const vault = process.env.ZZMIND_VAULT;
// A path such as `C:home\vault` (no `\` after the drive) is relative: it would build into a new
// folder under apps/obsidian rather than the vault.
if (vault && (!isAbsolute(vault) || !existsSync(resolve(vault, '.obsidian')))) {
  throw new Error(
    `ZZMIND_VAULT is not a vault folder (a full path with .obsidian in it): ${vault}`,
  );
}
const out = vault ? resolve(vault, '.obsidian/plugins/zzmind') : resolve(__dirname, 'dist');

// The plugin ships as main.js alone, so its license and those of what it bundles ride at the top
// (scripts/third-party-notices.mjs writes the notices), after minification so they stay whole.
const comment = (text: string) => text.replace(/\*\//g, '* /');
const banner = `/*!\nZZMind for Obsidian\n\n${comment(
  readFileSync(resolve(__dirname, '../../LICENSE'), 'utf8'),
)}\n${comment(readFileSync(resolve(__dirname, 'THIRD_PARTY_NOTICES.md'), 'utf8'))}*/`;

export default defineConfig({
  root: __dirname,
  plugins: [
    react(),
    {
      name: 'copy-manifest',
      closeBundle: () => copyFileSync(manifest, resolve(out, 'manifest.json')),
    },
  ],
  resolve: { dedupe: ['react', 'react-dom'] },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: out,
    emptyOutDir: false,
    target: 'chrome120',
    minify: true,
    cssCodeSplit: false,
    lib: {
      entry: resolve(__dirname, 'src/main.ts'),
      formats: ['cjs'],
      fileName: () => 'main.js',
      cssFileName: 'styles',
    },
    rollupOptions: {
      external: ['obsidian', 'electron'],
      output: { exports: 'default', postBanner: banner },
    },
  },
});
