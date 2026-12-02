// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

/**
 * The guest page inlines its script and CSS (one request). Minify them at build time so the page stays small
 * while the sources keep their comments. Only `?raw` imports of guest files are touched.
 */
function minifyGuestInline() {
  return {
    name: 'minify-guest-inline',
    enforce: /** @type {const} */ ('pre'),
    load(/** @type {string} */ id) {
      const m = /^(.*\/src\/(?:scripts\/guest\.js|styles\/(?:guest-base|theme-[a-z]+)\.css))\?raw$/.exec(id);
      if (!m || !m[1]) return null;
      const src = readFileSync(m[1], 'utf8');
      const code = transformSync(src, { loader: m[1].endsWith('.css') ? 'css' : 'js', minify: true, target: 'es2017', legalComments: 'none' }).code.trim();
      return `export default ${JSON.stringify(code)};`;
    },
  };
}

export default defineConfig({
  output: 'server',
  adapter: cloudflare({
    platformProxy: { enabled: true },
    imageService: 'passthrough',
  }),
  build: { inlineStylesheets: 'always' },
  compressHTML: true,
  security: { checkOrigin: false }, // we do our own Origin check in middleware (see DECISIONS.md)
  vite: { build: { assetsInlineLimit: 0 }, plugins: [minifyGuestInline()] },
});
