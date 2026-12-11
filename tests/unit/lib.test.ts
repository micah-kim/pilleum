import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatDayMonth,
  isIsoDate,
  todayIso,
  toIsoDate,
  yearOf,
} from '../../src/lib/dates.ts';
import { findImages } from '../../src/lib/markdown-images.ts';
import { validateFrontmatter } from '../../src/lib/schema.ts';
import { isSlug, slugify, uniqueSlug } from '../../src/lib/slug.ts';

describe('slugs', () => {
  it('slugifies titles', () => {
    expect(slugify('On Grain & Waiting')).toBe('on-grain-and-waiting');
    expect(slugify('  Café — crème brûlée!  ')).toBe('cafe-creme-brulee');
    expect(slugify("Micah's 35mm notes")).toBe('micahs-35mm-notes');
    expect(slugify('필름')).toBe('');
    expect(slugify('a'.repeat(50) + ' ' + 'b'.repeat(50)).length).toBeLessThanOrEqual(80);
  });

  it('validates slugs', () => {
    expect(isSlug('on-grain')).toBe(true);
    for (const bad of ['', 'On-Grain', 'a--b', '-a', 'a-', 'a b', '../x', 'a/b', 'x'.repeat(101)]) {
      expect(isSlug(bad)).toBe(false);
    }
  });

  it('finds a free slug', async () => {
    const taken = new Set(['a', 'a-2']);
    expect(await uniqueSlug('a', (s) => taken.has(s))).toBe('a-3');
    expect(await uniqueSlug('b', (s) => taken.has(s))).toBe('b');
  });
});

describe('dates', () => {
  it('validates real calendar dates', () => {
    expect(isIsoDate('2026-12-11')).toBe(true);
    expect(isIsoDate('2024-02-29')).toBe(true);
    for (const bad of ['2026-02-30', '2026-13-01', '26-12-11', '2026-1-1', 20261211, null]) {
      expect(isIsoDate(bad)).toBe(false);
    }
  });

  it('formats in UTC so the day never slips', () => {
    const tz = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    try {
      expect(formatDate('2026-01-01')).toBe('1 January 2026');
      expect(formatDate('2026-12-11', 'en-US')).toBe('December 11, 2026');
      expect(formatDayMonth('2026-03-09')).toBe('9 March');
    } finally {
      process.env.TZ = tz;
    }
  });

  it('turns YAML timestamps into calendar dates', () => {
    expect(toIsoDate(new Date(Date.UTC(2026, 11, 11)))).toBe('2026-12-11');
    expect(toIsoDate('2026-12-11')).toBe('2026-12-11');
  });

  it('uses the writer’s local calendar for today', () => {
    expect(todayIso(new Date(2026, 11, 11, 23, 59))).toBe('2026-12-11');
    expect(yearOf('2026-12-11')).toBe(2026);
  });
});

describe('frontmatter schema', () => {
  it('accepts a published post and normalises it', () => {
    const result = validateFrontmatter({
      title: ' Hi ',
      date: new Date(Date.UTC(2026, 0, 2)),
      topics: ['Film'],
    });
    expect(result).toEqual({
      ok: true,
      data: { title: 'Hi', date: '2026-01-02', topics: ['film'], draft: false },
    });
  });

  it('lets drafts be unfinished but not published posts', () => {
    expect(validateFrontmatter({ title: '', draft: true }).ok).toBe(true);
    expect(validateFrontmatter({ title: '' })).toEqual({
      ok: false,
      fieldErrors: {
        title: 'A published post needs a title',
        date: 'A published post needs a date',
      },
    });
    expect(validateFrontmatter({ title: 'x', date: '2026-02-30' })).toMatchObject({
      ok: false,
      fieldErrors: { date: 'Dates look like 2026-12-11' },
    });
  });
});

describe('findImages', () => {
  it('finds local and remote images with their alt text', () => {
    const md = [
      '![A lake at dawn](./lake.jpg)',
      'Inline ![](photo%20two.jpg "title") here.',
      '![remote](https://example.com/x.jpg)',
      '![esc \\] bracket](<./with space.png>)',
    ].join('\n\n');
    expect(findImages(md).map(({ alt, file }) => ({ alt, file }))).toEqual([
      { alt: 'A lake at dawn', file: 'lake.jpg' },
      { alt: '', file: 'photo two.jpg' },
      { alt: 'remote', file: null },
      { alt: 'esc ] bracket', file: 'with space.png' },
    ]);
  });

  it('ignores image syntax inside code', () => {
    const md = 'Use `![alt](./a.jpg)` like this:\n\n```md\n![](./b.jpg)\n```\n\n![real](./c.jpg)\n';
    expect(findImages(md).map((i) => i.file)).toEqual(['c.jpg']);
  });
});
