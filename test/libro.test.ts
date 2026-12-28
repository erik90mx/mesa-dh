import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseBook, parseInline } from '@/lib/rulebook/markdown';
import { loadContent } from '../src/server/content.ts';
import { crearLibro } from '../src/server/libro.ts';
import { authHeaders, makeTestApp } from './servidor-fixture.ts';

const content = loadContent();
const libro = crearLibro(content);
const contenido = libro.contenido;
const paginas = contenido.chapters.flatMap((chapter) =>
  chapter.entries.map((entry) => libro.pagina(entry.id)!.page),
);

function slug(texto: string): string {
  return (
    texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'seccion'
  );
}

function textoInline(nodos: ReturnType<typeof parseInline>): string {
  return nodos
    .map((nodo) => (typeof nodo === 'string' ? nodo : textoInline(nodo.children)))
    .join('');
}

describe('libro de reglas', () => {
  test('ids únicos y válidos y capítulos en el orden del índice', () => {
    const indice = JSON.parse(readFileSync(new URL('../content/libro/indice.json', import.meta.url), 'utf8')) as {
      capitulos: Array<{ id: string }>;
    };
    expect(contenido.chapters.map((chapter) => chapter.id)).toEqual(
      indice.capitulos.map((chapter) => chapter.id),
    );
    const ids = contenido.chapters.flatMap((chapter) => chapter.entries.map((entry) => entry.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(contenido.pageCount);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]{1,96}$/);
    expect(contenido.chapters.find((chapter) => chapter.id === 'clases')?.entries.some((e) => e.id === 'clase-bardo')).toBe(true);
    expect(contenido.chapters.find((chapter) => chapter.id === 'herencia')?.entries.some((e) => e.id === 'ascendencia-elfo')).toBe(true);
  });

  test('ningún enlace page: está roto', () => {
    const ids = new Set(paginas.map((pagina) => pagina.id));
    const rotos: Array<[string, string]> = [];
    for (const pagina of paginas) {
      for (const match of pagina.md.matchAll(/\[[^\]]+\]\(page:([^)\s]+)\)/g)) {
        if (!ids.has(match[1]!)) rotos.push([pagina.id, match[1]!]);
      }
    }
    expect(rotos).toEqual([]);
  });

  test('toda ficha del contenido tiene su página', () => {
    const ids = new Set(paginas.map((pagina) => pagina.id));
    for (const clase of content.pack.classes) expect(ids.has(`clase-${slug(clase.name)}`)).toBe(true);
    for (const ascendencia of content.pack.ancestries) {
      expect(ids.has(`ascendencia-${slug(ascendencia.name)}`)).toBe(true);
    }
    for (const comunidad of content.pack.communities) {
      expect(ids.has(`comunidad-${slug(comunidad.name)}`)).toBe(true);
    }
    for (const transformacion of content.pack.transformations) {
      expect(ids.has(`transformacion-${slug(transformacion.name)}`)).toBe(true);
    }
    for (const carta of content.pack.cards) expect(ids.has(`carta-${slug(carta.name)}`)).toBe(true);
    for (const adversario of content.pack.adversaries) {
      expect(ids.has(`adversario-${slug(adversario.name)}`)).toBe(true);
    }
    for (const entorno of content.pack.environments) {
      expect(ids.has(`entorno-${slug(entorno.name)}`)).toBe(true);
    }
    for (const id of [
      'armas-principales-1',
      'armas-principales-2',
      'armas-principales-3',
      'armas-principales-4',
      'armas-secundarias-1',
      'armas-secundarias-2',
      'armas-secundarias-3',
      'armas-secundarias-4',
      'armaduras',
      'objetos',
      'consumibles',
      'bestias-1',
      'bestias-2',
      'bestias-3',
      'bestias-4',
    ]) {
      expect(ids.has(id)).toBe(true);
    }
    const texto = paginas.map((pagina) => `${pagina.title}\n${pagina.md}`).join('\n');
    for (const arma of content.pack.weapons) expect(texto).toContain(arma.name);
    for (const armadura of content.pack.armors) expect(texto).toContain(armadura.name);
    for (const item of content.pack.items) expect(texto).toContain(item.name);
    for (const bestia of content.pack.beastforms) expect(texto).toContain(bestia.name);
  });

  test('ninguna página trae restos prohibidos', () => {
    const problemas: string[] = [];
    for (const pagina of paginas) {
      const texto = JSON.stringify(pagina);
      for (const token of ['undefined', '[object', '@prof', '@Lookup']) {
        if (texto.includes(token)) problemas.push(`${pagina.id}: ${token}`);
      }
      if (pagina.id !== 'creditos' && texto.includes('Daggerheart')) {
        problemas.push(`${pagina.id}: Daggerheart`);
      }
    }
    expect(problemas).toEqual([]);
  });

  test('las tablas no dejan ** sueltos al parsearlas', () => {
    const problemas: string[] = [];
    let tablas = 0;
    for (const pagina of paginas) {
      for (const bloque of parseBook(pagina.md)) {
        if (bloque.kind !== 'table') continue;
        tablas += 1;
        for (const celda of [...bloque.head, ...bloque.rows.flat()]) {
          if (textoInline(parseInline(celda)).includes('**')) {
            problemas.push(`${pagina.id}: ${celda}`);
          }
        }
      }
    }
    expect(tablas).toBeGreaterThan(0);
    expect(problemas).toEqual([]);
  });

  test('prev y next cierran la cadena de páginas', () => {
    const ids = contenido.chapters.flatMap((chapter) => chapter.entries.map((entry) => entry.id));
    for (let i = 0; i < ids.length; i += 1) {
      const respuesta = libro.pagina(ids[i]!);
      expect(respuesta).not.toBeNull();
      const actual = respuesta!;
      expect(actual.page.id).toBe(ids[i]);
      expect(actual.page.folio).toBe(i + 1);
      expect(actual.prev?.id ?? null).toBe(i > 0 ? ids[i - 1] : null);
      expect(actual.next?.id ?? null).toBe(i < ids.length - 1 ? ids[i + 1] : null);
      if (i > 0) expect(actual.prev?.title).toBe(libro.pagina(ids[i - 1]!)!.page.title);
      if (i < ids.length - 1) expect(actual.next?.title).toBe(libro.pagina(ids[i + 1]!)!.page.title);
    }
    let cursor = libro.pagina(ids[0]!);
    let pasos = 1;
    while (cursor?.next) {
      cursor = libro.pagina(cursor.next.id);
      pasos += 1;
    }
    expect(pasos).toBe(ids.length);
    expect(cursor?.page.id).toBe(ids.at(-1));
    expect(libro.pagina(ids.at(-1)!)?.next).toBeNull();
  });

  test('busca sin acentos y encuentra lo esperado primero', async () => {
    const evasion = await libro.buscar('evasion');
    expect(evasion.hits[0]?.page).toBe('salud');
    const vulnerable = await libro.buscar('vulnerable');
    expect(vulnerable.hits[0]?.page).toBe('estados');
    const dragon = await libro.buscar('dragon');
    expect(dragon.hits[0]?.title.toLowerCase()).toContain('dragón');
    const bardo = await libro.buscar('bardo');
    expect(bardo.hits[0]?.page).toBe('clase-bardo');
    const descanso = await libro.buscar('descanso cor');
    expect(descanso.hits[0]?.page).toBe('descansos');
    expect((await libro.buscar('evasión')).hits[0]?.page).toBe('salud');
  });

  test('las tres rutas responden con y sin sesión', async () => {
    const { app } = makeTestApp();

    for (const ruta of ['/dh/api/rulebook', '/dh/api/rulebook/pages/clase-bardo', '/dh/api/rulebook/search?q=dragon']) {
      const sinSesion = await app.request(ruta);
      expect(sinSesion.status).toBe(401);
    }

    const cabecera = authHeaders('tok-ana');
    const indice = await app.request('/dh/api/rulebook', { headers: cabecera });
    expect(indice.status).toBe(200);
    expect(indice.headers.get('Cache-Control')).toBe('private, max-age=300');
    const cuerpoIndice = (await indice.json()) as { pageCount: number; chapters: unknown[] };
    expect(cuerpoIndice.pageCount).toBe(contenido.pageCount);
    expect(cuerpoIndice.chapters.length).toBe(contenido.chapters.length);

    const pagina = await app.request('/dh/api/rulebook/pages/clase-bardo', { headers: cabecera });
    expect(pagina.status).toBe(200);
    expect(pagina.headers.get('Cache-Control')).toBe('private, max-age=300');
    const cuerpoPagina = (await pagina.json()) as {
      page: { id: string };
      chapter: { id: string };
      prev: unknown;
      next: unknown;
    };
    expect(cuerpoPagina.page.id).toBe('clase-bardo');
    expect(cuerpoPagina.chapter.id).toBe('clases');
    expect(cuerpoPagina.prev).not.toBeNull();
    expect(cuerpoPagina.next).not.toBeNull();

    const noExiste = await app.request('/dh/api/rulebook/pages/no-existe', { headers: cabecera });
    expect(noExiste.status).toBe(404);
    expect(((await noExiste.json()) as { error?: string }).error).toBeTruthy();

    const busqueda = await app.request('/dh/api/rulebook/search?q=dragon', { headers: cabecera });
    expect(busqueda.status).toBe(200);
    const cuerpoBusqueda = (await busqueda.json()) as { hits: Array<{ title: string }> };
    expect(cuerpoBusqueda.hits.length).toBeGreaterThan(0);
    expect(cuerpoBusqueda.hits[0]?.title.toLowerCase()).toContain('dragón');

    const larga = await app.request(`/dh/api/rulebook/search?q=${'a'.repeat(130)}`, {
      headers: cabecera,
    });
    expect(larga.status).toBe(200);
    expect(Array.isArray(((await larga.json()) as { hits: unknown[] }).hits)).toBe(true);
  });
});
