import "./scripts/assets.mjs";
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { readFileSync } from 'node:fs';
import { lastModified } from './src/lib/dates.mjs';
import { siteConfig } from './src/config/site.mjs';

const content = JSON.parse(readFileSync('src/content/journal.json', 'utf8'));
const modified = new Map(content.filter(e => e.kind === 'post' || e.path.startsWith('/touren/')).map(e => [e.path, lastModified(e)]));
const excluded = new Set([...siteConfig.indexing.excludeFromSitemap, ...content.filter(e => e.noindex).map(e => e.path)]);

export default defineConfig({
  site: siteConfig.url,
  output: 'static',
  trailingSlash: 'always',
  build: {
    inlineStylesheets: 'never',
  },
  image: {
    responsiveStyles: true,
  },
  vite: {
    build: {
      assetsInlineLimit: 0,
    },
  },
  integrations: [
    sitemap({
      filter: (page) => !excluded.has(new URL(page).pathname),
      serialize(item) {
        const lastmod = modified.get(new URL(item.url).pathname);
        return lastmod ? { ...item, lastmod } : item;
      },
    }),
  ],
});
