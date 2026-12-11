export interface ImageRef {
  alt: string;
  /** The path as written, without angle brackets. */
  src: string;
  /** The file relative to the post folder (`./a.jpg` → `a.jpg`), or null for remote/absolute images. */
  file: string | null;
  /** Character offset of the `!` in the Markdown. */
  offset: number;
}

const IMAGE =
  /!\[((?:[^\]\\]|\\.)*)\]\(\s*(<[^>]*>|[^\s)]+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
const FENCED = /^( {0,3})(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\1?\2[ \t]*$|(?![\s\S]))/gm;
const INLINE_CODE = /(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g;

/** Blank out code (keeping offsets) so image syntax inside it is ignored. */
function maskCode(markdown: string): string {
  const blank = (match: string) => match.replace(/[^\n]/g, ' ');
  return markdown.replace(FENCED, blank).replace(INLINE_CODE, blank);
}

export function localFile(src: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('/') || src.startsWith('#')) return null;
  let file = src;
  try {
    file = decodeURI(src);
  } catch {
    // keep it as written
  }
  return file.replace(/^(\.\/)+/, '');
}

/** Every Markdown image in reading order, ignoring anything inside code. */
export function findImages(markdown: string): ImageRef[] {
  const masked = maskCode(markdown);
  const refs: ImageRef[] = [];
  for (const match of masked.matchAll(IMAGE)) {
    const offset = match.index;
    const original = markdown.slice(offset, offset + match[0].length);
    const parsed = new RegExp(IMAGE.source).exec(original);
    if (!parsed) continue;
    const alt = (parsed[1] ?? '').replace(/\\(.)/g, '$1').trim();
    const src = (parsed[2] ?? '').replace(/^<|>$/g, '');
    refs.push({ alt, src, file: localFile(src), offset });
  }
  return refs;
}
