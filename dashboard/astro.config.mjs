// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  // Production URL used for canonical links, Open Graph URLs and the sitemap.
  // Override with PUBLIC_SITE_URL when deploying elsewhere.
  site: process.env.PUBLIC_SITE_URL || 'https://opendataviz-dashboard.onrender.com',
  integrations: [react()],
  compressHTML: true,
  redirects: {
    // The copilot now lives in a floating dock on every page.
    "/assistant": "/",
  },
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover',
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      // esbuild's minify/transpile step fails on some Windows/Node 26 setups
      // when it removes its temporary directory ("Access is denied"). Terser
      // + esnext keep a fully minified production build without that step.
      target: 'esnext',
      minify: 'terser',
    },
    server: {
      // Proxies /api/* to the local FastAPI service so the browser only
      // ever talks to one origin (localhost:4321) in dev — no second port
      // to remember, no CORS. See src/lib/config.ts.
      proxy: {
        '/api': {
          target: 'http://localhost:8000',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
        // Swagger UI (served at /api/docs) fetches its schema from the
        // root-relative "/openapi.json" regardless of the prefix it was
        // loaded under, so that one extra path needs its own proxy entry.
        '/openapi.json': {
          target: 'http://localhost:8000',
          changeOrigin: true,
        },
      },
    },
  }
});
