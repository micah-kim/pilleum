import { z } from 'astro/zod';
import { isIsoDate, toIsoDate } from './dates.ts';
import { SLUG_PATTERN, slugify } from './slug.ts';

/**
 * The one definition of a post's frontmatter. The content collection
 * (src/content.config.ts) and the store (src/lib/store/) both use it, so the
 * site and the editor can never disagree about what a valid post is.
 */

/** Known keys, in the order they are written to disk. */
export const FRONTMATTER_KEYS = ['title', 'date', 'topics', 'description', 'draft'] as const;
export type FrontmatterKey = (typeof FRONTMATTER_KEYS)[number];

const blankToUndefined = (value: unknown) =>
  value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;

/** Accepts `[Film, life]`, `film, life` or `film` and gives back unique slugs. */
function normalizeTopics(value: unknown): unknown {
  if (value === null || value === undefined || value === '') return [];
  const list = typeof value === 'string' ? value.split(',') : value;
  if (!Array.isArray(list) || !list.every((topic) => typeof topic === 'string')) return list;
  return [...new Set(list.map((topic) => slugify(topic)).filter(Boolean))];
}

export const frontmatterSchema = z
  .object({
    title: z.preprocess((value) => value ?? '', z.string('The title must be text').trim()),
    date: z.preprocess(
      (value) => blankToUndefined(toIsoDate(value)),
      z.string().refine(isIsoDate, 'Dates look like 2026-12-11').optional(),
    ),
    topics: z.preprocess(
      normalizeTopics,
      z.array(
        z.string('Each topic is a word, like film').regex(SLUG_PATTERN),
        'Topics are a list, like [film, life]',
      ),
    ),
    description: z.preprocess(
      blankToUndefined,
      z.string('The description must be text').trim().optional(),
    ),
    draft: z.preprocess((value) => value ?? false, z.boolean('draft is true or false')),
  })
  .superRefine((post, ctx) => {
    if (post.draft) return;
    if (!post.title) {
      ctx.addIssue({ code: 'custom', path: ['title'], message: 'A published post needs a title' });
    }
    if (!post.date) {
      ctx.addIssue({ code: 'custom', path: ['date'], message: 'A published post needs a date' });
    }
  });

export type Frontmatter = z.output<typeof frontmatterSchema>;

export type FieldErrors = Partial<Record<FrontmatterKey | 'slug' | 'body', string>>;

export type FrontmatterResult =
  { ok: true; data: Frontmatter } | { ok: false; fieldErrors: FieldErrors };

/** Validate raw frontmatter and report the first problem with each field. */
export function validateFrontmatter(raw: unknown): FrontmatterResult {
  const result = frontmatterSchema.safeParse(raw);
  if (result.success) return { ok: true, data: result.data };
  const fieldErrors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const field = String(issue.path[0] ?? 'title');
    fieldErrors[field] ??= issue.message;
  }
  return { ok: false, fieldErrors: fieldErrors as FieldErrors };
}
