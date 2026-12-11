import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { postsDir } from './lib/content-root.ts';
import { frontmatterSchema } from './lib/schema.ts';

/**
 * One folder per post: content/posts/<slug>/index.md, photos beside it.
 * The folder name is the slug, always (a `slug:` key in frontmatter is ignored).
 */
const posts = defineCollection({
  loader: glob({
    base: postsDir(),
    pattern: '*/index.md',
    generateId: ({ entry }) => entry.split('/')[0] ?? entry,
  }),
  schema: frontmatterSchema,
});

export const collections = { posts };
