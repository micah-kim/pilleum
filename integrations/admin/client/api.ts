/** A small fetch wrapper for /admin/api. Errors carry the server's message. */

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly data: Record<string, unknown>;
  constructor(message: string, status: number, code: string, data: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  options: { keepalive?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  const init: RequestInit = { method, headers, keepalive: options.keepalive ?? false };
  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let response: Response;
  try {
    response = await fetch(`/admin/api${path}`, init);
  } catch {
    throw new ApiError('The dev server isn’t answering. Is it still running?', 0, 'offline', {});
  }
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const message = typeof data.error === 'string' ? data.error : `HTTP ${response.status}`;
    const code = typeof data.code === 'string' ? data.code : 'error';
    throw new ApiError(message, response.status, code, data);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body: unknown, options?: { keepalive?: boolean }) =>
    request<T>('PUT', path, body, options),
  delete: <T>(path: string) => request<T>('DELETE', path),
};

export const postPath = (slug: string) => `/posts/${encodeURIComponent(slug)}`;
