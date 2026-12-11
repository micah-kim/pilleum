import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp, { type Exif } from 'sharp';
import { describe, expect, it } from 'vitest';
import { ImageError, NotFoundError } from '../../src/lib/store/index.ts';
import { tempStore } from './helpers.ts';

/** A JPEG `width`×`height` whose left half is dark, so orientation is checkable. */
async function jpeg(width: number, height: number, exif?: Exif, orientation?: number) {
  const left = await sharp({
    create: { width: Math.round(width / 2), height, channels: 3, background: '#111' },
  })
    .png()
    .toBuffer();
  let img = sharp({ create: { width, height, channels: 3, background: '#eee' } }).composite([
    { input: left, left: 0, top: 0 },
  ]);
  img = img.jpeg({ quality: 90 });
  if (exif) img = img.withExif(exif);
  const buffer = await img.toBuffer();
  return orientation ? sharp(buffer).withMetadata({ orientation }).jpeg().toBuffer() : buffer;
}

async function postWithStore() {
  const store = await tempStore();
  const post = await store.create({ title: 'Roll' });
  return { store, slug: post.slug, dir: path.join(store.root, 'posts', post.slug) };
}

describe('image ingest', () => {
  it('turns photos upright using EXIF orientation, then drops the tag', async () => {
    const { store, slug, dir } = await postWithStore();
    // Stored 400×200 with orientation 6 (rotate 90° clockwise to view).
    const input = await jpeg(400, 200, undefined, 6);
    expect((await sharp(input).metadata()).orientation).toBe(6);
    const result = await store.addImage(slug, { filename: 'sideways.jpg', data: input });
    expect(result).toMatchObject({ width: 200, height: 400, filename: 'sideways.jpg' });
    const meta = await sharp(await readFile(path.join(dir, result.filename))).metadata();
    expect(meta.orientation ?? 1).toBe(1);
    expect([meta.width, meta.height]).toEqual([200, 400]);
  });

  it('strips all metadata, GPS included', async () => {
    const { store, slug, dir } = await postWithStore();
    const input = await jpeg(300, 200, {
      IFD0: { Copyright: 'Someone', Make: 'Camera Co' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '37/1 33/1 0/1',
        GPSLongitudeRef: 'E',
        GPSLongitude: '126/1 58/1 0/1',
      },
    });
    const before = await sharp(input).metadata();
    expect(before.exif?.toString('latin1')).toContain('Camera Co');
    const result = await store.addImage(slug, { filename: 'gps.jpg', data: input });
    const after = await sharp(await readFile(path.join(dir, result.filename))).metadata();
    expect(after.exif).toBeUndefined();
    expect(after.xmp).toBeUndefined();
    expect(after.iptc).toBeUndefined();
  });

  it('caps the long edge and never enlarges', async () => {
    const { store, slug } = await postWithStore();
    const big = await store.addImage(slug, { filename: 'big.jpg', data: await jpeg(4000, 2400) });
    expect([big.width, big.height]).toEqual([3000, 1800]);
    const small = await store.addImage(slug, { filename: 'small.jpg', data: await jpeg(640, 480) });
    expect([small.width, small.height]).toEqual([640, 480]);
  });

  it('cleans file names and never overwrites', async () => {
    const { store, slug, dir } = await postWithStore();
    const data = await jpeg(100, 100);
    const names = [];
    for (const filename of [
      'My Photo (1).JPG',
      'My Photo (1).JPG',
      '../../escape.jpeg',
      '사진.jpg',
    ]) {
      names.push((await store.addImage(slug, { filename, data })).filename);
    }
    expect(names).toEqual(['my-photo-1.jpg', 'my-photo-1-2.jpg', 'escape.jpg', 'photo.jpg']);
    expect((await readdir(dir)).sort()).toEqual([...names, 'index.md'].sort());
  });

  it('returns Markdown ready to paste', async () => {
    const { store, slug } = await postWithStore();
    const result = await store.addImage(slug, { filename: 'Lake.png', data: await jpeg(50, 50) });
    expect(result.markdown).toBe('![](./lake.jpg)');
  });

  it('keeps PNG only when there is real transparency', async () => {
    const { store, slug } = await postWithStore();
    const clear = await sharp({
      create: { width: 40, height: 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0.5 } },
    })
      .png()
      .toBuffer();
    const opaque = await sharp({
      create: { width: 40, height: 40, channels: 4, background: { r: 9, g: 9, b: 9, alpha: 1 } },
    })
      .png()
      .toBuffer();
    expect((await store.addImage(slug, { filename: 'clear.png', data: clear })).filename).toBe(
      'clear.png',
    );
    expect((await store.addImage(slug, { filename: 'opaque.png', data: opaque })).filename).toBe(
      'opaque.jpg',
    );
  });

  it('accepts WebP, AVIF and TIFF and saves them as JPEG', async () => {
    const { store, slug } = await postWithStore();
    const base = sharp({ create: { width: 64, height: 48, channels: 3, background: '#357' } });
    for (const [format, name] of [
      ['webp', 'a.webp'],
      ['avif', 'b.avif'],
      ['tiff', 'c.tiff'],
    ] as const) {
      const data = await base.clone().toFormat(format).toBuffer();
      const result = await store.addImage(slug, { filename: name, data });
      expect(result.filename).toBe(`${name.split('.')[0]}.jpg`);
      expect([result.width, result.height]).toEqual([64, 48]);
    }
  });

  it('rejects HEIC, non-images, oversized files and unknown posts clearly', async () => {
    const { store, slug } = await postWithStore();
    await expect(
      store.addImage(slug, { filename: 'IMG_0001.HEIC', data: new Uint8Array(10) }),
    ).rejects.toThrow(/HEIC/);
    await expect(
      store.addImage(slug, { filename: 'notes.jpg', data: new TextEncoder().encode('hello') }),
    ).rejects.toThrow(/isn’t a photo/);
    const tiny = await tempStore({
      images: { maxLongEdge: 3000, jpegQuality: 88, maxUploadBytes: 100 },
    });
    const p = await tiny.create();
    const tooBig = tiny.addImage(p.slug, { filename: 'a.jpg', data: await jpeg(200, 200) });
    await expect(tooBig).rejects.toBeInstanceOf(ImageError);
    await expect(tooBig).rejects.toMatchObject({ status: 413 });
    await expect(
      store.addImage('nope', { filename: 'a.jpg', data: await jpeg(10, 10) }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
