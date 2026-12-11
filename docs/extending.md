# Extending

How to make the common changes without fighting the design. Read
[architecture.md](architecture.md) first if you haven’t; the short version is
that posts are files, `src/lib/store/` is the only code that writes them, and
`src/lib/schema.ts` is the one definition of a valid post.

After any change:

```bash
pnpm check && pnpm test && pnpm test:e2e
```

## Adding a page

Say, an About page at `/about/`.

1. Create `src/pages/about.astro`:

   ```astro
   ---
   import Base from '../layouts/Base.astro';
   ---

   <Base title="About" description="Who writes this, and why.">
     <h1 class="page-title">About</h1>
     <div class="prose">
       <p>…</p>
     </div>
   </Base>
   ```

   `Base` gives it the header, footer, theme, fonts, canonical link and Open
   Graph tags. `trailingSlash: 'always'` means the page lives at `/about/`.

2. If it belongs in the navigation, add it to the `links` array at the top of
   `src/components/Header.astro`. Keep labels lowercase, like the others, and
   think twice before adding a fourth: the header is meant to stay small on a
   360 px phone.

3. Add its URL to the list in `tests/e2e/a11y.spec.ts`, so axe checks it in
   both themes.

If the text is long or you’d like to write it in the desk, make it a post
instead and link to it.

## Adding a frontmatter field

Say, `updated`: the date a post was last revised. A field touches each layer
once, in this order.

1. **The schema** (`src/lib/schema.ts`). Add the key to `FRONTMATTER_KEYS`
   where it should sit on disk (after `date`, say), and to
   `frontmatterSchema`:

   ```ts
   updated: z.preprocess(
     (value) => blankToUndefined(toIsoDate(value)),
     z.string().refine(isIsoDate, 'Dates look like 2026-12-11').optional(),
   ),
   ```

   The content collection, `pnpm check:content` and the list of known keys
   all follow from this.

2. **The store** (`src/lib/store/frontmatter.ts` and `posts.ts`). Add it to
   `EditableFrontmatter`, read it in `toEditable()`, write it in
   `diskValues()` (return `undefined` to leave the key out of the file), and
   add it to `editableFrontmatterSchema` in `posts.ts`, which is what the API
   accepts.

3. **The desk.** Add a field to `integrations/admin/pages/edit.astro` (copy
   the Date field: label, input, `field-error` slot), then in
   `integrations/admin/client/editor.ts` add the element to `el`, include it
   in `snapshot()`, set it in `load()`, register it in the field-error map,
   and call `edited` on `input`.

4. **The site.** Use `post.data.updated` where it should show, for example in
   the meta line of `src/pages/posts/[slug].astro`, formatted with
   `formatDate(iso, site.dateLocale)` from `src/lib/dates.ts`.

5. **Tests.** Add cases to `tests/unit/frontmatter.test.ts` (the value
   round-trips and lands in its place on disk) and to the “frontmatter
   schema” block in `tests/unit/lib.test.ts`.

A field you only ever set by hand can skip step 3: the desk keeps keys it
doesn’t know about.

## A new collection, such as notes

Short posts without titles, say, living in `content/notes/<slug>/index.md`.

1. **Schema.** A notes schema in `src/lib/schema.ts` (perhaps just `date`,
   `topics` and `draft`).

2. **Collection.** In `src/content.config.ts`:

   ```ts
   const notes = defineCollection({
     loader: glob({
       base: path.join(contentRoot(), 'notes'),
       pattern: '*/index.md',
       generateId: ({ entry }) => entry.split('/')[0] ?? entry,
     }),
     schema: notesSchema,
   });

   export const collections = { posts, notes };
   ```

3. **Pages.** `src/pages/notes/index.astro` and
   `src/pages/notes/[slug].astro`, built like the post pages. For photos,
   `renderPostBody()` in `src/lib/photos/render.ts` is typed for posts;
   widen its parameter to accept a note too, and add the notes folder to the
   `import.meta.glob` it resolves photos through. Filter drafts the way
   `src/lib/collection.ts` does.

4. **Everywhere posts are listed.** Decide whether notes join the home page,
   archive, topics and search, or stay on their own page. Each of those reads
   from `collection.ts`; a `publishedNotes()` there, merged by date where you
   want them together, keeps the pages simple. For search, add notes to
   `src/pages/search-index.json.ts` with their own `url`.

5. **The desk.** The store works on one folder (`posts/`). The smallest
   change is to give `createStore()` a `kind` option (the subfolder name and
   which schema to use), mount a second API prefix (`/admin/api/notes`) in
   `integrations/admin/api.ts`, and add a toggle to the posts list. Until
   then, `pnpm new` and hand-written files work fine for notes.

## Changing the palette

All colour lives in `src/styles/tokens.css`. Components only use the
semantic names (`--color-bg`, `--color-text`, `--color-muted`,
`--color-rule`, `--color-accent`, …), never raw colours.

1. Change the primitives at the top (`--paper`, `--ink`, `--ink-muted`,
   `--paper-rule` for day; `--darkroom`, `--print-under-safelight`,
   `--darkroom-muted`, `--darkroom-rule`, `--safelight` for night).
2. If you change how roles map to primitives, change both dark blocks: the
   `[data-theme='dark']` rule and the `prefers-color-scheme` copy below it,
   which is what visitors without JavaScript get.
3. Update the two `theme-color` meta tags in `src/layouts/Base.astro` and the
   colours in `public/favicon.svg`.
4. Check contrast on the real background: text and muted text at least
   4.5:1, the accent and focus ring at least 3:1. `pnpm test:e2e` runs axe in
   both themes and fails on contrast problems; [design.md](design.md) has the
   current measured pairs.

Keep the rule from the design: one colour of attention per theme. In the
darkroom the safelight marks only focus, link hover and selection.

## Going public, with the desk kept local

The desk is already local-only by construction: its routes and API exist only
under `astro dev`, so `pnpm build` produces a plain static site with no
editor, no API and no drafts (a test checks this). Going public is about the
static site.

1. **Set the address.** Change `url` in `src/site.config.ts` to the public
   address (`https://…`). Canonical links and Open Graph URLs use it.

2. **Build and check.**

   ```bash
   pnpm check:content && pnpm build
   ```

   `pnpm preview` serves `dist/` exactly as it would be published.

3. **Host `dist/` anywhere static.** It is plain HTML, CSS, images and one
   JSON file. Any static host works (Cloudflare Pages, Netlify, GitHub Pages,
   a bucket behind a CDN). With `trailingSlash: 'always'`, pages are
   `about/index.html`-style folders, which every host serves by default.
   Point the host’s 404 at `404.html`.

4. **Publish from git, not from your laptop**, if you like: commit `content/`,
   and have the host run `pnpm install && pnpm check:content && pnpm build`
   with Node 24. Writing stays on your machine: `pnpm dev`, write, commit,
   push. Drafts can be committed safely, since the build leaves them out.

5. **Keep the desk local.** Don’t run `astro dev --host` on a network you
   don’t trust. The desk refuses requests whose `Host` isn’t `localhost`, but
   the dev server itself still serves your files. There is nothing to turn
   off in production: the desk isn’t there.

Things you might then want, none of which are built in, by choice: an RSS
feed (`@astrojs/rss`, one endpoint), a sitemap (`@astrojs/sitemap`), and
cache headers for `/_astro/*` (content-hashed, so they can be cached
forever).
