import { Hono } from 'hono';
import type { AppEnv } from '../auth.ts';
import type { AppContext } from '../context.ts';
import { crearLibro } from '../libro.ts';

const QUERY_MAX = 120;

export function createLibroRoutes(context: AppContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  const libro = crearLibro(context.content);

  router.get('/rulebook', (c) =>
    c.json(libro.contenido, 200, { 'Cache-Control': 'private, max-age=300' }),
  );

  router.get('/rulebook/pages/:id', (c) => {
    const page = libro.pagina(c.req.param('id'));
    if (!page) return c.json({ error: 'No existe esa página en el libro.' }, 404);
    return c.json(page, 200, { 'Cache-Control': 'private, max-age=300' });
  });

  router.get('/rulebook/search', async (c) => {
    const q = (c.req.query('q') ?? '').slice(0, QUERY_MAX);
    return c.json(await libro.buscar(q));
  });

  return router;
}
