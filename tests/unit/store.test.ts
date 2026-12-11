import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ConflictError,
  NotFoundError,
  SlugTakenError,
  UnsafePathError,
  ValidationError,
} from '../../src/lib/store/index.ts';
import { resolveInside } from '../../src/lib/store/fs.ts';
import { tempStore } from './helpers.ts';

const file = (root: string, slug: string) => path.join(root, 'posts', slug, 'index.md');

describe('create', () => {
  it('makes a draft folder with an index.md', async () => {
    const store = await tempStore();
    const post = await store.create();
    expect(post.slug).toBe('untitled');
    expect(await readFile(file(store.root, 'untitled'), 'utf8')).toBe(
      '---\ntitle: ""\ndraft: true\n---\n\n',
    );
    expect(post.frontmatter).toEqual({
      title: '',
      date: null,
      topics: [],
      description: '',
      draft: true,
    });
  });

  it('derives the slug from a title and never reuses a folder', async () => {
    const store = await tempStore();
    expect((await store.create({ title: 'On Grain & Waiting' })).slug).toBe('on-grain-and-waiting');
    expect((await store.create({ title: 'On Grain & Waiting' })).slug).toBe(
      'on-grain-and-waiting-2',
    );
    expect((await store.create()).slug).toBe('untitled');
    expect((await store.create()).slug).toBe('untitled-2');
  });
});

describe('read and list', () => {
  it('reads frontmatter, body and version', async () => {
    const store = await tempStore();
    await mkdir(path.join(store.root, 'posts', 'hello'), { recursive: true });
    await writeFile(
      file(store.root, 'hello'),
      '---\ntitle: Hello\ndate: 2026-01-02\n---\n\nHi there.\n',
    );
    const post = await store.read('hello');
    expect(post.frontmatter).toMatchObject({ title: 'Hello', date: '2026-01-02', draft: false });
    expect(post.body).toBe('Hi there.\n');
    expect(post.version).toMatch(/^[0-9a-f]{16}$/);
  });

  it('throws NotFound for a missing post', async () => {
    const store = await tempStore();
    await expect(store.read('nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('lists drafts first, then published posts newest first', async () => {
    const store = await tempStore();
    const write = async (slug: string, fm: string) => {
      await mkdir(path.join(store.root, 'posts', slug), { recursive: true });
      await writeFile(file(store.root, slug), `---\n${fm}\n---\n`);
    };
    await write('old', 'title: Old\ndate: 2024-05-01');
    await write('new', 'title: New\ndate: 2026-05-01');
    await write('draft', 'title: Draft\ndraft: true');
    await write('broken', 'title: [unclosed');
    await mkdir(path.join(store.root, 'posts', 'empty-folder'));
    await mkdir(path.join(store.root, 'posts', '.hidden'));
    const list = await store.list();
    expect(list.map((p) => p.slug)).toEqual(['broken', 'draft', 'new', 'old']);
    expect(list[0]?.error).toMatch(/YAML/);
  });

  it('lists nothing when there is no posts folder yet', async () => {
    const store = await tempStore();
    expect(await store.list()).toEqual([]);
  });
});

describe('update', () => {
  it('saves body and frontmatter and returns a new version', async () => {
    const store = await tempStore();
    const post = await store.create({ title: 'First' });
    const body = 'A body with *emphasis*.\n\n\n  Odd   spacing kept.  \n';
    const saved = await store.update(post.slug, {
      frontmatter: { ...post.frontmatter, topics: ['Film', 'film', 'Life Notes'] },
      body,
      baseVersion: post.version,
    });
    expect(saved.version).not.toBe(post.version);
    const again = await store.read(post.slug);
    expect(again.body).toBe(body);
    expect(again.version).toBe(saved.version);
    expect(again.frontmatter.topics).toEqual(['film', 'life-notes']);
    expect(await readFile(file(store.root, 'first'), 'utf8')).toBe(
      `---\ntitle: First\ntopics: [film, life-notes]\ndraft: true\n---\n\n${body}`,
    );
  });

  it('rejects a save based on an old version', async () => {
    const store = await tempStore();
    const post = await store.create({ title: 'First' });
    await writeFile(
      file(store.root, 'first'),
      '---\ntitle: Changed in Obsidian\ndraft: true\n---\n\nTheirs\n',
    );
    const attempt = store.update(post.slug, {
      frontmatter: post.frontmatter,
      body: 'Mine',
      baseVersion: post.version,
    });
    await expect(attempt).rejects.toBeInstanceOf(ConflictError);
    const current = await store.read(post.slug);
    expect(current.body).toBe('Theirs\n');
    // “Keep mine”: save again on top of the version now on disk.
    await store.update(post.slug, {
      frontmatter: post.frontmatter,
      body: 'Mine',
      baseVersion: current.version,
    });
    expect((await store.read(post.slug)).body).toBe('Mine');
  });

  it('refuses to publish without a title, with field errors', async () => {
    const store = await tempStore();
    const post = await store.create();
    const error = await store
      .update(post.slug, {
        frontmatter: { ...post.frontmatter, draft: false, date: 'next week' },
        body: '',
        baseVersion: post.version,
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).fieldErrors).toEqual({
      title: 'A published post needs a title',
      date: 'Dates look like 2026-12-11',
    });
  });

  it('stamps today’s date on publish, and keeps a date already set', async () => {
    const store = await tempStore({ now: () => new Date(2026, 11, 11, 23, 30) });
    const post = await store.create({ title: 'Out today' });
    const saved = await store.update(post.slug, {
      frontmatter: { ...post.frontmatter, draft: false },
      body: 'Hello.\n',
      baseVersion: post.version,
    });
    expect(saved.frontmatter).toMatchObject({ draft: false, date: '2026-12-11' });
    expect(await readFile(file(store.root, 'out-today'), 'utf8')).toBe(
      '---\ntitle: Out today\ndate: 2026-12-11\ndraft: false\n---\n\nHello.\n',
    );
    const unpublished = await store.update(post.slug, {
      frontmatter: { ...saved.frontmatter, draft: true },
      body: 'Hello.\n',
      baseVersion: saved.version,
    });
    expect(unpublished.frontmatter.date).toBe('2026-12-11');
    const republished = await store.update(post.slug, {
      frontmatter: { ...unpublished.frontmatter, draft: false },
      body: 'Hello.\n',
      baseVersion: unpublished.version,
    });
    expect(republished.frontmatter.date).toBe('2026-12-11');
  });

  it('refuses to publish with a missing photo, but saves the draft and reports it', async () => {
    const store = await tempStore();
    const post = await store.create({ title: 'Photos' });
    const body = '![A lake](./lake.jpg)\n\n![](./missing.jpg)\n';
    const saved = await store.update(post.slug, {
      frontmatter: post.frontmatter,
      body,
      baseVersion: post.version,
    });
    expect(saved.errors).toEqual(['Missing photo: lake.jpg', 'Missing photo: missing.jpg']);
    expect(saved.warnings).toEqual(['One photo has no description (alt text)']);
    const publish = store.update(post.slug, {
      frontmatter: { ...post.frontmatter, draft: false, date: '2026-12-11' },
      body,
      baseVersion: saved.version,
    });
    await expect(publish).rejects.toBeInstanceOf(ValidationError);
  });

  it('does not rewrite the file when nothing changed', async () => {
    const store = await tempStore();
    const post = await store.create({ title: 'Same' });
    const before = await readFile(file(store.root, 'same'), 'utf8');
    const saved = await store.update(post.slug, {
      frontmatter: post.frontmatter,
      body: '',
      baseVersion: post.version,
    });
    expect(saved.version).toBe(post.version);
    expect(await readFile(file(store.root, 'same'), 'utf8')).toBe(before);
  });
});

describe('rename', () => {
  it('moves the folder with its photos', async () => {
    const store = await tempStore();
    const post = await store.create({ title: 'Old name' });
    await writeFile(path.join(store.root, 'posts', post.slug, 'a.jpg'), 'x');
    expect(await store.rename(post.slug, 'new-name')).toEqual({ slug: 'new-name' });
    expect(await readdir(path.join(store.root, 'posts', 'new-name'))).toEqual([
      'a.jpg',
      'index.md',
    ]);
    await expect(store.read('old-name')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('refuses a taken or invalid slug', async () => {
    const store = await tempStore();
    await store.create({ title: 'One' });
    await store.create({ title: 'Two' });
    await expect(store.rename('one', 'two')).rejects.toBeInstanceOf(SlugTakenError);
    await expect(store.rename('one', 'Not A Slug')).rejects.toBeInstanceOf(ValidationError);
    await expect(store.rename('one', '../escape')).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('trash', () => {
  it('moves the post to .trash/<slug>-<timestamp>/ and never deletes it', async () => {
    const store = await tempStore({ now: () => new Date('2026-12-11T20:30:12.345Z') });
    const post = await store.create({ title: 'Gone' });
    expect(await store.trash(post.slug)).toEqual({
      trashedTo: path.join('.trash', 'gone-20261211T203012Z'),
    });
    await store.create({ title: 'Gone' });
    expect((await store.trash('gone')).trashedTo).toBe(
      path.join('.trash', 'gone-20261211T203012Z-2'),
    );
    const kept = await readFile(
      path.join(store.root, '.trash', 'gone-20261211T203012Z', 'index.md'),
      'utf8',
    );
    expect(kept).toContain('title: Gone');
    expect(await store.list()).toEqual([]);
  });
});

describe('topics', () => {
  it('counts topics across posts', async () => {
    const store = await tempStore();
    for (const [title, topics] of [
      ['A', ['film', 'life']],
      ['B', ['film']],
      ['C', []],
    ] as const) {
      const post = await store.create({ title });
      await store.update(post.slug, {
        frontmatter: { ...post.frontmatter, topics: [...topics] },
        body: '',
        baseVersion: post.version,
      });
    }
    expect(await store.topics()).toEqual([
      { topic: 'film', count: 2 },
      { topic: 'life', count: 1 },
    ]);
  });
});

describe('path safety', () => {
  it('rejects traversal through slugs', async () => {
    const store = await tempStore();
    for (const slug of ['../etc', '..', 'a/../../b', '/etc/passwd', 'a\\..\\b', 'nul\0byte']) {
      await expect(store.read(slug)).rejects.toBeInstanceOf(UnsafePathError);
      await expect(store.trash(slug)).rejects.toBeInstanceOf(UnsafePathError);
    }
    await expect(store.read('UPPER')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('resolveInside refuses anything that leaves the root', () => {
    expect(resolveInside('/root', 'posts', 'a')).toBe(path.resolve('/root/posts/a'));
    expect(() => resolveInside('/root', '..')).toThrow(UnsafePathError);
    expect(() => resolveInside('/root', 'posts/../../x')).toThrow(UnsafePathError);
    expect(() => resolveInside('/root', '/abs')).toThrow(UnsafePathError);
    expect(() => resolveInside('/root', 'a\0')).toThrow(UnsafePathError);
    expect(() => resolveInside('/root', '../root-sibling')).toThrow(UnsafePathError);
  });
});
