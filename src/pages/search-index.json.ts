import type { APIRoute } from 'astro';
import { plainText, publishedPosts, summarize } from '../lib/collection.ts';
import type { SearchDocument } from '../lib/search.ts';

/** Every published post as plain text, for the search page. Built once at build time. */
export const GET: APIRoute = async () => {
  const documents: SearchDocument[] = (await publishedPosts()).map((post) => {
    const summary = summarize(post);
    return {
      id: post.id,
      url: summary.url,
      title: summary.title,
      date: post.data.date ?? '',
      topics: post.data.topics,
      description: post.data.description ?? '',
      text: plainText(post),
    };
  });
  return new Response(JSON.stringify(documents), {
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
};
