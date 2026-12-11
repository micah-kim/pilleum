import { defineConfig } from 'astro/config';
import { site } from './src/site.config.ts';
import { contentRoot } from './src/lib/content-root.ts';

const content = contentRoot();

export default defineConfig({
  site: site.url,
  trailingSlash: 'always',
  vite: {
    resolve: { alias: { '@content': content } },
    server: { fs: { allow: [process.cwd(), content] } },
  },
});
