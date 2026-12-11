/**
 * The editor's JSON API, as one function from Request to Response. It holds
 * no state: every call goes straight to the store, which goes straight to
 * the files.
 *
 *   GET    /admin/api/posts                 list
 *   POST   /admin/api/posts                 create a draft      { title? }
 *   GET    /admin/api/posts/:slug           read, with issues
 *   PUT    /admin/api/posts/:slug           save                { frontmatter, body, baseVersion }
 *   DELETE /admin/api/posts/:slug           move to .trash/
 *   POST   /admin/api/posts/:slug/rename    rename the folder   { newSlug }
 *   POST   /admin/api/posts/:slug/images    add photos          multipart, field "photos"
 *   GET    /admin/api/topics                topics in use, with counts
 *
 * Errors are JSON too: { error, code } plus `fieldErrors` (422) or
 * `currentVersion` (409).
 */
import { z } from 'astro/zod';
import {
  ConflictError,
  editableFrontmatterSchema,
  StoreError,
  ValidationError,
  type IngestedImage,
  type Store,
} from '../../src/lib/store/index.ts';
import { refuse } from './security.ts';

export const API_PREFIX = '/admin/api';

class RequestError extends StoreError {
  constructor(message: string, status = 400, code = 'bad-request') {
    super(message, status, code);
  }
}

type Params = { slug: string };
type Handler = (request: Request, params: Params) => Promise<Response>;
interface Route {
  method: string;
  pattern: RegExp;
  handler: Handler;
}

const createInput = z.object({ title: z.string().optional() });
const saveInput = z.object({
  frontmatter: editableFrontmatterSchema,
  body: z.string(),
  baseVersion: z.string(),
});
const renameInput = z.object({ newSlug: z.string() });

export function createApi(store: Store): (request: Request) => Promise<Response> {
  const post = /^\/posts\/(?<slug>[^/]+)$/;
  const routes: Route[] = [
    { method: 'GET', pattern: /^\/posts$/, handler: async () => json(await store.list()) },
    {
      method: 'POST',
      pattern: /^\/posts$/,
      handler: async (request) => {
        const input = await readJson(request, createInput);
        return json(await store.create(input), 201);
      },
    },
    {
      method: 'GET',
      pattern: post,
      handler: async (_, { slug }) => {
        const doc = await store.read(slug);
        return json({ ...doc, ...(await store.issues(slug)) });
      },
    },
    {
      method: 'PUT',
      pattern: post,
      handler: async (request, { slug }) => {
        const input = await readJson(request, saveInput);
        return json(await store.update(slug, input));
      },
    },
    {
      method: 'DELETE',
      pattern: post,
      handler: async (_, { slug }) => json(await store.trash(slug)),
    },
    {
      method: 'POST',
      pattern: /^\/posts\/(?<slug>[^/]+)\/rename$/,
      handler: async (request, { slug }) => {
        const { newSlug } = await readJson(request, renameInput);
        return json(await store.rename(slug, newSlug));
      },
    },
    {
      method: 'POST',
      pattern: /^\/posts\/(?<slug>[^/]+)\/images$/,
      handler: async (request, { slug }) => {
        const files = await readFiles(request);
        const added: IngestedImage[] = [];
        // One at a time, in the order given, so the names come out in order.
        for (const file of files) {
          const data = new Uint8Array(await file.arrayBuffer());
          added.push(await store.addImage(slug, { filename: file.name, data }));
        }
        return json(added, 201);
      },
    },
    { method: 'GET', pattern: /^\/topics$/, handler: async () => json(await store.topics()) },
  ];

  return async function handle(request: Request): Promise<Response> {
    const refused = refuse(request);
    if (refused) return refused;

    const { pathname } = new URL(request.url);
    if (pathname !== API_PREFIX && !pathname.startsWith(`${API_PREFIX}/`)) return notFound();
    const route = pathname.slice(API_PREFIX.length).replace(/\/+$/, '');

    const allowed: string[] = [];
    for (const { method, pattern, handler } of routes) {
      const match = pattern.exec(route);
      if (!match) continue;
      if (method !== request.method) {
        allowed.push(method);
        continue;
      }
      try {
        const slug = decodeURIComponent(match.groups?.slug ?? '');
        return await handler(request, { slug });
      } catch (error) {
        return errorResponse(error);
      }
    }
    if (allowed.length > 0) {
      return Response.json(
        { error: 'That method isn’t supported here', code: 'method-not-allowed' },
        { status: 405, headers: { allow: allowed.join(', ') } },
      );
    }
    return notFound();
  };
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

function notFound(): Response {
  return Response.json({ error: 'Nothing here', code: 'not-found' }, { status: 404 });
}

async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) {
    throw new RequestError('Send JSON', 415, 'unsupported-media-type');
  }
  let data: unknown;
  try {
    data = await request.json();
  } catch {
    throw new RequestError('That isn’t valid JSON');
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join('.') || 'request';
    throw new RequestError(`Unexpected ${where}: ${issue?.message ?? 'invalid'}`);
  }
  return parsed.data;
}

async function readFiles(request: Request): Promise<File[]> {
  if (!/^multipart\/form-data\b/i.test(request.headers.get('content-type') ?? '')) {
    throw new RequestError('Send photos as multipart/form-data', 415, 'unsupported-media-type');
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new RequestError('Couldn’t read the upload');
  }
  const files = form.getAll('photos').filter((item): item is File => item instanceof File);
  if (files.length === 0) throw new RequestError('No photos in the upload');
  return files;
}

function errorResponse(error: unknown): Response {
  if (error instanceof ConflictError) {
    return json(
      { error: error.message, code: error.code, currentVersion: error.currentVersion },
      409,
    );
  }
  if (error instanceof ValidationError) {
    return json({ error: error.message, code: error.code, fieldErrors: error.fieldErrors }, 422);
  }
  if (error instanceof StoreError) {
    return json({ error: error.message, code: error.code }, error.status);
  }
  if (error instanceof URIError) {
    return json({ error: 'That address isn’t valid', code: 'bad-request' }, 400);
  }
  console.error('[pilleum admin]', error);
  const message = error instanceof Error ? error.message : String(error);
  return json({ error: `Something went wrong: ${message}`, code: 'internal' }, 500);
}
