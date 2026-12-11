import type { IncomingMessage, ServerResponse } from 'node:http';
import { API_PREFIX, createApi } from './api.ts';
import { sendResponse, toRequest } from './node.ts';
import { store } from './store.ts';

type Middleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
) => void;

/** Dev server middleware that answers /admin/api/* and passes everything else on. */
export function apiMiddleware(): Middleware {
  const handle = createApi(store);
  return (req, res, next) => {
    const pathname = (req.url ?? '').split('?')[0] ?? '';
    if (pathname !== API_PREFIX && !pathname.startsWith(`${API_PREFIX}/`)) return next();
    handle(toRequest(req))
      .then((response) => sendResponse(res, response))
      .catch(next);
  };
}
