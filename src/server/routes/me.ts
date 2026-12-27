import { Hono } from 'hono';
import type { Me } from '../../shared/types.ts';
import type { AppEnv } from '../auth.ts';
import type { AppContext } from '../context.ts';

export function createMeRoutes(context: AppContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  router.get('/me', (c) => {
    const body: Me = { user: c.get('user') ?? null, voice: Boolean(context.config.ttsUrl) };
    return c.json(body);
  });
  return router;
}
