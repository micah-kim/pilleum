import { describe, expect, it } from 'vitest';
import {
  countWords,
  decodeEntities,
  excerpt,
  firstParagraph,
  htmlToText,
  readingMinutes,
  truncate,
} from '../../src/lib/text.ts';

describe('htmlToText', () => {
  it('keeps words, drops tags, and puts blocks on their own lines', () => {
    const html =
      '<h2>Grain</h2>\n<p>It’s <em>the</em> silver &amp; the <a href="#">dye</a>.</p><pilleum-photo data-photo="x"></pilleum-photo><ul><li>One</li><li>Two</li></ul>';
    expect(htmlToText(html)).toBe('Grain\nIt’s the silver & the dye.\nOne\nTwo');
  });

  it('decodes numeric and named entities', () => {
    expect(decodeEntities('&#x2014; &#8211; &hellip; &quot;q&quot; &unknown;')).toBe(
      '— – … "q" &unknown;',
    );
  });
});

describe('reading time', () => {
  it('counts words, including contractions and numbers', () => {
    expect(countWords('It’s 35mm film, isn’t it — yes.')).toBe(6);
  });

  it('is words ÷ 230, rounded, at least a minute', () => {
    expect(readingMinutes(0)).toBe(1);
    expect(readingMinutes(100)).toBe(1);
    expect(readingMinutes(460)).toBe(2);
    expect(readingMinutes(1150)).toBe(5);
    expect(readingMinutes(1000, 200)).toBe(5);
  });
});

describe('excerpts', () => {
  it('prefers the description', () => {
    expect(excerpt('  Mine.  ', '<p>Body</p>')).toBe('Mine.');
  });

  it('otherwise uses the first paragraph with words in it', () => {
    const html =
      '<p><pilleum-photo data-photo="x"></pilleum-photo></p><p>First words here.</p><p>Second.</p>';
    expect(firstParagraph(html)).toBe('First words here.');
    expect(excerpt(undefined, html)).toBe('First words here.');
  });

  it('truncates at a word boundary with an ellipsis', () => {
    expect(truncate('one two three four', 12)).toBe('one two…');
    expect(truncate('short', 12)).toBe('short');
    expect(truncate('a sentence, with a comma', 12)).toBe('a sentence…');
  });
});
