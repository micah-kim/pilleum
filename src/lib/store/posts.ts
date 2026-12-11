import { mkdir, readdir, readFile, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'astro/zod';
import { todayIso } from '../dates.ts';
import { findImages } from '../markdown-images.ts';
import { validateFrontmatter } from '../schema.ts';
import { isSlug, slugify } from '../slug.ts';
import {
  ConflictError,
  NotFoundError,
  SlugTakenError,
  StoreError,
  UnsafePathError,
  ValidationError,
} from './errors.ts';
import {
  joinFile,
  newYaml,
  splitFile,
  toEditable,
  updateYaml,
  versionOf,
  yamlToObject,
  type EditableFrontmatter,
} from './frontmatter.ts';
import { exists, isNotFound, resolveInside, writeFileAtomic } from './fs.ts';
import { ingestImage, type ImageOptions, type IngestedImage } from './images.ts';

export interface PostSummary {
  slug: string;
  title: string;
  date: string | null;
  draft: boolean;
  topics: string[];
  description: string;
  /** Last modified, ISO timestamp. */
  updatedAt: string;
  /** Set when the file can't be read (for example, broken YAML). */
  error?: string;
}

export interface PostDocument {
  slug: string;
  frontmatter: EditableFrontmatter;
  body: string;
  version: string;
}

export interface PostIssues {
  /** Things that would break the published post. */
  errors: string[];
  /** Gentle flags, such as photos with no alt text. */
  warnings: string[];
}

export interface SaveResult extends PostIssues {
  version: string;
  /** The frontmatter as saved: topics normalised, a publish date filled in. */
  frontmatter: EditableFrontmatter;
}

/** What the editor sends on save. */
export const editableFrontmatterSchema = z.object({
  title: z.string(),
  date: z.string().nullable(),
  topics: z.array(z.string()),
  description: z.string(),
  draft: z.boolean(),
});

export interface StoreOptions {
  /** The content folder (the one that holds posts/). */
  root: string;
  images: ImageOptions;
  now?: () => Date;
}

export type Store = ReturnType<typeof createStore>;

const INDEX = 'index.md';

export function createStore(options: StoreOptions) {
  const root = path.resolve(options.root);
  const postsRoot = path.join(root, 'posts');
  const trashRoot = path.join(root, '.trash');
  const now = options.now ?? (() => new Date());

  function postDir(slug: string): string {
    if (!isSlug(slug)) {
      if (/[/\\\0]|\.\./.test(slug)) throw new UnsafePathError();
      throw new NotFoundError();
    }
    return resolveInside(postsRoot, slug);
  }

  async function readSource(slug: string): Promise<string> {
    try {
      return await readFile(path.join(postDir(slug), INDEX), 'utf8');
    } catch (error) {
      if (isNotFound(error)) throw new NotFoundError();
      throw error;
    }
  }

  async function summarize(slug: string): Promise<PostSummary | null> {
    const file = path.join(postDir(slug), INDEX);
    let source: string;
    let updatedAt: string;
    try {
      [source, updatedAt] = await Promise.all([
        readFile(file, 'utf8'),
        stat(file).then((s) => s.mtime.toISOString()),
      ]);
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
    try {
      const fm = toEditable(yamlToObject(splitFile(source).yaml));
      return { slug, ...fm, updatedAt };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        slug,
        title: slug,
        date: null,
        draft: true,
        topics: [],
        description: '',
        updatedAt,
        error: message,
      };
    }
  }

  async function slugs(): Promise<string[]> {
    try {
      const entries = await readdir(postsRoot, { withFileTypes: true });
      return entries.filter((e) => e.isDirectory() && isSlug(e.name)).map((e) => e.name);
    } catch (error) {
      if (isNotFound(error)) return [];
      throw error;
    }
  }

  /** Errors and warnings for a body + frontmatter about to be (or already) saved. */
  async function inspect(slug: string, fm: EditableFrontmatter, body: string): Promise<PostIssues> {
    const errors: string[] = [];
    const warnings: string[] = [];
    const dir = postDir(slug);
    let unnamed = 0;
    for (const image of findImages(body)) {
      if (image.file !== null) {
        let present = false;
        try {
          present = await exists(resolveInside(dir, image.file));
        } catch {
          present = false;
        }
        if (!present) errors.push(`Missing photo: ${image.file}`);
      }
      if (!image.alt) unnamed++;
    }
    if (unnamed > 0) {
      warnings.push(
        unnamed === 1
          ? 'One photo has no description (alt text)'
          : `${unnamed} photos have no description (alt text)`,
      );
    }
    if (!fm.draft && !fm.title.trim()) errors.unshift('A published post needs a title');
    return { errors, warnings };
  }

  async function list(): Promise<PostSummary[]> {
    const all = (await Promise.all((await slugs()).map(summarize))).filter(
      (post): post is PostSummary => post !== null,
    );
    return all.sort((a, b) => {
      if (a.draft !== b.draft) return a.draft ? -1 : 1;
      if (a.draft) return b.updatedAt.localeCompare(a.updatedAt);
      return (b.date ?? '').localeCompare(a.date ?? '') || a.title.localeCompare(b.title);
    });
  }

  async function read(slug: string): Promise<PostDocument> {
    const source = await readSource(slug);
    const parts = splitFile(source);
    return {
      slug,
      frontmatter: toEditable(yamlToObject(parts.yaml)),
      body: parts.body,
      version: versionOf(source),
    };
  }

  return {
    root,

    list,

    read,

    async issues(slug: string): Promise<PostIssues> {
      const post = await read(slug);
      return inspect(slug, post.frontmatter, post.body);
    },

    async create(input: { title?: string } = {}): Promise<PostDocument> {
      const title = (input.title ?? '').trim();
      await mkdir(postsRoot, { recursive: true });
      const base = slugify(title) || 'untitled';
      let slug = base;
      for (let n = 2; ; n++) {
        try {
          await mkdir(resolveInside(postsRoot, slug));
          break;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
          slug = `${base.slice(0, 76).replace(/-+$/, '')}-${n}`;
        }
      }
      const frontmatter: EditableFrontmatter = {
        title,
        date: null,
        topics: [],
        description: '',
        draft: true,
      };
      const source = joinFile(newYaml(frontmatter), '');
      await writeFileAtomic(path.join(postDir(slug), INDEX), source);
      return { slug, frontmatter, body: '', version: versionOf(source) };
    },

    async update(
      slug: string,
      input: { frontmatter: EditableFrontmatter; body: string; baseVersion: string },
    ): Promise<SaveResult> {
      const source = await readSource(slug);
      const currentVersion = versionOf(source);
      if (input.baseVersion !== currentVersion) throw new ConflictError(currentVersion);

      const fm: EditableFrontmatter = {
        ...input.frontmatter,
        title: input.frontmatter.title.trim(),
        description: input.frontmatter.description.trim(),
        topics: [...new Set(input.frontmatter.topics.map((t) => slugify(t)).filter(Boolean))],
      };
      // Publishing stamps today's date unless the post already has one.
      if (!fm.draft && !fm.date) fm.date = todayIso(now());
      const checked = validateFrontmatter({ ...fm, date: fm.date ?? undefined });
      if (!checked.ok) throw new ValidationError(checked.fieldErrors);

      const issues = await inspect(slug, fm, input.body);
      if (!fm.draft && issues.errors.length > 0) {
        throw new ValidationError({ body: issues.errors.join('. ') });
      }

      const parts = splitFile(source);
      const yaml = parts.hasFrontmatter ? updateYaml(parts.yaml, fm) : newYaml(fm);
      const next = joinFile(yaml, input.body, parts.hasFrontmatter ? parts.separator : '\n');
      if (next !== source) await writeFileAtomic(path.join(postDir(slug), INDEX), next);
      return { version: versionOf(next), frontmatter: fm, ...issues };
    },

    async rename(slug: string, newSlug: string): Promise<{ slug: string }> {
      if (!isSlug(newSlug)) {
        throw new ValidationError({ slug: 'Use lowercase letters, numbers and single hyphens' });
      }
      const from = postDir(slug);
      if (!(await exists(path.join(from, INDEX)))) throw new NotFoundError();
      if (newSlug === slug) return { slug };
      const to = resolveInside(postsRoot, newSlug);
      if (await exists(to)) throw new SlugTakenError(newSlug);
      await rename(from, to);
      return { slug: newSlug };
    },

    /** Move a post to .trash/<slug>-<timestamp>/. Nothing is ever deleted. */
    async trash(slug: string): Promise<{ trashedTo: string }> {
      const from = postDir(slug);
      if (!(await exists(from))) throw new NotFoundError();
      await mkdir(trashRoot, { recursive: true });
      const stamp = now()
        .toISOString()
        .replace(/[-:]/g, '')
        .replace(/\.\d+Z$/, 'Z');
      let name = `${slug}-${stamp}`;
      for (let n = 2; await exists(path.join(trashRoot, name)); n++) name = `${slug}-${stamp}-${n}`;
      const to = resolveInside(trashRoot, name);
      await rename(from, to);
      return { trashedTo: path.relative(root, to) };
    },

    async topics(): Promise<Array<{ topic: string; count: number }>> {
      const counts = new Map<string, number>();
      for (const post of await list()) {
        for (const topic of post.topics) counts.set(topic, (counts.get(topic) ?? 0) + 1);
      }
      return [...counts]
        .map(([topic, count]) => ({ topic, count }))
        .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic));
    },

    async addImage(
      slug: string,
      file: { filename: string; data: Uint8Array },
    ): Promise<IngestedImage> {
      const dir = postDir(slug);
      if (!(await exists(path.join(dir, INDEX)))) throw new NotFoundError();
      return ingestImage(dir, file, options.images);
    },
  };
}

export { StoreError };
