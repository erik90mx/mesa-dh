import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import type { ContentPack } from '../src/shared/types.ts';
import {
  agruparLotes,
  aplicarCambiosNombre,
  cargarGlosario,
  extraerPlan,
  leerConfigLlm,
  normalizarNombre,
  revisarMotivosCache,
  revisarTraduccion,
  traducirLote,
  versionGlosario,
  type CambioNombre,
  type DependenciasLlm,
  type LlmConfig,
} from '../tools/traducir.ts';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const glosario = cargarGlosario(rootDir);

function respuestaChat(content: string, status = 200): Response {
  const body = status >= 400 ? '' : JSON.stringify({ choices: [{ message: { content } }] });
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => body,
  } as unknown as Response;
}

const configFalsa: LlmConfig = {
  baseUrl: 'http://modelo.falso/v1',
  model: 'modelo-prueba',
  apiKey: 'clave-secreta',
  effort: '',
};

describe('revisión automática', () => {
  test('acepta pares buenos', () => {
    const buenos: Array<[string, string]> = [
      ['Mark a Stress to deal 2d6+3 damage.', 'Marca 1 de Estrés para hacer 2d6+3 de daño.'],
      ['**Choose one:**\n- **Attack**\n- **Move**', '**Elige una:**\n- **Ataque**\n- **Mover**'],
      ['You can use this twice per scene.', 'Puedes usar esto 2 veces por escena.'],
      ['Choose a target and one ally.', 'Elige 1 objetivo y 1 aliado.'],
      ['You take half damage.', 'Recibes la mitad del daño.'],
      ['Roll two dice.', 'Tira 2 dados.'],
      ['Roll 2 dice.', 'Tira dos dados.'],
      ['You can do this once.', 'Puedes hacer esto una vez.'],
      ['You have both.', 'Tienes 2.'],
      ['Take half damage.', 'Recibes 1/2 de daño.'],
      ['Do this three times.', 'Hazlo tres veces.'],
      ['You have eleven.', 'Tienes once.'],
      ['You have twelve.', 'Tienes doce.'],
      ['Deal double damage.', 'Haces el doble de daño.'],
      ['Choose a third.', 'Elige un tercio.'],
    ];
    for (const [en, es] of buenos) {
      const revision = revisarTraduccion(en, es, glosario);
      expect(revision, `${en} -> ${es}: ${revision.motivos.join(', ')}`).toEqual({ ok: true, motivos: [] });
    }
  });

  test('rechaza números y dados distintos', () => {
    const numeros = revisarTraduccion('Deal 2d6+3 damage.', 'Haz 2d6+4 de daño.', glosario);
    expect(numeros.ok).toBe(false);
    expect(numeros.motivos.join(' ')).toMatch(/números/);

    const dados = revisarTraduccion('Roll 1d8 twice.', 'Tira 1d10 dos veces.', glosario);
    expect(dados.ok).toBe(false);
    expect(dados.motivos.join(' ')).toMatch(/dados/);

    const articulo = revisarTraduccion('Gain a Hope.', 'Ganas 2 de Esperanza.', glosario);
    expect(articulo.ok).toBe(false);

    const palabra = revisarTraduccion('Roll two dice.', 'Tira 3 dados.', glosario);
    expect(palabra.ok).toBe(false);
    expect(palabra.motivos.join(' ')).toMatch(/números/);
  });

  test('normaliza nombres y revisa la caché con motivos viejos', () => {
    expect(normalizarNombre('Devastating Blow', 'Golpe Asolador', glosario)).toBe('Golpe asolador');
    expect(normalizarNombre('I Am Your Shield', 'Soy Tu Escudo', glosario)).toBe('Soy tu escudo');
    expect(normalizarNombre('Book of Hope', 'Libro de esperanza', glosario)).toBe('Libro de Esperanza');
    expect(normalizarNombre('Orb of Ava', 'Orbe de ava', glosario)).toBe('Orbe de Ava');
    expect(normalizarNombre('Stance: aggressive', 'Stance: aggressive', glosario)).toBe('Stance: Aggressive');
    expect(normalizarNombre('Sage-Touched', 'Tocado por la salvia', glosario)).toBe('Tocado por la Salvia');

    expect(revisarMotivosCache('Roll two dice.', 'Tira 2 dados.', ['números distintos'], glosario)).toEqual([]);
    expect(revisarMotivosCache('Roll two dice.', 'Tira 3 dados.', ['números distintos'], glosario).length)
      .toBeGreaterThan(0);

    const baseGlosario = {
      terminos: glosario.terminos,
      nombres: glosario.nombres,
      dominios: glosario.dominios,
    };
    expect(versionGlosario({
      ...baseGlosario,
      correcciones: { Foo: 'Bar' },
      propios: ['Foo'],
    })).toBe(versionGlosario(baseGlosario));
  });

  test('rechaza marcado, listas, CJK, trato, glosario y largo', () => {
    expect(revisarTraduccion('**Take damage**', 'Recibe daño', glosario).motivos.join(' ')).toMatch(/negritas/);
    expect(revisarTraduccion('- Attack\n- Move', '- Ataque\nMover', glosario).motivos.join(' ')).toMatch(/lista/);
    expect(revisarTraduccion('Take 1 damage.', 'Recibe 1 daño 漢字.', glosario).motivos.join(' ')).toMatch(/chinos/);
    expect(revisarTraduccion('You can heal.', 'Usted puede curar.', glosario).motivos.join(' ')).toMatch(/trato/);
    expect(revisarTraduccion('You can heal.', 'Vosotros podéis curar.', glosario).ok).toBe(false);
    expect(revisarTraduccion('You attack.', 'Atacáis.', glosario).ok).toBe(false);
    expect(revisarTraduccion('Gain a Hope.', 'Ganas 1 Hope.', glosario).motivos.join(' ')).toMatch(/glosario/);

    const inglesLargo =
      'When you make a successful attack roll against a target within Close range, you can spend a Hope to deal extra damage.';
    const largo = revisarTraduccion(inglesLargo, 'Atacas.', glosario);
    expect(largo.ok).toBe(false);
    expect(largo.motivos.join(' ')).toMatch(/largo/);
  });
});

describe('extracción y agrupado', () => {
  test('junta textos traducibles sin repetir iguales', () => {
    const mini = {
      classes: [{
        id: 'cls',
        name: 'Same Name',
        text: 'Shared text',
        questions: ['Q1'],
        connections: ['C1'],
        hope: {
          id: 'hope',
          name: 'Shared text',
          text: 'Shared text',
          form: 'passive',
          actions: [],
          effects: [],
        },
        features: [],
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
      adversaries: [{
        id: 'adv',
        name: 'Rat',
        text: 'Rat text',
        motives: 'Eat',
        experiences: [{ name: 'Keen', value: 2 }],
        attack: { name: 'Bite', range: 'melee', damage: { formula: '1', types: ['physical'] } },
        features: [],
      }],
      environments: [],
    } as unknown as ContentPack;
    const plan = extraerPlan(mini);
    const textos = [...plan.fragmentos.values()].map((f) => f.texto);
    expect(new Set(textos).size).toBe(textos.length);
    expect(plan.clavePorTexto.get('Shared text')).toBeDefined();
    expect(plan.fragmentos.get(plan.clavePorTexto.get('Shared text')!)!.ocurrencias.length).toBe(3);
    expect(plan.clavePorTexto.get('Bite')).toBeDefined();
    expect(plan.clavePorTexto.get('Keen')).toBeDefined();
    expect(plan.clavePorTexto.get('Q1')).toBeDefined();
    expect(plan.clavePorTexto.get('C1')).toBeDefined();
  });

  test('agrupa por dueño en lotes de hasta el máximo', () => {
    const textos: Record<string, string> = {
      a1: 'x'.repeat(100),
      a2: 'y'.repeat(100),
      b1: 'z'.repeat(200),
      c1: 'w'.repeat(60),
      d1: 'q'.repeat(50),
      d2: 'r'.repeat(50),
    };
    const unidades = [
      { ownerId: 'A', ownerType: 'classes', claves: ['a1', 'a2'] },
      { ownerId: 'B', ownerType: 'cards', claves: ['b1'] },
      { ownerId: 'C', ownerType: 'items', claves: ['c1'] },
      { ownerId: 'D', ownerType: 'cards', claves: ['d1', 'd2'] },
    ];
    const lotes = agruparLotes(unidades, textos, 250);
    expect(lotes.map((l) => l.claves)).toEqual([['a1', 'a2'], ['b1'], ['c1', 'd1', 'd2']]);
    expect(lotes.map((l) => l.letras)).toEqual([200, 200, 160]);
    expect(lotes.every((l) => l.letras <= 250)).toBe(true);
    expect(lotes.flatMap((l) => l.claves)).toEqual(['a1', 'a2', 'b1', 'c1', 'd1', 'd2']);

    const grande = agruparLotes(
      [{ ownerId: 'E', ownerType: 'classes', claves: ['e1', 'e2', 'e3'] }],
      { e1: 'a'.repeat(150), e2: 'b'.repeat(150), e3: 'c'.repeat(150) },
      250,
    );
    expect(grande.map((l) => l.claves)).toEqual([['e1'], ['e2'], ['e3']]);
    expect(grande.every((l) => l.letras <= 250)).toBe(true);
  });
});

describe('cliente del modelo', () => {
  test('reintenta 429 con espera creciente y luego acepta', async () => {
    let llamadas = 0;
    const esperas: number[] = [];
    const fetchFalso: typeof fetch = async (_url, init) => {
      llamadas += 1;
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body.temperature).toBe(0.3);
      expect(body.response_format).toEqual({ type: 'json_object' });
      expect('reasoning_effort' in body).toBe(false);
      if (llamadas === 1) return respuestaChat('', 429);
      return respuestaChat(JSON.stringify({ k: 'Hola' }));
    };
    const deps: DependenciasLlm = {
      fetch: fetchFalso,
      sleep: async (ms) => { esperas.push(ms); },
      random: () => 0,
    };
    const result = await traducirLote({
      textos: { k: 'Hello' },
      config: configFalsa,
      prompt: 'Traduce.',
      glosario,
      deps,
    });
    expect(result).toEqual({ k: 'Hola' });
    expect(llamadas).toBe(2);
    expect(esperas).toHaveLength(1);
    expect(esperas[0]).toBe(2000);
  });

  test('429 espera 2, 4, 8, 16 y 30 segundos y luego falla', async () => {
    let llamadas = 0;
    const esperas: number[] = [];
    const fetchFalso: typeof fetch = async () => {
      llamadas += 1;
      return respuestaChat('', 429);
    };
    await expect(traducirLote({
      textos: { k: 'Hello' },
      config: configFalsa,
      prompt: 'Traduce.',
      glosario,
      deps: { fetch: fetchFalso, sleep: async (ms) => { esperas.push(ms); } },
    })).rejects.toThrow(/6 intentos/);
    expect(llamadas).toBe(6);
    expect(esperas).toEqual([2000, 4000, 8000, 16000, 30000]);
  });

  test('reintenta hasta 6 veces en 5xx y luego falla', async () => {
    let llamadas = 0;
    const esperas: number[] = [];
    const fetchFalso: typeof fetch = async () => {
      llamadas += 1;
      return respuestaChat('', 503);
    };
    const deps: DependenciasLlm = {
      fetch: fetchFalso,
      sleep: async (ms) => { esperas.push(ms); },
      random: () => 0,
    };
    await expect(traducirLote({
      textos: { k: 'Hello' },
      config: configFalsa,
      prompt: 'Traduce.',
      glosario,
      deps,
    })).rejects.toThrow(/6 intentos/);
    expect(llamadas).toBe(6);
    expect(esperas).toHaveLength(5);
    for (let i = 1; i < esperas.length; i += 1) expect(esperas[i]).toBeGreaterThan(esperas[i - 1]!);
  });

  test('falla con JSON roto', async () => {
    const fetchRoto: typeof fetch = async () => respuestaChat('esto no es json');
    const deps: DependenciasLlm = { fetch: fetchRoto, sleep: async () => {} };
    await expect(traducirLote({
      textos: { k: 'Hello' },
      config: configFalsa,
      prompt: 'Traduce.',
      glosario,
      deps,
    })).rejects.toThrow(/JSON/);

    const fetchCuerpoRoto: typeof fetch = async () => ({
      status: 200,
      ok: true,
      text: async () => 'cuerpo roto',
    }) as unknown as Response;
    await expect(traducirLote({
      textos: { k: 'Hello' },
      config: configFalsa,
      prompt: 'Traduce.',
      glosario,
      deps: { fetch: fetchCuerpoRoto, sleep: async () => {} },
    })).rejects.toThrow(/JSON/);
  });

  test('exige clave y lee LLM_ENV_FILE sin imprimirla', () => {
    expect(() => leerConfigLlm({})).toThrow(/clave/i);
    expect(() => leerConfigLlm({ LLM_ENV_FILE: '/no/existe' }, () => {
      throw new Error('sin archivo');
    })).toThrow(/clave/i);

    const cfg = leerConfigLlm(
      { LLM_ENV_FILE: '/ruta/falsa', LLM_EFFORT: 'low' },
      () => '# comentario\nOTRA=no\nOPENAI_COMPAT_API_KEY="secreto-de-prueba"\n',
    );
    expect(cfg.apiKey).toBe('secreto-de-prueba');
    expect(cfg.baseUrl).toBe('https://ollama.com/v1');
    expect(cfg.model).toBe('deepseek-v4.1-flash:1214');
    expect(cfg.effort).toBe('low');

    const gana = leerConfigLlm(
      { LLM_API_KEY: 'gana', LLM_ENV_FILE: '/ruta/falsa' },
      () => 'OPENAI_COMPAT_API_KEY=otra\n',
    );
    expect(gana.apiKey).toBe('gana');
    // La clave no debe aparecer en el mensaje de error de clave faltante.
    try {
      leerConfigLlm({});
    } catch (error) {
      expect(String(error)).not.toContain('secreto-de-prueba');
    }
  });
});

test('reemplaza nombres corregidos dentro de los textos', () => {
  const cambios: CambioNombre[] = [
    { ingles: 'Sigil of Retribution', viejo: 'Sigilo de Retribución', nuevo: 'Sello de retribución' },
  ];
  expect(aplicarCambiosNombre(
    'You can cast Sigil of Retribution again.',
    'Puedes volver a lanzar Sigilo de Retribución.',
    cambios,
  )).toBe('Puedes volver a lanzar Sello de retribución.');
  // El inglés debe mencionar el nombre con mayúsculas exactas y palabra completa.
  expect(aplicarCambiosNombre(
    'You can cast sigil of retribution again.',
    'Puedes volver a lanzar Sigilo de Retribución.',
    cambios,
  )).toBe('Puedes volver a lanzar Sigilo de Retribución.');
  expect(aplicarCambiosNombre(
    'You can cast Sigil of RetributionX again.',
    'Puedes volver a lanzar Sigilo de Retribución.',
    cambios,
  )).toBe('Puedes volver a lanzar Sigilo de Retribución.');
});

test('reemplaza el nombre más largo primero y una sola vez', () => {
  const cambios: CambioNombre[] = [
    { ingles: 'Rotten Zombie', viejo: 'Zombi Podrido', nuevo: 'Zombi descompuesto' },
    { ingles: 'Horde of Rotten Zombies', viejo: 'Horda de Zombis Podridos', nuevo: 'Horda de Muertos' },
  ];
  expect(aplicarCambiosNombre(
    'The Horde of Rotten Zombies and the Rotten Zombie attack.',
    'La Horda de Zombis Podridos y el Zombi Podrido atacan.',
    cambios,
  )).toBe('La Horda de Muertos y el Zombi descompuesto atacan.');

  const doble: CambioNombre[] = [
    { ingles: 'Alpha', viejo: 'Viejo A', nuevo: 'Viejo B' },
    { ingles: 'Beta', viejo: 'Viejo B', nuevo: 'Nuevo C' },
  ];
  expect(aplicarCambiosNombre('Alpha and Beta.', 'Viejo A y Viejo B.', doble))
    .toBe('Viejo B y Nuevo C.');
});

test('nombres de una palabra: mayúscula y fuera de inicio de frase', () => {
  const cambios: CambioNombre[] = [
    { ingles: 'Momentum', viejo: 'Impulso', nuevo: 'Ímpetu' },
  ];
  expect(aplicarCambiosNombre('Gain Momentum now.', 'Gana Impulso ahora.', cambios))
    .toBe('Gana Ímpetu ahora.');
  expect(aplicarCambiosNombre('Gain Momentum now.', 'Gana impulso ahora.', cambios))
    .toBe('Gana impulso ahora.');
  expect(aplicarCambiosNombre('Momentum is gained.', 'Impulso se gana.', cambios))
    .toBe('Impulso se gana.');
  expect(aplicarCambiosNombre('Done. Momentum is gained.', 'Listo. Impulso se gana.', cambios))
    .toBe('Listo. Impulso se gana.');
});
