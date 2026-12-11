import { getImage } from 'astro:assets';
import type { CollectionEntry } from 'astro:content';
import { decodePhoto, PLACEHOLDER_TAG, type PhotoData } from './plugin.ts';

/**
 * Swap the placeholders left by the photo plugin for real, responsive
 * <picture> elements: AVIF and WebP at several widths, explicit width and
 * height (so nothing shifts), lazy except the first photo.
 */

const files = import.meta.glob<{ default: ImageMetadata }>(
  '@content/posts/**/*.{jpg,jpeg,png,webp,avif,gif,tif,tiff,JPG,JPEG,PNG}',
);

/** Widths generated for each photo; enough for phones at 3x and a 52rem column at 2x. */
export const PHOTO_WIDTHS = [480, 800, 1200, 1600, 2000];

const PLACEHOLDER = new RegExp(
  `<${PLACEHOLDER_TAG} data-photo="([^"]*)" data-block="(true|false)"></${PLACEHOLDER_TAG}>`,
  'g',
);

export interface FirstPhoto {
  src: string;
  width: number;
  height: number;
  alt: string;
}

export interface RenderedBody {
  html: string;
  /** For Open Graph: a 1200px JPEG of the first photo. */
  firstPhoto?: FirstPhoto;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function loadPhoto(slug: string, photo: PhotoData): Promise<ImageMetadata | null> {
  const suffix = `/posts/${slug}/${photo.file}`;
  const key = Object.keys(files).find((k) => k.endsWith(suffix));
  return key ? (await files[key]!()).default : null;
}

function sizesFor(ratio: number, block: boolean): string {
  if (!block) return '12rem';
  if (ratio >= 1) return '(min-width: 56rem) 52rem, 100vw';
  return `(min-width: 56rem) min(52rem, ${Math.round(88 * ratio)}vh), 100vw`;
}

export async function renderPostBody(post: CollectionEntry<'posts'>): Promise<RenderedBody> {
  const source = post.rendered?.html ?? '';
  const matches = [...source.matchAll(PLACEHOLDER)];
  if (matches.length === 0) return { html: source };

  let firstPhoto: FirstPhoto | undefined;
  const replacements = await Promise.all(
    matches.map(async (match, index) => {
      const photo = decodePhoto(match[1] ?? '');
      const block = match[2] === 'true';
      const meta = await loadPhoto(post.id, photo);
      if (!meta) {
        const message = `Missing photo in “${post.id}”: ${photo.file}`;
        if (import.meta.env.DEV) {
          return block
            ? `<p class="photo-missing">${escapeAttr(message)}</p>`
            : `<span class="photo-missing">${escapeAttr(message)}</span>`;
        }
        throw new Error(`${message}. Add the file to the post folder or remove the line.`);
      }
      const ratio = meta.width / meta.height;
      const widths = PHOTO_WIDTHS.filter((w) => w < meta.width).concat(
        meta.width <= PHOTO_WIDTHS.at(-1)! ? [meta.width] : [PHOTO_WIDTHS.at(-1)!],
      );
      const sizes = sizesFor(ratio, block);
      const [avif, webp] = await Promise.all(
        (['avif', 'webp'] as const).map((format) => getImage({ src: meta, format, widths, sizes })),
      );
      if (index === 0) {
        const og = await getImage({ src: meta, format: 'jpeg', width: Math.min(1200, meta.width) });
        firstPhoto = {
          src: og.src,
          width: Number(og.attributes.width ?? meta.width),
          height: Number(og.attributes.height ?? meta.height),
          alt: photo.alt,
        };
      }
      const loading = index === 0 ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
      const style = block ? ` style="--ratio: ${ratio.toFixed(4)}"` : '';
      return (
        `<picture class="photo"${style}>` +
        `<source type="image/avif" srcset="${escapeAttr(avif!.srcSet.attribute)}" sizes="${sizes}">` +
        `<source type="image/webp" srcset="${escapeAttr(webp!.srcSet.attribute)}" sizes="${sizes}">` +
        `<img src="${escapeAttr(webp!.src)}" width="${meta.width}" height="${meta.height}" ` +
        `alt="${escapeAttr(photo.alt)}" ${loading} decoding="async">` +
        `</picture>`
      );
    }),
  );

  let i = 0;
  const html = source.replace(PLACEHOLDER, () => replacements[i++] ?? '');
  return firstPhoto ? { html, firstPhoto } : { html };
}
