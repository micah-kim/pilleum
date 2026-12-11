/**
 * The editor writes to your disk, so it only answers requests that are
 * plainly from you, on this machine:
 *
 * - The Host header must be localhost, 127.0.0.1 or ::1. That stops another
 *   machine on the network, and DNS rebinding (a web page whose domain points
 *   at 127.0.0.1), from reaching it.
 * - Anything that changes something (not GET or HEAD) must carry an Origin
 *   header matching the host, so no other site open in your browser can post
 *   to it.
 */

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** "Localhost:4321" → "localhost:4321"; null when it isn't a host at all. */
function normalizeHost(host: string | null): URL | null {
  if (!host || /[/?#@\s]/.test(host)) return null;
  try {
    return new URL(`http://${host}`);
  } catch {
    return null;
  }
}

export function isLoopbackHost(host: string | null): boolean {
  const url = normalizeHost(host);
  return url !== null && LOOPBACK.has(url.hostname);
}

/** A Response to send back if the request must be refused, otherwise null. */
export function refuse(request: Request): Response | null {
  const host = normalizeHost(request.headers.get('host'));
  if (!host || !LOOPBACK.has(host.hostname)) {
    return forbidden('The editor only answers on localhost', 'bad-host');
  }
  if (SAFE_METHODS.has(request.method)) return null;

  const origin = request.headers.get('origin');
  let originHost: string | null = null;
  try {
    originHost = origin ? new URL(origin).host : null;
  } catch {
    originHost = null;
  }
  if (originHost !== host.host) {
    return forbidden('Changes must come from the editor itself', 'bad-origin');
  }
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') {
    return forbidden('Changes must come from the editor itself', 'bad-origin');
  }
  return null;
}

function forbidden(error: string, code: string): Response {
  return Response.json({ error, code }, { status: 403 });
}
