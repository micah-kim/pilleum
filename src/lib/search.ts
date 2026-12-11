import type { Options, SearchOptions } from 'minisearch';

/**
 * Search, shared by the build (which writes /search-index.json), the search
 * page's script (which loads MiniSearch on demand) and the tests. No Node or
 * Astro imports here: this file runs in the browser too.
 */

export interface SearchDocument {
  id: string;
  url: string;
  title: string;
  date: string;
  topics: string[];
  description: string;
  /** The whole post as plain text. */
  text: string;
}

/** Fold case and accents, so “Cafe” finds “café”. */
export function processTerm(term: string): string {
  return term.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export const indexOptions: Options<SearchDocument> = {
  fields: ['title', 'topics', 'description', 'text'],
  storeFields: ['url', 'title', 'date', 'description', 'text'],
  extractField: (doc, field) => {
    const value = doc[field as keyof SearchDocument];
    return Array.isArray(value) ? value.join(' ') : String(value ?? '');
  },
  processTerm,
};

export const queryOptions: SearchOptions = {
  prefix: true,
  fuzzy: 0.2,
  combineWith: 'AND',
  boost: { title: 3, topics: 2, description: 1.5 },
};

export interface SnippetPart {
  text: string;
  match: boolean;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * A short window of `text` around the first matched term, with every match
 * marked. `terms` are the document terms MiniSearch reports as matched.
 * Returned as parts, so the page can build it with textContent (never HTML).
 */
export function snippet(text: string, terms: string[], radius = 90): SnippetPart[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const folded = processTerm(clean);
  // processTerm keeps one character per character for Latin text, so offsets line up.
  const aligned = folded.length === clean.length;
  const words = [...new Set(terms.map(processTerm).filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
  const pattern = words.length
    ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map(escapeRegExp).join('|')})[\\p{L}\\p{N}]*`, 'gu')
    : null;

  const matches: Array<[number, number]> = [];
  if (pattern && aligned) {
    for (const m of folded.matchAll(pattern)) matches.push([m.index, m.index + m[0].length]);
  }

  const first = matches[0]?.[0] ?? 0;
  let start = Math.max(0, first - radius);
  let end = Math.min(clean.length, (matches[0]?.[1] ?? 0) + radius);
  if (matches.length === 0) end = Math.min(clean.length, radius * 2);
  if (start > 0) {
    const space = clean.indexOf(' ', start);
    start = space !== -1 && space < first ? space + 1 : start;
  }
  if (end < clean.length) {
    const space = clean.lastIndexOf(' ', end);
    end = space > first ? space : end;
  }

  const parts: SnippetPart[] = [];
  if (start > 0) parts.push({ text: '…', match: false });
  let cursor = start;
  for (const [from, to] of matches) {
    if (to <= start || from >= end) continue;
    const a = Math.max(from, start);
    const b = Math.min(to, end);
    if (a > cursor) parts.push({ text: clean.slice(cursor, a), match: false });
    parts.push({ text: clean.slice(a, b), match: true });
    cursor = b;
  }
  if (cursor < end) parts.push({ text: clean.slice(cursor, end), match: false });
  if (end < clean.length) parts.push({ text: '…', match: false });
  return parts;
}
