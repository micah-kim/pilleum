import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentRoot, postsDir } from '../../src/lib/content-root.ts';

describe('contentRoot', () => {
  it('defaults to ./content', () => {
    expect(contentRoot({}, '/site')).toBe(path.resolve('/site/content'));
  });
  it('follows PILLEUM_CONTENT_DIR', () => {
    expect(contentRoot({ PILLEUM_CONTENT_DIR: './fixtures' }, '/site')).toBe(
      path.resolve('/site/fixtures'),
    );
    expect(postsDir('/x')).toBe(path.join('/x', 'posts'));
  });
});
