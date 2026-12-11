import { getCollection, type CollectionEntry } from 'astro:content';
import { site } from '../site.config.ts';
import { yearOf } from './dates.ts';
import { countWords, excerpt, htmlToText, readingMinutes } from './text.ts';

/**
 * The site's view of the posts collection. Drafts exist only under
 * `astro dev`: they get a page (with a Draft marker) and appear on the home
 * page, but never in the build, search, topics, archive or previous/next.
 */

export type Post = CollectionEntry<'posts'>;

export interface PostSummary {
  slug: string;
  url: string;
  title: string;
  /** `YYYY-MM-DD`; drafts may not have one yet. */
  date: string | undefined;
  description: string;
  topics: string[];
  draft: boolean;
  minutes: number;
}

const byNewest = (a: Post, b: Post) =>
  (b.data.date ?? '').localeCompare(a.data.date ?? '') || a.data.title.localeCompare(b.data.title);

export const showDrafts = import.meta.env.DEV;

export async function publishedPosts(): Promise<Post[]> {
  return (await getCollection('posts', (post) => !post.data.draft)).sort(byNewest);
}

export async function draftPosts(): Promise<Post[]> {
  if (!showDrafts) return [];
  return (await getCollection('posts', (post) => post.data.draft)).sort(byNewest);
}

export function postUrl(slug: string): string {
  return `/posts/${slug}/`;
}

export function plainText(post: Post): string {
  return htmlToText(post.rendered?.html ?? '');
}

export function summarize(post: Post): PostSummary {
  return {
    slug: post.id,
    url: postUrl(post.id),
    title: post.data.title || 'Untitled',
    date: post.data.date,
    description: excerpt(post.data.description, post.rendered?.html ?? ''),
    topics: post.data.topics,
    draft: post.data.draft,
    minutes: readingMinutes(countWords(plainText(post)), site.wordsPerMinute),
  };
}

/** Published posts grouped by year, newest year first. */
export function byYear(posts: Post[]): Array<{ year: number; posts: Post[] }> {
  const groups = new Map<number, Post[]>();
  for (const post of posts) {
    if (!post.data.date) continue;
    const year = yearOf(post.data.date);
    groups.set(year, [...(groups.get(year) ?? []), post]);
  }
  return [...groups].map(([year, list]) => ({ year, posts: list })).sort((a, b) => b.year - a.year);
}

/** Every topic on a published post, with how many posts use it. */
export function topicCounts(posts: Post[]): Array<{ topic: string; count: number }> {
  const counts = new Map<string, number>();
  for (const post of posts)
    for (const topic of post.data.topics) counts.set(topic, (counts.get(topic) ?? 0) + 1);
  return [...counts]
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic));
}

/** Topic slugs read as words: `life-notes` → “life notes”. */
export function topicLabel(topic: string): string {
  return topic.replace(/-/g, ' ');
}

export function topicUrl(topic: string): string {
  return `/topics/${topic}/`;
}
