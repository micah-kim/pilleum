/**
 * pnpm new "A title": start a draft from the terminal.
 * Creates content/posts/<slug>/index.md (or under PILLEUM_CONTENT_DIR).
 */
import path from 'node:path';
import { contentRoot } from '../src/lib/content-root.ts';
import { createStore } from '../src/lib/store/index.ts';
import { site } from '../src/site.config.ts';

const title = process.argv.slice(2).join(' ').trim();
if (!title) {
  console.error('Give it a title: pnpm new "A walk to the lighthouse"');
  process.exit(1);
}

const store = createStore({ root: contentRoot(), images: site.images });
const post = await store.create({ title });
const absolute = path.join(store.root, 'posts', post.slug, 'index.md');
const relative = path.relative(process.cwd(), absolute);
const file = relative.startsWith('..') ? absolute : relative;

console.log(`New draft: ${file}`);
console.log(
  `Write it in any editor, or at http://localhost:4321/admin/edit/${post.slug}/ while pnpm dev runs.`,
);
