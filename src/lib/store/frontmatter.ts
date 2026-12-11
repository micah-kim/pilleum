import { createHash } from 'node:crypto';
import {
  Document,
  isMap,
  isScalar,
  Pair,
  parseDocument,
  Scalar,
  YAMLMap,
  type ToStringOptions,
} from 'yaml';
import { toIsoDate } from '../dates.ts';
import { FRONTMATTER_KEYS, type FrontmatterKey } from '../schema.ts';
import { slugify } from '../slug.ts';
import { StoreError } from './errors.ts';

/**
 * A post file is: an opening `---` line, YAML, a closing `---` line, an
 * optional blank line, then the body. This module splits and joins that
 * without ever touching the body, and edits the YAML in place so key order,
 * comments and keys Pilleum doesn't know about all survive a save.
 */

/** The frontmatter as the editor sees it: every known key, always present. */
export interface EditableFrontmatter {
  title: string;
  /** `YYYY-MM-DD`, or null until the post is first published. */
  date: string | null;
  topics: string[];
  description: string;
  draft: boolean;
}

export interface ParsedFile {
  /** The YAML between the fences, exactly as written ('' when there is none). */
  yaml: string;
  /** The blank line between the closing fence and the body: '', '\n' or '\r\n'. */
  separator: string;
  body: string;
  hasFrontmatter: boolean;
}

const OPEN_FENCE = /^---[ \t]*\r?\n/;
const CLOSE_FENCE = /(^|\r?\n)---[ \t]*(\r?\n|$)/;

export function splitFile(source: string): ParsedFile {
  const open = OPEN_FENCE.exec(source);
  if (!open) return { yaml: '', separator: '', body: source, hasFrontmatter: false };
  const rest = source.slice(open[0].length);
  const close = CLOSE_FENCE.exec(rest);
  if (!close) return { yaml: '', separator: '', body: source, hasFrontmatter: false };
  const yamlEnd = close.index + (close[1] ?? '').length;
  const yaml = rest.slice(0, yamlEnd);
  let body = rest.slice(close.index + close[0].length);
  const separator = /^\r?\n/.exec(body)?.[0] ?? '';
  body = body.slice(separator.length);
  return { yaml, separator, body, hasFrontmatter: true };
}

export function joinFile(yaml: string, body: string, separator = '\n'): string {
  const head = yaml === '' || yaml.endsWith('\n') ? yaml : `${yaml}\n`;
  return `---\n${head}---\n${separator}${body}`;
}

/** A short content hash: the version the editor sends back to detect conflicts. */
export function versionOf(source: string): string {
  return createHash('sha256').update(source).digest('hex').slice(0, 16);
}

export function parseYaml(yaml: string): Document {
  const doc = parseDocument(yaml, { schema: 'core' });
  const error = doc.errors[0];
  if (error) {
    throw new StoreError(
      `The frontmatter isn’t valid YAML: ${error.message.split('\n')[0]}`,
      422,
      'bad-yaml',
    );
  }
  if (doc.contents !== null && !isMap(doc.contents)) {
    throw new StoreError('The frontmatter should be a list of key: value lines', 422, 'bad-yaml');
  }
  return doc;
}

export function yamlToObject(yaml: string): Record<string, unknown> {
  const value = parseYaml(yaml).toJS() as unknown;
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

/** Raw frontmatter values → the shape the editor works with. Lenient on purpose. */
export function toEditable(raw: Record<string, unknown>): EditableFrontmatter {
  const date = toIsoDate(raw.date);
  const topics = Array.isArray(raw.topics)
    ? raw.topics
    : typeof raw.topics === 'string'
      ? raw.topics.split(',')
      : [];
  return {
    title: typeof raw.title === 'string' ? raw.title : raw.title == null ? '' : String(raw.title),
    date: typeof date === 'string' && date !== '' ? date : null,
    topics: [...new Set(topics.map((t) => slugify(String(t))).filter(Boolean))],
    description: typeof raw.description === 'string' ? raw.description : '',
    draft: raw.draft === true,
  };
}

/** The value each known key should hold on disk; undefined means “leave it out”. */
function diskValues(fm: EditableFrontmatter): Record<FrontmatterKey, unknown> {
  return {
    title: fm.title.trim(),
    date: fm.date ?? undefined,
    topics: fm.topics.length > 0 ? fm.topics : undefined,
    description: fm.description.trim() || undefined,
    draft: fm.draft,
  };
}

const TO_STRING: ToStringOptions = { lineWidth: 0, flowCollectionPadding: false };

function keyOf(pair: Pair): string | undefined {
  const key = pair.key;
  if (isScalar(key)) return String(key.value);
  return typeof key === 'string' ? key : undefined;
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Put a new key where it belongs: after the last known key that comes before it. */
function insertInOrder(map: YAMLMap, key: FrontmatterKey, pair: Pair): void {
  const rank = FRONTMATTER_KEYS.indexOf(key);
  let index = -1;
  map.items.forEach((item, i) => {
    const other = FRONTMATTER_KEYS.indexOf(keyOf(item) as FrontmatterKey);
    if (other !== -1 && other < rank) index = i;
  });
  if (index === -1) {
    const firstAfter = map.items.findIndex((item) => {
      const other = FRONTMATTER_KEYS.indexOf(keyOf(item) as FrontmatterKey);
      return other > rank;
    });
    map.items.splice(firstAfter === -1 ? map.items.length : firstAfter, 0, pair);
  } else {
    map.items.splice(index + 1, 0, pair);
  }
}

/**
 * Apply the editor's frontmatter to existing YAML. Only keys whose value
 * changed are touched; if nothing changed the original text comes back as is.
 */
export function updateYaml(yaml: string, fm: EditableFrontmatter): string {
  const doc = parseYaml(yaml);
  if (doc.contents === null) doc.contents = doc.createNode({}) as YAMLMap;
  const map = doc.contents as YAMLMap;
  const current = (doc.toJS() ?? {}) as Record<string, unknown>;
  const wanted = diskValues(fm);
  let changed = false;

  for (const key of FRONTMATTER_KEYS) {
    const value = wanted[key];
    const before = key === 'date' ? toIsoDate(current[key]) : current[key];
    const present = map.items.some((item) => keyOf(item) === key);
    if (value === undefined) {
      if (present) {
        map.delete(key);
        changed = true;
      }
      continue;
    }
    if (present && sameValue(before, value)) continue;
    const node = doc.createNode(value, { flow: key === 'topics' });
    const existing = map.items.find((item) => keyOf(item) === key);
    if (existing) existing.value = node;
    else insertInOrder(map, key, new Pair(new Scalar(key), node));
    changed = true;
  }

  return changed ? doc.toString(TO_STRING) : yaml;
}

/** YAML for a brand-new post, keys in the canonical order. */
export function newYaml(fm: EditableFrontmatter): string {
  return updateYaml('', fm);
}
