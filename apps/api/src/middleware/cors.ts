// Lets the web app call the API from its own origin and no other (docs/engineering-standards.md section 12).

import type { RequestHandler } from 'express';

// The web app sends its expected account id alongside JSON requests.
const ALLOWED_METHODS = 'GET, POST, PATCH, DELETE';
const ALLOWED_HEADERS = 'Content-Type, X-Account-Id';
const PREFLIGHT_MAX_AGE_SECONDS = '600';

/**
 * Sends CORS headers only to `webOrigin`, with credentials so the auth cookie goes along.
 * Any other origin gets no CORS headers, so its browser refuses to read the response.
 * Same-origin requests (no Origin header) pass through unchanged.
 */
export function allowWebOrigin(webOrigin: string): RequestHandler {
  return (req, res, next) => {
    // The answer depends on the Origin header, so caches must not reuse it for another origin.
    res.vary('Origin');
    if (req.headers.origin !== webOrigin) {
      next();
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', webOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');

    const isPreflight =
      req.method === 'OPTIONS' && req.headers['access-control-request-method'] !== undefined;
    if (!isPreflight) {
      next();
      return;
    }
    res.setHeader('Access-Control-Allow-Methods', ALLOWED_METHODS);
    res.setHeader('Access-Control-Allow-Headers', ALLOWED_HEADERS);
    res.setHeader('Access-Control-Max-Age', PREFLIGHT_MAX_AGE_SECONDS);
    res.status(204).end();
  };
}
