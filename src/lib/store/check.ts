/**
 * Check every post the way the build will see it, and a little more:
 * frontmatter, folder names, photos that are missing, photos without a
 * description. Used by `pnpm check:content`.
 *
 * Errors would break the build or the published page. Warnings are worth
 * a look. A draft's missing photos are only warnings: drafts aren't built.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { FRONTMATTER_KEYS, validateFrontmatter } from '../schema.ts';
import { isSlug } from '../slug.ts';
import { splitFile, yamlToObject } from './frontmatter.ts';
import { isNotFound } from './fs.ts';
import type { Store } from './posts.ts';

export interface PostReport {
  /** The folder name. */
  slug: string;
  /** Relative to the content folder. */
  file: string;
  draft: boolean;
  errors: string[];
  warnings: string[];
}

const known = new Set<string>(FRONTMATTER_KEYS);

export async function checkContent(store: Store): Promise<PostReport[]> {
  const postsDir = path.join(store.root, 'posts');
  let entries;
  try {
    entries = await readdir(postsDir, { withFileTypes: true });
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }

  const reports: PostReport[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.')) continue;
    const report: PostReport = {
      slug: entry.name,
      file: path.join('posts', entry.name, 'index.md'),
      draft: false,
      errors: [],
      warnings: [],
    };
    reports.push(report);

    if (!entry.isDirectory()) {
      report.file = path.join('posts', entry.name);
      report.warnings.push('Not a post folder, so it’s ignored');
      continue;
    }
    if (!isSlug(entry.name)) {
      report.errors.push(
        'The folder name isn’t a valid address: use lowercase letters, numbers and single hyphens',
      );
    }

    let source: string;
    try {
      source = await readFile(path.join(postsDir, entry.name, 'index.md'), 'utf8');
    } catch (error) {
      if (!isNotFound(error)) throw error;
      report.errors.push('There’s no index.md in this folder');
      continue;
    }

    const parts = splitFile(source);
    if (!parts.hasFrontmatter) {
      report.errors.push('There’s no frontmatter (the block between --- lines at the top)');
      continue;
    }
    let data: Record<string, unknown>;
    try {
      data = yamlToObject(parts.yaml);
    } catch (error) {
      report.errors.push(error instanceof Error ? error.message : String(error));
      continue;
    }
    report.draft = data.draft === true;

    for (const key of Object.keys(data)) {
      if (!known.has(key)) report.warnings.push(`Unknown frontmatter key “${key}” is ignored`);
    }
    const checked = validateFrontmatter(data);
    if (!checked.ok) {
      for (const [field, message] of Object.entries(checked.fieldErrors)) {
        report.errors.push(`${field}: ${message}`);
      }
    }

    if (isSlug(entry.name)) {
      const issues = await store.issues(entry.name);
      const photoErrors = issues.errors.filter((e) => e.startsWith('Missing photo'));
      if (report.draft) report.warnings.push(...photoErrors);
      else report.errors.push(...photoErrors);
      report.warnings.push(...issues.warnings);
    }
  }
  return reports;
}
