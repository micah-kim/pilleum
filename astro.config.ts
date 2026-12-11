import { satteri } from '@astrojs/markdown-satteri';
import { defineConfig, fontProviders } from 'astro/config';
import admin from './integrations/admin/index.ts';
import { contentRoot } from './src/lib/content-root.ts';
import { photoPlugin } from './src/lib/photos/plugin.ts';
import { site } from './src/site.config.ts';

const content = contentRoot();

/** The Latin subset used by the self-hosted font files (from Fontsource). */
const latin: [string, ...string[]] = [
  'U+0000-00FF',
  'U+0131',
  'U+0152-0153',
  'U+02BB-02BC',
  'U+02C6',
  'U+02DA',
  'U+02DC',
  'U+0304',
  'U+0308',
  'U+0329',
  'U+2000-206F',
  'U+20AC',
  'U+2122',
  'U+2191',
  'U+2193',
  'U+2212',
  'U+2215',
  'U+FEFF',
  'U+FFFD',
];

export default defineConfig({
  site: site.url,
  integrations: [admin()],
  trailingSlash: 'always',
  // Public pages are plain HTML. Inline the small stylesheet so nothing blocks the first paint.
  build: { inlineStylesheets: 'always' },
  devToolbar: { enabled: false },
  markdown: {
    processor: satteri({ hastPlugins: [photoPlugin] }),
    // Code blocks stay plain: a coloured slab would break the paper.
    syntaxHighlight: false,
  },
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Newsreader',
      cssVariable: '--font-serif',
      fallbacks: ['serif'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/newsreader-latin-opsz-normal.woff2'],
            weight: '200 800',
            style: 'normal',
            unicodeRange: latin,
            display: 'swap',
          },
          {
            src: ['./src/assets/fonts/newsreader-latin-opsz-italic.woff2'],
            weight: '200 800',
            style: 'italic',
            unicodeRange: latin,
            display: 'swap',
          },
        ],
      },
    },
  ],
  vite: {
    // Bundled up front, so the first visit to /search/ doesn't cause a reload.
    optimizeDeps: { include: ['minisearch'] },
    resolve: { alias: { '@content': content } },
    // Let the dev server read photos from a content folder outside the project.
    server: { fs: { allow: [process.cwd(), content] } },
  },
});
