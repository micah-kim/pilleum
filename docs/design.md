# Design

Pilleum should feel like holding a print: quiet, physical, unhurried. This is
the token plan it was built from, the critique that revised it, and the
reasoning, so later changes can stay in tune.

## Pass 1: token plan

**Ground.** Light mode is fibre-based photo paper printed with silver-gelatin
ink. Dark mode is a darkroom: near-black walls, one safelight.

| Role             | Light (paper) | Dark (darkroom) |
| ---------------- | ------------- | --------------- |
| `--color-bg`     | `#f1efea`     | `#121110`       |
| `--color-text`   | `#1f1d1a`     | `#dcd6cc`       |
| `--color-muted`  | `#5f5a53`     | `#9a938a`       |
| `--color-rule`   | `#dcd8d0`     | `#2a2724`       |
| `--color-accent` | (ink)         | `#d9542b`       |

**Type.** Newsreader, one variable family (opsz 6–72, wght 200–800), Latin
subset, self-hosted. Body 1.1875rem / 1.6, measure 34rem (about 65
characters). Scale: 0.875, 1, 1.1875, 1.375, 1.625, then a fluid title size of
1.875–2.5rem.

**Layout.** One column of 34rem, centred, text left-aligned. Photos break out
to 52rem on desktop and go edge to edge on phones. The header shares the
column: wordmark left, three words and a toggle right.

**Motion.** Cross-document view transition (a soft crossfade). The theme
toggle is the one bold moment.

```
 desktop, 1440                                  phone, 390
 ┌────────────────────────────────────────┐    ┌──────────────────────┐
 │        pilleum      archive topics search ○│ pilleum   archive topics search ○
 │                                          │  │                      │
 │        Writing and photographs about…    │  │ Writing and photo-   │
 │                                          │  │ graphs about film…   │
 │        3 December 2026                   │  │                      │
 │        Light leaks                       │  │ 3 December 2026      │
 │                                          │  │ Light leaks          │
 │        28 November 2026                  │  │                      │
 │        On grain and waiting              │  │ 28 November 2026     │
 │        Why I keep shooting a medium…     │  │ On grain and waiting │
 │                                          │  │ Why I keep shooting… │
 │        All posts, by year                │  │                      │
 └────────────────────────────────────────┘    └──────────────────────┘

 post                                            photo inside a post
 ┌────────────────────────────────────────┐    ┌────────────────────────────────────────┐
 │        On grain and waiting              │  │        …the end of a paragraph.          │
 │        28 November 2026 · 5 min · film   │  │   ┌──────────────────────────────────┐   │
 │                                          │  │   │                                  │   │
 │        There is a particular silence…    │  │   │            52rem wide            │   │
 │                                          │  │   └──────────────────────────────────┘   │
 │        Older              Newer          │  │        The next paragraph…               │
 │        The first roll     Light leaks    │  │                                          │
 └────────────────────────────────────────┘    └────────────────────────────────────────┘
```

## Pass 2: critique and revision

Checked against the brief and against the most common generated look
(cream, a high-contrast serif, a terracotta accent, cards).

1. **The paper was still cream.** `#f1efea` leans yellow (R−B = 7). Real
   neutral fibre paper is whiter. **Revised to `#f0efeb`** (R−B = 5), with
   rules moved the same way. It reads as paper, not parchment.
2. **The ink was a little brown.** Selenium-toned prints go cool-black, not
   brown. **Revised text to `#1d1c1a`.**
3. **Light mode must have no hue at all.** The light focus ring, selection
   and hovers are ink. Links are ink with a fine underline at 35% ink, which
   goes to full ink on hover. Nothing else changes on hover.
4. **The safelight was a touch dull for hover text.** `#d9542b` passes 4.5:1
   (4.72), but barely. **Tuned to `#de5b32`** (≈5.1:1): still red-amber, a
   little brighter, like a lamp rather than a brick. It appears only on the
   focus ring, link hover and selection, and in the toggle's transition.
5. **Light text on dark looks heavier (halation).** Newsreader is variable,
   so **dark mode drops body weight from 400 to 370** and softens text to
   `#d9d4cb`. Small, and it makes the darkroom feel calmer.
6. **A plain lowercase wordmark is generic.** Kept lowercase, but set with
   **Newsreader's display optical size (opsz 72) at a small size**, which gives
   finer hairlines than the text around it. It looks engraved rather than
   typed, with no extra asset.
7. **Date-first lists read like a contact-sheet log**, which suits film: the
   date sits above each title in the muted colour. Kept.
8. **The toggle icon.** A half-filled circle (◐) is the stock “theme” glyph.
   **Replaced with a lamp**: a hollow circle in light mode (lamp off) and a
   filled one in dark mode (lamp on), in the muted colour.
9. **Portrait photos at 52rem would be taller than the screen.** Every photo
   is capped at 88% of the viewport height, keeping its proportions, and
   centred in the wide column.
10. **The bold moment, specified.** Toggling to dark uses a view transition:
    the paper dims out (lights off), and the darkroom fades in tinted deep
    red, settling to its normal colours over about a second, like eyes
    adjusting to a safelight. Toggling to light is a plain half-second
    crossfade. With reduced motion, neither animates.

## Pass 3: review of the finished draft

Every public page at 390 and 1440 px in both themes, plus the desk (posts
list, editor, preview), screenshotted and read against the frontend-design,
web-interface-guidelines, impeccable critique/polish, better-typography,
better-colors and web-quality performance/accessibility guides (as
references; nothing installed). What it found, by severity:

- **P1 · Description cut off in the editor.** A one-line `<input>` hid the
  end of any description longer than the column, even at 1440. It is now a
  textarea that grows with its text (CSS `field-sizing`, with a small
  script fallback that also re-measures when the column changes width; the
  title had the same latent clipping and shares the fix). Enter moves on to
  the body, as it does from the title.
- **P2 · Address squeezed on phones.** Date and address shared a row at
  390 px, leaving ~180 px for the address. Below 30rem every field now takes
  the full width.
- **P2 · Unpublish was the loudest thing on a published post.** An outlined
  button for a rare, slightly destructive action. It is now a quiet text
  button; Publish stays the one filled button ("fill exactly one action per
  view").
- **P2 · Redundant "All posts, by year".** The home page linked to the
  archive even when every post was already on it, repeating the nav. It now
  appears only when the home list is cut short.
- **P2 · The `/` hint floated in empty space** on the search page, and
  showed on phones where there is no `/` key to press. It now sits closer,
  appears only with a fine pointer, and gives way to results.
- **P3 · Doubled rule** under the editor's metadata (the description's
  underline plus the block's own border). The border went; space does the
  job.
- **P3 · Interface details:** placeholders end in an ellipsis; links,
  buttons and fields get `touch-action: manipulation` and no grey tap flash;
  quiet buttons are 44 px tall on touch screens.

**The accessory removed:** the keyboard-shortcut line in the editor's footer
("⌘S save · ⌘B bold · ⌘I italic · ⌘K link · drop or paste photos
anywhere"). It wrapped onto two lines at 1440, was hidden on phones anyway,
and taught shortcuts every writing tool shares. The footer is now just "Add
photos" and "Move to trash"; the shortcuts live in [writing.md](writing.md).

Kept after a second look: the footer signature (the only visible place the author is
named), the intro line on the home page (it says what the place is for), and
the native date picker's format (it follows the browser's locale, which is
the reader's, not the site's).

## Final tokens

| Role                | Light           | Dark                  | Contrast on bg        |
| ------------------- | --------------- | --------------------- | --------------------- |
| `--color-bg`        | `#f0efeb`       | `#121110`             | n/a                   |
| `--color-text`      | `#1d1c1a`       | `#d9d4cb`             | 14.8 / 12.8           |
| `--color-muted`     | `#5f5b55`       | `#968f86`             | 5.9 / 5.9             |
| `--color-rule`      | `#dcdad4`       | `#2a2724`             | (decorative)          |
| `--color-accent`    | `#1d1c1a` (ink) | `#de5b32` (safelight) | 14.8 / 5.1            |
| `--color-selection` | ink 14%         | safelight 38%         | text on it 11.2 / 7.5 |

Type scale (`--step-*`): −2 `0.875rem`, −1 `1rem`, 0 `1.1875rem`, 1
`1.375rem`, 2 `1.625rem`, 3 `clamp(1.875rem, 1.45rem + 1.9vw, 2.5rem)`.

Space (`--space-*`): 2xs 0.25, xs 0.5, s 0.75, m 1.25, l 2, xl 3, 2xl 5, 3xl
8 (rem).

Layout: `--measure: 34rem`, `--wide: 52rem`, `--gutter: clamp(1.25rem, 5vw,
2.5rem)`.

## Principles

- **Space and type make the structure.** No borders, cards, shadows or rounded
  corners. A rule appears only between a post and its previous/next links.
- **One colour of attention.** In light mode, ink. In dark mode, ink plus the
  safelight, used sparingly.
- **Nothing moves on its own.** Page changes crossfade; the theme toggle has
  its moment. That is all.
- **No ALL-CAPS labels, no monospace metadata, no arrows on links.**
- **Photos are photos:** borderless, square-cornered, uncaptioned.
