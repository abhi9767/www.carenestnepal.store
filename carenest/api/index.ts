import type { Request, Response } from 'express';
import { createApiApp } from '../src/server/createApiApp.ts';

let cachedAppPromise: ReturnType<typeof createApiApp> | null = null;

export default async function handler(req: Request, res: Response) {
  // Reconstruct original /api/... path when rewritten via vercel.json
  try {
    const rawUrl = req.url || '/api';
    const parsed = new URL(rawUrl, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__carenest_path');
    if (rewrittenPath !== null) {
      parsed.searchParams.delete('__carenest_path');
      const cleanSubpath = rewrittenPath.replace(/^\/+/, '');
      const qs = parsed.searchParams.toString();
      req.url = `/api/${cleanSubpath}${qs ? `?${qs}` : ''}`;
    } else if (!parsed.pathname.startsWith('/api')) {
      req.url = `/api${parsed.pathname.startsWith('/') ? '' : '/'}${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // Keep req.url as-is if URL parsing fails
  }

  // Avoid hanging express.json() when Vercel runtime already consumed and parsed req.body
  const reqAny = req as unknown as {
    body?: unknown;
    _body?: boolean;
    readableEnded?: boolean;
  };
  if (reqAny.body !== undefined && reqAny.readableEnded && !reqAny._body) {
    reqAny._body = true;
  }

  if (!cachedAppPromise) {
    cachedAppPromise = createApiApp().catch((err) => {
      cachedAppPromise = null;
      throw err;
    });
  }
  const app = await cachedAppPromise;
  return app(req, res);
}
