# Architecture

Pilleum is a static Astro site with a writing desk bolted on only while
`pnpm dev` runs. Three ideas hold it together:

1. **Files are the database.** A post is `content/posts/<slug>/index.md` plus
   its photos. Nothing else stores state: no database, no cache you have to
   keep in sync, no lock files.
2. **One store writes, everything else reads.** `src/lib/store/` is the only
   code that changes the content folder. The desk's API, the CLI and the
   tests all go through it; the site only reads, through Astro's content
   collection.
3. **One schema.** `src/lib/schema.ts` defines what a valid post is. The
   content collection, the store, the API and `pnpm check:content` all use
   it, so the editor can never save something the site then refuses to build.

```
                    ┌──────────────────────── pnpm dev only ────────────────────────┐
  browser ── /admin/ ──▶ desk pages (Astro, injected routes)                        │
          └─ /admin/api ─▶ API middleware ──▶ store ──▶ content/posts/<slug>/       │
                    └───────────────────────────────────────────────────────────────┘
  pnpm new / check:content ──▶ store ──────────────────────▲
  pnpm build ──▶ content collection (glob loader) ── reads ─┘ ──▶ dist/ (static)
```

## Layout

```
astro.config.ts            site, Markdown, fonts; registers the desk integration
src/site.config.ts         every choice that isn't code (title, intro, sizes…)
src/content.config.ts      the posts collection: glob over content/posts/*/index.md
src/lib/
  schema.ts                frontmatter schema (zod 4, from astro/zod)
  collection.ts            the site's view of posts: published, drafts, summaries
  store/                   reads and writes the content folder (plain Node)
  photos/                  the Markdown photo pipeline (plugin + renderer)
  search.ts                the search index format and options, shared
  slug.ts, dates.ts, text.ts, markdown-images.ts, content-root.ts
src/pages/                 the public pages
src/components/, layouts/  header, footer, post list, theme script/toggle
src/styles/                tokens.css (palette, type, space), base.css, prose.css
src/scripts/               search.ts (the search page), theme.min.js (inline)
integrations/admin/        the desk: integration, API, security, pages, client
scripts/                   pnpm new, pnpm check:content, fixture photos
fixtures/                  sample posts for tests and pnpm dev:demo
tests/unit, tests/e2e      Vitest; Playwright + axe
```

## Content

`src/content.config.ts` points Astro’s `glob()` loader at
`content/posts/*/index.md` (or `$PILLEUM_CONTENT_DIR/posts`). The folder name
is the slug and the post’s id; there is no `slug:` key. `collection.ts`
splits posts into published and drafts: drafts exist only when
`import.meta.env.DEV` is true, so `astro build` never renders, indexes or
links one.

Reading time is words ÷ `wordsPerMinute` (230), at least one minute.
Previous/next, the archive, topics and the search index are all derived from
the published list at build time.

## The store

`src/lib/store/` has no Astro imports, so plain Node can run it.

- **Atomic writes.** Every file is written to a temp file beside it, flushed,
  then renamed over the original (`fs.ts`). A reader sees the old file or
  the new one, never half.
- **Path safety.** Every path is built with `resolveInside(root, …)`, which refuses
  `..`, absolute segments and NUL bytes. Slugs must match
  `^[a-z0-9]+(?:-[a-z0-9]+)*$` and be at most 100 characters.
- **Versions.** A post’s version is the first 16 hex digits of the SHA-256 of
  its file. Saving sends the version it started from; if the file changed
  since, the store refuses with a conflict (HTTP 409) instead of overwriting.
- **Frontmatter.** Edited through the `yaml` package’s document model, so
  only changed values are touched and comments, unknown keys and quoting
  survive. New keys go in the canonical order: title, date, topics,
  description, draft.
- **Photos** (`images.ts`, sharp): rotated upright from EXIF, every byte of
  metadata dropped, long edge capped at 3000 px, saved as JPEG 88 (PNG when
  there’s real transparency) under a tidy, unique name. HEIC is refused with
  a message saying how to export.
- **Trash.** Deleting moves the folder to `content/.trash/<slug>-<time>/`.
- **Publishing** stamps today’s date when there isn’t one.

## The photo pipeline

Astro’s built-in Markdown images give one WebP `srcset`, all lazy. Pilleum
wants AVIF and WebP and an eager first photo, so it owns that step:

1. `photos/plugin.ts`, a Sätteri hast plugin, replaces each local image with
   a `<pilleum-photo>` placeholder carrying the file and alt text, and
   unwraps paragraphs that hold only photos so those can be wider than the
   text.
2. `photos/render.ts`, run by the post page, resolves each file through
   `import.meta.glob` and swaps the placeholder for a `<picture>` built with
   `getImage()`: AVIF and WebP at 480–2000 px, explicit width and height (no
   layout shift), `loading="eager"` and `fetchpriority="high"` for the first,
   lazy for the rest.
3. The first photo also becomes the post’s `og:image`, as a 1200 px JPEG.

A missing photo fails the build with the post and file named; under
`pnpm dev` it shows as a note in the page instead, so you can fix it while
writing. `pnpm check:content` catches it before either.

## The public site

Static HTML. The only JavaScript on a reading page is the inline theme
script (under 1 KB, `src/scripts/theme.min.js`, hand-minified and inlined by
`ThemeScript.astro`). It:

- sets `data-theme` before first paint (system setting, or the saved
  choice), so there’s no flash;
- runs the toggle, with a view-transition fade (the safelight sweep when
  going dark) unless reduced motion is on; choosing what the system already
  says clears the saved choice;
- sends `/` to the search page, or focuses the search field if the page has
  one.

Without JavaScript the site still works and follows the system theme.

**Search** is the one page with more. At build time `search-index.json.ts`
writes every published post’s title, topics, description and text. The
search page loads MiniSearch and the index on first focus, first
keystroke or once the page is idle (`import()` and `fetch()` in parallel),
then searches as you type: prefix
matching, fuzzy 0.2, title boosted ×3, topics ×2, description ×1.5. The
query lives in the URL (`?q=`), so results can be shared and Back works.

**Styles** are three files of plain CSS, inlined into each page
(`inlineStylesheets: 'always'`), with no framework. Tokens are in
`tokens.css`; see [design.md](design.md). Newsreader is self-hosted through
Astro’s fonts API with a metric-matched fallback.

## The desk

`integrations/admin/index.ts` is an Astro integration that does nothing
unless `command === 'dev'`. Under `pnpm dev` it:

- injects `/admin/` and `/admin/edit/[slug]/` as on-demand (`prerender:
false`) routes. With no adapter they only work in dev, which is the point.
- registers the API as Vite middleware, not as injected routes. With
  `trailingSlash: 'always'`, Astro answers extensionless endpoints like
  `/admin/api/posts` with a 404 before any route runs. The API plugin is
  `enforce: 'post'` and its post-hook unshifts the middleware to the front of
  the stack, ahead of Astro’s own.
- pre-bundles CodeMirror (`optimizeDeps.include`) so the first visit doesn’t
  trigger a reload.

`astro build` never calls any of this: `dist/` contains no desk code, and a
test checks that.

### Security

The desk is for one person on one machine, so there are no accounts. What
there is (`security.ts`), on every page and API request:

- **Host check.** Only `localhost`, `127.0.0.1` and `[::1]` are served; any
  other `Host` gets 403. That stops DNS-rebinding pages from reaching the
  API.
- **Origin check.** Anything other than GET, HEAD and OPTIONS must come from
  the same origin (`Origin` equal to `Host`, and `Sec-Fetch-Site:
same-origin` when the browser sends it).
- JSON bodies need `Content-Type: application/json` (so a plain HTML form
  can’t post one), uploads are size-checked, and paths go through the
  store’s guards.

### The API

`api.ts` is one function from `Request` to `Response`, so the unit tests
call it directly with no server.

| Method and path                      | Does                    |
| ------------------------------------ | ----------------------- |
| `GET /admin/api/posts`               | list                    |
| `POST /admin/api/posts`              | create a draft          |
| `GET /admin/api/posts/:slug`         | read, with issues       |
| `PUT /admin/api/posts/:slug`         | save (with baseVersion) |
| `DELETE /admin/api/posts/:slug`      | move to the trash       |
| `POST /admin/api/posts/:slug/rename` | rename the folder       |
| `POST /admin/api/posts/:slug/images` | add photos (multipart)  |
| `GET /admin/api/topics`              | topics with counts      |

Errors are JSON `{ error, code }`, plus `fieldErrors` on 422 and
`currentVersion` on 409.

### The editor

`client/editor.ts` is plain TypeScript over server-rendered HTML; no
framework. The body is CodeMirror 6 (`markdown-editor.ts`) with Markdown
highlighting kept quiet, native selection, and two decorations: the
“describe this photo” hint inside empty `![]` and a placeholder line while a
photo uploads.

- **Saving** goes through one queue, so saves never overlap: debounced a
  second after typing, on leaving a field, on ⌘S, before going back, and
  with `keepalive` when the tab is hidden.
- **Address follows the title** while a draft’s slug still matches it; the
  rename goes through the API and `history.replaceState`.
- **Preview** is an iframe of the real post page. Astro reloads it when the
  file changes. After a rename the iframe element is replaced rather than
  re-pointed, so the old page’s own reload can’t win the race.

**No reloads on the desk.** Astro’s dev server tells every open page to do a
full reload whenever any content file changes, which would throw away the
editor’s state on every save. Desk pages run a tiny inline script
(`client/no-reload.js`) before Vite’s client: it wraps `WebSocket` and turns
`full-reload` messages into a `pilleum:content-changed` event. The editor
uses it to notice changes made elsewhere (and show **Updated from disk** or
the conflict bar); the posts list refreshes itself. CSS and module hot
updates still apply normally.

## Tests

- **Unit** (`pnpm test`, Vitest, ~1 s): schema, slugs, dates, text, search,
  the store against a temp folder, photo ingestion, `check:content`, and the
  API and its security checks called as a function.
- **End to end** (`pnpm test:e2e`, Playwright). `tests/e2e/serve.ts` copies
  `fixtures/` twice, builds one copy and serves it with `astro preview` on
  :4400, and runs `astro dev` on the other at :4401. Three projects:
  - `reading`: home, posts, photos, archive, topics, search, theme with no
    flash, 404, and that `dist/` has no desk and no drafts;
  - `editor`: a whole post from New to Publish (autosave, address, preview,
    dropped photo, alt-text prompt), a conflict, and a foreign Origin;
  - `a11y`: axe on ten pages in both themes, failing on anything serious or
    critical. It runs after `editor`, because the posts list refreshes while
    the editor tests write.

Fixture photos are generated (`pnpm fixtures`, seeded, so always the same
bytes) and not committed.

## Astro 7 specifics

[astro-7-notes.md](astro-7-notes.md) records the Astro 7.5 behaviours this
leans on, checked before building on them. The ones most likely to matter on
an upgrade:

- Markdown goes through Sätteri, Astro’s native processor, so plugins are
  Sätteri hast/mdast visitors, not remark/rehype.
- `astro.config.ts` is loaded by a temporary module runner that is closed
  before later hooks run, so the integration imports its server code
  statically.
- `astro dev` and `astro preview` background themselves when they detect an
  AI agent; the tests pass `--ignore-lock` to keep them in the foreground.
- TypeScript is pinned to 6.0.3 for `@astrojs/check` 0.9.12.

## Dependencies

Each earns its place:

| Package                             | Why                                                  |
| ----------------------------------- | ---------------------------------------------------- |
| `astro`                             | the site, content collections, images, fonts         |
| `@astrojs/markdown-satteri`         | Astro 7’s Markdown processor (with the photo plugin) |
| `sharp`                             | photo ingestion and responsive images                |
| `yaml`                              | editing frontmatter without losing comments or order |
| `minisearch`                        | instant local search, loaded only on the search page |
| `@codemirror/*`, `@lezer/highlight` | the editor (desk only, never shipped)                |

Dev only: TypeScript, `@astrojs/check`, Vitest, Playwright,
`@axe-core/playwright`, Prettier (+ Astro plugin).
