import MiniSearch from 'minisearch';
import { describe, expect, it } from 'vitest';
import {
  indexOptions,
  processTerm,
  queryOptions,
  snippet,
  type SearchDocument,
} from '../../src/lib/search.ts';

const docs: SearchDocument[] = [
  {
    id: 'grain',
    url: '/posts/grain/',
    title: 'On grain and waiting',
    date: '2026-11-28',
    topics: ['film'],
    description: 'Why I keep shooting film.',
    text: 'There is a particular silence after a roll. The grain is the honest texture of the medium.',
  },
  {
    id: 'cafe',
    url: '/posts/cafe/',
    title: 'Morning at the café',
    date: '2026-01-01',
    topics: ['life'],
    description: '',
    text: 'Coffee, a window, and the developer tank drying by the sink. No grain here.',
  },
  {
    id: 'coast',
    url: '/posts/coast/',
    title: 'A roll from the coast',
    date: '2026-10-19',
    topics: ['film', 'travel'],
    description: 'Thirty-six frames.',
    text: 'The harbour empties twice a day.',
  },
];

function search(query: string) {
  const index = new MiniSearch<SearchDocument>(indexOptions);
  index.addAll(docs);
  return index.search(query, queryOptions);
}

describe('search', () => {
  it('finds a word that only appears in the body', () => {
    expect(search('harbour').map((r) => r.id)).toEqual(['coast']);
  });

  it('matches prefixes as you type', () => {
    expect(search('harb').map((r) => r.id)).toEqual(['coast']);
  });

  it('forgives small typos', () => {
    expect(search('silense').map((r) => r.id)).toEqual(['grain']);
  });

  it('ignores accents and case', () => {
    expect(search('CAFE').map((r) => r.id)).toEqual(['cafe']);
    expect(processTerm('Café')).toBe('cafe');
  });

  it('ranks a title match above a body match', () => {
    expect(search('grain').map((r) => r.id)).toEqual(['grain', 'cafe']);
  });

  it('searches topics', () => {
    expect(search('travel').map((r) => r.id)).toEqual(['coast']);
  });

  it('needs every word to match', () => {
    expect(search('grain harbour')).toEqual([]);
  });
});

describe('snippet', () => {
  const text = `${'Lorem ipsum dolor sit amet. '.repeat(10)}The grain is the honest texture of the medium. ${'More words follow here. '.repeat(10)}`;

  it('shows a window around the first match, with matches marked', () => {
    const parts = snippet(text, ['grain'], 40);
    expect(parts[0]).toEqual({ text: '…', match: false });
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(['grain']);
    const joined = parts.map((p) => p.text).join('');
    expect(joined).toContain('The grain is the honest');
    // The window happens to end on a full stop, so no ellipsis follows it.
    expect(joined).toMatch(/medium\.$/);
    expect(joined.length).toBeLessThan(110);
  });

  it('marks whole words from a prefix, case and accents folded', () => {
    const parts = snippet('Coffee at the Café, then more café.', ['cafe']);
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(['Café', 'café']);
  });

  it('keeps blocks apart and leaves no ellipsis after a full stop', () => {
    const body = `${'Earlier words, many of them. '.repeat(6)}\nThirty-six chances\nA roll has a shape. It is generous at first, then stingy.\n${'Later. '.repeat(30)}`;
    const joined = snippet(body, ['roll'], 60)
      .map((p) => p.text)
      .join('');
    expect(joined).toContain('Thirty-six chances. A roll has a shape.');
    expect(joined).toMatch(/^…/);
    expect(joined).not.toMatch(/[.!?]…$/);
  });

  it('falls back to the opening when nothing matches', () => {
    const parts = snippet('Short text.', ['zebra']);
    expect(parts).toEqual([{ text: 'Short text.', match: false }]);
  });
});
