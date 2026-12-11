/**
 * The writing desk. Everything here exists only under `astro dev`: the
 * build never sees these pages or this API, so nothing of the editor can be
 * published by accident.
 */
import type { AstroIntegration } from 'astro';
// A static import on purpose: astro.config.ts is loaded through a temporary
// module runner, closed by the time later hooks run, so import() fails there.
import { apiMiddleware } from './server.ts';

export default function admin(): AstroIntegration {
  return {
    name: 'pilleum-admin',
    hooks: {
      'astro:config:setup': ({ command, injectRoute, logger, updateConfig }) => {
        if (command !== 'dev') return;
        injectRoute({
          pattern: '/admin',
          entrypoint: new URL('./pages/index.astro', import.meta.url),
          prerender: false,
        });
        injectRoute({
          pattern: '/admin/edit/[slug]',
          entrypoint: new URL('./pages/edit.astro', import.meta.url),
          prerender: false,
        });
        updateConfig({
          vite: {
            // Bundled up front: the desk ignores Vite's reload requests (see
            // client/no-reload.js), so a dependency discovered late would
            // leave it stuck.
            optimizeDeps: {
              include: [
                '@codemirror/commands',
                '@codemirror/lang-markdown',
                '@codemirror/language',
                '@codemirror/state',
                '@codemirror/view',
                '@lezer/highlight',
              ],
            },
            plugins: [
              {
                // Astro puts its own middleware (which would insist on a
                // trailing slash) at the front of the stack once the server
                // is set up. This runs after that and goes in front of it.
                // The API makes its own Host and Origin checks.
                name: 'pilleum-admin-api',
                enforce: 'post',
                apply: 'serve',
                configureServer(server) {
                  return () => {
                    server.middlewares.stack.unshift({ route: '', handle: apiMiddleware() });
                  };
                },
              },
            ],
          },
        });
        logger.info('Writing desk at /admin/');
      },
    },
  };
}
