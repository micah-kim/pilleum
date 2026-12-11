---
title: Welcome
topics: [notes]
draft: true
---

This is a draft, so only you can see it: it shows while `pnpm dev` is running and never appears in the built site. Read it, then delete it (or keep it as a cheat sheet).

## Writing a post

1. Run `pnpm dev` and open [localhost:4321/admin](/admin/).
2. Choose **New post**. A draft folder is created straight away.
3. Type a title, then write below it. Everything saves itself a second after you stop typing. The preview on the right is the real page.
4. When it’s ready, choose **Publish**. Today’s date is filled in for you.

## Photos

Drag photos into the text, paste them, or use **Add photos**. They are rotated the right way up, stripped of location and camera data, and scaled down to a sensible size before they’re saved next to the post.

Each photo becomes a line like `![](./harbour.jpg)`. Put a short description between the brackets, `![The harbour at low tide](./harbour.jpg)`, so people who can’t see the photo still know what it shows.

## Markdown, briefly

- `*italic*` and `**bold**`, or ⌘I and ⌘B.
- `[a link](https://example.com)`, or ⌘K.
- `## A heading` for a new section.
- `> A quotation` for someone else’s words.
- A blank line starts a new paragraph.

## Where things live

Every post is a folder in `content/posts/`: an `index.md` and its photos. They’re plain files, so you can also edit them in any text editor, and keep them in git. Deleted posts go to `content/.trash/`, never into the void.
