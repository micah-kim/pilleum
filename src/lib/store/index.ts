/**
 * The only code that writes to the content folder. Plain Node: no Astro
 * imports, so the editor API, the CLI and the tests all share it.
 */
export { createStore, editableFrontmatterSchema } from './posts.ts';
export type {
  PostDocument,
  PostIssues,
  PostSummary,
  SaveResult,
  Store,
  StoreOptions,
} from './posts.ts';
export type { EditableFrontmatter } from './frontmatter.ts';
export type { IngestedImage, ImageOptions } from './images.ts';
export { checkContent, type PostReport } from './check.ts';
export * from './errors.ts';
