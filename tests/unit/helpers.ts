import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach } from 'vitest';
import { createStore, type StoreOptions } from '../../src/lib/store/index.ts';

const made: string[] = [];

afterEach(async () => {
  await Promise.all(made.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

export async function tempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pilleum-test-'));
  made.push(dir);
  return dir;
}

export const imageOptions = {
  maxLongEdge: 3000,
  jpegQuality: 88,
  maxUploadBytes: 50 * 1024 * 1024,
};

export async function tempStore(options: Partial<StoreOptions> = {}) {
  const root = await tempDir();
  return createStore({ root, images: imageOptions, ...options });
}
