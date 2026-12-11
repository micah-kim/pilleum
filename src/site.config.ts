/**
 * Everything about the site that is a choice rather than code.
 * Change these freely; nothing else needs to move.
 */
export const site = {
  /** Used in <title>, Open Graph and the footer. */
  title: 'Pilleum',
  /** The lowercase mark in the header. */
  wordmark: 'pilleum',
  /** The one line under the wordmark on the home page. */
  intro: 'Writing and photographs about film, life and whatever drifts past.',
  author: 'Micah',
  /**
   * The public address, used for canonical links and Open Graph.
   * Change it when the site moves somewhere public.
   */
  url: 'http://localhost:4321',
  /** How dates read: 'en-GB' gives “11 December 2026”, 'en-US' gives “December 11, 2026”. */
  dateLocale: 'en-GB',
  /** Posts listed on the home page before the archive link. */
  postsOnHome: 10,
  /** Reading speed used for “n min read”. */
  wordsPerMinute: 230,
  images: {
    /** Uploaded photos are scaled down so the long edge is at most this many pixels. */
    maxLongEdge: 3000,
    /** JPEG quality for uploaded photos (1–100). */
    jpegQuality: 88,
    /** Largest accepted upload, in bytes. */
    maxUploadBytes: 50 * 1024 * 1024,
  },
} as const;

export type SiteConfig = typeof site;
