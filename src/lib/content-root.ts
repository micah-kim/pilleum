import path from 'node:path';

/**
 * Where the writing lives. Defaults to ./content; set PILLEUM_CONTENT_DIR to
 * point the site (and the editor) at another folder, such as ./fixtures.
 */
export function contentRoot(
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): string {
  return path.resolve(cwd, env.PILLEUM_CONTENT_DIR || 'content');
}

export function postsDir(root: string = contentRoot()): string {
  return path.join(root, 'posts');
}
