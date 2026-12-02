// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  output: 'server',
  adapter: cloudflare({
    platformProxy: { enabled: true },
    imageService: 'passthrough',
  }),
  build: { inlineStylesheets: 'always' },
  compressHTML: true,
  security: { checkOrigin: false }, // we do our own Origin check in middleware (see DECISIONS.md)
  vite: { build: { assetsInlineLimit: 0 } },
});
