import { defineConfig } from 'vite';
// @ts-ignore - plain JS dev helper
import { devApi } from './dev/api-dev.mjs';

const base = (process.env.VITE_BASE || '/').replace(/\/+/g, '/');

export default defineConfig({
  base: base.startsWith('/') ? base : `/${base}`,
  plugins: [devApi()],
  build: { outDir: 'dist', sourcemap: false },
  server: { port: 5173 },
});
