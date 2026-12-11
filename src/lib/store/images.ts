import path from 'node:path';
import sharp, { type Metadata, type OutputInfo } from 'sharp';
import { slugify } from '../slug.ts';
import { ImageError } from './errors.ts';
import { claimFile, resolveInside, writeFileAtomic } from './fs.ts';

export interface ImageOptions {
  /** Long edge cap in pixels. */
  maxLongEdge: number;
  /** JPEG quality, 1–100. */
  jpegQuality: number;
  /** Largest accepted upload, in bytes. */
  maxUploadBytes: number;
}

export interface IngestedImage {
  filename: string;
  width: number;
  height: number;
  /** Ready to paste: `![](./name.jpg)`. */
  markdown: string;
}

const ACCEPTED = new Set(['jpeg', 'png', 'webp', 'tiff', 'heif']);
const HEIC_MESSAGE =
  'HEIC photos aren’t supported yet. Export it as JPEG first (Photos: File → Export), then add it again.';

/**
 * Take an uploaded photo and make it safe to publish:
 * - turn it upright using its EXIF orientation,
 * - strip every bit of metadata (EXIF, GPS, camera serials…),
 * - scale it down so the long edge is at most `maxLongEdge`,
 * - save JPEG at `jpegQuality`, or PNG if it really has transparency,
 * - give it a clean, unique file name in the post folder.
 */
export async function ingestImage(
  dir: string,
  upload: { filename: string; data: Uint8Array },
  options: ImageOptions,
): Promise<IngestedImage> {
  const { filename, data } = upload;
  if (data.byteLength > options.maxUploadBytes) {
    const mb = Math.round(options.maxUploadBytes / (1024 * 1024));
    throw new ImageError(`That photo is over ${mb} MB`, 413, 'too-large');
  }
  if (/\.(heic|heif)$/i.test(filename)) throw new ImageError(HEIC_MESSAGE);

  let metadata: Metadata;
  try {
    metadata = await sharp(data).metadata();
  } catch {
    throw new ImageError(`“${filename}” isn’t a photo Pilleum can read`);
  }
  const format = metadata.format ?? '';
  if (format === 'heif' && metadata.compression !== 'av1') throw new ImageError(HEIC_MESSAGE);
  if (!ACCEPTED.has(format)) {
    throw new ImageError(`“${filename}” isn’t a JPEG, PNG, WebP, AVIF or TIFF`);
  }

  const transparent = metadata.hasAlpha === true && !(await sharp(data).stats()).isOpaque;

  let pipeline = sharp(data, { failOn: 'error' })
    .autoOrient()
    .resize({
      width: options.maxLongEdge,
      height: options.maxLongEdge,
      fit: 'inside',
      withoutEnlargement: true,
    });
  pipeline = transparent
    ? pipeline.png({ compressionLevel: 9 })
    : pipeline.flatten({ background: '#ffffff' }).jpeg({ quality: options.jpegQuality, mozjpeg: true });

  let output: { data: Buffer; info: OutputInfo };
  try {
    output = await pipeline.toBuffer({ resolveWithObject: true });
  } catch {
    throw new ImageError(`“${filename}” couldn’t be processed; is the file complete?`);
  }

  const ext = transparent ? '.png' : '.jpg';
  const base = slugify(path.parse(filename).name, 60) || 'photo';
  let name = `${base}${ext}`;
  for (let n = 2; !(await claimFile(resolveInside(dir, name))); n++) name = `${base}-${n}${ext}`;
  await writeFileAtomic(resolveInside(dir, name), output.data);

  return {
    filename: name,
    width: output.info.width,
    height: output.info.height,
    markdown: `![](./${name})`,
  };
}
