/**
 * The servers the end-to-end tests run against, each on its own fresh copy
 * of the fixtures in .e2e/ (so tests can write freely):
 *
 *   http://localhost:4400  a production build, served by astro preview (reading)
 *   http://localhost:4401  astro dev, with the writing desk (editor)
 *
 * They start one after the other: the build and the dev server share
 * Astro's content cache and shouldn't write it at the same time.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { cp, rm } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const e2e = path.join(root, '.e2e');
const astro = path.join(root, 'node_modules', 'astro', 'bin', 'astro.mjs');
const children: ChildProcess[] = [];

function stopAll() {
  for (const child of children) child.kill('SIGTERM');
}
process.on('SIGINT', () => (stopAll(), process.exit(0)));
process.on('SIGTERM', () => (stopAll(), process.exit(0)));
process.on('exit', stopAll);

async function waitFor(url: string, timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.status < 500) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

await rm(e2e, { recursive: true, force: true });
execFileSync(process.execPath, ['scripts/generate-fixture-images.ts'], {
  cwd: root,
  stdio: 'inherit',
});
await cp(path.join(root, 'fixtures'), path.join(e2e, 'build-content'), { recursive: true });
await cp(path.join(root, 'fixtures'), path.join(e2e, 'dev-content'), { recursive: true });

execFileSync(process.execPath, [astro, 'build', '--outDir', '.e2e/dist'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, PILLEUM_CONTENT_DIR: '.e2e/build-content' },
});

children.push(
  spawn(
    process.execPath,
    [astro, 'preview', '--port', '4400', '--outDir', '.e2e/dist', '--ignore-lock'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  ),
);
await waitFor('http://localhost:4400/');

children.push(
  spawn(process.execPath, [astro, 'dev', '--port', '4401', '--ignore-lock'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, PILLEUM_CONTENT_DIR: '.e2e/dev-content' },
  }),
);
await waitFor('http://localhost:4401/admin/');
