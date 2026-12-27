import { Hono } from 'hono';
import type { AppEnv } from '../auth.ts';
import type { AppContext } from '../context.ts';

function etagMatches(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  const bare = etag.replace(/^W\//, '');
  return header.split(',').some((raw) => {
    const value = raw.trim();
    if (value === '*') return true;
    return value === etag || value.replace(/^W\//, '') === bare;
  });
}

export function createContentRoutes(context: AppContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get('/content', (c) => {
    const etag = context.content.etag;
    const headers = {
      ETag: etag,
      'Cache-Control': 'private, no-cache',
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Encoding': 'gzip',
      Vary: 'Accept-Encoding',
    };
    if (etagMatches(c.req.header('if-none-match'), etag)) {
      return c.body(null, 304, {
        ETag: etag,
        'Cache-Control': 'private, no-cache',
        Vary: 'Accept-Encoding',
      });
    }
    return c.body(new Uint8Array(context.content.playerGzip), 200, headers);
  });

  router.get('/frames', (c) => {
    const etag = context.content.framesEtag;
    const headers = {
      ETag: etag,
      'Cache-Control': 'private, no-cache',
      'Content-Type': 'application/json; charset=utf-8',
    };
    if (etagMatches(c.req.header('if-none-match'), etag)) {
      return c.body(null, 304, { ETag: etag, 'Cache-Control': 'private, no-cache' });
    }
    return c.body(JSON.stringify(context.content.frames), 200, headers);
  });

  return router;
}
