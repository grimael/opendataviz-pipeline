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
  }
});
