# Astro 7 behaviours Pilleum relies on

Checked on 2026-12-11 against astro 7.5.1, Node 24.24.0 and pnpm 12.4.2, in a
throwaway project, before building on them. If a future Astro upgrade breaks
something, start here.

| # | Behaviour | Result |
|---|---|---|
| 1 | **Dev-only admin.** An integration injects routes only when `command === 'dev'` in `astro:config:setup`. Routes with `prerender: false` run under `astro dev` with no adapter (output stays `static`). | Works. `astro build` never sees the routes and `dist/` contains no admin code. No `@astrojs/node` needed. |
| 2 | **Content outside `src/`.** `glob({ base: './content/posts', pattern: '*/index.md' })`. | Works, including an absolute `base` outside the project. Entry ids come out as the folder name (`hello/index.md` → `hello`) with no `generateId`. Relative images (`![](./photo.jpg)`) are resolved. |
| 3 | **Live reload.** Writing or adding files under `content/` while `astro dev` runs. | Works without a restart: a new post folder shows up in collections, edits to a body show on the next request, and a newly added photo resolves through `import.meta.glob`. |
| 4 | **Responsive images in Markdown.** | `image.layout: 'constrained'` gives Markdown images a `srcset`, but in **one format (WebP)** and all `loading="lazy"`. Not enough for AVIF + WebP and an eager first photo, so Pilleum owns that step: a small Sätteri hast plugin swaps each local image for a `<pilleum-photo>` placeholder, and the post page builds a real `<picture>` with `getImage()` (public API) for AVIF and WebP. See `src/lib/photos/`. |
| 5 | **Fonts.** | The built-in fonts API (`fonts` in config, `fontProviders.local()`, `<Font preload />`) self-hosts a variable woff2, emits a preload link, and generates a metric-matched fallback (`size-adjust`, `ascent-override`… on local Times New Roman). No `@fontsource` package needed; the Latin-subset woff2 files are committed under `src/assets/fonts/`. |

## Other Astro 7 details worth knowing

- **Markdown is rendered by Sätteri** (`@astrojs/markdown-satteri`), Astro's native pipeline, not remark/rehype. Plugins are Sätteri mdast/hast visitors. Smart punctuation is on by default.
- **`astro dev` backgrounds itself when it detects an AI agent** (via `am-i-vibing`). In a normal terminal it runs in the foreground as usual. Tests start it with `--ignore-lock`, which forces the foreground and skips the one-server-per-project lock.
- **A content folder outside the project** also needs `vite.server.fs.allow` to include it, or the dev image endpoint returns 500. `astro.config.ts` does this for `PILLEUM_CONTENT_DIR`.
- **TypeScript:** `@astrojs/check` 0.9.12 supports TypeScript `^5 || ^6`, so TypeScript is pinned to 6.0.3 (not 7).
- **Vite 8 + rolldown, zod 4.** `astro/zod` exports zod 4 and works from plain Node, so the store shares the schema without Vite.
