import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkContent } from '../../src/lib/store/index.ts';
import { tempStore } from './helpers.ts';

async function post(root: string, folder: string, source: string | null, files: string[] = []) {
  const dir = path.join(root, 'posts', folder);
  await mkdir(dir, { recursive: true });
  if (source !== null) await writeFile(path.join(dir, 'index.md'), source);
  for (const file of files) await writeFile(path.join(dir, file), 'x');
}

describe('checkContent', () => {
  it('finds nothing to say about good posts', async () => {
    const store = await tempStore();
    await post(
      store.root,
      'fine',
      '---\ntitle: Fine\ndate: 2026-12-01\n---\n\n![A pier](./pier.jpg)\n',
      ['pier.jpg'],
    );
    await post(store.root, 'unfinished', '---\ntitle: ""\ndraft: true\n---\n\n');
    const reports = await checkContent(store);
    expect(reports.map((r) => [r.slug, r.errors, r.warnings])).toEqual([
      ['fine', [], []],
      ['unfinished', [], []],
    ]);
  });

  it('reports what would break the build, and what is worth a look', async () => {
    const store = await tempStore();
    await post(store.root, 'Bad Name', '---\ntitle: Bad\ndate: 2026-12-01\n---\n');
    await post(store.root, 'empty-folder', null);
    await post(store.root, 'no-frontmatter', 'Just text.\n');
    await post(store.root, 'broken-yaml', '---\ntitle: [unclosed\n---\n');
    await post(store.root, 'undated', '---\ntitle: Undated\ncolour: blue\n---\n');
    await post(
      store.root,
      'photos',
      '---\ntitle: Photos\ndate: 2026-12-01\n---\n\n![](./gone.jpg)\n',
    );
    await post(store.root, 'draft-photos', '---\ntitle: D\ndraft: true\n---\n\n![x](./gone.jpg)\n');
    await writeFile(path.join(store.root, 'posts', 'notes.txt'), 'stray');
    await writeFile(path.join(store.root, 'posts', '.DS_Store'), '');

    const bySlug = Object.fromEntries((await checkContent(store)).map((r) => [r.slug, r]));
    expect(Object.keys(bySlug)).not.toContain('.DS_Store');
    expect(bySlug['Bad Name']?.errors[0]).toMatch(/isn’t a valid address/);
    expect(bySlug['empty-folder']?.errors).toEqual(['There’s no index.md in this folder']);
    expect(bySlug['no-frontmatter']?.errors[0]).toMatch(/no frontmatter/);
    expect(bySlug['broken-yaml']?.errors[0]).toMatch(/isn’t valid YAML/);
    expect(bySlug.undated?.errors).toEqual(['date: A published post needs a date']);
    expect(bySlug.undated?.warnings).toEqual(['Unknown frontmatter key “colour” is ignored']);
    expect(bySlug.photos?.errors).toEqual(['Missing photo: gone.jpg']);
    expect(bySlug.photos?.warnings).toEqual(['One photo has no description (alt text)']);
    expect(bySlug['draft-photos']).toMatchObject({
      draft: true,
      errors: [],
      warnings: ['Missing photo: gone.jpg'],
    });
    expect(bySlug['notes.txt']?.warnings).toEqual(['Not a post folder, so it’s ignored']);
  });

  it('is fine with no posts folder at all', async () => {
    const store = await tempStore();
    expect(await checkContent(store)).toEqual([]);
  });
});
