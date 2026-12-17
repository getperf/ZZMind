import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  base: './',
  // WebView2 is Chromium (Edge) on Windows; WKWebView/WebKitGTK elsewhere need a lower target.
  build: { outDir: 'dist', emptyOutDir: true, target: ['chrome120', 'safari16'] },
  server: {
    host: '127.0.0.1',
    port: 4178,
    strictPort: true,
    fs: { allow: ['../..'] },
    // The Rust side has its own watcher (tauri dev); its build output is locked while it builds.
    watch: { ignored: ['**/src-tauri/**'] },
  },
});
