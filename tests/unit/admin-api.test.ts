import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { createApi } from '../../integrations/admin/api.ts';
import { isLoopbackHost, refuse } from '../../integrations/admin/security.ts';
import { tempStore } from './helpers.ts';

const ORIGIN = 'http://localhost:4321';

interface CallOptions {
  json?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
}

async function setup() {
  const store = await tempStore();
  const api = createApi(store);
  async function call(method: string, pathname: string, options: CallOptions = {}) {
    const headers: Record<string, string> = { host: 'localhost:4321', ...options.headers };
    if (method !== 'GET' && !('origin' in headers)) headers.origin = ORIGIN;
    let body: BodyInit | undefined;
    if (options.json !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(options.json);
    } else if (options.form) {
      body = options.form;
    }
    const response = await api(new Request(ORIGIN + pathname, { method, headers, body }));
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      data: text ? JSON.parse(text) : null,
    };
  }
  return { store, call };
}

async function jpeg(width = 64, height = 48): Promise<Blob> {
  const data = await sharp({
    create: { width, height, channels: 3, background: { r: 120, g: 110, b: 100 } },
  })
    .jpeg()
    .toBuffer();
  return new Blob([new Uint8Array(data)], { type: 'image/jpeg' });
}

describe('security', () => {
  it('knows loopback hosts from look-alikes', () => {
    for (const host of [
      'localhost',
      'localhost:4321',
      'LOCALHOST:4321',
      '127.0.0.1:80',
      '[::1]:4321',
    ]) {
      expect(isLoopbackHost(host), host).toBe(true);
    }
    for (const host of [
      'evil.com',
      'localhost.evil.com',
      '127.0.0.1.nip.io',
      'localhost@evil.com',
      '192.168.1.20:4321',
      '',
    ]) {
      expect(isLoopbackHost(host), host).toBe(false);
    }
    expect(isLoopbackHost(null)).toBe(false);
  });

  it('refuses requests addressed to another host', async () => {
    const { call } = await setup();
    const result = await call('GET', '/admin/api/posts', { headers: { host: 'pilleum.example' } });
    expect(result.status).toBe(403);
    expect(result.data.code).toBe('bad-host');
  });

  it('refuses changes without a same-origin Origin', async () => {
    const { call, store } = await setup();
    for (const origin of [undefined, 'http://evil.com', 'http://localhost:9999', 'null']) {
      const headers: Record<string, string> = origin ? { origin } : {};
      const request = new Request(`${ORIGIN}/admin/api/posts`, {
        method: 'POST',
        headers: { host: 'localhost:4321', 'content-type': 'application/json', ...headers },
        body: '{}',
      });
      const response = await createApi(store)(request);
      expect(response.status, String(origin)).toBe(403);
    }
    const crossSite = await call('POST', '/admin/api/posts', {
      json: {},
      headers: { 'sec-fetch-site': 'cross-site' },
    });
    expect(crossSite.status).toBe(403);
    expect(await store.list()).toEqual([]);
  });

  it('lets reads through without an Origin', () => {
    const request = new Request(`${ORIGIN}/admin/api/posts`, {
      headers: { host: '127.0.0.1:4321' },
    });
    expect(refuse(request)).toBeNull();
  });
});

describe('posts', () => {
  it('creates, reads, saves and lists a draft', async () => {
    const { call } = await setup();
    const created = await call('POST', '/admin/api/posts', { json: { title: 'A walk' } });
    expect(created.status).toBe(201);
    expect(created.data).toMatchObject({ slug: 'a-walk', body: '', frontmatter: { draft: true } });

    const read = await call('GET', '/admin/api/posts/a-walk');
    expect(read.status).toBe(200);
    expect(read.data).toMatchObject({ slug: 'a-walk', errors: [], warnings: [] });

    const saved = await call('PUT', '/admin/api/posts/a-walk', {
      json: {
        frontmatter: { ...read.data.frontmatter, topics: ['Walks'] },
        body: 'Out by the river.\n',
        baseVersion: read.data.version,
      },
    });
    expect(saved.status).toBe(200);
    expect(saved.data.version).not.toBe(read.data.version);
    expect(saved.data.frontmatter.topics).toEqual(['walks']);

    const list = await call('GET', '/admin/api/posts');
    expect(list.data.map((p: { slug: string }) => p.slug)).toEqual(['a-walk']);
    const topics = await call('GET', '/admin/api/topics');
    expect(topics.data).toEqual([{ topic: 'walks', count: 1 }]);
  });

  it('answers a stale save with 409 and the version on disk', async () => {
    const { call, store } = await setup();
    const post = await store.create({ title: 'Twice' });
    const first = await call('PUT', '/admin/api/posts/twice', {
      json: { frontmatter: post.frontmatter, body: 'One', baseVersion: post.version },
    });
    const second = await call('PUT', '/admin/api/posts/twice', {
      json: { frontmatter: post.frontmatter, body: 'Two', baseVersion: post.version },
    });
    expect(second.status).toBe(409);
    expect(second.data).toMatchObject({ code: 'conflict', currentVersion: first.data.version });
    expect((await store.read('twice')).body).toBe('One');
  });

  it('answers an invalid publish with 422 and field errors', async () => {
    const { call, store } = await setup();
    const post = await store.create();
    const result = await call('PUT', `/admin/api/posts/${post.slug}`, {
      json: {
        frontmatter: { ...post.frontmatter, draft: false },
        body: '',
        baseVersion: post.version,
      },
    });
    expect(result.status).toBe(422);
    expect(result.data.fieldErrors).toEqual({ title: 'A published post needs a title' });
  });

  it('rejects malformed requests with 400 or 415', async () => {
    const { call, store } = await setup();
    await store.create({ title: 'Shape' });
    const wrongShape = await call('PUT', '/admin/api/posts/shape', { json: { body: 1 } });
    expect(wrongShape.status).toBe(400);
    const notJson = await call('POST', '/admin/api/posts', {
      headers: { 'content-type': 'text/plain' },
    });
    expect(notJson.status).toBe(415);
  });

  it('renames, refusing taken and invalid slugs', async () => {
    const { call, store } = await setup();
    await store.create({ title: 'One' });
    await store.create({ title: 'Two' });
    const renamed = await call('POST', '/admin/api/posts/one/rename', { json: { newSlug: 'uno' } });
    expect(renamed).toMatchObject({ status: 200, data: { slug: 'uno' } });
    const taken = await call('POST', '/admin/api/posts/uno/rename', { json: { newSlug: 'two' } });
    expect(taken).toMatchObject({ status: 409, data: { code: 'slug-taken' } });
    const invalid = await call('POST', '/admin/api/posts/uno/rename', {
      json: { newSlug: 'Not OK' },
    });
    expect(invalid.status).toBe(422);
    expect(invalid.data.fieldErrors.slug).toBeTruthy();
  });

  it('moves a deleted post to the trash', async () => {
    const { call, store } = await setup();
    await store.create({ title: 'Gone' });
    const deleted = await call('DELETE', '/admin/api/posts/gone');
    expect(deleted.status).toBe(200);
    expect(deleted.data.trashedTo).toMatch(/^\.trash\/gone-\d{8}T\d{6}Z$/);
    expect((await call('GET', '/admin/api/posts/gone')).status).toBe(404);
    expect(await readdir(path.join(store.root, '.trash'))).toHaveLength(1);
  });

  it('never leaves the content folder', async () => {
    const { call } = await setup();
    for (const slug of ['..%2F..%2Fetc', '%2e%2e', 'a%5Cb', '%00']) {
      const result = await call('GET', `/admin/api/posts/${slug}`);
      expect([400, 404], slug).toContain(result.status);
    }
    expect((await call('GET', '/admin/api/posts/%E0%A4%A')).status).toBe(400);
  });

  it('answers unknown routes with 404 and wrong methods with 405', async () => {
    const { call } = await setup();
    expect((await call('GET', '/admin/api/nothing')).status).toBe(404);
    const wrong = await call('PATCH', '/admin/api/posts', { json: {} });
    expect(wrong.status).toBe(405);
    expect(wrong.headers.get('allow')).toBe('GET, POST');
  });
});

describe('photos', () => {
  it('adds several photos in order and returns their Markdown', async () => {
    const { call, store } = await setup();
    await store.create({ title: 'Roll' });
    const form = new FormData();
    form.append('photos', await jpeg(), 'Harbour at Dusk.JPG');
    form.append('photos', await jpeg(40, 60), 'harbour at dusk.jpg');
    const result = await call('POST', '/admin/api/posts/roll/images', { form });
    expect(result.status).toBe(201);
    expect(result.data).toEqual([
      {
        filename: 'harbour-at-dusk.jpg',
        width: 64,
        height: 48,
        markdown: '![](./harbour-at-dusk.jpg)',
      },
      {
        filename: 'harbour-at-dusk-2.jpg',
        width: 40,
        height: 60,
        markdown: '![](./harbour-at-dusk-2.jpg)',
      },
    ]);
    const saved = await readFile(path.join(store.root, 'posts', 'roll', 'harbour-at-dusk.jpg'));
    expect((await sharp(saved).metadata()).format).toBe('jpeg');
  });

  it('explains what to do with a HEIC photo', async () => {
    const { call, store } = await setup();
    await store.create({ title: 'Phone' });
    const form = new FormData();
    form.append('photos', new Blob([new Uint8Array(32)]), 'IMG_0001.HEIC');
    const result = await call('POST', '/admin/api/posts/phone/images', { form });
    expect(result.status).toBe(415);
    expect(result.data.error).toMatch(/Export it as JPEG/);
  });

  it('needs at least one photo, sent as multipart', async () => {
    const { call, store } = await setup();
    await store.create({ title: 'Empty' });
    expect(
      (await call('POST', '/admin/api/posts/empty/images', { form: new FormData() })).status,
    ).toBe(400);
    expect((await call('POST', '/admin/api/posts/empty/images', { json: {} })).status).toBe(415);
  });
});
