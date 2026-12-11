# pilleum

필름 (_pilleum_) is “film” in Korean. This is Micah’s personal blog: writing
and photographs about film, life and random thoughts.

It is meant to be quiet: one column of serif type on paper by day, a darkroom
by night, photos without frames or captions, and nothing else on the page. You
write in a small editor that runs on your own machine. Every post is a folder
holding a Markdown file and its photos.

## Quick start

You need Node 24 and pnpm 12 (`corepack enable` picks up the pinned version).

```bash
pnpm install
```

```bash
pnpm dev
```

Then open <http://localhost:4321/admin/> to write. The site is at
<http://localhost:4321/>.

To look around with sample posts and photos instead of your own:

```bash
pnpm dev:demo
```

The demo runs on the files in `fixtures/`, so anything you change in the desk
changes those files. `git checkout fixtures` puts them back.

## How to write

1. Open `/admin/` and choose **New post**.
2. Type a title, press Enter, and write. It saves itself a second after you
   stop typing, and the preview beside you is the real page.
3. Drop or paste photos anywhere, or use **Add photos**. Give each one a short
   description between the brackets: `![The pier at dusk](./pier.jpg)`.
4. Choose **Publish**. Today’s date is filled in if there isn’t one.

Drafts show only while `pnpm dev` runs. They never reach the built site.
[docs/writing.md](docs/writing.md) has the details: shortcuts, topics,
addresses, editing files by hand, and getting a post back from the trash.

## Commands

| Command              | What it does                                                 |
| -------------------- | ------------------------------------------------------------ |
| `pnpm dev`           | The site and the writing desk at `/admin/`.                  |
| `pnpm new "A title"` | Start a draft from the terminal.                             |
| `pnpm check:content` | Check every post: frontmatter, photos, missing descriptions. |
| `pnpm build`         | Build the public site into `dist/`. No desk, no drafts.      |
| `pnpm preview`       | Serve `dist/` to see exactly what would be published.        |
| `pnpm dev:demo`      | `pnpm dev` on the sample posts in `fixtures/`.               |
| `pnpm test`          | Unit tests (Vitest).                                         |
| `pnpm test:e2e`      | Browser tests and accessibility checks (Playwright and axe). |
| `pnpm check`         | Type-check everything (`astro check`).                       |
| `pnpm format`        | Format with Prettier.                                        |

The browser tests need Playwright’s Chromium once per machine:
`pnpm exec playwright install chromium`. (Or set `PW_CHROMIUM_PATH` to a
Chromium you already have.)

## Where things live

```
content/posts/<slug>/index.md   your posts, one folder each, photos beside them
content/.trash/                 deleted posts (never really deleted)
src/site.config.ts              title, intro, date style, photo size: the choices
src/                            the public site
integrations/admin/             the writing desk (only exists under pnpm dev)
docs/                           how it’s built and how to change it
```

- [docs/writing.md](docs/writing.md): writing, photos, topics, drafts, trash.
- [docs/architecture.md](docs/architecture.md): how the pieces fit, and why.
- [docs/extending.md](docs/extending.md): adding a page, a field, a new kind
  of post, a new palette, and going public later.
- [docs/design.md](docs/design.md): the palette, type and the design reviews.
- [docs/astro-7-notes.md](docs/astro-7-notes.md): the Astro behaviours this
  relies on, checked before building on them.
