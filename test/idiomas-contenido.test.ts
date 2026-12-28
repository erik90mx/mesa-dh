import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { loadContent } from '../src/server/content.ts';
import type { ContentPack } from '../src/shared/types.ts';
import {
  ejecutarContenido,
  revisa,
  type GlosarioContenido,
} from '../tools/idiomas/contenido.ts';
import type { LlmConfig } from '../tools/traducir.ts';

const rootRepo = fileURLToPath(new URL('..', import.meta.url));
const promptContenido = readFileSync(join(rootRepo, 'tools', 'idiomas', 'prompt-contenido.md'), 'utf8');

const configFalsa: LlmConfig = {
  baseUrl: 'http://modelo.falso/v1',
  model: 'modelo-prueba',
  apiKey: 'clave-secreta',
  effort: '',
};

const glosarioVacio: GlosarioContenido = {
  notas: '',
  terminos: {},
  nombres: {},
  dominios: {},
};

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

function esPeticionNombres(user: Record<string, unknown>): boolean {
  const valores = Object.values(user);
  return valores.length > 0 && valores.every((valor) =>
    Boolean(valor) && typeof valor === 'object' && !Array.isArray(valor) && 'en' in (valor as object));
}

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function traducirSimple(texto: string, terminos: Record<string, string>): string {
  let salida = texto;
  for (const [en, xx] of Object.entries(terminos)) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])${escaparRegex(en)}s?(?![\\p{L}\\p{N}_])`, 'giu');
    salida = salida.replace(re, xx);
  }
  return `${salida} [fr]`;
}

function escribirRaiz(base: ContentPack, glosario?: Partial<GlosarioContenido>): string {
  const dir = mkdtempSync(join(tmpdir(), 'mesa-contenido-'));
  mkdirSync(join(dir, 'content', 'glosarios'), { recursive: true });
  writeFileSync(join(dir, 'content', 'base.json'), `${JSON.stringify(base, null, 2)}\n`, 'utf8');
  if (glosario) {
    writeFileSync(
      join(dir, 'content', 'glosarios', 'fr.json'),
      `${JSON.stringify({ notas: '', terminos: {}, nombres: {}, dominios: {}, ...glosario }, null, 2)}\n`,
      'utf8',
    );
  }
  return dir;
}

function baseConClase(): ContentPack {
  return {
    version: '1.0.0',
    classes: [{
      id: 'cls1',
      name: 'Ember Knight',
      nameEn: 'Ember Knight',
      text: 'Ember Knight marks 1 Stress and rolls 2d6+1 damage with **Hope**.',
      source: 'core',
      domains: ['blade', 'valor'],
      hp: 6,
      evasion: 10,
      hope: {
        id: 'hope1',
        name: 'Kindled Hope',
        nameEn: 'Kindled Hope',
        text: 'Spend 1 Hope to clear 1 Stress.',
        form: 'passive',
        actions: [],
        effects: [],
      },
      features: [{
        id: 'feat1',
        name: 'Shield Wall',
        nameEn: 'Shield Wall',
        text: 'Roll 2d6 to defend {target} at Close range.\n- Stand firm\n- Hold the line',
        form: 'passive',
        actions: [],
        effects: [],
      }],
      subclasses: [],
      take: [],
      choiceA: [],
      choiceB: [],
      guide: {
        traits: { agility: 0, strength: 1, finesse: 0, instinct: 1, presence: 0, knowledge: 0 },
        primary: null,
        secondary: null,
        armor: null,
      },
      questions: [],
      connections: [],
    }],
    subclasses: [],
    ancestries: [],
    communities: [],
    cards: [],
    weapons: [],
    armors: [],
    items: [],
    beastforms: [],
    transformations: [],
    adversaries: [],
    environments: [],
  } as unknown as ContentPack;
}

function baseConEntorno(texto: string, nombre = 'Trap'): ContentPack {
  return {
    version: '1.0.0',
    classes: [],
    subclasses: [],
    ancestries: [],
    communities: [],
    cards: [],
    weapons: [],
    armors: [],
    items: [],
    beastforms: [],
    transformations: [],
    adversaries: [],
    environments: [{
      id: 'env1',
      name: nombre,
      nameEn: nombre,
      text: texto,
      source: 'core',
      tier: 1,
      type: 'event',
      difficulty: 0,
      impulses: '',
      adversaries: [],
      features: [],
    }],
  } as unknown as ContentPack;
}

function baseConDosEntornos(): ContentPack {
  const base = baseConEntorno('First trap text.', 'Rat');
  const entorno = base.environments[0]!;
  return {
    ...base,
    environments: [
      entorno,
      { ...entorno, id: 'env2', name: 'Bat', nameEn: 'Bat', text: 'Second trap text.' },
    ],
  };
}

function baseConTresTextos(): ContentPack {
  const base = baseConEntorno('Alpha trap text here.', 'Grand Trap');
  const entorno = base.environments[0]!;
  return {
    ...base,
    environments: [{
      ...entorno,
      features: [
        {
          id: 'f1',
          name: 'First Feature',
          nameEn: 'First Feature',
          text: 'Beta feature text here.',
          form: 'passive',
          actions: [],
          effects: [],
        },
        {
          id: 'f2',
          name: 'Second Feature',
          nameEn: 'Second Feature',
          text: 'Gamma feature text here.',
          form: 'passive',
          actions: [],
          effects: [],
        },
      ],
    }],
  } as unknown as ContentPack;
}

function sha256(texto: string): string {
  return createHash('sha256').update(texto, 'utf8').digest('hex');
}

describe('revisa', () => {
  test('acepta traducciones buenas y valida dados, números, marcado y llaves', () => {
    expect(revisa('Deal 2d6+3 damage.', 'Inflige 2d6+3 dégâts.', 'fr', glosarioVacio)).toEqual([]);
    expect(revisa('Roll two dice.', 'Lancez 2 dés.', 'fr', glosarioVacio)).toEqual([]);
    expect(revisa('Roll 1d8 twice.', 'Lancez 1d8 2 fois.', 'fr', glosarioVacio)).toEqual([]);
    expect(revisa('Take half damage.', 'Recevez 1/2 dégâts.', 'fr', glosarioVacio)).toEqual([]);
    expect(revisa('**Choose one:**\n- **Attack**\n- **Move**', '**Choisis:**\n- **Attaque**\n- **Bouger**', 'fr', glosarioVacio)).toEqual([]);
    expect(revisa('Deal {value} damage.', 'Inflige {value} dégâts.', 'fr', glosarioVacio)).toEqual([]);

    expect(revisa('Deal 2d6+3 damage.', 'Inflige 2d6+4 dégâts.', 'fr', glosarioVacio).join(' ')).toMatch(/números/);
    expect(revisa('Roll 1d8 twice.', 'Lancez 1d10 2 fois.', 'fr', glosarioVacio).join(' ')).toMatch(/dados/);
    expect(revisa('Roll 2 dice.', 'Lancez deux dés.', 'fr', glosarioVacio).join(' ')).toMatch(/números/);
    expect(revisa('Roll two dice.', 'Lancez 3 dés.', 'fr', glosarioVacio).join(' ')).toMatch(/números/);
    expect(revisa('Deal 2 damage.', 'Inflige 2 dégâts 4.', 'fr', glosarioVacio).join(' ')).toMatch(/números/);
    expect(revisa('**Take damage**', 'Prends dégâts', 'fr', glosarioVacio).join(' ')).toMatch(/negritas/);
    expect(revisa('- Attack\n- Move', '- Attaque\nBouger', 'fr', glosarioVacio).join(' ')).toMatch(/lista/);
    expect(revisa('Deal {value} damage.', 'Inflige des dégâts.', 'fr', glosarioVacio).join(' ')).toMatch(/llaves/);
  });

  test('valida vacío, escritura, largo e igual al inglés', () => {
    expect(revisa('Hola mundo', '', 'fr', glosarioVacio)).toEqual(['traducción vacía']);
    expect(revisa('You can heal.', 'Tu peux soigner.', 'fr', glosarioVacio)).toEqual([]);
    expect(revisa('You can heal.', 'Ты можешь лечиться.', 'ru', glosarioVacio)).toEqual([]);
    expect(revisa('You can heal now.', '你现在可以治疗。', 'zh', glosarioVacio)).toEqual([]);
    expect(revisa('Rat King', 'Rat King', 'ru', glosarioVacio)).toEqual([]);

    expect(revisa('You can heal.', 'You can heal!', 'ru', glosarioVacio).join(' ')).toMatch(/cirílico/);
    expect(revisa('You can heal.', 'You can heal!', 'zh', glosarioVacio).join(' ')).toMatch(/han/);
    expect(revisa('You can heal.', 'Ты можешь лечиться.', 'fr', glosarioVacio).join(' ')).toMatch(/cirílicos/);
    expect(revisa('You can heal.', 'Tu peux soigner 漢字.', 'fr', glosarioVacio).join(' ')).toMatch(/han/);
    expect(revisa('You can heal.', 'Tu peux soigner かな.', 'fr', glosarioVacio).join(' ')).toMatch(/kana/);

    const inglesLargo =
      'When you make a successful attack roll against a target within Close range, you can spend a Hope to deal extra damage to that target.';
    expect(revisa(inglesLargo, 'Attaque.', 'fr', glosarioVacio).join(' ')).toMatch(/largo/);
    expect(revisa(inglesLargo, '攻击。', 'zh', glosarioVacio).join(' ')).toMatch(/largo/);
    expect(revisa(inglesLargo, '当你进行成功的攻击掷骰时，你可以花费一个希望来对目标造成额外伤害，只要目标在近战范围内并且你能看见它。', 'zh', glosarioVacio)).toEqual([]);

    expect(revisa('You can heal now.', 'You can heal now.', 'fr', glosarioVacio).join(' ')).toMatch(/igual/);
    expect(revisa('Rat King', 'Rat King', 'fr', glosarioVacio)).toEqual([]);
  });

  test('marca términos del glosario que quedaron en inglés', () => {
    const glosario = { ...glosarioVacio, terminos: { Hope: 'Espoir' } };
    expect(revisa('Gain a Hope.', 'Gagne 1 Espoir.', 'fr', glosario)).toEqual([]);
    expect(revisa('Gain a Hope.', 'Gagne 1 Hope.', 'fr', glosario).join(' ')).toMatch(/glosario/);
  });
});

describe('contenido CLI con fetch falso', () => {
  test('dos pasadas, nombres en contexto, caché y salida aceptada por loadContent', async () => {
    const base = baseConClase();
    const terminología = { Hope: 'Espoir', Stress: 'Tension' };
    const glosario: Partial<GlosarioContenido> = {
      notas: 'Usa el vocabulario de prueba.',
      terminos: terminología,
      correcciones: { 'Spend 1 Hope to clear 1 Stress.': 'Dépense 1 Espoir pour retirer 1 Tension.' },
    };
    const dir = escribirRaiz(base, glosario);
    const peticiones: Array<ReturnType<typeof parsearPeticion>> = [];
    const fetchFalso: typeof fetch = async (_url, init) => {
      const peticion = parsearPeticion(init);
      peticiones.push(peticion);
      const { user, system } = peticion;
      const salida: Record<string, string> = {};
      if (esPeticionNombres(user)) {
        for (const [clave, valor] of Object.entries(user)) {
          const datos = valor as { en: string; tipo: string; contexto: string };
          expect(typeof datos.en).toBe('string');
          expect(typeof datos.tipo).toBe('string');
          expect(datos.contexto.length).toBeLessThanOrEqual(160);
          salida[clave] = traducirSimple(datos.en, terminología);
        }
        expect(system).toContain('French');
        expect(system).toContain('Usa el vocabulario de prueba.');
      } else {
        for (const [clave, valor] of Object.entries(user)) {
          expect(typeof valor).toBe('string');
          salida[clave] = traducirSimple(String(valor), terminología);
        }
        expect(system).toContain('Names already translated (use them exactly):');
      }
      return respuestaChat(salida);
    };

    const resultado = await ejecutarContenido({
      rootDir: dir,
      idioma: 'fr',
      config: configFalsa,
      prompt: promptContenido,
      deps: { fetch: fetchFalso, sleep: async () => {}, random: () => 0 },
      log: () => {},
    });

    expect(resultado.faltan).toBe(0);
    expect(resultado.dudosos).toBe(0);
    expect(resultado.correcciones).toBe(1);
    expect(resultado.nuevos).toBe(resultado.fragmentos - 1);
    expect(peticiones.length).toBeGreaterThanOrEqual(2);

    const peticionesNombres = peticiones.filter((p) => esPeticionNombres(p.user));
    const peticionesTextos = peticiones.filter((p) => !esPeticionNombres(p.user));
    expect(peticionesNombres.length).toBeGreaterThanOrEqual(1);
    expect(peticionesTextos.length).toBeGreaterThanOrEqual(1);
    for (const p of peticiones) {
      expect(p.body.temperature).toBe(0.3);
      expect(p.body.response_format).toEqual({ type: 'json_object' });
      expect('reasoning_effort' in p.body).toBe(false);
      expect(p.headers['x-opencode-session']).toBe('mesa-dh-fr');
    }
    expect(peticionesNombres.every((p) => p.system.includes('Glosario obligatorio'))).toBe(true);
    expect(peticionesTextos.some((p) => p.system.includes('"Ember Knight": "Ember Knight [fr]"'))).toBe(true);
    expect(peticionesTextos.some((p) => p.system.includes('"Espoir"') && p.system.includes('"Tension"'))).toBe(true);
    const textosPedidos = peticionesTextos.flatMap((p) => Object.values(p.user));
    expect(textosPedidos).not.toContain('Spend 1 Hope to clear 1 Stress.');

    const rutaCacheNombres = join(dir, 'datos', 'idiomas', 'fr', `${sha256('Ember Knight')}.json`);
    expect(existsSync(rutaCacheNombres)).toBe(true);
    const cacheNombres = JSON.parse(readFileSync(rutaCacheNombres, 'utf8')) as Record<string, unknown>;
    expect(cacheNombres.en).toBe('Ember Knight');
    expect(cacheNombres.fr).toBe('Ember Knight [fr]');
    expect(cacheNombres.motivos).toEqual([]);

    const salida = JSON.parse(readFileSync(join(dir, 'content', 'fr.json'), 'utf8')) as Record<string, { name?: string; text?: string }>;
    expect(salida.cls1!.name).toBe('Ember Knight [fr]');
    expect(salida.hope1!.text).toBe('Dépense 1 Espoir pour retirer 1 Tension.');
    expect(salida.feat1!.text).toContain('{target}');
    expect(salida.feat1!.text).toContain('- Stand firm');
    const cargado = loadContent({ base, es: salida });
    expect(cargado.pack.classes[0]!.name).toBe('Ember Knight [fr]');
    expect(cargado.pack.classes[0]!.text).toContain('Tension');
    expect(cargado.pack.classes[0]!.features[0]!.name).toBe('Shield Wall [fr]');

    // Segunda corrida: todo sale de caché y no se llama al modelo.
    let llamadasSegunda = 0;
    const fetchProhibido: typeof fetch = async () => {
      llamadasSegunda += 1;
      throw new Error('No se debe llamar al modelo');
    };
    rmSync(join(dir, 'content', 'fr.json'));
    const segunda = await ejecutarContenido({
      rootDir: dir,
      idioma: 'fr',
      env: {},
      prompt: promptContenido,
      deps: { fetch: fetchProhibido, sleep: async () => {}, random: () => 0 },
      log: () => {},
    });
    expect(llamadasSegunda).toBe(0);
    expect(segunda.nuevos).toBe(0);
    expect(segunda.deCache).toBe(resultado.fragmentos - 1);
    expect(segunda.correcciones).toBe(1);
    expect(segunda.faltan).toBe(0);
    expect(existsSync(join(dir, 'content', 'fr.json'))).toBe(true);

    rmSync(dir, { recursive: true, force: true });
  });

  test('reintenta un fragmento solo con el motivo y guarda la corrección', async () => {
    const base = baseConEntorno('Deal 2 damage.');
    const dir = escribirRaiz(base);
    const llamadasTexto: Array<ReturnType<typeof parsearPeticion>> = [];
    const fetchFalso: typeof fetch = async (_url, init) => {
      const peticion = parsearPeticion(init);
      const { user, system } = peticion;
      if (esPeticionNombres(user)) {
        const salida: Record<string, string> = {};
        for (const [clave, valor] of Object.entries(user)) {
          salida[clave] = traducirSimple((valor as { en: string }).en, {});
        }
        return respuestaChat(salida);
      }
      llamadasTexto.push(peticion);
      const claves = Object.keys(user);
      const salida: Record<string, string> = {};
      for (const clave of claves) {
        salida[clave] = system.includes('Your previous answer had problems, fix them:')
          ? 'Inflige 2 dégâts.'
          : 'Inflige 3 dégâts.';
      }
      return respuestaChat(salida);
    };

    const resultado = await ejecutarContenido({
      rootDir: dir,
      idioma: 'fr',
      config: { ...configFalsa, effort: 'low' },
      prompt: promptContenido,
      deps: { fetch: fetchFalso, sleep: async () => {}, random: () => 0 },
      log: () => {},
    });

    expect(resultado.faltan).toBe(0);
    expect(resultado.dudosos).toBe(0);
    expect(llamadasTexto).toHaveLength(2);
    expect(Object.keys(llamadasTexto[1]!.user)).toHaveLength(1);
    expect(llamadasTexto[1]!.system).toContain('Your previous answer had problems, fix them:');
    expect(llamadasTexto[1]!.system).toContain('números distintos');
    expect(llamadasTexto[1]!.body.reasoning_effort).toBe('low');

    const cache = JSON.parse(
      readFileSync(join(dir, 'datos', 'idiomas', 'fr', `${sha256('Deal 2 damage.')}.json`), 'utf8'),
    ) as { fr: string; motivos: string[] };
    expect(cache.fr).toBe('Inflige 2 dégâts.');
    expect(cache.motivos).toEqual([]);
    const salida = JSON.parse(readFileSync(join(dir, 'content', 'fr.json'), 'utf8')) as Record<string, { text?: string }>;
    expect(salida.env1!.text).toBe('Inflige 2 dégâts.');
    rmSync(dir, { recursive: true, force: true });
  });

  test('guarda motivos y los lista en dudas si sigue mal tras dos reintentos', async () => {
    const base = baseConEntorno('Deal 2 damage.');
    const dir = escribirRaiz(base);
    let llamadasTexto = 0;
    const fetchFalso: typeof fetch = async (_url, init) => {
      const peticion = parsearPeticion(init);
      const { user } = peticion;
      const salida: Record<string, string> = {};
      if (esPeticionNombres(user)) {
        for (const [clave, valor] of Object.entries(user)) {
          salida[clave] = traducirSimple((valor as { en: string }).en, {});
        }
        return respuestaChat(salida);
      }
      llamadasTexto += 1;
      const clave = Object.keys(user)[0]!;
      salida[clave] = 'Inflige 3 dégâts.';
      return respuestaChat(salida);
    };
    const resultado = await ejecutarContenido({
      rootDir: dir,
      idioma: 'fr',
      config: configFalsa,
      prompt: promptContenido,
      deps: { fetch: fetchFalso, sleep: async () => {}, random: () => 0 },
      log: () => {},
    });
    expect(llamadasTexto).toBe(3);
    expect(resultado.dudosos).toBe(1);
    expect(resultado.faltan).toBe(0);
    const cache = JSON.parse(
      readFileSync(join(dir, 'datos', 'idiomas', 'fr', `${sha256('Deal 2 damage.')}.json`), 'utf8'),
    ) as { fr: string; motivos: string[] };
    expect(cache.fr).toBe('Inflige 3 dégâts.');
    expect(cache.motivos.join(' ')).toMatch(/números/);
    const dudas = readFileSync(join(dir, 'datos', 'idiomas', 'fr-dudas.md'), 'utf8');
    expect(dudas).toContain('Deal 2 damage.');
    expect(dudas).toContain('números distintos');
    rmSync(dir, { recursive: true, force: true });
  });

  test('parte el lote en dos tras JSON roto', async () => {
    const base = baseConTresTextos();
    const dir = escribirRaiz(base);
    const tamanosTexto: number[] = [];
    let rotos = 0;
    const fetchFalso: typeof fetch = async (_url, init) => {
      const peticion = parsearPeticion(init);
      const { user } = peticion;
      const salida: Record<string, string> = {};
      if (esPeticionNombres(user)) {
        for (const [clave, valor] of Object.entries(user)) {
          salida[clave] = traducirSimple((valor as { en: string }).en, {});
        }
        return respuestaChat(salida);
      }
      const claves = Object.keys(user);
      tamanosTexto.push(claves.length);
      if (claves.length > 1) {
        rotos += 1;
        return respuestaChat('esto no es json');
      }
      for (const clave of claves) salida[clave] = traducirSimple(String(user[clave]), {});
      return respuestaChat(salida);
    };

    const resultado = await ejecutarContenido({
      rootDir: dir,
      idioma: 'fr',
      config: configFalsa,
      prompt: promptContenido,
      deps: { fetch: fetchFalso, sleep: async () => {}, random: () => 0 },
      log: () => {},
    });

    expect(resultado.faltan).toBe(0);
    expect(resultado.dudosos).toBe(0);
    expect(tamanosTexto.some((n) => n > 1)).toBe(true);
    expect(tamanosTexto).toContain(1);
    expect(rotos).toBeGreaterThanOrEqual(2);
    const cache = JSON.parse(
      readFileSync(join(dir, 'datos', 'idiomas', 'fr', `${sha256('Beta feature text here.')}.json`), 'utf8'),
    ) as { fr: string; motivos: string[] };
    expect(cache.fr).toContain('[fr]');
    expect(cache.motivos).toEqual([]);
    rmSync(dir, { recursive: true, force: true });
  });

  test('vuelve a pedir juntos dos nombres que chocan en la misma colección', async () => {
    const base = baseConDosEntornos();
    const dir = escribirRaiz(base);
    const peticionesNombres: Array<ReturnType<typeof parsearPeticion>> = [];
    const fetchFalso: typeof fetch = async (_url, init) => {
      const peticion = parsearPeticion(init);
      const { user, system } = peticion;
      const salida: Record<string, string> = {};
      if (esPeticionNombres(user)) {
        peticionesNombres.push(peticion);
        const claves = Object.keys(user);
        const enes = claves.map((clave) => (user[clave] as { en: string }).en);
        if (system.includes('choque')) {
          for (const clave of claves) {
            const en = (user[clave] as { en: string }).en;
            salida[clave] = en === 'Rat' ? 'Rat noir' : 'Chauve-souris';
          }
        } else {
          for (const clave of claves) salida[clave] = 'Rongeur';
        }
        expect(enes.length).toBeGreaterThan(0);
        return respuestaChat(salida);
      }
      for (const [clave, valor] of Object.entries(user)) {
        salida[clave] = traducirSimple(String(valor), {});
      }
      return respuestaChat(salida);
    };

    const resultado = await ejecutarContenido({
      rootDir: dir,
      idioma: 'fr',
      config: configFalsa,
      prompt: promptContenido,
      deps: { fetch: fetchFalso, sleep: async () => {}, random: () => 0 },
      log: () => {},
    });

    expect(resultado.faltan).toBe(0);
    expect(peticionesNombres).toHaveLength(2);
    const choque = peticionesNombres[1]!;
    expect(Object.keys(choque.user)).toHaveLength(2);
    expect(choque.system).toContain('choque');
    expect(choque.system).toContain('Rat = "Rongeur"');
    expect(choque.system).toContain('Bat = "Rongeur"');
    const salida = JSON.parse(readFileSync(join(dir, 'content', 'fr.json'), 'utf8')) as Record<string, { name?: string }>;
    expect(salida.env1!.name).toBe('Rat noir');
    expect(salida.env2!.name).toBe('Chauve-souris');
    expect(salida.env1!.name).not.toBe(salida.env2!.name);
    rmSync(dir, { recursive: true, force: true });
  });

  test('--armar no llama a nadie y reporta lo que falta', async () => {
    const base = baseConEntorno('Deal 2 damage.');
    const dir = escribirRaiz(base);
    const cacheDir = join(dir, 'datos', 'idiomas', 'fr');
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(
      join(cacheDir, `${sha256('Trap')}.json`),
      JSON.stringify({ en: 'Trap', fr: 'Piège', motivos: [] }),
      'utf8',
    );
    writeFileSync(
      join(cacheDir, `${sha256('Deal 2 damage.')}.json`),
      JSON.stringify({ en: 'Deal 2 damage.', fr: 'Inflige 2 dégâts.', motivos: [] }),
      'utf8',
    );
    let llamadas = 0;
    const fetchProhibido: typeof fetch = async () => {
      llamadas += 1;
      throw new Error('No se debe llamar al modelo');
    };
    const completo = await ejecutarContenido({
      rootDir: dir,
      idioma: 'fr',
      armar: true,
      env: {},
      deps: { fetch: fetchProhibido, sleep: async () => {}, random: () => 0 },
      log: () => {},
    });
    expect(llamadas).toBe(0);
    expect(completo.faltan).toBe(0);
    expect(completo.nuevos).toBe(0);
    expect(completo.deCache).toBe(2);
    expect(existsSync(join(dir, 'content', 'fr.json'))).toBe(true);

    rmSync(cacheDir, { recursive: true, force: true });
    rmSync(join(dir, 'content', 'fr.json'), { force: true });
    const incompleto = await ejecutarContenido({
      rootDir: dir,
      idioma: 'fr',
      armar: true,
      env: {},
      deps: { fetch: fetchProhibido, sleep: async () => {}, random: () => 0 },
      log: () => {},
    });
    expect(llamadas).toBe(0);
    expect(incompleto.faltan).toBe(2);
    expect(incompleto.nuevos).toBe(0);
    rmSync(dir, { recursive: true, force: true });
  });

  test('un lote que falla no tira los demás y deja el faltante para el final', async () => {
    const base = baseConDosEntornos();
    const dir = escribirRaiz(base);
    // Fuerza dos lotes de texto separados con --limite no sirve; usamos dos dueños y un fallo selectivo
    // por texto: el segundo entorno falla siempre con 400, el primero se traduce.
    const fetchFalso: typeof fetch = async (_url, init) => {
      const peticion = parsearPeticion(init);
      const { user } = peticion;
      if (esPeticionNombres(user)) {
        const salida: Record<string, string> = {};
        for (const [clave, valor] of Object.entries(user)) {
          salida[clave] = traducirSimple((valor as { en: string }).en, {});
        }
        return respuestaChat(salida);
      }
      const valores = Object.values(user);
      if (valores.some((valor) => String(valor).includes('Second'))) {
        return respuestaChat('', 400);
      }
      const salida: Record<string, string> = {};
      for (const [clave, valor] of Object.entries(user)) {
        salida[clave] = traducirSimple(String(valor), {});
      }
      return respuestaChat(salida);
    };
    const logs: string[] = [];
    const resultado = await ejecutarContenido({
      rootDir: dir,
      idioma: 'fr',
      paralelo: 1,
      config: configFalsa,
      prompt: promptContenido,
      deps: { fetch: fetchFalso, sleep: async () => {}, random: () => 0 },
      log: (linea) => logs.push(linea),
      error: () => {},
    });
    // El texto del segundo entorno va en el mismo lote que el primero (dueños distintos, caben en 5000 letras)
    // así que el fallo del lote completo deja faltantes; el nombre sí quedó traducido.
    expect(resultado.faltan).toBeGreaterThan(0);
    expect(logs.some((linea) => /^Faltan \d+ fragmentos/.test(linea))).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });
});
