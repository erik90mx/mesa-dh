import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import type { LlmConfig } from '../tools/traducir.ts';
import {
  ejecutarFrases,
  revisaFrase,
  revisaLibro,
  type FormasFrase,
  type FraseFuente,
} from '../tools/idiomas/frases.ts';

const configFalsa: LlmConfig = {
  baseUrl: 'http://modelo.falso/v1',
  model: 'modelo-prueba',
  apiKey: 'clave-secreta',
  effort: '',
};

const temporales: string[] = [];
afterEach(() => {
  for (const dir of temporales.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function temporal(): string {
  const dir = mkdtempSync(join(tmpdir(), 'mesa-frases-'));
  temporales.push(dir);
  return dir;
}

function escribir(ruta: string, contenido: string): void {
  mkdirSync(join(ruta, '..'), { recursive: true });
  writeFileSync(ruta, contenido, 'utf8');
}

function escribirJson(ruta: string, valor: unknown): void {
  escribir(ruta, `${JSON.stringify(valor, null, 2)}\n`);
}

function respuestaChat(contenido: string | Record<string, unknown>, status = 200): Response {
  const body = status >= 400
    ? ''
    : JSON.stringify({
        choices: [{
          message: {
            content: typeof contenido === 'string' ? contenido : JSON.stringify(contenido),
          },
        }],
      });
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => body,
  } as unknown as Response;
}

function parsearPeticion(init: RequestInit | undefined): {
  body: Record<string, unknown>;
  system: string;
  user: Record<string, unknown>;
  headers: Record<string, string>;
} {
  const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
  const messages = body.messages as Array<{ role: string; content: string }>;
  return {
    body,
    system: messages[0]!.content,
    user: JSON.parse(messages[1]!.content) as Record<string, unknown>,
    headers: (init?.headers ?? {}) as Record<string, string>,
  };
}

describe('revisaFrase', () => {
  test('acepta frases buenas y rechaza marcadores, negritas, escritura, largo y final', () => {
    expect(revisaFrase('Guardar cambios', 'Enregistrer les modifications', 'fr')).toEqual([]);
    expect(revisaFrase('{0} cartas', '{0} cartes', 'fr')).toEqual([]);
    expect(revisaFrase('**Elige** una', '**Choisis** une', 'fr')).toEqual([]);
    expect(revisaFrase('Mesa DH', 'Mesa DH', 'fr')).toEqual([]);
    expect(revisaFrase('Tira 2d6', 'Lance 2d6', 'fr')).toEqual([]);

    expect(revisaFrase('{0} cartas', 'cartes', 'fr').join(' ')).toMatch(/marcadores/);
    expect(revisaFrase('{0} y {1}', '{0} y {0}', 'fr').join(' ')).toMatch(/marcadores/);
    expect(revisaFrase('**Elige** una', 'Choisis une', 'fr').join(' ')).toMatch(/negritas/);
    expect(revisaFrase('Hola mundo', 'Hello 漢字', 'fr').join(' ')).toMatch(/escritura/);
    expect(revisaFrase('Hola mundo', 'Привет', 'fr').join(' ')).toMatch(/escritura/);
    expect(revisaFrase('Hola mundo', 'こんにちは', 'de').join(' ')).toMatch(/escritura/);
    expect(revisaFrase('Hola mundo', 'Hello world', 'ru').join(' ')).toMatch(/escritura/);
    expect(revisaFrase('Hola mundo', 'Hello world', 'zh').join(' ')).toMatch(/escritura/);
    expect(revisaFrase('Hola mundo', 'Привет мир', 'ru')).toEqual([]);
    expect(revisaFrase('Hola mundo', '你好世界', 'zh')).toEqual([]);
    expect(revisaFrase('Guardar cambios', '', 'fr')).toEqual(['traducción vacía']);
    expect(revisaFrase('Guardar los cambios', 'Guardar los cambios', 'fr').join(' ')).toMatch(/igual/);
    expect(revisaFrase('Guardar cambios', 'Guardar cambios', 'fr')).toEqual([]);
    expect(revisaFrase('Abrir', 'Abrir.', 'fr').join(' ')).toMatch(/final/);
    expect(revisaFrase('Abrir.', 'Abrir', 'fr').join(' ')).toMatch(/final/);
    expect(revisaFrase('Abrir.', '打开。', 'zh')).toEqual([]);
    expect(revisaFrase('Abrir.', 'Ouvrir', 'fr').join(' ')).toMatch(/final/);
    expect(revisaFrase('Abrir', 'Ouvrir le menu principal maintenant', 'fr').join(' ')).toMatch(/largo/);
  });

  test('revisa Formas en cada forma', () => {
    const es = '{0} cartas';
    const buenas: FormasFrase = { n: 0, one: '{0} carte', other: '{0} cartes' };
    expect(revisaFrase(es, buenas, 'fr')).toEqual([]);
    const malas: FormasFrase = { n: 0, one: '{0} carte', other: 'cartes' };
    expect(revisaFrase(es, malas, 'fr').join(' ')).toMatch(/marcadores/);
  });
});

describe('app, motor y libro con fetch falso', () => {
  test('--app conserva lo traducido, pide solo lo nuevo, formas y vocabulario', async () => {
    const dir = temporal();
    escribirJson(join(dir, 'content', 'glosario.json'), {
      terminos: { Hope: 'Esperanza', Fear: 'Miedo' },
      nombres: {},
      dominios: {},
    });
    escribirJson(join(dir, 'content', 'glosarios', 'fr.json'), {
      notas: 'Notas de prueba.',
      terminos: { Hope: 'Espoir', Fear: 'Peur' },
      nombres: {},
      dominios: {},
    });
    escribirJson(join(dir, 'content', 'idiomas', 'fr.json'), {
      mesa: {},
      web: {
        'Guardar cambios': 'Enregistrer les modifications',
        'Vieja frase': 'Ancienne phrase',
      },
    });
    const frases: FraseFuente[] = [
      { clave: 'Guardar cambios', grupo: 'web', donde: ['src/web/A.tsx'], valores: [], tipo: 'boton' },
      { clave: 'Cancelar', grupo: 'web', donde: ['src/web/A.tsx'], valores: [], tipo: 'boton' },
      { clave: '{0} puntos', grupo: 'web', donde: ['src/web/B.tsx'], valores: ['number'], tipo: 'frase' },
      { clave: '{0} día', grupo: 'web', donde: ['src/web/C.tsx'], valores: ['number'], tipo: 'frase' },
      { clave: '{0} días', grupo: 'web', donde: ['src/web/C.tsx'], valores: ['number'], tipo: 'frase' },
      { clave: 'Gana 1 de Esperanza', grupo: 'web', donde: ['src/web/D.tsx'], valores: [], tipo: 'frase' },
      { clave: 'Elige {0} opciones', grupo: 'web', donde: ['src/web/E.tsx'], valores: ['string'], tipo: 'frase' },
      { clave: 'Empieza la partida', grupo: 'mesa', donde: ['src/server/a.ts'], valores: [], tipo: 'linea' },
      { clave: 'Comienza la partida', grupo: 'mesa', donde: ['src/server/b.ts'], valores: [], tipo: 'linea' },
    ];
    const peticiones: Array<ReturnType<typeof parsearPeticion>> = [];
    let malOpciones = false;
    const fetchFalso: typeof fetch = async (_url, init) => {
      const peticion = parsearPeticion(init);
      peticiones.push(peticion);
      const salida: Record<string, unknown> = {};
      for (const [clave, valor] of Object.entries(peticion.user)) {
        const datos = valor as { es: string; donde: string[]; tipo: string; valores: unknown[] };
        expect(Array.isArray(datos.donde)).toBe(true);
        expect(typeof datos.tipo).toBe('string');
        expect(Array.isArray(datos.valores)).toBe(true);
        if (datos.es === '{0} puntos') {
          salida[clave] = { n: 0, one: '{0} point', other: '{0} points' } as FormasFrase;
        } else if (datos.es === 'Elige {0} opciones' && !malOpciones) {
          malOpciones = true;
          salida[clave] = 'Choisis des options';
        } else if (datos.es === 'Elige {0} opciones') {
          salida[clave] = 'Choisis {0} options';
        } else if (datos.es === 'Cancelar') {
          salida[clave] = 'Annuler';
        } else if (datos.es === 'Gana 1 de Esperanza') {
          salida[clave] = 'Gagne 1 Espoir';
        } else if (datos.es === '{0} día') {
          salida[clave] = '{0} jour';
        } else if (datos.es === '{0} días') {
          salida[clave] = '{0} jours';
        } else if (datos.es === 'Empieza la partida' || datos.es === 'Comienza la partida') {
          salida[clave] = 'La partie commence';
        } else {
          salida[clave] = `FR ${datos.es}`;
        }
      }
      return respuestaChat(salida);
    };
    const logs: string[] = [];
    const resultado = await ejecutarFrases({
      rootDir: dir,
      idioma: 'fr',
      frases,
      app: true,
      config: configFalsa,
      deps: { fetch: fetchFalso, sleep: async () => {}, random: () => 0 },
      log: (linea) => logs.push(linea),
      error: () => {},
    });

    expect(resultado.faltan).toBe(0);
    expect(resultado.sobran).toBe(1);
    expect(resultado.avisos).toHaveLength(1);
    expect(logs.some((linea) => linea.includes('Aviso') && linea.includes('Empieza la partida'))).toBe(true);
    expect(peticiones.length).toBeGreaterThanOrEqual(2);
    const todoSistema = peticiones.map((p) => p.system).join('\n');
    expect(todoSistema).toContain('Vocabulario (español = traducción):');
    expect(todoSistema).toContain('partida = campagne');
    expect(todoSistema).toContain('mesa = table');
    expect(todoSistema).toContain('DJ = MJ');
    expect(todoSistema).toContain('Esperanza = Espoir');
    expect(todoSistema).not.toContain('Miedo = Peur');
    expect(todoSistema).toContain('Mesa DH');
    expect(todoSistema).toContain('Notas de prueba.');
    for (const p of peticiones) {
      expect(p.body.temperature).toBe(0.3);
      expect(p.body.response_format).toEqual({ type: 'json_object' });
      expect(p.headers['x-opencode-session']).toBe('mesa-dh-fr');
    }
    const correccion = peticiones.find((p) => p.system.includes('Corrección necesaria:'));
    expect(correccion).toBeDefined();
    expect(correccion!.system).toContain('marcadores');
    expect(Object.keys(correccion!.user)).toHaveLength(1);

    const salida = JSON.parse(readFileSync(join(dir, 'content', 'idiomas', 'fr.json'), 'utf8')) as {
      mesa: Record<string, unknown>;
      web: Record<string, unknown>;
    };
    expect(Object.keys(salida.web)).toEqual([
      'Cancelar',
      'Elige {0} opciones',
      'Gana 1 de Esperanza',
      'Guardar cambios',
      '{0} día',
      '{0} días',
      '{0} puntos',
    ]);
    expect(salida.web['Vieja frase']).toBeUndefined();
    expect(salida.web['Guardar cambios']).toBe('Enregistrer les modifications');
    expect(salida.web['Cancelar']).toBe('Annuler');
    expect(salida.web['{0} puntos']).toEqual({ n: 0, one: '{0} point', other: '{0} points' });
    expect(salida.web['{0} día']).toBe('{0} jour');
    expect(salida.web['{0} días']).toBe('{0} jours');
    expect(salida.web['Elige {0} opciones']).toBe('Choisis {0} options');
    expect(salida.mesa['Empieza la partida']).toBe('La partie commence');
    expect(salida.mesa['Comienza la partida']).toBe('La partie commence');

    // Segunda corrida: todo sale del catálogo y no se llama a nadie.
    let llamadas = 0;
    const prohibido: typeof fetch = async () => {
      llamadas += 1;
      throw new Error('No se debe llamar al modelo');
    };
    const segunda = await ejecutarFrases({
      rootDir: dir,
      idioma: 'fr',
      frases,
      app: true,
      env: {},
      deps: { fetch: prohibido, sleep: async () => {}, random: () => 0 },
      log: () => {},
    });
    expect(llamadas).toBe(0);
    expect(segunda.faltan).toBe(0);
    expect(segunda.sobran).toBe(0);

    // --rehacer vuelve a pedir esa clave.
    let llamadasRehacer = 0;
    const fetchRehacer: typeof fetch = async (_url, init) => {
      llamadasRehacer += 1;
      const p = parsearPeticion(init);
      const salida: Record<string, unknown> = {};
      for (const [clave, valor] of Object.entries(p.user)) {
        salida[clave] = `Nouveau ${(valor as { es: string }).es}`;
      }
      return respuestaChat(salida);
    };
    const rehecha = await ejecutarFrases({
      rootDir: dir,
      idioma: 'fr',
      frases,
      app: true,
      rehacer: 'Cancelar',
      config: configFalsa,
      deps: { fetch: fetchRehacer, sleep: async () => {}, random: () => 0 },
      log: () => {},
    });
    expect(llamadasRehacer).toBeGreaterThan(0);
    expect(rehecha.faltan).toBe(0);
    const salida2 = JSON.parse(readFileSync(join(dir, 'content', 'idiomas', 'fr.json'), 'utf8')) as {
      web: Record<string, unknown>;
    };
    expect(salida2.web['Cancelar']).toBe('Nouveau Cancelar');
  });

  test('sin clave solo informa faltan, sobran y dudosas y no llama al modelo', async () => {
    const dir = temporal();
    escribirJson(join(dir, 'content', 'idiomas', 'fr.json'), {
      mesa: {},
      web: {
        'Una frase': 'Une phrase',
        'Vieja': 'Ancienne',
      },
    });
    mkdirSync(join(dir, 'datos', 'idiomas'), { recursive: true });
    escribir(
      join(dir, 'datos', 'idiomas', 'fr-dudas.md'),
      '# Dudas de traducción (fr)\n\n| modo | clave | original | traducción | motivos |\n' +
        '|---|---|---|---|---|\n| app | web: Una frase | Una frase | Une phrase | marcadores {n} distintos |\n',
    );
    const frases: FraseFuente[] = [
      { clave: 'Una frase', grupo: 'web', donde: [], valores: [], tipo: 'boton' },
      { clave: 'Otra frase', grupo: 'web', donde: [], valores: [], tipo: 'boton' },
    ];
    const logs: string[] = [];
    let llamadas = 0;
    const prohibido: typeof fetch = async () => {
      llamadas += 1;
      throw new Error('No se debe llamar al modelo');
    };
    const resultado = await ejecutarFrases({
      rootDir: dir,
      idioma: 'fr',
      frases,
      app: true,
      env: {},
      deps: { fetch: prohibido, sleep: async () => {}, random: () => 0 },
      log: (linea) => logs.push(linea),
    });
    expect(llamadas).toBe(0);
    expect(resultado.faltan).toBe(1);
    expect(resultado.sobran).toBe(1);
    expect(resultado.dudosas).toBe(1);
    expect(logs.join('\n')).toMatch(/faltan 1.*sobran 1.*dudosas 1/);
  });

  test('--motor traduce valores de motor.en, agrega claves faltantes y copia plurales del catálogo', async () => {
    const dir = temporal();
    escribirJson(join(dir, 'content', 'glosario.json'), {
      terminos: { Hope: 'Esperanza' },
      nombres: {},
      dominios: {},
    });
    escribirJson(join(dir, 'content', 'glosarios', 'fr.json'), {
      notas: '',
      terminos: { Hope: 'Espoir' },
      nombres: {},
      dominios: {},
    });
    escribirJson(join(dir, 'content', 'idiomas', 'motor.en.json'), {
      messages: {
        'Share this as a picture': 'Share as text',
        'Hello world': 'Hello world EN',
        'You gain Hope': 'You gain Hope',
      },
      contexts: {
        Context: { 'ctx.a': 'English context' },
      },
      plurals: {
        'one\u0000many': ['EN one', 'EN many'],
      },
    });
    escribirJson(join(dir, 'motor', 'src', 'lib', 'i18n', 'fr.json'), {
      messages: {
        'Share this as a picture': 'Partager en image',
        'Hello world': 'Bonjour le monde',
        'Catalog only': 'Seulement catalogue',
      },
      contexts: {},
      plurals: {
        'one\u0000many': ['FR un', 'FR plusieurs'],
      },
    });
    escribirJson(join(dir, 'src', 'puertos', 'textos.json'), {
      messages: {
        'Share this as a picture': 'Compartir texto',
        'Catalog only': 'Solo catálogo',
        'Missing key': 'Clave que falta',
      },
      contexts: {},
      plurals: {},
    });

    const peticiones: Array<ReturnType<typeof parsearPeticion>> = [];
    const fetchFalso: typeof fetch = async (_url, init) => {
      const p = parsearPeticion(init);
      peticiones.push(p);
      const salida: Record<string, string> = {};
      for (const [clave, valor] of Object.entries(p.user)) {
        expect(typeof valor).toBe('string');
        salida[clave] = `FR ${String(valor)}`;
      }
      return respuestaChat(salida);
    };
    const resultado = await ejecutarFrases({
      rootDir: dir,
      idioma: 'fr',
      motor: true,
      config: configFalsa,
      deps: { fetch: fetchFalso, sleep: async () => {}, random: () => 0 },
      log: () => {},
      error: () => {},
    });
    expect(resultado.faltan).toBe(0);
    expect(peticiones.length).toBeGreaterThanOrEqual(1);
    const sistema = peticiones.map((p) => p.system).join('\n');
    expect(sistema).toContain('Vocabulario (English = translation):');
    expect(sistema).toContain('Hope = Espoir');
    const clavesPedidas = new Set(peticiones.flatMap((p) => Object.keys(p.user)));
    expect(clavesPedidas.has('Hello world')).toBe(true);
    expect(clavesPedidas.has('Missing key')).toBe(true);
    expect(clavesPedidas.has('Share this as a picture')).toBe(true);
    expect(clavesPedidas.has('Catalog only')).toBe(false);
    expect(clavesPedidas.has('@ctx:Context:ctx.a')).toBe(true);

    const salida = JSON.parse(
      readFileSync(join(dir, 'content', 'idiomas', 'motor.fr.json'), 'utf8'),
    ) as {
      messages: Record<string, string>;
      contexts: Record<string, Record<string, string>>;
      plurals: Record<string, unknown>;
    };
    expect(Object.keys(salida.messages)).toEqual(['Hello world', 'Missing key', 'Share this as a picture', 'You gain Hope']);
    expect(salida.messages['Share this as a picture']).toBe('FR Share as text');
    expect(salida.messages['Missing key']).toBe('FR Missing key');
    expect(salida.messages['Catalog only']).toBeUndefined();
    expect(salida.contexts.Context!['ctx.a']).toBe('FR English context');
    expect(salida.plurals['one\u0000many']).toEqual(['FR un', 'FR plusieurs']);

    let llamadas = 0;
    const prohibido: typeof fetch = async () => {
      llamadas += 1;
      throw new Error('No se debe llamar al modelo');
    };
    const segunda = await ejecutarFrases({
      rootDir: dir,
      idioma: 'fr',
      motor: true,
      env: {},
      deps: { fetch: prohibido, sleep: async () => {}, random: () => 0 },
      log: () => {},
    });
    expect(llamadas).toBe(0);
    expect(segunda.faltan).toBe(0);
  });

  test('--libro parte secciones, guarda caché, conserva marcado y el crédito en inglés', async () => {
    const dir = temporal();
    const credito =
      'This product includes materials from the Daggerheart System Reference Document 2.0, ' +
      '© Critical Role, LLC. All rights reserved.';
    const cap = [
      '# Capítulo {#capitulo}',
      '',
      '## Sección {#seccion}',
      '',
      'Tira **2d6+1** y mira [otra](page:otra) con `> cita`.',
      '',
      '> **Nota**',
      '> Texto de la cita.',
      '',
      '- Uno',
      '- Dos',
      '',
      '| A | B |',
      '| --- | --- |',
      '| 1 | 2 |',
      '',
    ].join('\n');
    const creditos = [
      '# Créditos {#creditos}',
      '',
      'Mesa DH es un proyecto de aficionados.',
      '',
      '## Las reglas {#reglas}',
      '',
      credito,
      '',
      '- Licencia DPCGL: https://darringtonpress.com/license',
      '',
    ].join('\n');
    const largo = `## Larga {#larga}\n\n${'palabra '.repeat(900)}\n`;
    escribir(join(dir, 'content', 'libro', 'cap.md'), cap);
    escribir(join(dir, 'content', 'libro', 'creditos.md'), creditos);
    escribir(join(dir, 'content', 'libro', 'larga.md'), largo);
    const indice = {
      partes: [{ id: 'p', numeral: 'I', titulo: 'Parte uno', resumen: 'Resumen uno', capitulos: ['cap'] }],
      capitulos: [{ id: 'cap', numeral: 'I', titulo: 'Capítulo uno', resumen: 'Resumen del capítulo' }],
      rapidos: [{ etiqueta: 'Rápido', pagina: 'cap' }],
    };
    escribirJson(join(dir, 'content', 'libro', 'indice.json'), indice);

    const peticiones: Array<ReturnType<typeof parsearPeticion>> = [];
    const fetchFalso: typeof fetch = async (_url, init) => {
      const p = parsearPeticion(init);
      peticiones.push(p);
      const texto = p.user.texto;
      expect(typeof texto).toBe('string');
      expect(String(texto).length).toBeLessThanOrEqual(6000);
      return respuestaChat({ texto: `FR ${String(texto)}` });
    };
    const resultado = await ejecutarFrases({
      rootDir: dir,
      idioma: 'fr',
      libro: true,
      config: configFalsa,
      deps: { fetch: fetchFalso, sleep: async () => {}, random: () => 0 },
      log: () => {},
      error: () => {},
    });
    expect(resultado.faltan).toBe(0);
    expect(peticiones.length).toBeGreaterThanOrEqual(3);

    const salidaCap = readFileSync(join(dir, 'content', 'libro', 'fr', 'cap.md'), 'utf8');
    expect(salidaCap).toContain('{#capitulo}');
    expect(salidaCap).toContain('{#seccion}');
    expect(salidaCap).toContain('[otra](page:otra)');
    expect(salidaCap).toContain('**2d6+1**');
    expect(salidaCap).toContain('> **Nota**');
    expect(salidaCap).toContain('- Uno');
    expect(salidaCap).toContain('| A | B |');
    const salidaCreditos = readFileSync(join(dir, 'content', 'libro', 'fr', 'creditos.md'), 'utf8');
    expect(salidaCreditos).toContain(credito);
    expect(salidaCreditos).not.toContain(`FR ${credito}`);
    const salidaIndice = JSON.parse(
      readFileSync(join(dir, 'content', 'libro', 'fr', 'indice.json'), 'utf8'),
    ) as typeof indice;
    expect(salidaIndice.partes[0]!.titulo).toBe('FR Parte uno');
    expect(salidaIndice.partes[0]!.resumen).toBe('FR Resumen uno');
    expect(salidaIndice.capitulos[0]!.titulo).toBe('FR Capítulo uno');
    expect(salidaIndice.capitulos[0]!.numeral).toBe('I');
    expect(salidaIndice.rapidos[0]!.etiqueta).toBe('FR Rápido');
    const cacheDir = join(dir, 'datos', 'idiomas', 'libro-fr');
    expect(existsSync(cacheDir)).toBe(true);
    expect(readdirSync(cacheDir).length).toBeGreaterThan(0);

    let llamadas = 0;
    const prohibido: typeof fetch = async () => {
      llamadas += 1;
      throw new Error('No se debe llamar al modelo');
    };
    const segunda = await ejecutarFrases({
      rootDir: dir,
      idioma: 'fr',
      libro: true,
      env: {},
      deps: { fetch: prohibido, sleep: async () => {}, random: () => 0 },
      log: () => {},
    });
    expect(llamadas).toBe(0);
    expect(segunda.faltan).toBe(0);
  });

  test('la revisión del libro rechaza cambios de anclas, enlaces, tablas, listas, citas, saltos, dados o números', () => {
    const base = '# T {#t}\n\n> **Cita**\n\n- Uno\n- Dos\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nTira 2d6+1 y mira [x](page:otra).\n';
    expect(revisaLibro(base, `FR ${base}`, 'fr')).toEqual([]);
    expect(revisaLibro(base, base.replace('{#t}', '{#otro}'), 'fr').join(' ')).toMatch(/anclas/);
    expect(revisaLibro(base, base.replace('(page:otra)', '(page:otra2)'), 'fr').join(' ')).toMatch(/page/);
    expect(revisaLibro(base, base.replace('[x](page:otra)', '[x](https://x)'), 'fr').join(' ')).toMatch(/enlace/);
    expect(revisaLibro(base, base.replace('| 1 | 2 |\n', ''), 'fr').join(' ')).toMatch(/tablas/);
    expect(revisaLibro(base, base.replace('- Dos\n', ''), 'fr').join(' ')).toMatch(/listas/);
    expect(revisaLibro(base, base.replace('> **Cita**\n', ''), 'fr').join(' ')).toMatch(/citas/);
    expect(revisaLibro(base, base.replace('\n\n', '\n'), 'fr').join(' ')).toMatch(/saltos/);
    expect(revisaLibro(base, base.replace('2d6+1', '2d8+1'), 'fr').join(' ')).toMatch(/dados/);
    expect(revisaLibro(base, base.replace('2d6+1', '2d6+2'), 'fr').join(' ')).toMatch(/números/);
    expect(revisaLibro(base, base.replace('**Cita**', 'Cita'), 'fr').join(' ')).toMatch(/negritas/);
  });
});
