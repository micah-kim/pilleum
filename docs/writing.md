# Writing

Everything here happens on your own machine. Run `pnpm dev`, then open
<http://localhost:4321/admin/>: that’s the desk. It exists only while
`pnpm dev` runs and never ends up in the built site.

## The desk

**Posts** lists every post, drafts first. Type in **Filter…** to narrow it
down (press `/` to jump there). **New post** starts a draft straight away.

**The editor** has the title at the top, a few quiet fields under it, then
the writing. On a wide screen the preview sits beside you; on a phone, switch
between **Write** and **Preview**. The preview is the real page, drafts
included, and follows your theme.

You never need to save. Changes are written a second after you stop typing,
and again whenever you leave a field, switch tabs or go back to the list. The
bar at the top says **Saved** (or what went wrong). ⌘S saves at once if it
makes you feel better.

| Keys                              | Does                                  |
| --------------------------------- | ------------------------------------- |
| ⌘S                                | Save now                              |
| ⌘B                                | **Bold** (`**…**`)                    |
| ⌘I                                | _Italic_ (`_…_`)                      |
| ⌘K                                | Link (`[text](…)`, cursor in the URL) |
| Enter in the title or description | Move on to the writing                |
| `/` on any page                   | Search (on the site) or filter (desk) |

On Windows and Linux, Ctrl stands in for ⌘.

## The fields

- **Title.** Can stay empty while it’s a draft; a published post needs one.
- **Topics.** Type a word and press Enter or a comma. Topics become lowercase
  words with hyphens (`Black and white` → `black-and-white`); earlier topics
  are suggested as you type. Backspace in the empty box removes the last one.
- **Date.** Empty for drafts: it shows “set when you publish”, and publishing
  fills in today. Change it whenever you like; posts are ordered by it.
- **Address.** The end of the post’s URL, `/posts/<address>/`, and the name
  of its folder. While a draft’s address still matches its title (or is
  `untitled`), it follows the title as you type. Edit it yourself and it
  stops following. Renaming a published post asks first, because links to the
  old address will break.
- **Description.** One line for the home page, search results and link
  previews. Leave it empty and the opening of the post is used instead.

## Writing in Markdown

```markdown
A blank line starts a new paragraph.

## A heading for a new section

_italic_, **bold**, [a link](https://example.com)

> Someone else’s words.

- a list
- of things
```

Punctuation is set for you: `"quotes"` and `it's` curl into “quotes” and
it’s, `--` becomes an en dash (–), `---` an em dash (—) and `...` an
ellipsis (…).

## Photos

Drop photos anywhere on the editor, paste them, or use **Add photos**.
Each one appears where your cursor is (or where you dropped it) as a line like:

```markdown
![](./pier-at-dusk.jpg)
```

Before a photo is saved next to the post it is turned the right way up,
stripped of location, camera and other metadata, scaled down to at most 3000
pixels on the long edge, and saved as JPEG (or PNG if it has transparency).
The file name comes from the original, tidied up. JPEG, PNG, WebP, TIFF and
AVIF are accepted. iPhone HEIC photos aren’t yet: export them as JPEG first.

**Describe each photo** between the square brackets, for people who can’t
see it: `![The pier at dusk, lights coming on](./pier-at-dusk.jpg)`. The
editor reminds you with a faint “describe this photo” inside empty brackets,
and Publish asks once if any are missing.

A photo on a line of its own can be wider than the text. Put several on
consecutive lines (or separated by a blank line) for a sequence. There are no
captions, by design; if a photo needs words, write them in the paragraph
before or after.

To remove a photo, delete its line. The file stays in the post folder; delete
it there if you want it gone.

## Publishing

**Publish** makes the post public the next time the site is built: it sets
`draft: false` and, if there’s no date, today’s. **Unpublish** turns it back
into a draft.

The site itself is local for now: `pnpm build` writes it to `dist/` and
`pnpm preview` serves exactly that. When it goes somewhere public, see
[extending.md](extending.md#going-public-with-the-desk-kept-local).

## Trash

**Move to trash** moves the whole post folder to
`content/.trash/<address>-<time>/`. Nothing is deleted. To bring a post back,
move its folder back into `content/posts/` (and rename it to the address you
want).

## When the file changes underneath you

The desk notices when a post’s file changes on disk while it is open (you
edited it in another editor, or `git pull` brought a new version).

- If you have no unsaved changes, the editor quietly loads the new version
  and says **Updated from disk**.
- If you do, a bar appears: **Reload** takes the version on disk and drops
  yours; **Keep mine** writes yours over it.

## Posts are just files

```
content/posts/
  pier-at-dusk/
    index.md
    pier-at-dusk.jpg
    pier-at-dusk-2.jpg
```

`index.md` starts with frontmatter, always in this order:

```markdown
---
title: Pier at dusk
date: 2026-12-11
topics: [film, travel]
description: The lights come on one by one.
draft: false
---

The writing starts here.
```

Only `title` is really needed for a draft; a published post also needs a
`date` (`YYYY-MM-DD`). `topics` can be written `[film, life]` or
`film, life`. Unknown keys are kept but ignored, and `pnpm check:content`
mentions them.

You can write in any editor you like and keep `content/` in git. The desk
changes only the values you edit and leaves everything else alone, comments
and unknown keys included, so diffs stay small.

## From the terminal

```bash
pnpm new "A walk to the lighthouse"
```

Creates the draft folder and prints the path and its editor address.

```bash
pnpm check:content
```

Reads every post and reports anything that would break the build or read
badly: bad frontmatter, photos that don’t exist, folders without an
`index.md`, missing photo descriptions. Missing photos are errors in a
published post and warnings in a draft. It exits with an error code when
there are errors, so it can guard a commit or a deploy.
