import type { SatteriProcessorOptions } from '@astrojs/markdown-satteri';
import { localFile } from '../markdown-images.ts';

/**
 * A Sätteri (Markdown) plugin that hands local photos over to Pilleum.
 *
 * Astro's own Markdown images come out as one WebP <img>, all lazy. Pilleum
 * wants a <picture> with AVIF and WebP, and the first photo loaded eagerly.
 * So, while Markdown is rendered, each local image becomes a placeholder:
 *
 *   <pilleum-photo data-photo="…" data-block="true"></pilleum-photo>
 *
 * and the post page (src/lib/photos/render.ts) swaps each placeholder for a
 * real <picture> built with Astro's getImage(). A paragraph holding only
 * photos is unwrapped, so photos sit at block level and can be wider than
 * the text; a photo in the middle of a sentence stays inline.
 */

type HastPluginEntry = NonNullable<SatteriProcessorOptions['hastPlugins']>[number];
type HastPluginDefinition = Extract<HastPluginEntry, { name: string }>;

export interface PhotoData {
  /** As written in the Markdown, e.g. `./harbour.jpg`. */
  src: string;
  /** The file inside the post folder, e.g. `harbour.jpg`. */
  file: string;
  alt: string;
}

interface Node {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
}

export const PLACEHOLDER_TAG = 'pilleum-photo';

export function encodePhoto(photo: PhotoData): string {
  return encodeURIComponent(JSON.stringify(photo));
}

export function decodePhoto(encoded: string): PhotoData {
  return JSON.parse(decodeURIComponent(encoded)) as PhotoData;
}

function localPhoto(node: Node): PhotoData | null {
  if (node.type !== 'element' || node.tagName !== 'img') return null;
  const src = node.properties?.src;
  if (typeof src !== 'string') return null;
  const file = localFile(src);
  if (file === null) return null;
  const alt = node.properties?.alt;
  return { src, file, alt: typeof alt === 'string' ? alt : '' };
}

/** A paragraph that holds nothing but photos (and the line breaks between them). */
function isPhotoParagraph(node: Node | undefined): node is Node & { children: Node[] } {
  if (!node || node.type !== 'element' || node.tagName !== 'p' || !node.children?.length)
    return false;
  let photos = 0;
  for (const child of node.children) {
    if (localPhoto(child)) photos++;
    else if (child.type === 'text' && !(child.value ?? '').trim()) continue;
    else if (child.type === 'element' && child.tagName === 'br') continue;
    else return false;
  }
  return photos > 0;
}

function placeholder(photo: PhotoData, block: boolean): Node {
  return {
    type: 'element',
    tagName: PLACEHOLDER_TAG,
    properties: { dataPhoto: encodePhoto(photo), dataBlock: block ? 'true' : 'false' },
    children: [],
  };
}

export const photoPlugin = {
  name: 'pilleum-photos',
  element: {
    filter: ['p', 'img'],
    visit(
      node: Node,
      ctx: {
        replaceNode(node: Node, next: Node | Node[]): void;
        parent(node: Node): Node | undefined;
      },
    ) {
      if (node.tagName === 'p') {
        if (!isPhotoParagraph(node)) return;
        const photos = node.children.map(localPhoto).filter((p): p is PhotoData => p !== null);
        ctx.replaceNode(
          node,
          photos.map((photo) => placeholder(photo, true)),
        );
        return;
      }
      const photo = localPhoto(node);
      if (!photo || isPhotoParagraph(ctx.parent(node))) return;
      ctx.replaceNode(node, placeholder(photo, false));
    },
  },
} as unknown as HastPluginDefinition;
